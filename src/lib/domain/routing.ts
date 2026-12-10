import { TRUCK_SPEED_KMH } from './config';
import { SEED_LOCATIONS, edgeKey } from './network';
import { isSegmentBlocked } from './scoring';
import type { LocationId, RoadSegment, RouteResult } from './types';

function buildAdjacency(segments: readonly RoadSegment[]): Record<LocationId, LocationId[]> {
  const adj: Record<LocationId, LocationId[]> = {};
  for (const s of segments) {
    if (!adj[s.fromId]) adj[s.fromId] = [];
    if (!adj[s.toId]) adj[s.toId] = [];
    adj[s.fromId]?.push(s.toId);
    adj[s.toId]?.push(s.fromId);
  }
  return adj;
}

/** Finds an undirected road segment connecting two location IDs. */
export function findSegment(
  segments: readonly RoadSegment[],
  a: LocationId,
  b: LocationId,
): RoadSegment | undefined {
  const id = edgeKey(a, b);
  return segments.find((s) => s.id === id);
}

/** Sums total kilometres along a path and reports whether any segment uses an estimated distance. */
export function computePathKm(
  path: readonly LocationId[],
  segments: readonly RoadSegment[],
): { km: number; hasEstimatedDistance: boolean } {
  let km = 0;
  let hasEstimatedDistance = false;
  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i];
    const to = path[i + 1];
    if (!from || !to) continue;
    const seg = findSegment(segments, from, to);
    if (seg) {
      km += seg.km;
      if (seg.distanceSource === 'estimated') hasEstimatedDistance = true;
    }
  }
  return { km, hasEstimatedDistance };
}

/** Computes the lowest risk-weighted Dijkstra path between two locations, excluding closed segments. */
export function findShortestSafeRoute(
  from: LocationId,
  to: LocationId,
  segments: readonly RoadSegment[],
  ignoreBlocks = false,
): RouteResult | null {
  const adj = buildAdjacency(segments);
  const nodes = Object.keys(adj);
  if (!adj[from] || !adj[to]) return null;

  const dist: Record<string, number> = {};
  const prev: Record<string, LocationId> = {};
  const visited = new Set<LocationId>();

  for (const k of nodes) dist[k] = Infinity;
  dist[from] = 0;

  while (true) {
    let u: LocationId | null = null;
    let best = Infinity;
    for (const k of nodes) {
      const d = dist[k] ?? Infinity;
      if (!visited.has(k) && d < best) {
        best = d;
        u = k;
      }
    }
    if (u === null || u === to) break;
    visited.add(u);

    for (const v of adj[u] ?? []) {
      const seg = findSegment(segments, u, v);
      if (!seg) continue;
      if (!ignoreBlocks && isSegmentBlocked(seg)) continue;
      const weight = ignoreBlocks ? seg.km : seg.km * (1 + (seg.risk / 100) * 3);
      const nextDist = (dist[u] ?? Infinity) + weight;
      if (nextDist < (dist[v] ?? Infinity)) {
        dist[v] = nextDist;
        prev[v] = u;
      }
    }
  }

  if ((dist[to] ?? Infinity) === Infinity) return null;

  const path: LocationId[] = [to];
  let curr: LocationId = to;
  while (curr !== from) {
    const p = prev[curr];
    if (!p) break;
    path.unshift(p);
    curr = p;
  }

  const { km, hasEstimatedDistance } = computePathKm(path, segments);
  const avoidedSegments: string[] = [];

  if (!ignoreBlocks) {
    const raw = findShortestSafeRoute(from, to, segments, true);
    if (raw && raw.path.join(',') !== path.join(',')) {
      for (let i = 0; i < raw.path.length - 1; i++) {
        const a = raw.path[i];
        const b = raw.path[i + 1];
        if (!a || !b) continue;
        const seg = findSegment(segments, a, b);
        if (seg && (isSegmentBlocked(seg) || seg.status === 'risky')) {
          avoidedSegments.push(seg.id);
        }
      }
    }
  }

  return {
    path,
    cost: dist[to] ?? Infinity,
    km,
    etaHours: Number((km / TRUCK_SPEED_KMH).toFixed(2)),
    avoidedSegments,
    hasEstimatedDistance,
  };
}

/** Plans a multi-stop route (e.g., current node -> hub -> destination) using safe Dijkstra legs. */
export function planMultiStopRoute(
  start: LocationId,
  stops: readonly LocationId[],
  segments: readonly RoadSegment[],
): RouteResult | null {
  const fullPath: LocationId[] = [start];
  let current = start;
  let totalKm = 0;
  let totalCost = 0;
  let hasEstimatedDistance = false;
  const avoided = new Set<string>();

  for (const stop of stops) {
    const leg = findShortestSafeRoute(current, stop, segments, false);
    if (!leg) return null;
    fullPath.push(...leg.path.slice(1));
    totalKm += leg.km;
    totalCost += leg.cost;
    if (leg.hasEstimatedDistance) hasEstimatedDistance = true;
    for (const segId of leg.avoidedSegments) avoided.add(segId);
    current = stop;
  }

  return {
    path: fullPath,
    cost: totalCost,
    km: totalKm,
    etaHours: Number((totalKm / TRUCK_SPEED_KMH).toFixed(2)),
    avoidedSegments: Array.from(avoided),
    hasEstimatedDistance,
  };
}

/** Checks whether any remaining road segment in a vehicle's path from `pathIndex` onward is blocked. */
export function isPathBlocked(
  path: readonly LocationId[],
  pathIndex: number,
  segments: readonly RoadSegment[],
): boolean {
  for (let i = pathIndex; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    if (!a || !b) continue;
    const seg = findSegment(segments, a, b);
    if (seg && isSegmentBlocked(seg)) return true;
  }
  return false;
}

/** Formats a sequence of location IDs into human-readable names joined by arrows. */
export function formatPathNames(path: readonly LocationId[]): string {
  return path.map((id) => SEED_LOCATIONS[id]?.name ?? id).join(' → ');
}
