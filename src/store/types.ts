import type { StateCreator } from 'zustand';
import type {
  AgentEvent,
  AuditEntry,
  InventoryMap,
  LanguageCode,
  LocationId,
  LocationNode,
  ReliefOrder,
  RoadSegment,
  UserRole,
  Vehicle,
} from '../lib/domain/types';

export interface RawWeather {
  rain: number;
  wind: number;
  day: number;
}

export interface WeatherSlice {
  rawWeather: Partial<Record<LocationId, RawWeather>>;
  wxStatus: 'loading' | 'live' | 'offline';
  weatherLastUpdated: string | null;
  weatherStaleCount: number;
  drillOn: boolean;
  loadWeather: () => Promise<void>;
  setDrill: (on: boolean) => void;
}

export interface OrdersSlice {
  orders: ReliefOrder[];
  nextOrderNum: number;
  clarifyingQuestion: string | null;
  lastUsedFallback: boolean;
  isSubmitting: boolean;
  openWhyIds: Record<string, boolean>;
  toggleWhy: (orderId: string) => void;
  submitRequest: (
    rawText: string,
    opts?: { lat?: number; lng?: number; phone?: string },
  ) => Promise<void>;
  dispatchPending: () => void;
  bumpOrder: (orderId: string) => void;
  approveAirdrop: (orderId: string) => void;
  approveApproximateLocation: (orderId: string) => void;
  overrideDispatch: (orderId: string, vehicleId: string, hubId: LocationId) => void;
  toggleRoadManual: (segmentId: string) => void;
}

export interface SimulationSlice {
  simHours: number;
  reroutes: number;
  avoidedLegs: number;
  demoRunning: boolean;
  tickSimulation: (dtSeconds: number) => void;
  replanAffectedVehicles: () => void;
  chaosFloodRoad: () => void;
  chaosBreakTruck: () => void;
  chaosEmptyHub: () => void;
  restockAll: () => void;
  resetNetwork: () => void;
  runDemo: () => void;
}

export interface ReliefState extends WeatherSlice, OrdersSlice, SimulationSlice {
  language: LanguageCode;
  userEmail: string | null;
  role: UserRole;
  locations: Record<LocationId, LocationNode>;
  segments: RoadSegment[];
  inventory: InventoryMap;
  vehicles: Vehicle[];
  events: AgentEvent[];
  auditLog: AuditEntry[];
  toastMessage: string | null;
  focusedLocationId: LocationId | null;

  setLanguage: (lang: LanguageCode) => void;
  setRole: (role: UserRole, email?: string | null) => void;
  showToast: (msg: string) => void;
  clearToast: () => void;
  focusLocation: (locationId: LocationId | null) => void;
  pushEvent: (
    agentName: AgentEvent['agentName'],
    eventType: string,
    reasoning: string,
    extra?: { orderId?: string | null; vehicleId?: string | null; isSimulated?: boolean },
  ) => void;
  recordAudit: (action: string, targetTable: string, targetId: string, details: string) => void;
  initRealtime: () => () => void;
}

export type ReliefSliceCreator<T> = StateCreator<ReliefState, [], [], T>;
