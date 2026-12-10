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
import type { InventoryMap, NeedType, ReliefOrder } from '../../lib/domain/types';
import { isSupabaseConfigured, supabase } from '../../lib/supabaseClient';
import { getLocationName, makeId } from '../helpers';
import type { OrdersSlice, ReliefSliceCreator } from '../types';

async function invokeIntakeEdgeFunction(
  trimmed: string,
  opts: { lat?: number; lng?: number; phone?: string } | undefined,
  isSimulated: boolean,
): Promise<{
  parsed?: ParsedRequestResult;
  usedFallback?: boolean;
  needsClarification?: boolean;
  clarifyingQuestion?: string | null;
} | null> {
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

    const resp = data as {
      status: string;
      used_fallback: boolean;
      parsed?: ParsedRequestResult['primary'];
    };
    if (!resp.parsed) return null;

    const needs: NeedType[] = [resp.parsed.need_type];
    if (
      resp.parsed.secondary_need_type &&
      resp.parsed.secondary_need_type !== resp.parsed.need_type
    ) {
      needs.push(resp.parsed.secondary_need_type);
    }
    return {
      parsed: { primary: resp.parsed, needs, assumedPeople: false, assumedNeed: false },
      usedFallback: Boolean(resp.used_fallback),
      needsClarification: resp.status === 'needs_clarification',
      clarifyingQuestion: resp.parsed.clarifying_question,
    };
  } catch {
    return null;
  }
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

  submitRequest: async (rawText, opts) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      get().showToast('Type a request first, or tap an example.');
      return;
    }

    set({ isSubmitting: true, clarifyingQuestion: null });

    try {
      const edgeResult = await invokeIntakeEdgeFunction(trimmed, opts, get().drillOn);
      if (edgeResult?.needsClarification) {
        const q =
          edgeResult.clarifyingQuestion ?? 'Please clarify the location and needed supplies.';
        set({ lastUsedFallback: Boolean(edgeResult.usedFallback), clarifyingQuestion: q });
        get().showToast(q);
        return;
      }

      const parsed = edgeResult?.parsed ?? parseRequestFallback(trimmed);
      const usedFallback = edgeResult ? Boolean(edgeResult.usedFallback) : true;
      set({ lastUsedFallback: usedFallback });

      if (!parsed.primary.location_id || parsed.primary.confidence < MIN_CONFIDENCE_THRESHOLD) {
        const question =
          parsed.primary.clarifying_question ??
          'Which town or district needs help? (e.g. Khammam, Tirupati, Kurnool, Visakhapatnam)';
        set({ clarifyingQuestion: question });
        get().pushEvent('intake', 'needs_clarification', `Asked sender: ${question}`);
        get().showToast(question);
        return;
      }

      const locId = parsed.primary.location_id;
      const state = get();
      let orderNum = state.nextOrderNum;
      const created: ReliefOrder[] = parsed.needs.map((need) => {
        const units = Math.min(
          MAX_UNITS_PER_ORDER,
          Math.max(1, Math.ceil(parsed.primary.people_count / PEOPLE_PER_UNIT)),
        );
        const priorityScore = computePriorityBase(
          need,
          parsed.primary.people_count,
          parsed.primary.vulnerable_groups,
        );
        return {
          id: makeId('ord'),
          orderNumber: orderNum++,
          locationId: locId,
          needType: need,
          peopleCount: parsed.primary.people_count,
          units,
          vulnerableGroups: parsed.primary.vulnerable_groups,
          urgency: parsed.primary.urgency,
          priorityScore,
          priorityBoost: 0,
          language: parsed.primary.language,
          rawText: trimmed,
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
            `Intake (${usedFallback ? 'rule-based fallback' : 'Gemini'}): read ${parsed.primary.language} message as ${NEEDS_META[need].label.toLowerCase()} for ${parsed.primary.people_count} people in ${getLocationName(locId)}${parsed.assumedPeople ? ' (assumed 25)' : ''}.`,
            `Priority ${priorityScore}: need ${NEEDS_META[need].weight}${parsed.primary.vulnerable_groups.length ? `, vulnerable (${parsed.primary.vulnerable_groups.join(', ')}) +${Math.min(2, parsed.primary.vulnerable_groups.length) * 1.5}` : ''}.`,
          ],
        };
      });

      set((s) => ({ orders: [...s.orders, ...created], nextOrderNum: orderNum }));
      get().pushEvent(
        'intake',
        'order_created',
        `Read ${parsed.primary.language} message: ${created.map((o) => `#${o.orderNumber} ${NEEDS_META[o.needType].label.toLowerCase()}`).join(' & ')} for ${parsed.primary.people_count} people in ${getLocationName(locId)}.`,
      );
      get().dispatchPending();
    } finally {
      set({ isSubmitting: false });
    }
  },

  dispatchPending: () => {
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
          get().pushEvent(
            'route',
            'order_escalated',
            `No safe road reaches ${getLocationName(order.locationId)}. Order #${order.orderNumber} escalated for airdrop.`,
            { orderId: order.id },
          );
        }
        continue;
      }

      const v = nextVehicles.find((veh) => veh.id === candidate.vehicle.id);
      const hubInv = nextInventory[candidate.hubId];
      if (!v || !hubInv) continue;

      const beforeQty = hubInv[order.needType];
      hubInv[order.needType] = beforeQty - order.units;

      v.status = 'enroute';
      v.currentOrderId = order.id;
      v.stops = [candidate.hubId, order.locationId];
      v.nextStop = 0;
      v.path = candidate.route.path;
      v.pathIndex = 0;
      v.segmentProgress = 0;

      order.status = 'assigned';
      order.assignedVehicleId = v.id;
      order.assignedHubId = candidate.hubId;
      order.assignedAtHours = state.simHours;

      const avoidedCount = candidate.route.avoidedSegments.length;
      avoidedAdded += avoidedCount;
      const hubName = getLocationName(candidate.hubId);

      order.why.push(
        `Inventory: ${hubName} reserved ${order.units} units (${beforeQty - order.units} left).`,
      );
      order.why.push(
        `Route: ${formatPathNames(candidate.route.path)}, ${candidate.route.km} km${candidate.route.hasEstimatedDistance ? ' (estimated)' : ''} (~${candidate.route.etaHours.toFixed(1)} h). ${avoidedCount ? `Avoided ${avoidedCount} unsafe leg(s).` : 'No closed roads on path.'}`,
      );
      order.why.push(`Dispatcher: assigned ${v.id} for lowest risk-weighted cost.`);

      get().pushEvent(
        'inventory',
        'stock_reserved',
        `${hubName} reserved ${order.units} units of ${NEEDS_META[order.needType].label.toLowerCase()} for #${order.orderNumber}.`,
        { orderId: order.id },
      );
      get().pushEvent(
        'dispatcher',
        'order_dispatched',
        `${v.id} dispatched for #${order.orderNumber} via ${formatPathNames(candidate.route.path)} (${candidate.route.km} km).`,
        { orderId: order.id, vehicleId: v.id },
      );

      while (v.nextStop < v.stops.length && v.stops[v.nextStop] === v.path[v.pathIndex]) {
        v.nextStop++;
      }
    }

    set((s) => ({
      vehicles: nextVehicles,
      inventory: nextInventory,
      orders: nextOrders,
      avoidedLegs: s.avoidedLegs + avoidedAdded,
    }));
  },

  bumpOrder: (orderId) => {
    const role = get().role;
    if (role !== 'admin' && role !== 'coordinator') {
      get().showToast('Coordinator or Admin role required.');
      return;
    }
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
    get().pushEvent(
      'dispatcher',
      'coordinator_bump',
      'Coordinator moved order to front of queue.',
      { orderId },
    );
    get().dispatchPending();
  },

  approveAirdrop: (orderId) => {
    const role = get().role;
    if (role !== 'admin' && role !== 'coordinator') {
      get().showToast('Coordinator or Admin role required.');
      return;
    }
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
      `Coordinator approved airdrop for #${ord.orderNumber} to ${getLocationName(ord.locationId)}.`,
      { orderId },
    );
    get().dispatchPending();
  },

  approveApproximateLocation: (orderId) => {
    const role = get().role;
    if (role !== 'admin' && role !== 'coordinator') {
      get().showToast('Coordinator or Admin role required.');
      return;
    }
    const ord = get().orders.find((o) => o.id === orderId);
    if (!ord || !ord.needsLocationApproval) return;
    set((s) => ({
      orders: s.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              needsLocationApproval: false,
              why: [
                ...o.why,
                `Coordinator confirmed snapped location ${getLocationName(o.locationId)}.`,
              ],
            }
          : o,
      ),
    }));
    get().recordAudit(
      'approve_location',
      'orders',
      orderId,
      `Confirmed snapped location ${ord.locationId}`,
    );
    get().pushEvent(
      'intake',
      'location_approved',
      `Coordinator confirmed location for #${ord.orderNumber}.`,
      {
        orderId,
      },
    );
    get().dispatchPending();
  },

  overrideDispatch: (orderId, vehicleId, hubId) => {
    const role = get().role;
    if (role !== 'admin' && role !== 'coordinator') {
      get().showToast('Coordinator or Admin role required.');
      return;
    }
    const state = get();
    const ord = state.orders.find((o) => o.id === orderId);
    const veh = state.vehicles.find((v) => v.id === vehicleId && v.status === 'idle');
    if (!ord || !veh) {
      get().showToast('Selected truck must be idle.');
      return;
    }
    if ((state.inventory[hubId]?.[ord.needType] ?? 0) < ord.units) {
      get().showToast(`${getLocationName(hubId)} does not have enough stock.`);
      return;
    }
    const route = planMultiStopRoute(
      veh.currentLocationId,
      [hubId, ord.locationId],
      state.segments,
    );
    if (!route) {
      get().showToast('No safe road route for manual override.');
      return;
    }

    const nextInventory: InventoryMap = JSON.parse(JSON.stringify(state.inventory)) as InventoryMap;
    const hubInv = nextInventory[hubId];
    if (hubInv) hubInv[ord.needType] -= ord.units;

    set((s) => ({
      inventory: nextInventory,
      orders: s.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'assigned',
              assignedVehicleId: vehicleId,
              assignedHubId: hubId,
              assignedAtHours: s.simHours,
              why: [
                ...o.why,
                `Coordinator override: dispatched ${vehicleId} via ${getLocationName(hubId)}.`,
              ],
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
    }));

    get().recordAudit('override_dispatch', 'orders', orderId, `Forced ${vehicleId} from ${hubId}`);
    get().pushEvent(
      'dispatcher',
      'manual_override',
      `Coordinator overrode dispatch for #${ord.orderNumber}: assigned ${vehicleId} via ${getLocationName(hubId)}.`,
      { orderId, vehicleId },
    );
  },

  toggleRoadManual: (segmentId) => {
    const role = get().role;
    if (role !== 'admin' && role !== 'coordinator') {
      get().showToast('Coordinator or Admin role required to close/reopen roads.');
      return;
    }
    const seg = get().segments.find((s) => s.id === segmentId);
    if (!seg) return;

    const nextStatus = seg.status === 'closed' ? 'open' : 'closed';
    set((s) => ({
      segments: s.segments.map((item) =>
        item.id === segmentId ? { ...item, status: nextStatus, manualOverride: true } : item,
      ),
    }));

    get().recordAudit(
      nextStatus === 'closed' ? 'manual_close_road' : 'manual_reopen_road',
      'road_segments',
      segmentId,
      `Road ${segmentId} manually set to ${nextStatus}`,
    );
    get().pushEvent(
      'route',
      'manual_road_override',
      `Coordinator set ${getLocationName(seg.fromId)}–${getLocationName(seg.toId)} to ${nextStatus.toUpperCase()}.`,
    );
    get().replanAffectedVehicles();
    get().dispatchPending();
  },
});
