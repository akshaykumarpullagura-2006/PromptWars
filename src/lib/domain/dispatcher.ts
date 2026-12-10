import { HUB_IDS, SEED_LOCATIONS, TRUCK_SPEED_KMH } from './network';
import { planMultiStopRoute } from './routing';
import { computeDynamicOrderScore } from './scoring';
import type {
  InventoryMap,
  LocationId,
  ReliefOrder,
  RoadSegment,
  RouteResult,
  Vehicle,
} from './types';

export interface DispatchCandidate {
  vehicle: Vehicle;
  hubId: LocationId;
  route: RouteResult;
}

/** Selects the lowest-cost idle vehicle and hub with sufficient stock for an order. */
export function selectBestDispatch(
  order: ReliefOrder,
  vehicles: readonly Vehicle[],
  inventory: InventoryMap,
  segments: readonly RoadSegment[],
): { candidate: DispatchCandidate | null; reason: 'no_vehicle' | 'no_stock' | 'no_route' | 'ok' } {
  const idleVehicles = vehicles.filter((v) => v.status === 'idle');
  if (idleVehicles.length === 0) {
    return { candidate: null, reason: 'no_vehicle' };
  }

  const hubsWithStock = HUB_IDS.filter((h) => (inventory[h]?.[order.needType] ?? 0) >= order.units);
  if (hubsWithStock.length === 0) {
    return { candidate: null, reason: 'no_stock' };
  }

  let best: DispatchCandidate | null = null;
  for (const v of idleVehicles) {
    for (const hubId of hubsWithStock) {
      const route = planMultiStopRoute(v.currentLocationId, [hubId, order.locationId], segments);
      if (route && (!best || route.cost < best.route.cost)) {
        best = { vehicle: v, hubId, route };
      }
    }
  }

  if (!best) {
    return { candidate: null, reason: 'no_route' };
  }
  return { candidate: best, reason: 'ok' };
}

/** Sorts pending orders descending by dynamic priority score (base + boost + wait time). */
export function sortPendingOrders(
  orders: readonly ReliefOrder[],
  currentHours: number,
): ReliefOrder[] {
  return orders
    .filter((o) => o.status === 'pending')
    .slice()
    .sort(
      (a, b) =>
        computeDynamicOrderScore(b.priorityScore, b.priorityBoost, b.createdAtHours, currentHours) -
        computeDynamicOrderScore(a.priorityScore, a.priorityBoost, a.createdAtHours, currentHours),
    );
}

/** Computes remaining route distance in kilometres for an active vehicle. */
export function remainingRouteKm(vehicle: Vehicle, segments: readonly RoadSegment[]): number {
  if (vehicle.path.length < 2 || vehicle.pathIndex >= vehicle.path.length - 1) return 0;
  let km = 0;
  for (let i = vehicle.pathIndex; i < vehicle.path.length - 1; i++) {
    const a = vehicle.path[i];
    const b = vehicle.path[i + 1];
    const seg = segments.find(
      (s) => (s.fromId === a && s.toId === b) || (s.fromId === b && s.toId === a),
    );
    if (seg) {
      km += i === vehicle.pathIndex ? seg.km * (1 - vehicle.segmentProgress) : seg.km;
    }
  }
  return km;
}

/** Estimates remaining ETA in hours for an active vehicle. */
export function remainingEtaHours(vehicle: Vehicle, segments: readonly RoadSegment[]): number {
  return remainingRouteKm(vehicle, segments) / TRUCK_SPEED_KMH;
}

/** Safely resolves a location ID to its human-readable display name. */
export function getLocationDisplayName(id: LocationId): string {
  return SEED_LOCATIONS[id]?.name ?? id;
}
