import {
  AIRDROP_ETA_HOURS,
  COORDINATOR_BUMP_PRIORITY,
  MAX_UNITS_PER_ORDER,
  MIN_CONFIDENCE_THRESHOLD,
  PEOPLE_PER_UNIT,
  SUPABASE_INVOKE_TIMEOUT_MS,
} from '../../lib/domain/config';
import { selectBestDispatch, sortPendingOrders } from '../../lib/domain/dispatcher';
import {
  NEEDS_META,
  parseRequestFallback,
  type ParsedRequestResult,
} from '../../lib/domain/parser';
import { formatPathNames, planMultiStopRoute } from '../../lib/domain/routing';
import { computePriorityBase } from '../../lib/domain/scoring';
import type {
  InventoryMap,
  LocationId,
  NeedType,
  ReliefOrder,
  Vehicle,
} from '../../lib/domain/types';
import { isSupabaseConfigured, supabase } from '../../lib/supabaseClient';
import { getLocationName, makeId } from '../helpers';
import type { OrdersSlice, ReliefState, ReliefSliceCreator } from '../types';

interface EdgeIntakeResult {
  parsed?: ParsedRequestResult;
  usedFallback?: boolean;
  needsClarification?: boolean;
  clarifyingQuestion?: string | null;
}

function parseEdgeResponse(data: unknown): EdgeIntakeResult | null {
  const resp = data as {
    status: string;
    used_fallback: boolean;
    parsed?: ParsedRequestResult['primary'];
  };
  if (!resp.parsed) return null;

  const needs: NeedType[] = [resp.parsed.need_type];
  const secondary = resp.parsed.secondary_need_type;
  if (secondary && secondary !== resp.parsed.need_type) needs.push(secondary);

  return {
    parsed: { primary: resp.parsed, needs, assumedPeople: false, assumedNeed: false },
    usedFallback: Boolean(resp.used_fallback),
    needsClarification: resp.status === 'needs_clarification',
    clarifyingQuestion: resp.parsed.clarifying_question,
  };
}

async function invokeIntakeEdgeFunction(
  trimmed: string,
  opts: { lat?: number; lng?: number; phone?: string } | undefined,
  isSimulated: boolean,
): Promise<EdgeIntakeResult | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  try {
    const invokePromise = supabase.functions.invoke('intake-agent', {
      body: {
        message: trimmed,
        lat: opts?.lat,
        lng: opts?.lng,
        phone: opts?.phone,
        is_simulated: isSimulated,
      },
    });
    const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
      setTimeout(
        () => resolve({ data: null, error: new Error('Supabase timeout') }),
        SUPABASE_INVOKE_TIMEOUT_MS,
      ),
    );
    const { data, error } = await Promise.race([invokePromise, timeoutPromise]);
    if (error || !data) return null;
    return parseEdgeResponse(data);
  } catch {
    return null;
  }
}

interface BuildOrderArgs {
  need: NeedType;
  orderNum: number;
  parsed: ParsedRequestResult;
  rawText: string;
  usedFallback: boolean;
  state: Pick<ReliefState, 'drillOn' | 'simHours'>;
}

function buildOrderFromNeed(args: BuildOrderArgs): ReliefOrder {
  const { need, orderNum, parsed, rawText, usedFallback, state } = args;
  const locId = parsed.primary.location_id ?? 'H';
  const units = Math.min(
    MAX_UNITS_PER_ORDER,
    Math.max(1, Math.ceil(parsed.primary.people_count / PEOPLE_PER_UNIT)),
  );
  const priorityScore = computePriorityBase(
    need,
    parsed.primary.people_count,
    parsed.primary.vulnerable_groups,
  );
  const sourceLabel = usedFallback ? 'rule-based fallback' : 'Gemini';
  const assumedLabel = parsed.assumedPeople ? ' (assumed 25)' : '';
  const vulnLabel = parsed.primary.vulnerable_groups.length
    ? `, vulnerable (${parsed.primary.vulnerable_groups.join(', ')}) +${Math.min(2, parsed.primary.vulnerable_groups.length) * 1.5}`
    : '';

  return {
    id: makeId('ord'),
    orderNumber: orderNum,
    locationId: locId,
    needType: need,
    peopleCount: parsed.primary.people_count,
    units,
    vulnerableGroups: parsed.primary.vulnerable_groups,
    urgency: parsed.primary.urgency,
    priorityScore,
    priorityBoost: 0,
    language: parsed.primary.language,
    rawText,
    usedFallback,
    locationPrecision: 'exact',
    needsLocationApproval: false,
    status: 'pending',
    deliveryMethod: 'truck',
    assignedVehicleId: null,
    assignedHubId: null,
    isSimulated: state.drillOn,
    createdAtHours: state.simHours,
    why: [
      `Intake (${sourceLabel}): read ${parsed.primary.language} message as ${NEEDS_META[need].label.toLowerCase()} for ${parsed.primary.people_count} people in ${getLocationName(locId)}${assumedLabel}.`,
      `Priority ${priorityScore}: need ${NEEDS_META[need].weight}${vulnLabel}.`,
    ],
  };
}

function logAssignmentDetails(args: {
  order: ReliefOrder;
  v: Vehicle;
  hubId: LocationId;
  route: NonNullable<ReturnType<typeof planMultiStopRoute>>;
  remainingStock: number;
  state: ReliefState;
}): number {
  const { order, v, hubId, route, remainingStock, state } = args;
  const avoidedCount = route.avoidedSegments.length;
  const hubName = getLocationName(hubId);
  const estLabel = route.hasEstimatedDistance ? ' (estimated)' : '';
  const avoidedText = avoidedCount
    ? `Avoided ${avoidedCount} unsafe leg(s).`
    : 'No closed roads on path.';

  order.why.push(`Inventory: ${hubName} reserved ${order.units} units (${remainingStock} left).`);
  order.why.push(
    `Route: ${formatPathNames(route.path)}, ${route.km} km${estLabel} (~${route.etaHours.toFixed(1)} h). ${avoidedText}`,
  );
  order.why.push(`Dispatcher: assigned ${v.id} for lowest risk-weighted cost.`);

  state.pushEvent(
    'inventory',
    'stock_reserved',
    `${hubName} reserved ${order.units} units for #${order.orderNumber}.`,
    { orderId: order.id },
  );
  state.pushEvent(
    'dispatcher',
    'order_dispatched',
    `${v.id} dispatched for #${order.orderNumber} via ${formatPathNames(route.path)}.`,
    { orderId: order.id, vehicleId: v.id },
  );
  return avoidedCount;
}

function applyOrderAssignment(
  order: ReliefOrder,
  v: Vehicle,
  nextInventory: InventoryMap,
  state: ReliefState,
): number {
  const { candidate, reason } = selectBestDispatch(order, [v], nextInventory, state.segments);
  if (!candidate) {
    if (reason === 'no_route') {
      order.status = 'escalated';
      state.pushEvent(
        'route',
        'order_escalated',
        `No safe road reaches ${getLocationName(order.locationId)}. Order #${order.orderNumber} escalated.`,
        { orderId: order.id },
      );
    }
    return 0;
  }

  const hubInv = nextInventory[candidate.hubId];
  if (!hubInv) return 0;

  const remainingStock = hubInv[order.needType] - order.units;
  hubInv[order.needType] = remainingStock;

  v.status = 'enroute';
  v.currentOrderId = order.id;
  v.stops = [candidate.hubId, order.locationId];
  v.nextStop = 0;
  v.path = candidate.route.path;
  v.pathIndex = 0;
  v.segmentProgress = 0;
  while (v.nextStop < v.stops.length && v.stops[v.nextStop] === v.path[v.pathIndex]) {
    v.nextStop++;
  }

  order.status = 'assigned';
  order.assignedVehicleId = v.id;
  order.assignedHubId = candidate.hubId;
  order.assignedAtHours = state.simHours;

  return logAssignmentDetails({
    order,
    v,
    hubId: candidate.hubId,
    route: candidate.route,
    remainingStock,
    state,
  });
}

function isCoordOrAdmin(state: ReliefState): boolean {
  if (state.role === 'admin' || state.role === 'coordinator') return true;
  state.showToast('Coordinator or Admin role required.');
  return false;
}

type SetFn = (fn: Partial<ReliefState> | ((s: ReliefState) => Partial<ReliefState>)) => void;
type GetFn = () => ReliefState;

async function resolveIntakeParse(
  trimmed: string,
  opts: { gpsLat?: number; gpsLng?: number; phone?: string } | undefined,
  set: SetFn,
  get: GetFn,
): Promise<{ parsed: ParsedRequestResult; usedFallback: boolean } | null> {
  const edgeResult = await invokeIntakeEdgeFunction(trimmed, opts, get().drillOn);
  if (edgeResult?.needsClarification) {
    const q = edgeResult.clarifyingQuestion ?? 'Please clarify the location and needed supplies.';
    set({ lastUsedFallback: Boolean(edgeResult.usedFallback), clarifyingQuestion: q });
    get().showToast(q);
    return null;
  }

  const parsed = edgeResult?.parsed ?? parseRequestFallback(trimmed);
  const usedFallback = edgeResult ? Boolean(edgeResult.usedFallback) : true;
  set({ lastUsedFallback: usedFallback });

  if (!parsed.primary.location_id || parsed.primary.confidence < MIN_CONFIDENCE_THRESHOLD) {
    const question = parsed.primary.clarifying_question ?? 'Which town or district needs help?';
    set({ clarifyingQuestion: question });
    get().pushEvent('intake', 'needs_clarification', `Asked sender: ${question}`);
    get().showToast(question);
    return null;
  }
  return { parsed, usedFallback };
}

async function submitRequestImpl(
  rawText: string,
  opts: { gpsLat?: number; gpsLng?: number; phone?: string } | undefined,
  set: SetFn,
  get: GetFn,
): Promise<void> {
  const trimmed = rawText.trim();
  if (!trimmed) return get().showToast('Type a request first, or tap an example.');

  set({ isSubmitting: true, clarifyingQuestion: null });
  try {
    const resolved = await resolveIntakeParse(trimmed, opts, set, get);
    if (!resolved) return;

    const state = get();
    let orderNum = state.nextOrderNum;
    const created = resolved.parsed.needs.map((need) =>
      buildOrderFromNeed({
        need,
        orderNum: orderNum++,
        parsed: resolved.parsed,
        rawText: trimmed,
        usedFallback: resolved.usedFallback,
        state,
      }),
    );

    set((s) => ({ orders: [...s.orders, ...created], nextOrderNum: orderNum }));
    get().pushEvent(
      'intake',
      'order_created',
      `Read ${resolved.parsed.primary.language} message for ${getLocationName(resolved.parsed.primary.location_id ?? '')}.`,
    );
    get().dispatchPending();
  } finally {
    set({ isSubmitting: false });
  }
}

function dispatchPendingImpl(set: SetFn, get: GetFn): void {
  const state = get();
  const sorted = sortPendingOrders(state.orders, state.simHours);
  if (sorted.length === 0) return;

  const nextVehicles = state.vehicles.map((v) => ({ ...v }));
  const nextInventory: InventoryMap = JSON.parse(JSON.stringify(state.inventory)) as InventoryMap;
  const nextOrders = state.orders.map((o) => ({ ...o, why: [...o.why] }));
  let avoidedAdded = 0;

  for (const pending of sorted) {
    const order = nextOrders.find((o) => o.id === pending.id);
    if (!order || order.status !== 'pending' || order.needsLocationApproval) continue;

    const { candidate, reason } = selectBestDispatch(
      order,
      nextVehicles,
      nextInventory,
      state.segments,
    );
    if (!candidate) {
      if (reason === 'no_route') {
        order.status = 'escalated';
        state.pushEvent(
          'route',
          'order_escalated',
          `No safe road reaches ${getLocationName(order.locationId)}.`,
          { orderId: order.id },
        );
      }
      continue;
    }
    const v = nextVehicles.find((veh) => veh.id === candidate.vehicle.id);
    if (v) avoidedAdded += applyOrderAssignment(order, v, nextInventory, state);
  }

  set((s) => ({
    vehicles: nextVehicles,
    inventory: nextInventory,
    orders: nextOrders,
    avoidedLegs: s.avoidedLegs + avoidedAdded,
  }));
}

function bumpOrderImpl(orderId: string, set: SetFn, get: GetFn): void {
  if (!isCoordOrAdmin(get())) return;
  set((s) => ({
    orders: s.orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            priorityBoost: o.priorityBoost + COORDINATOR_BUMP_PRIORITY,
            why: [
              ...o.why,
              `Coordinator moved order to front (+${COORDINATOR_BUMP_PRIORITY} priority).`,
            ],
          }
        : o,
    ),
  }));
  get().recordAudit(
    'move_to_front',
    'orders',
    orderId,
    `Priority boosted +${COORDINATOR_BUMP_PRIORITY}`,
  );
  get().pushEvent('dispatcher', 'coordinator_bump', 'Coordinator moved order to front of queue.', {
    orderId,
  });
  get().dispatchPending();
}

function approveAirdropImpl(orderId: string, set: SetFn, get: GetFn): void {
  if (!isCoordOrAdmin(get())) return;
  const ord = get().orders.find((o) => o.id === orderId);
  if (!ord || ord.status !== 'escalated') return;

  set((s) => ({
    orders: s.orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            status: 'delivered',
            deliveryMethod: 'airdrop',
            deliveredAtHours: s.simHours + AIRDROP_ETA_HOURS,
            why: [...o.why, 'Coordinator approved emergency airdrop.'],
          }
        : o,
    ),
    vehicles: s.vehicles.map((v) =>
      v.currentOrderId === orderId
        ? { ...v, status: 'idle', currentOrderId: null, stops: [], nextStop: 0 }
        : v,
    ),
  }));
  get().recordAudit(
    'approve_airdrop',
    'orders',
    orderId,
    `Airdrop approved for ${ord.peopleCount} people`,
  );
  get().pushEvent(
    'dispatcher',
    'airdrop_approved',
    `Coordinator approved airdrop for #${ord.orderNumber}.`,
    { orderId },
  );
  get().dispatchPending();
}

function approveLocationImpl(orderId: string, set: SetFn, get: GetFn): void {
  if (!isCoordOrAdmin(get())) return;
  const ord = get().orders.find((o) => o.id === orderId);
  if (!ord || !ord.needsLocationApproval) return;
  set((s) => ({
    orders: s.orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            needsLocationApproval: false,
            why: [...o.why, `Confirmed location ${getLocationName(o.locationId)}.`],
          }
        : o,
    ),
  }));
  get().recordAudit('approve_location', 'orders', orderId, `Confirmed location ${ord.locationId}`);
  get().pushEvent('intake', 'location_approved', `Confirmed location for #${ord.orderNumber}.`, {
    orderId,
  });
  get().dispatchPending();
}

interface OverrideArgs {
  orderId: string;
  vehicleId: string;
  hubId: LocationId;
}

function commitOverrideState(
  args: OverrideArgs,
  ord: ReliefOrder,
  route: NonNullable<ReturnType<typeof planMultiStopRoute>>,
): (s: ReliefState) => Partial<ReliefState> {
  const { orderId, vehicleId, hubId } = args;
  return (s) => ({
    orders: s.orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            status: 'assigned',
            assignedVehicleId: vehicleId,
            assignedHubId: hubId,
            assignedAtHours: s.simHours,
            why: [...o.why, `Coordinator override: ${vehicleId} via ${getLocationName(hubId)}.`],
          }
        : o,
    ),
    vehicles: s.vehicles.map((v) =>
      v.id === vehicleId
        ? {
            ...v,
            status: 'enroute',
            currentOrderId: orderId,
            stops: [hubId, ord.locationId],
            nextStop: v.currentLocationId === hubId ? 1 : 0,
            path: route.path,
            pathIndex: 0,
            segmentProgress: 0,
          }
        : v,
    ),
  });
}

function overrideDispatchImpl(args: OverrideArgs, set: SetFn, get: GetFn): void {
  const { orderId, vehicleId, hubId } = args;
  const state = get();
  if (!isCoordOrAdmin(state)) return;
  const ord = state.orders.find((o) => o.id === orderId);
  const veh = state.vehicles.find((v) => v.id === vehicleId && v.status === 'idle');
  if (!ord || !veh) return state.showToast('Selected truck must be idle.');
  if ((state.inventory[hubId]?.[ord.needType] ?? 0) < ord.units) {
    return state.showToast(`${getLocationName(hubId)} does not have enough stock.`);
  }
  const route = planMultiStopRoute(veh.currentLocationId, [hubId, ord.locationId], state.segments);
  if (!route) return state.showToast('No safe road route for manual override.');

  const nextInventory: InventoryMap = JSON.parse(JSON.stringify(state.inventory)) as InventoryMap;
  const hubInv = nextInventory[hubId];
  if (hubInv) hubInv[ord.needType] -= ord.units;

  set({ inventory: nextInventory });
  set(commitOverrideState(args, ord, route));
  state.recordAudit('override_dispatch', 'orders', orderId, `Forced ${vehicleId} from ${hubId}`);
  state.pushEvent(
    'dispatcher',
    'manual_override',
    `Overrode #${ord.orderNumber} with ${vehicleId}.`,
    { orderId, vehicleId },
  );
}

function toggleRoadManualImpl(segmentId: string, set: SetFn, get: GetFn): void {
  const state = get();
  if (!isCoordOrAdmin(state)) return;
  const seg = state.segments.find((s) => s.id === segmentId);
  if (!seg) return;

  const nextStatus = seg.status === 'closed' ? 'open' : 'closed';
  set((s) => ({
    segments: s.segments.map((item) =>
      item.id === segmentId ? { ...item, status: nextStatus, manualOverride: true } : item,
    ),
  }));

  state.recordAudit(
    nextStatus === 'closed' ? 'manual_close_road' : 'manual_reopen_road',
    'road_segments',
    segmentId,
    `Set to ${nextStatus}`,
  );
  state.pushEvent(
    'route',
    'manual_road_override',
    `Set ${getLocationName(seg.fromId)}–${getLocationName(seg.toId)} to ${nextStatus.toUpperCase()}.`,
  );
  state.replanAffectedVehicles();
  state.dispatchPending();
}

export const createOrdersSlice: ReliefSliceCreator<OrdersSlice> = (set, get) => ({
  orders: [],
  nextOrderNum: 1,
  clarifyingQuestion: null,
  lastUsedFallback: false,
  isSubmitting: false,
  openWhyIds: {},
  toggleWhy: (orderId) =>
    set((s) => ({ openWhyIds: { ...s.openWhyIds, [orderId]: !s.openWhyIds[orderId] } })),
  submitRequest: (rawText, opts) => submitRequestImpl(rawText, opts, set, get),
  dispatchPending: () => dispatchPendingImpl(set, get),
  bumpOrder: (orderId) => bumpOrderImpl(orderId, set, get),
  approveAirdrop: (orderId) => approveAirdropImpl(orderId, set, get),
  approveApproximateLocation: (orderId) => approveLocationImpl(orderId, set, get),
  overrideDispatch: (orderId, vehicleId, hubId) =>
    overrideDispatchImpl({ orderId, vehicleId, hubId }, set, get),
  toggleRoadManual: (segmentId) => toggleRoadManualImpl(segmentId, set, get),
});
