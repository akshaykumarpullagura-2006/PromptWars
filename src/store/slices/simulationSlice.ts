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
import type { InventoryMap, LocationId, RoadSegment } from '../../lib/domain/types';
import { cloneInventory, cloneLocations, getLocationName, recomputeWeatherRisks } from '../helpers';
import type { ReliefSliceCreator, SimulationSlice } from '../types';

let demoTimers: ReturnType<typeof setTimeout>[] = [];

export const createSimulationSlice: ReliefSliceCreator<SimulationSlice> = (set, get) => ({
  simHours: DEFAULT_SIM_START_HOUR,
  reroutes: 0,
  avoidedLegs: 0,
  demoRunning: false,

  replanAffectedVehicles: () => {
    const state = get();
    const nextVehicles = state.vehicles.map((v) => ({ ...v }));
    const nextOrders = state.orders.map((o) => ({ ...o, why: [...o.why] }));
    let reroutesAdded = 0;
    let avoidedAdded = 0;

    for (const v of nextVehicles) {
      if (v.status !== 'enroute' && v.status !== 'holding') continue;
      const blocked = v.status === 'holding' || isPathBlocked(v.path, v.pathIndex, state.segments);
      if (!blocked) continue;

      const remainingStops = v.stops.slice(v.nextStop);
      if (remainingStops.length === 0) continue;

      const cur = v.path[v.pathIndex] ?? v.currentLocationId;
      const nxt = v.path[v.pathIndex + 1];
      const candidates: {
        start: LocationId;
        prefix: LocationId[];
        progress: number;
        turned: boolean;
      }[] = [];

      if (v.status === 'enroute' && v.segmentProgress > 0 && nxt) {
        const curSeg = findSegment(state.segments, cur, nxt);
        if (curSeg && !isSegmentBlocked(curSeg)) {
          candidates.push({
            start: nxt,
            prefix: [cur],
            progress: v.segmentProgress,
            turned: false,
          });
        }
        candidates.push({ start: cur, prefix: [], progress: 0, turned: true });
      } else {
        candidates.push({ start: cur, prefix: [], progress: 0, turned: false });
      }

      let replanned = false;
      for (const cand of candidates) {
        const plan = planMultiStopRoute(cand.start, remainingStops, state.segments);
        if (!plan) continue;
        const resumed = v.status === 'holding';
        v.path = [...cand.prefix, ...plan.path];
        v.pathIndex = 0;
        v.segmentProgress = cand.progress;
        v.status = 'enroute';
        reroutesAdded++;
        avoidedAdded += plan.avoidedSegments.length;

        const ord = nextOrders.find((o) => o.id === v.currentOrderId);
        if (ord) {
          ord.status = 'assigned';
          ord.why.push(
            `Route: re-planned ${v.id} mid-trip${cand.turned ? ' (turned back)' : ''}. New path ${formatPathNames(v.path)}.`,
          );
        }
        get().pushEvent(
          'route',
          'route_replanned',
          `${v.id} ${resumed ? 'resumes' : 're-planned'}${cand.turned ? ', turning back,' : ''} via ${formatPathNames(v.path)}.`,
          { orderId: v.currentOrderId, vehicleId: v.id },
        );
        replanned = true;
        break;
      }

      if (!replanned) {
        v.status = 'holding';
        v.path = [cur];
        v.pathIndex = 0;
        v.segmentProgress = 0;
        v.currentLocationId = cur;
        const ord = nextOrders.find((o) => o.id === v.currentOrderId);
        if (ord) {
          ord.status = 'escalated';
          get().pushEvent(
            'route',
            'order_escalated',
            `${v.id} holding at ${getLocationName(cur)}. No safe road reaches ${getLocationName(ord.locationId)}.`,
            { orderId: ord.id, vehicleId: v.id },
          );
        }
      }
    }

    for (const ord of nextOrders) {
      if (ord.status === 'escalated' && !ord.assignedVehicleId) {
        const reachable = HUB_IDS.some(
          (h) => planMultiStopRoute(h, [ord.locationId], state.segments) !== null,
        );
        if (reachable) {
          ord.status = 'pending';
          get().pushEvent(
            'route',
            'road_reopened_requeue',
            `Safe road to ${getLocationName(ord.locationId)} reopened. Order #${ord.orderNumber} re-queued.`,
            { orderId: ord.id },
          );
        }
      }
    }

    set((s) => ({
      vehicles: nextVehicles,
      orders: nextOrders,
      reroutes: s.reroutes + reroutesAdded,
      avoidedLegs: s.avoidedLegs + avoidedAdded,
    }));
  },

  tickSimulation: (dtSeconds) => {
    const dtHours = dtSeconds * SIM_RATE_HOURS_PER_SEC;
    const moveKm = dtHours * TRUCK_SPEED_KMH;
    const state = get();
    let changed = false;
    const nextVehicles = state.vehicles.map((v) => ({ ...v }));
    const nextOrders = state.orders.map((o) => ({ ...o }));
    const deliveredToasts: string[] = [];

    for (const v of nextVehicles) {
      if (v.status !== 'enroute') continue;
      changed = true;
      let remaining = moveKm;

      while (remaining > 0 && v.status === 'enroute') {
        if (v.pathIndex >= v.path.length - 1) {
          const node = v.path[v.pathIndex] ?? v.currentLocationId;
          v.currentLocationId = node;
          v.status = 'idle';
          v.currentOrderId = null;
          v.stops = [];
          v.nextStop = 0;
          v.path = [node];
          v.pathIndex = 0;
          v.segmentProgress = 0;
          break;
        }

        const aId = v.path[v.pathIndex];
        const bId = v.path[v.pathIndex + 1];
        if (!aId || !bId) break;
        const seg = findSegment(state.segments, aId, bId);
        const segKm = seg?.km ?? 50;
        const leftKm = segKm * (1 - v.segmentProgress);

        if (remaining >= leftKm) {
          remaining -= leftKm;
          v.pathIndex++;
          v.segmentProgress = 0;
          const arrivedNode = v.path[v.pathIndex] ?? bId;
          v.currentLocationId = arrivedNode;
          v.lat = SEED_LOCATIONS[arrivedNode]?.lat ?? v.lat;
          v.lng = SEED_LOCATIONS[arrivedNode]?.lng ?? v.lng;

          while (v.nextStop < v.stops.length && v.stops[v.nextStop] === arrivedNode) {
            const stopIdx = v.nextStop++;
            const ord = nextOrders.find((o) => o.id === v.currentOrderId);
            if (!ord) continue;
            if (stopIdx === 0) {
              get().pushEvent(
                'inventory',
                'cargo_loaded',
                `${v.id} loaded ${ord.units} units at ${getLocationName(arrivedNode)}.`,
                { orderId: ord.id, vehicleId: v.id },
              );
            } else {
              ord.status = 'delivered';
              ord.deliveredAtHours = state.simHours + dtHours;
              deliveredToasts.push(
                `#${ord.orderNumber} delivered to ${getLocationName(arrivedNode)}`,
              );
              get().pushEvent(
                'dispatcher',
                'order_delivered',
                `${v.id} delivered #${ord.orderNumber} to ${getLocationName(arrivedNode)} for ${ord.peopleCount} people.`,
                { orderId: ord.id, vehicleId: v.id },
              );
            }
          }

          if (v.nextStop >= v.stops.length) {
            v.status = 'idle';
            v.currentOrderId = null;
            v.stops = [];
            v.nextStop = 0;
            v.path = [arrivedNode];
            v.pathIndex = 0;
            v.segmentProgress = 0;
          }
        } else {
          v.segmentProgress += remaining / segKm;
          remaining = 0;
          const a = SEED_LOCATIONS[aId];
          const b = SEED_LOCATIONS[bId];
          if (a && b) {
            v.lat = a.lat + (b.lat - a.lat) * v.segmentProgress;
            v.lng = a.lng + (b.lng - a.lng) * v.segmentProgress;
          }
        }
      }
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
  },

  chaosFloodRoad: () => {
    const state = get();
    const nextSegs = state.segments.map((s) => ({ ...s }));
    let target: RoadSegment | undefined;

    for (const v of state.vehicles) {
      if (v.status !== 'enroute') continue;
      const dest = v.stops[v.stops.length - 1];
      if (!dest) continue;
      for (let i = v.pathIndex; i < v.path.length - 1; i++) {
        if (i === v.pathIndex && v.segmentProgress > 0) continue;
        const a = v.path[i];
        const b = v.path[i + 1];
        if (!a || !b) continue;
        const seg = nextSegs.find((s) => s.id === edgeKey(a, b));
        if (!seg || seg.status === 'closed') continue;
        seg.status = 'closed';
        seg.manualOverride = true;
        seg.isSimulated = true;
        if (planMultiStopRoute(a, [dest], nextSegs)) {
          target = seg;
          break;
        }
        seg.status = 'open';
        seg.manualOverride = false;
      }
      if (target) break;
    }

    if (!target) {
      target = nextSegs.find((s) => !isSegmentBlocked(s));
      if (!target) {
        get().showToast('Every road is already closed.');
        return;
      }
      target.status = 'closed';
      target.manualOverride = true;
      target.isSimulated = true;
    }

    set({ segments: nextSegs });
    get().pushEvent(
      'weather',
      'simulated_flood',
      `[SIMULATED] Flash flood closed ${getLocationName(target.fromId)} to ${getLocationName(target.toId)}.`,
      { isSimulated: true },
    );
    get().replanAffectedVehicles();
    get().dispatchPending();
  },

  chaosBreakTruck: () => {
    const state = get();
    const v = state.vehicles.find((x) => x.status === 'enroute');
    if (!v) {
      get().showToast('No truck is moving yet. Send a request first.');
      return;
    }

    const loaded = v.nextStop >= 1;
    const nextInventory: InventoryMap = JSON.parse(JSON.stringify(state.inventory)) as InventoryMap;
    const nextOrders = state.orders.map((o) => ({ ...o, why: [...o.why] }));
    const nextVehicles = state.vehicles.map((veh) =>
      veh.id === v.id ? { ...veh, status: 'broken' as const, currentOrderId: null } : veh,
    );

    const ord = nextOrders.find((o) => o.id === v.currentOrderId);
    if (ord) {
      if (!loaded && ord.assignedHubId) {
        const hubInv = nextInventory[ord.assignedHubId];
        if (hubInv) hubInv[ord.needType] += ord.units;
      }
      ord.status = 'pending';
      ord.assignedVehicleId = null;
      ord.priorityBoost += BREAKDOWN_PRIORITY_BOOST;
      ord.why.push(
        `Dispatcher [SIMULATED]: ${v.id} broke down (${loaded ? 'load written off' : 'stock released'}). Priority +${BREAKDOWN_PRIORITY_BOOST}.`,
      );
    }

    set({ vehicles: nextVehicles, orders: nextOrders, inventory: nextInventory });
    get().pushEvent(
      'dispatcher',
      'simulated_breakdown',
      `[SIMULATED] ${v.id} broke down. Re-dispatching ${ord ? `#${ord.orderNumber}` : 'order'}.`,
      { orderId: ord?.id, vehicleId: v.id, isSimulated: true },
    );
    get().dispatchPending();
  },

  chaosEmptyHub: () => {
    const state = get();
    const activeOrd = state.orders.find((o) => o.status === 'assigned' && o.assignedHubId);
    const hubId: LocationId = activeOrd?.assignedHubId ?? 'H';
    const nextInventory: InventoryMap = JSON.parse(JSON.stringify(state.inventory)) as InventoryMap;
    nextInventory[hubId] = { water: 0, food: 0, medicine: 0, rescue: 0, shelter: 0 };

    set({ inventory: nextInventory });
    get().pushEvent(
      'inventory',
      'simulated_hub_empty',
      `[SIMULATED] ${getLocationName(hubId)} warehouse is out of stock. Routing from other hubs.`,
      { isSimulated: true },
    );
    get().dispatchPending();
  },

  restockAll: () => {
    set({ inventory: cloneInventory() });
    get().pushEvent('inventory', 'restock', 'All warehouses restocked to starting levels.');
    get().dispatchPending();
  },

  resetNetwork: () => {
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
          reasoning: 'Network reset. Fleet idle at regional hubs.',
          createdAtHours: DEFAULT_SIM_START_HOUR,
        },
      ],
    });
  },

  runDemo: () => {
    const state = get();
    if (state.demoRunning) return;
    if (state.orders.length > 0) {
      get().showToast('Press Reset first, then run the 40s demo from a clean start.');
      return;
    }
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
          get().showToast('Demo finished. Try the controls yourself.');
        },
      ],
    ];
    demoTimers = steps.map(([ms, fn]) => setTimeout(fn, ms));
  },
});
