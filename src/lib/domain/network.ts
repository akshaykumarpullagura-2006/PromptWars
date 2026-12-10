import { TRUCK_SPEED_KMH } from './config';
import locationsData from './locations.generated.json';
import roadsData from './roads.generated.json';
import type { HubStock, LocationId, LocationNode, RoadSegment, Vehicle } from './types';

export { TRUCK_SPEED_KMH };

interface RawLocationJson {
  id: string;
  name: string;
  name_te: string;
  name_hi: string;
  district: string;
  state: string;
  lat: number;
  lng: number;
  isHub: boolean;
  aliases: string[];
}

interface RawRoadJson {
  id: string;
  fromId: string;
  toId: string;
  km: number;
  distanceSource: string;
}

export const SEED_LOCATIONS: Record<LocationId, LocationNode> = Object.fromEntries(
  (locationsData.locations as RawLocationJson[]).map((l) => [
    l.id,
    {
      ...l,
      risk: 0,
      weatherStale: false,
    },
  ]),
);

export const HUB_IDS: readonly LocationId[] = Object.values(SEED_LOCATIONS)
  .filter((l) => l.isHub)
  .map((l) => l.id);

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Returns a canonical undirected edge ID (`A-B` with `A < B`). */
export function edgeKey(a: LocationId, b: LocationId): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

/** Creates the seeded road segments array from cached `roads.generated.json`. */
export function createSeedSegments(): RoadSegment[] {
  return (roadsData.segments as RawRoadJson[]).map((s) => ({
    id: s.id,
    fromId: s.fromId,
    toId: s.toId,
    km: s.km,
    status: 'open',
    manualOverride: false,
    risk: 0,
    distanceSource: s.distanceSource === 'openrouteservice' ? 'openrouteservice' : 'estimated',
  }));
}

export const STARTING_STOCK: Record<string, HubStock> = {
  H: { water: 300, food: 300, medicine: 150, rescue: 30, shelter: 40 },
  W: { water: 160, food: 160, medicine: 60, rescue: 10, shelter: 20 },
  V: { water: 220, food: 220, medicine: 100, rescue: 20, shelter: 30 },
  TG_KRM: { water: 180, food: 180, medicine: 80, rescue: 15, shelter: 25 },
  TG_NZB: { water: 180, food: 180, medicine: 80, rescue: 15, shelter: 25 },
  AP_GNT: { water: 200, food: 200, medicine: 90, rescue: 18, shelter: 25 },
  AP_KNL: { water: 200, food: 200, medicine: 90, rescue: 18, shelter: 25 },
  AP_TPT: { water: 200, food: 200, medicine: 90, rescue: 18, shelter: 25 },
  AP_VSP: { water: 240, food: 240, medicine: 110, rescue: 25, shelter: 30 },
  KA_BLR: { water: 280, food: 280, medicine: 140, rescue: 28, shelter: 35 },
  KA_KLB: { water: 190, food: 190, medicine: 85, rescue: 16, shelter: 25 },
  KA_DWD: { water: 200, food: 200, medicine: 90, rescue: 18, shelter: 25 },
  KA_MNG: { water: 220, food: 220, medicine: 100, rescue: 22, shelter: 30 },
  TN_CHN: { water: 260, food: 260, medicine: 130, rescue: 25, shelter: 35 },
  KL_KOC: { water: 220, food: 220, medicine: 100, rescue: 25, shelter: 30 },
  MH_MUM: { water: 300, food: 300, medicine: 150, rescue: 30, shelter: 40 },
  MH_NGP: { water: 220, food: 220, medicine: 100, rescue: 20, shelter: 30 },
  GJ_AMD: { water: 240, food: 240, medicine: 110, rescue: 22, shelter: 30 },
  MP_BPL: { water: 220, food: 220, medicine: 100, rescue: 20, shelter: 30 },
  CG_RPR: { water: 200, food: 200, medicine: 90, rescue: 18, shelter: 25 },
  OD_BBS: { water: 240, food: 240, medicine: 110, rescue: 28, shelter: 35 },
  WB_KOL: { water: 280, food: 280, medicine: 140, rescue: 30, shelter: 40 },
  BR_PAT: { water: 240, food: 240, medicine: 110, rescue: 28, shelter: 35 },
  RJ_JPR: { water: 240, food: 240, medicine: 110, rescue: 20, shelter: 30 },
  UP_LKO: { water: 260, food: 260, medicine: 130, rescue: 25, shelter: 35 },
  DL_DEL: { water: 320, food: 320, medicine: 160, rescue: 35, shelter: 45 },
  AS_GHY: { water: 240, food: 240, medicine: 110, rescue: 28, shelter: 35 },
};

export const REORDER_LEVELS: HubStock = {
  water: 35,
  food: 35,
  medicine: 15,
  rescue: 5,
  shelter: 8,
};

/** Creates the seeded fleet of vehicles stationed across regional logistics hubs. */
export function createSeedVehicles(): Vehicle[] {
  const homes: readonly [string, LocationId][] = [
    ['V1', 'H'],
    ['V2', 'H'],
    ['V6', 'H'],
    ['V3', 'W'],
    ['V7', 'W'],
    ['V4', 'V'],
    ['V5', 'V'],
    ['V8', 'V'],
    ['V9', 'TG_KRM'],
    ['V10', 'TG_KRM'],
    ['V11', 'TG_NZB'],
    ['V12', 'TG_NZB'],
    ['V13', 'AP_GNT'],
    ['V14', 'AP_GNT'],
    ['V15', 'AP_KNL'],
    ['V16', 'AP_KNL'],
    ['V17', 'AP_TPT'],
    ['V18', 'AP_TPT'],
    ['V19', 'AP_VSP'],
    ['V20', 'AP_VSP'],
    ['V21', 'KA_BLR'],
    ['V22', 'KA_BLR'],
    ['V23', 'KA_KLB'],
    ['V24', 'KA_KLB'],
    ['V25', 'KA_DWD'],
    ['V26', 'KA_DWD'],
    ['V27', 'KA_MNG'],
    ['V28', 'KA_MNG'],
    ['V29', 'TN_CHN'],
    ['V30', 'TN_CHN'],
    ['V31', 'KL_KOC'],
    ['V32', 'KL_KOC'],
    ['V33', 'MH_MUM'],
    ['V34', 'MH_MUM'],
    ['V35', 'MH_NGP'],
    ['V36', 'MH_NGP'],
    ['V37', 'GJ_AMD'],
    ['V38', 'GJ_AMD'],
    ['V39', 'MP_BPL'],
    ['V40', 'MP_BPL'],
    ['V41', 'CG_RPR'],
    ['V42', 'CG_RPR'],
    ['V43', 'OD_BBS'],
    ['V44', 'OD_BBS'],
    ['V45', 'WB_KOL'],
    ['V46', 'WB_KOL'],
    ['V47', 'BR_PAT'],
    ['V48', 'BR_PAT'],
    ['V49', 'RJ_JPR'],
    ['V50', 'RJ_JPR'],
    ['V51', 'UP_LKO'],
    ['V52', 'UP_LKO'],
    ['V53', 'DL_DEL'],
    ['V54', 'DL_DEL'],
    ['V55', 'AS_GHY'],
    ['V56', 'AS_GHY'],
    ['V29', 'TN_CHN'],
    ['V30', 'TN_CHN'],
    ['V31', 'KL_KOC'],
    ['V32', 'KL_KOC'],
    ['V33', 'MH_MUM'],
    ['V34', 'MH_MUM'],
    ['V35', 'MH_NGP'],
    ['V36', 'MH_NGP'],
    ['V37', 'GJ_AMD'],
    ['V38', 'GJ_AMD'],
    ['V39', 'MP_BPL'],
    ['V40', 'MP_BPL'],
    ['V41', 'CG_RPR'],
    ['V42', 'CG_RPR'],
    ['V43', 'OD_BBS'],
    ['V44', 'OD_BBS'],
    ['V45', 'WB_KOL'],
    ['V46', 'WB_KOL'],
    ['V47', 'BR_PAT'],
    ['V48', 'BR_PAT'],
    ['V49', 'RJ_JPR'],
    ['V50', 'RJ_JPR'],
    ['V51', 'UP_LKO'],
    ['V52', 'UP_LKO'],
    ['V53', 'DL_DEL'],
    ['V54', 'DL_DEL'],
    ['V55', 'AS_GHY'],
    ['V56', 'AS_GHY'],
  ];
  return homes.map(([id, hub]) => {
    const loc = SEED_LOCATIONS[hub] ?? SEED_LOCATIONS.H;
    return {
      id,
      homeHubId: hub,
      currentLocationId: hub,
      status: 'idle',
      lat: loc?.lat ?? 17.3606,
      lng: loc?.lng ?? 78.4741,
      capacity: 100,
      currentOrderId: null,
      path: [hub],
      pathIndex: 0,
      segmentProgress: 0,
      stops: [],
      nextStop: 0,
    };
  });
}

export const CYCLONE_DRILL_DELTAS: Partial<
  Record<LocationId, { rain: number; day: number; wind: number }>
> = {
  K: { rain: 4, day: 40, wind: 20 },
  B: { rain: 8, day: 100, wind: 35 },
  R: { rain: 10, day: 90, wind: 35 },
  E: { rain: 6, day: 60, wind: 25 },
  AP_KKD: { rain: 11, day: 95, wind: 42 },
  AP_AMP: { rain: 12, day: 105, wind: 45 },
  AP_VSP: { rain: 9, day: 85, wind: 38 },
  AP_SKL: { rain: 8, day: 80, wind: 36 },
  AP_NLR: { rain: 7, day: 70, wind: 32 },
  TG_KTG: { rain: 7, day: 80, wind: 30 },
};

export const SAMPLE_REQUESTS = [
  {
    text: 'మా ఊరిలో నీరు లేదు, 40 మంది ఉన్నారు, ఖమ్మం',
    label: 'Telugu: no drinking water in Khammam',
  },
  {
    text: 'Bhadrachalam hospital lo mandulu kavali, 120 mandi, pregnant women unnaru',
    label: 'Romanised Telugu: medicine for a hospital',
  },
  {
    text: 'राजमहेंद्रवरम में बाढ़ में फंसे 25 लोग, बच्चे भी हैं, बोट चाहिए',
    label: 'Hindi: families trapped, need a boat',
  },
  {
    text: 'Eluru lo 60 mandiki annam kavali',
    label: 'Romanised Telugu: food for Eluru',
  },
] as const;

export const DEMO_EXTRA_REQUEST = 'సూర్యాపేటలో 30 మందికి ఆహారం కావాలి';
