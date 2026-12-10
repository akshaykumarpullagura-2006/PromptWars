import { create } from 'zustand';
import {
  DEFAULT_SIM_START_HOUR,
  MAX_AUDIT_LOG,
  MAX_EVENTS_LOG,
  TOAST_DURATION_MS,
} from '../lib/domain/config';
import {
  HUB_IDS,
  SEED_LOCATIONS,
  createSeedSegments,
  createSeedVehicles,
} from '../lib/domain/network';
import type { AgentEvent, AuditEntry } from '../lib/domain/types';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import { cloneInventory, cloneLocations, makeId } from './helpers';
import { createOrdersSlice } from './slices/ordersSlice';
import { createSimulationSlice } from './slices/simulationSlice';
import { createWeatherSlice } from './slices/weatherSlice';
import type { ReliefState } from './types';

let toastTimer: ReturnType<typeof setTimeout> | null = null;

function subscribeRealtime(): () => void {
  if (!isSupabaseConfigured || !supabase) return () => {};
  const channel = supabase
    .channel('reliefswarm-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {})
    .on('postgres_changes', { event: '*', schema: 'public', table: 'road_segments' }, () => {})
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles' }, () => {})
    .on('postgres_changes', { event: '*', schema: 'public', table: 'agent_events' }, () => {})
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

const BOOT_EVENT: AgentEvent = {
  id: 'ev-boot',
  agentName: 'system',
  orderId: null,
  vehicleId: null,
  eventType: 'system_ready',
  reasoning: `Five agents online: Intake, Weather, Inventory, Route, and Dispatcher (${Object.keys(SEED_LOCATIONS).length} locations, ${HUB_IDS.length} hubs).`,
  createdAtHours: DEFAULT_SIM_START_HOUR,
};

function showToastImpl(msg: string, set: (partial: Partial<ReliefState>) => void): void {
  if (toastTimer) clearTimeout(toastTimer);
  set({ toastMessage: msg });
  toastTimer = setTimeout(() => set({ toastMessage: null }), TOAST_DURATION_MS);
}

interface AuditInput {
  action: string;
  targetTable: string;
  targetId: string;
  details: string;
}

function recordAuditImpl(
  input: AuditInput,
  set: (fn: (s: ReliefState) => Partial<ReliefState>) => void,
  get: () => ReliefState,
): void {
  const entry: AuditEntry = {
    id: makeId('aud'),
    actorRole: get().role,
    action: input.action,
    targetTable: input.targetTable,
    targetId: input.targetId,
    details: input.details,
    createdAt: new Date().toISOString(),
  };
  set((s) => ({ auditLog: [entry, ...s.auditLog].slice(0, MAX_AUDIT_LOG) }));
  if (isSupabaseConfigured && supabase) {
    void supabase.from('audit_log').insert({
      actor_role: entry.actorRole,
      action: entry.action,
      target_table: entry.targetTable,
      target_id: entry.targetId,
      details: { message: input.details },
    });
  }
}

export const useReliefStore = create<ReliefState>((set, get, api) => ({
  language: 'en',
  userEmail: null,
  role: 'admin',
  locations: cloneLocations(),
  segments: createSeedSegments(),
  inventory: cloneInventory(),
  vehicles: createSeedVehicles(),
  events: [BOOT_EVENT],
  auditLog: [],
  toastMessage: null,
  focusedLocationId: null,

  setLanguage: (language) => set({ language }),
  setRole: (role, email = null) => set({ role, userEmail: email }),
  clearToast: () => set({ toastMessage: null }),
  focusLocation: (focusedLocationId) => set({ focusedLocationId }),
  showToast: (msg) => showToastImpl(msg, set),

  pushEvent: (agentName, eventType, reasoning, extra) => {
    const ev: AgentEvent = {
      id: makeId('ev'),
      agentName,
      orderId: extra?.orderId ?? null,
      vehicleId: extra?.vehicleId ?? null,
      eventType,
      reasoning,
      isSimulated: extra?.isSimulated ?? get().drillOn,
      createdAtHours: get().simHours,
    };
    set((s) => ({ events: [ev, ...s.events].slice(0, MAX_EVENTS_LOG) }));
  },

  recordAudit: (action, targetTable, targetId, details) =>
    recordAuditImpl({ action, targetTable, targetId, details }, set, get),

  initRealtime: subscribeRealtime,
  ...createWeatherSlice(set, get, api),
  ...createOrdersSlice(set, get, api),
  ...createSimulationSlice(set, get, api),
}));
