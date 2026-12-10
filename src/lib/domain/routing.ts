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

function pickNextNode(
  nodes: readonly LocationId[],
  dist: Record<string, number>,
  visited: Set<LocationId>,
): LocationId | null {
  let u: LocationId | null = null;
  let best = Infinity;
  for (const k of nodes) {
    const d = dist[k] ?? Infinity;
    if (!visited.has(k) && d < best) {
      best = d;
      u = k;
    }
  }
  return u;
}

function reconstructPath(
  from: LocationId,
  to: LocationId,
  prev: Record<string, LocationId>,
): LocationId[] {
  const path: LocationId[] = [to];
  let curr: LocationId = to;
  while (curr !== from) {
    const p = prev[curr];
    if (!p) break;
    path.unshift(p);
    curr = p;
  }
  return path;
}

function findAvoidedSegments(
  from: LocationId,
  to: LocationId,
  chosenPath: readonly LocationId[],
  segments: readonly RoadSegment[],
): string[] {
  const raw = findShortestSafeRoute(from, to, segments, true);
  if (!raw || raw.path.join(',') === chosenPath.join(',')) return [];

  const avoided: string[] = [];
  for (let i = 0; i < raw.path.length - 1; i++) {
    const a = raw.path[i];
    const b = raw.path[i + 1];
    if (!a || !b) continue;
    const seg = findSegment(segments, a, b);
    if (seg && (isSegmentBlocked(seg) || seg.status === 'risky')) {
      avoided.push(seg.id);
    }
  }
  return avoided;
}

interface DijkstraCtx {
  adj: Record<string, LocationId[]>;
  segments: readonly RoadSegment[];
  ignoreBlocks: boolean;
  dist: Record<string, number>;
  prev: Record<string, LocationId>;
}

function relaxNeighbors(u: LocationId, ctx: DijkstraCtx): void {
  const baseDist = ctx.dist[u] ?? Infinity;
  for (const v of ctx.adj[u] ?? []) {
    const seg = findSegment(ctx.segments, u, v);
    if (!seg || (!ctx.ignoreBlocks && isSegmentBlocked(seg))) continue;
    const weight = ctx.ignoreBlocks ? seg.km : seg.km * (1 + (seg.risk / 100) * 3);
    const nextDist = baseDist + weight;
    if (nextDist < (ctx.dist[v] ?? Infinity)) {
      ctx.dist[v] = nextDist;
      ctx.prev[v] = u;
    }
  }
}

function runDijkstraLoop(to: LocationId, nodes: string[], ctx: DijkstraCtx): void {
  const visited = new Set<LocationId>();
  while (true) {
    const u = pickNextNode(nodes, ctx.dist, visited);
    if (u === null || u === to) break;
    visited.add(u);
    relaxNeighbors(u, ctx);
  }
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

  const dist: Record<string, number> = Object.fromEntries(nodes.map((k) => [k, Infinity]));
  const prev: Record<string, LocationId> = {};
  dist[from] = 0;

  runDijkstraLoop(to, nodes, { adj, segments, ignoreBlocks, dist, prev });
  const finalCost = dist[to];
  if (finalCost === undefined || finalCost === Infinity) return null;

  const path = reconstructPath(from, to, prev);
  const { km, hasEstimatedDistance } = computePathKm(path, segments);
  return {
    path,
    cost: finalCost,
    km,
    etaHours: Number((km / TRUCK_SPEED_KMH).toFixed(2)),
    avoidedSegments: ignoreBlocks ? [] : findAvoidedSegments(from, to, path, segments),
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
