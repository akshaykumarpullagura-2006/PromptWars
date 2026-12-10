import {
  BREAKDOWN_PRIORITY_BOOST,
  DEFAULT_SIM_START_HOUR,
  SIM_RATE_HOURS_PER_SEC,
  TRUCK_SPEED_KMH,
} from '../../lib/domain/config';
import {
  DEMO_EXTRA_REQUEST,
  HUB_IDS,
  SAMPLE_REQUESTS,
  SEED_LOCATIONS,
  createSeedSegments,
  createSeedVehicles,
  edgeKey,
} from '../../lib/domain/network';
import {
  findSegment,
  formatPathNames,
  isPathBlocked,
  planMultiStopRoute,
} from '../../lib/domain/routing';
import { isSegmentBlocked } from '../../lib/domain/scoring';
import type {
  InventoryMap,
  LocationId,
  ReliefOrder,
  RoadSegment,
  Vehicle,
} from '../../lib/domain/types';
import { cloneInventory, cloneLocations, getLocationName, recomputeWeatherRisks } from '../helpers';
import type { ReliefState, ReliefSliceCreator, SimulationSlice } from '../types';

let demoTimers: ReturnType<typeof setTimeout>[] = [];

function buildReplanCandidates(
  v: Vehicle,
  segments: readonly RoadSegment[],
): { start: LocationId; prefix: LocationId[]; progress: number; turned: boolean }[] {
  const cur = v.path[v.pathIndex] ?? v.currentLocationId;
  const nxt = v.path[v.pathIndex + 1];
  if (v.status === 'enroute' && v.segmentProgress > 0 && nxt) {
    const curSeg = findSegment(segments, cur, nxt);
    const forward =
      curSeg && !isSegmentBlocked(curSeg)
        ? [{ start: nxt, prefix: [cur], progress: v.segmentProgress, turned: false }]
        : [];
    return [...forward, { start: cur, prefix: [], progress: 0, turned: true }];
  }
  return [{ start: cur, prefix: [], progress: 0, turned: false }];
}

function tryReplanSingleVehicle(
  v: Vehicle,
  nextOrders: ReliefOrder[],
  state: ReliefState,
): { replanned: boolean; avoided: number } {
  const remainingStops = v.stops.slice(v.nextStop);
  if (remainingStops.length === 0) return { replanned: false, avoided: 0 };

  for (const cand of buildReplanCandidates(v, state.segments)) {
    const plan = planMultiStopRoute(cand.start, remainingStops, state.segments);
    if (!plan) continue;
    const resumed = v.status === 'holding';
    v.path = [...cand.prefix, ...plan.path];
    v.pathIndex = 0;
    v.segmentProgress = cand.progress;
    v.status = 'enroute';

    const ord = nextOrders.find((o) => o.id === v.currentOrderId);
    if (ord) {
      ord.status = 'assigned';
      ord.why.push(
        `Route: re-planned ${v.id}${cand.turned ? ' (turned back)' : ''} via ${formatPathNames(v.path)}.`,
      );
    }
    state.pushEvent(
      'route',
      'route_replanned',
      `${v.id} ${resumed ? 'resumes' : 're-planned'} via ${formatPathNames(v.path)}.`,
      {
        orderId: v.currentOrderId,
        vehicleId: v.id,
      },
    );
    return { replanned: true, avoided: plan.avoidedSegments.length };
  }

  const cur = v.path[v.pathIndex] ?? v.currentLocationId;
  v.status = 'holding';
  v.path = [cur];
  v.pathIndex = 0;
  v.segmentProgress = 0;
  v.currentLocationId = cur;

  const ord = nextOrders.find((o) => o.id === v.currentOrderId);
  if (ord) {
    ord.status = 'escalated';
    state.pushEvent('route', 'order_escalated', `${v.id} holding at ${getLocationName(cur)}.`, {
      orderId: ord.id,
      vehicleId: v.id,
    });
  }
  return { replanned: false, avoided: 0 };
}

interface SimStepCtx {
  nextOrders: ReliefOrder[];
  deliveredToasts: string[];
  state: ReliefState;
  dtHours: number;
}

function handleVehicleStops(v: Vehicle, arrivedNode: LocationId, ctx: SimStepCtx): void {
  while (v.nextStop < v.stops.length && v.stops[v.nextStop] === arrivedNode) {
    const stopIdx = v.nextStop++;
    const ord = ctx.nextOrders.find((o) => o.id === v.currentOrderId);
    if (!ord) continue;
    if (stopIdx === 0) {
      ctx.state.pushEvent(
        'inventory',
        'cargo_loaded',
        `${v.id} loaded ${ord.units} units at ${getLocationName(arrivedNode)}.`,
        { orderId: ord.id, vehicleId: v.id },
      );
    } else {
      ord.status = 'delivered';
      ord.deliveredAtHours = ctx.state.simHours + ctx.dtHours;
      ctx.deliveredToasts.push(`#${ord.orderNumber} delivered to ${getLocationName(arrivedNode)}`);
      ctx.state.pushEvent(
        'dispatcher',
        'order_delivered',
        `${v.id} delivered #${ord.orderNumber} to ${getLocationName(arrivedNode)}.`,
        { orderId: ord.id, vehicleId: v.id },
      );
    }
  }
}

function resetVehicleToIdle(v: Vehicle, node: LocationId): void {
  v.status = 'idle';
  v.currentOrderId = null;
  v.stops = [];
  v.nextStop = 0;
  v.path = [node];
  v.pathIndex = 0;
  v.segmentProgress = 0;
}

function interpolateSegmentPosition(v: Vehicle, aId: LocationId, bId: LocationId): void {
  const a = SEED_LOCATIONS[aId];
  const b = SEED_LOCATIONS[bId];
  if (a && b) {
    v.lat = a.lat + (b.lat - a.lat) * v.segmentProgress;
    v.lng = a.lng + (b.lng - a.lng) * v.segmentProgress;
  }
}

function arriveAtNode(v: Vehicle, fallbackId: LocationId, ctx: SimStepCtx): void {
  v.pathIndex++;
  v.segmentProgress = 0;
  const arrivedNode = v.path[v.pathIndex] ?? fallbackId;
  v.currentLocationId = arrivedNode;
  const loc = SEED_LOCATIONS[arrivedNode];
  if (loc) {
    v.lat = loc.lat;
    v.lng = loc.lng;
  }
  handleVehicleStops(v, arrivedNode, ctx);
  if (v.nextStop >= v.stops.length) resetVehicleToIdle(v, arrivedNode);
}

function stepAlongSegment(v: Vehicle, remaining: number, ctx: SimStepCtx): number {
  const aId = v.path[v.pathIndex];
  const bId = v.path[v.pathIndex + 1];
  if (!aId || !bId) {
    resetVehicleToIdle(v, v.path[v.pathIndex] ?? v.currentLocationId);
    return 0;
  }

  const segKm = findSegment(ctx.state.segments, aId, bId)?.km ?? 50;
  const leftKm = segKm * (1 - v.segmentProgress);
  if (remaining < leftKm) {
    v.segmentProgress += remaining / segKm;
    interpolateSegmentPosition(v, aId, bId);
    return 0;
  }

  arriveAtNode(v, bId, ctx);
  return remaining - leftKm;
}

function advanceSingleVehicle(v: Vehicle, moveKm: number, ctx: SimStepCtx): void {
  let remaining = moveKm;
  while (remaining > 0 && v.status === 'enroute') {
    remaining = stepAlongSegment(v, remaining, ctx);
  }
}

function tryFloodSegment(
  a: LocationId | undefined,
  b: LocationId | undefined,
  dest: LocationId,
  nextSegs: RoadSegment[],
): RoadSegment | undefined {
  if (!a || !b) return undefined;
  const seg = nextSegs.find((s) => s.id === edgeKey(a, b));
  if (!seg || seg.status === 'closed') return undefined;
  seg.status = 'closed';
  seg.manualOverride = true;
  seg.isSimulated = true;
  if (planMultiStopRoute(a, [dest], nextSegs)) return seg;
  seg.status = 'open';
  seg.manualOverride = false;
  return undefined;
}

function findFloodCandidate(
  vehicles: readonly Vehicle[],
  nextSegs: RoadSegment[],
): RoadSegment | undefined {
  for (const v of vehicles) {
    if (v.status !== 'enroute') continue;
    const dest = v.stops[v.stops.length - 1];
    if (!dest) continue;
    for (let i = v.pathIndex; i < v.path.length - 1; i++) {
      if (i === v.pathIndex && v.segmentProgress > 0) continue;
      const hit = tryFloodSegment(v.path[i], v.path[i + 1], dest, nextSegs);
      if (hit) return hit;
    }
  }
  return undefined;
}

function replanVehiclesImpl(
  set: (fn: (s: ReliefState) => Partial<ReliefState>) => void,
  get: () => ReliefState,
): void {
  const state = get();
  const nextVehicles = state.vehicles.map((v) => ({ ...v }));
  const nextOrders = state.orders.map((o) => ({ ...o, why: [...o.why] }));
  let reroutesAdded = 0;
  let avoidedAdded = 0;

  for (const v of nextVehicles) {
    const needsReplan =
      v.status === 'holding' ||
      (v.status === 'enroute' && isPathBlocked(v.path, v.pathIndex, state.segments));
    if (!needsReplan) continue;
    const res = tryReplanSingleVehicle(v, nextOrders, state);
    if (res.replanned) reroutesAdded++;
    avoidedAdded += res.avoided;
  }

  for (const ord of nextOrders) {
    const canRequeue =
      ord.status === 'escalated' &&
      !ord.assignedVehicleId &&
      HUB_IDS.some((h) => planMultiStopRoute(h, [ord.locationId], state.segments) !== null);
    if (canRequeue) {
      ord.status = 'pending';
      state.pushEvent(
        'route',
        'road_reopened_requeue',
        `Safe road to ${getLocationName(ord.locationId)} reopened.`,
        {
          orderId: ord.id,
        },
      );
    }
  }

  set((s) => ({
    vehicles: nextVehicles,
    orders: nextOrders,
    reroutes: s.reroutes + reroutesAdded,
    avoidedLegs: s.avoidedLegs + avoidedAdded,
  }));
}

function tickSimulationImpl(
  dtSeconds: number,
  set: (fn: (s: ReliefState) => Partial<ReliefState>) => void,
  get: () => ReliefState,
): void {
  const dtHours = dtSeconds * SIM_RATE_HOURS_PER_SEC;
  const moveKm = dtHours * TRUCK_SPEED_KMH;
  const state = get();
  const nextVehicles = state.vehicles.map((v) => ({ ...v }));
  const nextOrders = state.orders.map((o) => ({ ...o }));
  const deliveredToasts: string[] = [];
  let changed = false;
  const ctx: SimStepCtx = { nextOrders, deliveredToasts, state, dtHours };

  for (const v of nextVehicles) {
    if (v.status !== 'enroute') continue;
    changed = true;
    advanceSingleVehicle(v, moveKm, ctx);
  }

  set((s) => ({
    simHours: s.simHours + dtHours,
    vehicles: changed ? nextVehicles : s.vehicles,
    orders: changed ? nextOrders : s.orders,
  }));

  if (deliveredToasts.length > 0) {
    get().showToast(deliveredToasts[0] ?? 'Order delivered');
    get().dispatchPending();
  }
}

function chaosFloodRoadImpl(
  set: (partial: Partial<ReliefState>) => void,
  get: () => ReliefState,
): void {
  const state = get();
  const nextSegs = state.segments.map((s) => ({ ...s }));
  let target = findFloodCandidate(state.vehicles, nextSegs);

  if (!target) {
    target = nextSegs.find((s) => !isSegmentBlocked(s));
    if (!target) return state.showToast('Every road is already closed.');
    target.status = 'closed';
    target.manualOverride = true;
    target.isSimulated = true;
  }

  set({ segments: nextSegs });
  state.pushEvent(
    'weather',
    'simulated_flood',
    `[SIMULATED] Flash flood closed ${getLocationName(target.fromId)} to ${getLocationName(target.toId)}.`,
    { isSimulated: true },
  );
  state.replanAffectedVehicles();
  state.dispatchPending();
}

function chaosBreakTruckImpl(
  set: (partial: Partial<ReliefState>) => void,
  get: () => ReliefState,
): void {
  const state = get();
  const v = state.vehicles.find((x) => x.status === 'enroute');
  if (!v) return state.showToast('No truck is moving yet. Send a request first.');

  const loaded = v.nextStop >= 1;
  const nextInventory: InventoryMap = JSON.parse(JSON.stringify(state.inventory)) as InventoryMap;
  const nextOrders = state.orders.map((o) => ({ ...o, why: [...o.why] }));
  const nextVehicles = state.vehicles.map((veh) =>
    veh.id === v.id ? { ...veh, status: 'broken' as const, currentOrderId: null } : veh,
  );

  const ord = nextOrders.find((o) => o.id === v.currentOrderId);
  if (ord) {
    const hubInv = ord.assignedHubId ? nextInventory[ord.assignedHubId] : undefined;
    if (!loaded && hubInv) hubInv[ord.needType] += ord.units;
    ord.status = 'pending';
    ord.assignedVehicleId = null;
    ord.priorityBoost += BREAKDOWN_PRIORITY_BOOST;
    ord.why.push(
      `Dispatcher [SIMULATED]: ${v.id} broke down. Priority +${BREAKDOWN_PRIORITY_BOOST}.`,
    );
  }

  set({ vehicles: nextVehicles, orders: nextOrders, inventory: nextInventory });
  state.pushEvent('dispatcher', 'simulated_breakdown', `[SIMULATED] ${v.id} broke down.`, {
    orderId: ord?.id,
    vehicleId: v.id,
    isSimulated: true,
  });
  state.dispatchPending();
}

function chaosEmptyHubImpl(
  set: (partial: Partial<ReliefState>) => void,
  get: () => ReliefState,
): void {
  const state = get();
  const activeOrd = state.orders.find((o) => o.status === 'assigned' && o.assignedHubId);
  const hubId: LocationId = activeOrd?.assignedHubId ?? 'H';
  const nextInventory: InventoryMap = JSON.parse(JSON.stringify(state.inventory)) as InventoryMap;
  nextInventory[hubId] = { water: 0, food: 0, medicine: 0, rescue: 0, shelter: 0 };

  set({ inventory: nextInventory });
  state.pushEvent(
    'inventory',
    'simulated_hub_empty',
    `[SIMULATED] ${getLocationName(hubId)} warehouse empty.`,
    {
      isSimulated: true,
    },
  );
  state.dispatchPending();
}

function resetNetworkImpl(
  set: (partial: Partial<ReliefState>) => void,
  get: () => ReliefState,
): void {
  demoTimers.forEach(clearTimeout);
  demoTimers = [];
  const updated = recomputeWeatherRisks(
    cloneLocations(),
    createSeedSegments(),
    get().rawWeather,
    false,
  );
  set({
    locations: updated.locations,
    segments: updated.segments,
    inventory: cloneInventory(),
    vehicles: createSeedVehicles(),
    orders: [],
    nextOrderNum: 1,
    simHours: DEFAULT_SIM_START_HOUR,
    drillOn: false,
    reroutes: 0,
    avoidedLegs: 0,
    demoRunning: false,
    clarifyingQuestion: null,
    openWhyIds: {},
    events: [
      {
        id: 'ev-reset',
        agentName: 'system',
        orderId: null,
        vehicleId: null,
        eventType: 'reset',
        reasoning: 'Network reset.',
        createdAtHours: DEFAULT_SIM_START_HOUR,
      },
    ],
  });
}

function runDemoImpl(set: (partial: Partial<ReliefState>) => void, get: () => ReliefState): void {
  if (get().demoRunning) return;
  if (get().orders.length > 0) return get().showToast('Press Reset first, then run the 40s demo.');
  set({ demoRunning: true });
  const steps: [number, () => void][] = [
    [400, () => get().setDrill(true)],
    [2000, () => void get().submitRequest(SAMPLE_REQUESTS[0].text)],
    [3400, () => void get().submitRequest(SAMPLE_REQUESTS[1].text)],
    [4800, () => void get().submitRequest(SAMPLE_REQUESTS[2].text)],
    [6200, () => void get().submitRequest(SAMPLE_REQUESTS[3].text)],
    [11500, () => get().chaosFloodRoad()],
    [16500, () => get().chaosBreakTruck()],
    [20500, () => get().chaosEmptyHub()],
    [22000, () => void get().submitRequest(DEMO_EXTRA_REQUEST)],
    [
      38000,
      () => {
        set({ demoRunning: false });
        get().showToast('Demo finished.');
      },
    ],
  ];
  demoTimers = steps.map(([ms, fn]) => setTimeout(fn, ms));
}

export const createSimulationSlice: ReliefSliceCreator<SimulationSlice> = (set, get) => ({
  simHours: DEFAULT_SIM_START_HOUR,
  reroutes: 0,
  avoidedLegs: 0,
  demoRunning: false,
  replanAffectedVehicles: () => replanVehiclesImpl(set, get),
  tickSimulation: (dtSeconds) => tickSimulationImpl(dtSeconds, set, get),
  chaosFloodRoad: () => chaosFloodRoadImpl(set, get),
  chaosBreakTruck: () => chaosBreakTruckImpl(set, get),
  chaosEmptyHub: () => chaosEmptyHubImpl(set, get),
  restockAll: () => {
    set({ inventory: cloneInventory() });
    get().pushEvent('inventory', 'restock', 'All warehouses restocked to starting levels.');
    get().dispatchPending();
  },
  resetNetwork: () => resetNetworkImpl(set, get),
  runDemo: () => runDemoImpl(set, get),
});
