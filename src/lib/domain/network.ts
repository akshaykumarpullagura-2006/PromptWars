import type { HubStock, LocationId, LocationNode, RoadSegment, Vehicle } from './types';

export const TRUCK_SPEED_KMH = 40;

export const SEED_LOCATIONS: Record<LocationId, LocationNode> = {
  H: {
    id: 'H',
    name: 'Hyderabad',
    name_te: 'హైదరాబాద్',
    name_hi: 'हैदराबाद',
    lat: 17.385,
    lng: 78.4867,
    isHub: true,
    aliases: ['hyderabad', 'హైదరాబాద్', 'हैदराबाद'],
    risk: 0,
  },
  W: {
    id: 'W',
    name: 'Warangal',
    name_te: 'వరంగల్',
    name_hi: 'वारंगल',
    lat: 17.9689,
    lng: 79.5941,
    isHub: true,
    aliases: ['warangal', 'వరంగల్', 'वारंगल'],
    risk: 0,
  },
  V: {
    id: 'V',
    name: 'Vijayawada',
    name_te: 'విజయవాడ',
    name_hi: 'विजयवाड़ा',
    lat: 16.5062,
    lng: 80.648,
    isHub: true,
    aliases: ['vijayawada', 'bezawada', 'విజయవాడ', 'विजयवाड़ा'],
    risk: 0,
  },
  S: {
    id: 'S',
    name: 'Suryapet',
    name_te: 'సూర్యాపేట',
    name_hi: 'सूर्यापेट',
    lat: 17.1405,
    lng: 79.6236,
    isHub: false,
    aliases: ['suryapet', 'సూర్యాపేట', 'सूर्यापेट'],
    risk: 0,
  },
  K: {
    id: 'K',
    name: 'Khammam',
    name_te: 'ఖమ్మం',
    name_hi: 'खम्मम',
    lat: 17.2473,
    lng: 80.1514,
    isHub: false,
    aliases: ['khammam', 'ఖమ్మం', 'खम्मम'],
    risk: 0,
  },
  B: {
    id: 'B',
    name: 'Bhadrachalam',
    name_te: 'భద్రాచలం',
    name_hi: 'भद्राचलम',
    lat: 17.6688,
    lng: 80.8936,
    isHub: false,
    aliases: ['bhadrachalam', 'bhadradri', 'భద్రాచలం', 'भद्राचलम'],
    risk: 0,
  },
  E: {
    id: 'E',
    name: 'Eluru',
    name_te: 'ఏలూరు',
    name_hi: 'एलुरु',
    lat: 16.7107,
    lng: 81.0952,
    isHub: false,
    aliases: ['eluru', 'ఏలూరు', 'एलुरु'],
    risk: 0,
  },
  R: {
    id: 'R',
    name: 'Rajahmundry',
    name_te: 'రాజమండ్రి',
    name_hi: 'राजमहेंद्रवरम',
    lat: 17.0005,
    lng: 81.804,
    isHub: false,
    aliases: [
      'rajahmundry',
      'rajamahendravaram',
      'rajamundry',
      'రాజమండ్రి',
      'రాజమహేంద్రవరం',
      'राजमहेंद्रवरम',
      'राजमुंदरी',
    ],
    risk: 0,
  },
};

export const EDGE_PAIRS: readonly [LocationId, LocationId][] = [
  ['H', 'S'],
  ['H', 'W'],
  ['W', 'K'],
  ['S', 'K'],
  ['S', 'V'],
  ['K', 'V'],
  ['K', 'B'],
  ['B', 'R'],
  ['V', 'E'],
  ['E', 'R'],
];

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(x));
}

export function edgeKey(a: LocationId, b: LocationId): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function createSeedSegments(): RoadSegment[] {
  return EDGE_PAIRS.map(([fromId, toId]) => {
    const a = SEED_LOCATIONS[fromId];
    const b = SEED_LOCATIONS[toId];
    return {
      id: edgeKey(fromId, toId),
      fromId,
      toId,
      km: Math.max(1, Math.round(haversineKm(a, b) * 1.28)),
      status: 'open',
      manualOverride: false,
      risk: 0,
    };
  });
}

export const STARTING_STOCK: Record<'H' | 'W' | 'V', HubStock> = {
  H: { water: 300, food: 300, medicine: 150, rescue: 30, shelter: 40 },
  W: { water: 160, food: 160, medicine: 60, rescue: 10, shelter: 20 },
  V: { water: 220, food: 220, medicine: 100, rescue: 20, shelter: 30 },
};

export const REORDER_LEVELS: HubStock = {
  water: 35,
  food: 35,
  medicine: 15,
  rescue: 5,
  shelter: 8,
};

export function createSeedVehicles(): Vehicle[] {
  const homes: readonly [string, LocationId][] = [
    ['V1', 'H'],
    ['V2', 'H'],
    ['V3', 'W'],
    ['V4', 'V'],
    ['V5', 'V'],
  ];
  return homes.map(([id, hub]) => ({
    id,
    homeHubId: hub,
    currentLocationId: hub,
    status: 'idle',
    lat: SEED_LOCATIONS[hub].lat,
    lng: SEED_LOCATIONS[hub].lng,
    capacity: 100,
    currentOrderId: null,
    path: [hub],
    pathIndex: 0,
    segmentProgress: 0,
    stops: [],
    nextStop: 0,
  }));
}

export const CYCLONE_DRILL_DELTAS: Partial<
  Record<LocationId, { rain: number; day: number; wind: number }>
> = {
  K: { rain: 4, day: 40, wind: 20 },
  B: { rain: 8, day: 100, wind: 35 },
  R: { rain: 10, day: 90, wind: 35 },
  E: { rain: 6, day: 60, wind: 25 },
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

