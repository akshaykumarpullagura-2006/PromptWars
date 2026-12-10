import { z } from 'zod';

export type LocationId = string;
export type NeedType = 'water' | 'food' | 'medicine' | 'rescue' | 'shelter';
export type RoadStatus = 'open' | 'risky' | 'closed';
export type VehicleStatus = 'idle' | 'enroute' | 'holding' | 'broken';
export type OrderStatus = 'pending' | 'assigned' | 'delivered' | 'escalated' | 'cancelled';
export type AgentName = 'intake' | 'weather' | 'inventory' | 'route' | 'dispatcher' | 'system';
export type UserRole = 'admin' | 'coordinator' | 'field_reporter' | 'viewer';
export type LanguageCode = 'en' | 'te' | 'hi';

export const NEED_TYPES: readonly NeedType[] = ['water', 'food', 'medicine', 'rescue', 'shelter'];

export const IntakeOutputSchema = z.object({
  language: z.string().min(1),
  location_text: z.string().nullable(),
  location_id: z.string().min(1).nullable(),
  need_type: z.enum(['water', 'food', 'medicine', 'rescue', 'shelter']),
  secondary_need_type: z
    .enum(['water', 'food', 'medicine', 'rescue', 'shelter'])
    .nullable()
    .optional(),
  people_count: z.number().int().min(1).max(10000),
  vulnerable_groups: z.array(z.string()),
  urgency: z.number().int().min(1).max(5),
  confidence: z.number().min(0).max(1),
  clarifying_question: z.string().nullable(),
});

export type IntakeOutput = z.infer<typeof IntakeOutputSchema>;

export interface LocationNode {
  id: LocationId;
  name: string;
  name_te: string;
  name_hi: string;
  district: string;
  state: string;
  lat: number;
  lng: number;
  isHub: boolean;
  aliases: string[];
  risk: number;
  weatherStale?: boolean;
}

export interface RoadSegment {
  id: string;
  fromId: LocationId;
  toId: LocationId;
  km: number;
  status: RoadStatus;
  manualOverride: boolean;
  risk: number;
  distanceSource: 'openrouteservice' | 'estimated';
  isSimulated?: boolean;
}

export interface WeatherReading {
  locationId: LocationId;
  precipitationMm: number;
  windSpeedKmh: number;
  dailyPrecipitationMm: number;
  computedRisk: number;
  source: 'open-meteo' | 'fallback' | 'simulated';
}

export type HubStock = Record<NeedType, number>;
export type InventoryMap = Record<LocationId, HubStock>;

export interface Vehicle {
  id: string;
  homeHubId: LocationId;
  currentLocationId: LocationId;
  status: VehicleStatus;
  lat: number;
  lng: number;
  capacity: number;
  currentOrderId: string | null;
  path: LocationId[];
  pathIndex: number;
  segmentProgress: number;
  stops: LocationId[];
  nextStop: number;
  isSimulated?: boolean;
}

export interface ReliefOrder {
  id: string;
  orderNumber: number;
  locationId: LocationId;
  needType: NeedType;
  peopleCount: number;
  units: number;
  vulnerableGroups: string[];
  urgency: number;
  priorityScore: number;
  priorityBoost: number;
  language: string;
  rawText: string;
  usedFallback: boolean;
  locationPrecision: 'exact' | 'approximate';
  snappedDistanceKm?: number;
  needsLocationApproval?: boolean;
  status: OrderStatus;
  deliveryMethod: 'truck' | 'airdrop';
  assignedVehicleId: string | null;
  assignedHubId: LocationId | null;
  why: string[];
  isSimulated?: boolean;
  createdAtHours: number;
  assignedAtHours?: number;
  deliveredAtHours?: number;
}

export interface AgentEvent {
  id: string;
  agentName: AgentName;
  orderId: string | null;
  vehicleId: string | null;
  eventType: string;
  reasoning: string;
  isSimulated?: boolean;
  createdAtHours: number;
}

export interface AuditEntry {
  id: string;
  actorRole: UserRole;
  action: string;
  targetTable: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface RouteResult {
  path: LocationId[];
  cost: number;
  km: number;
  etaHours: number;
  avoidedSegments: string[];
  hasEstimatedDistance: boolean;
}
