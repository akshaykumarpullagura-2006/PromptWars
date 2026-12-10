import { CYCLONE_DRILL_DELTAS, SEED_LOCATIONS, STARTING_STOCK } from '../lib/domain/network';
import { computeLocationRisk, computeSegmentRisk, deriveRoadStatus } from '../lib/domain/scoring';
import type {
  InventoryMap,
  LocationId,
  LocationNode,
  NeedType,
  RoadSegment,
} from '../lib/domain/types';
import type { RawWeather } from './types';

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getLocation(
  locations: Record<LocationId, LocationNode>,
  id: LocationId,
): LocationNode | undefined {
  return locations[id];
}

export function getLocationName(id: LocationId): string {
  return SEED_LOCATIONS[id]?.name ?? id;
}

export function cloneLocations(): Record<LocationId, LocationNode> {
  return JSON.parse(JSON.stringify(SEED_LOCATIONS)) as Record<LocationId, LocationNode>;
}

export function cloneInventory(): InventoryMap {
  const empty: Record<NeedType, number> = { water: 0, food: 0, medicine: 0, rescue: 0, shelter: 0 };
  const inv: InventoryMap = {};
  for (const id of Object.keys(SEED_LOCATIONS)) {
    const start = STARTING_STOCK[id];
    inv[id] = start ? { ...start } : { ...empty };
  }
  return inv;
}

function computeSingleLocationRisk(
  loc: LocationNode,
  rawWeather: Partial<Record<LocationId, RawWeather>>,
  drillOn: boolean,
): LocationNode {
  const base = rawWeather[loc.id] ?? { rain: 0, wind: 8, day: 1 };
  const delta = drillOn ? CYCLONE_DRILL_DELTAS[loc.id] : undefined;
  const rain = base.rain + (delta?.rain ?? 0);
  const day = base.day + (delta?.day ?? 0);
  const wind = Math.max(base.wind, delta?.wind ?? 0);
  return { ...loc, risk: computeLocationRisk(rain, day, wind) };
}

export function recomputeWeatherRisks(
  locations: Record<LocationId, LocationNode>,
  segments: RoadSegment[],
  rawWeather: Partial<Record<LocationId, RawWeather>>,
  drillOn: boolean,
): { locations: Record<LocationId, LocationNode>; segments: RoadSegment[] } {
  const nextLocs: Record<LocationId, LocationNode> = {};
  for (const loc of Object.values(SEED_LOCATIONS)) {
    const existing = locations[loc.id] ?? loc;
    nextLocs[loc.id] = computeSingleLocationRisk(existing, rawWeather, drillOn);
  }

  const nextSegs = segments.map((seg) => {
    const rA = nextLocs[seg.fromId]?.risk ?? 0;
    const rB = nextLocs[seg.toId]?.risk ?? 0;
    const risk = computeSegmentRisk(rA, rB);
    const status = deriveRoadStatus(risk, seg.manualOverride, seg.status);
    return { ...seg, risk, status };
  });

  return { locations: nextLocs, segments: nextSegs };
}
