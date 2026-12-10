import { EDGE_PAIRS, SEED_LOCATIONS, TRUCK_SPEED_KMH, edgeKey } from './network';
import { isSegmentBlocked } from './scoring';
import type { LocationId, RoadSegment, RouteResult } from './types';

function buildAdjacency(): Record<LocationId, LocationId[]> {
  const adj: Record<LocationId, LocationId[]> = {
    H: [],
    W: [],
    V: [],
    S: [],
    K: [],
    B: [],
    E: [],
    R: [],
  };
  for (const [a, b] of EDGE_PAIRS) {
    adj[a].push(b);
    adj[b].push(a);
  }
  return adj;
}

const ADJACENCY = buildAdjacency();

export function findSegment(
  segments: readonly RoadSegment[],
  a: LocationId,
  b: LocationId,
): RoadSegment | undefined {
  const id = edgeKey(a, b);
  return segments.find((s) => s.id === id);
}

export function computePathKm(
  path: readonly LocationId[],
  segments: readonly RoadSegment[],
): number {
  let km = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i];
    const to = path[i + 1];
    if (!from || !to) continue;
    const seg = findSegment(segments, from, to);
    if (seg) km += seg.km;
  }
  return km;
}

export function findShortestSafeRoute(
  from: LocationId,
  to: LocationId,
  segments: readonly RoadSegment[],
  ignoreBlocks = false,
): RouteResult | null {
  const dist: Record<LocationId, number> = {
    H: Infinity,
    W: Infinity,
    V: Infinity,
    S: Infinity,
    K: Infinity,
    B: Infinity,
    E: Infinity,
    R: Infinity,
  };
  const prev: Partial<Record<LocationId, LocationId>> = {};
  const visited = new Set<LocationId>();
  dist[from] = 0;

  while (true) {
    let u: LocationId | null = null;
    let best = Infinity;
    for (const k of Object.keys(dist) as LocationId[]) {
      if (!visited.has(k) && dist[k] < best) {
        best = dist[k];
        u = k;
      }
    }
    if (u === null || u === to) break;
    visited.add(u);

    for (const v of ADJACENCY[u]) {
      const seg = findSegment(segments, u, v);
      if (!seg) continue;
      if (!ignoreBlocks && isSegmentBlocked(seg)) continue;
      const weight = ignoreBlocks ? seg.km : seg.km * (1 + (seg.risk / 100) * 3);
      if (dist[u] + weight < dist[v]) {
        dist[v] = dist[u] + weight;
        prev[v] = u;
      }
    }
  }

  if (dist[to] === Infinity) return null;

  const path: LocationId[] = [to];
  let curr: LocationId = to;
  while (curr !== from) {
    const p = prev[curr];
    if (!p) break;
    path.unshift(p);
    curr = p;
  }

  const km = computePathKm(path, segments);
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
    cost: dist[to],
    km,
    etaHours: Number((km / TRUCK_SPEED_KMH).toFixed(2)),
    avoidedSegments,
  };
}

export function planMultiStopRoute(
  start: LocationId,
  stops: readonly LocationId[],
  segments: readonly RoadSegment[],
): RouteResult | null {
  const fullPath: LocationId[] = [start];
  let current = start;
  let totalKm = 0;
  let totalCost = 0;
  const avoided = new Set<string>();

  for (const stop of stops) {
    const leg = findShortestSafeRoute(current, stop, segments, false);
    if (!leg) return null;
    fullPath.push(...leg.path.slice(1));
    totalKm += leg.km;
    totalCost += leg.cost;
    for (const segId of leg.avoidedSegments) avoided.add(segId);
    current = stop;
  }

  return {
    path: fullPath,
    cost: totalCost,
    km: totalKm,
    etaHours: Number((totalKm / TRUCK_SPEED_KMH).toFixed(2)),
    avoidedSegments: Array.from(avoided),
  };
}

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

export function formatPathNames(path: readonly LocationId[]): string {
  return path.map((id) => SEED_LOCATIONS[id].name).join(' → ');
}

