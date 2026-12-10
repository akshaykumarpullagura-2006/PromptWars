import { create } from 'zustand';
import {
  CYCLONE_DRILL_DELTAS,
  DEMO_EXTRA_REQUEST,
  HUB_IDS,
  SAMPLE_REQUESTS,
  SEED_LOCATIONS,
  STARTING_STOCK,
  TRUCK_SPEED_KMH,
  createSeedSegments,
  createSeedVehicles,
  edgeKey,
} from '../lib/domain/network';
import { NEEDS_META, parseRequestFallback } from '../lib/domain/parser';
import {
  computeLocationRisk,
  computePriorityBase,
  computeSegmentRisk,
  deriveRoadStatus,
  isSegmentBlocked,
} from '../lib/domain/scoring';
import {
  findSegment,
  formatPathNames,
  isPathBlocked,
  planMultiStopRoute,
} from '../lib/domain/routing';
import { selectBestDispatch, sortPendingOrders } from '../lib/domain/dispatcher';
import type {
  AgentEvent,
  AgentName,
  AuditEntry,
  InventoryMap,
  LanguageCode,
  LocationId,
  LocationNode,
  NeedType,
  ReliefOrder,
  RoadSegment,
  UserRole,
  Vehicle,
} from '../lib/domain/types';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';

function cloneLocations(): Record<LocationId, LocationNode> {
  return JSON.parse(JSON.stringify(SEED_LOCATIONS)) as Record<LocationId, LocationNode>;
}

function cloneInventory(): InventoryMap {
  const empty: Record<NeedType, number> = { water: 0, food: 0, medicine: 0, rescue: 0, shelter: 0 };
  const inv: InventoryMap = {};
  for (const id of Object.keys(SEED_LOCATIONS)) {
    const start = STARTING_STOCK[id];
    inv[id] = start ? { ...start } : { ...empty };
  }
  return inv;
}

interface RawWeather {
  rain: number;
  wind: number;
  day: number;
}

export interface ReliefState {
  language: LanguageCode;
  userEmail: string | null;
  role: UserRole;
  locations: Record<LocationId, LocationNode>;
  segments: RoadSegment[];
  inventory: InventoryMap;
  vehicles: Vehicle[];
  orders: ReliefOrder[];
  events: AgentEvent[];
  auditLog: AuditEntry[];
  rawWeather: Partial<Record<LocationId, RawWeather>>;
  wxStatus: 'loading' | 'live' | 'offline';
  drillOn: boolean;
  simHours: number;
  nextOrderNum: number;
  reroutes: number;
  avoidedLegs: number;
  demoRunning: boolean;
  toastMessage: string | null;
  clarifyingQuestion: string | null;
  lastUsedFallback: boolean;
  isSubmitting: boolean;
  openWhyIds: Record<string, boolean>;
  focusedLocationId: LocationId | null;

  setLanguage: (lang: LanguageCode) => void;
  setRole: (role: UserRole, email?: string | null) => void;
  clearToast: () => void;
  toggleWhy: (orderId: string) => void;
  focusLocation: (locationId: LocationId | null) => void;
  loadWeather: () => Promise<void>;
  setDrill: (on: boolean) => void;
  submitRequest: (
    rawText: string,
    opts?: { lat?: number; lng?: number; phone?: string },
  ) => Promise<void>;
  dispatchPending: () => void;
  tickSimulation: (dtSeconds: number) => void;
  chaosFloodRoad: () => void;
  chaosBreakTruck: () => void;
  chaosEmptyHub: () => void;
  restockAll: () => void;
  resetNetwork: () => void;
  runDemo: () => void;
  bumpOrder: (orderId: string) => void;
  approveAirdrop: (orderId: string) => void;
  approveApproximateLocation: (orderId: string) => void;
  overrideDispatch: (orderId: string, vehicleId: string, hubId: LocationId) => void;
  toggleRoadManual: (segmentId: string) => void;
  initRealtime: () => () => void;
}

let demoTimers: ReturnType<typeof setTimeout>[] = [];
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function recomputeWeatherRisks(
  locations: Record<LocationId, LocationNode>,
  segments: RoadSegment[],
  rawWeather: Partial<Record<LocationId, RawWeather>>,
  drillOn: boolean,
): { locations: Record<LocationId, LocationNode>; segments: RoadSegment[] } {
  const nextLocs = { ...locations };
  for (const loc of Object.values(SEED_LOCATIONS)) {
    const id = loc.id;
    const base = rawWeather[id] ?? { rain: 0, wind: 8, day: 1 };
    const delta = drillOn ? CYCLONE_DRILL_DELTAS[id] : undefined;
    const rain = base.rain + (delta?.rain ?? 0);
    const day = base.day + (delta?.day ?? 0);
    const wind = Math.max(base.wind, delta?.wind ?? 0);
    if (nextLocs[id]) {
      nextLocs[id] = { ...nextLocs[id], risk: computeLocationRisk(rain, day, wind) };
    }
  }

  const nextSegs = segments.map((seg) => {
    const risk = computeSegmentRisk(nextLocs[seg.fromId]?.risk ?? 0, nextLocs[seg.toId]?.risk ?? 0);
    const status = deriveRoadStatus(risk, seg.manualOverride, seg.status);
    return { ...seg, risk, status };
  });

  return { locations: nextLocs, segments: nextSegs };
}

export const useReliefStore = create<ReliefState>((set, get) => {
  const pushEvent = (
    agentName: AgentName,
    eventType: string,
    reasoning: string,
    extra?: { orderId?: string | null; vehicleId?: string | null; isSimulated?: boolean },
  ) => {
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
    set((s) => ({ events: [ev, ...s.events].slice(0, 100) }));
  };

  const showToast = (msg: string) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toastMessage: msg });
    toastTimer = setTimeout(() => set({ toastMessage: null }), 4000);
  };

  const recordAudit = (action: string, targetTable: string, targetId: string, details: string) => {
    const entry: AuditEntry = {
      id: makeId('aud'),
      actorRole: get().role,
      action,
      targetTable,
      targetId,
      details,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({ auditLog: [entry, ...s.auditLog].slice(0, 100) }));
    if (isSupabaseConfigured && supabase) {
      void supabase.from('audit_log').insert({
        actor_role: entry.actorRole,
        action: entry.action,
        target_table: entry.targetTable,
        target_id: entry.targetId,
        details: { message: details },
      });
    }
  };

  const replanAffectedVehicles = () => {
    const state = get();
    const nextVehicles = state.vehicles.map((v) => ({ ...v }));
    const nextOrders = state.orders.map((o) => ({ ...o, why: [...o.why] }));
    let reroutesAdded = 0;
    let avoidedAdded = 0;

    for (const v of nextVehicles) {
      if (v.status !== 'enroute' && v.status !== 'holding') continue;
      const blocked = v.status === 'holding' || isPathBlocked(v.path, v.pathIndex, state.segments);
      if (!blocked) continue;

      const remainingStops = v.stops.slice(v.nextStop);
      if (remainingStops.length === 0) continue;

      const cur = v.path[v.pathIndex] ?? v.currentLocationId;
      const nxt = v.path[v.pathIndex + 1];
      const candidates: {
        start: LocationId;
        prefix: LocationId[];
        progress: number;
        turned: boolean;
      }[] = [];

      if (v.status === 'enroute' && v.segmentProgress > 0 && nxt) {
        const curSeg = findSegment(state.segments, cur, nxt);
        if (curSeg && !isSegmentBlocked(curSeg)) {
          candidates.push({
            start: nxt,
            prefix: [cur],
            progress: v.segmentProgress,
            turned: false,
          });
        }
        candidates.push({ start: cur, prefix: [], progress: 0, turned: true });
      } else {
        candidates.push({ start: cur, prefix: [], progress: 0, turned: false });
      }

      let replanned = false;
      for (const cand of candidates) {
        const plan = planMultiStopRoute(cand.start, remainingStops, state.segments);
        if (plan) {
          const resumed = v.status === 'holding';
          v.path = [...cand.prefix, ...plan.path];
          v.pathIndex = 0;
          v.segmentProgress = cand.progress;
          v.status = 'enroute';
          reroutesAdded++;
          avoidedAdded += plan.avoidedSegments.length;

          const ord = nextOrders.find((o) => o.id === v.currentOrderId);
          if (ord) {
            ord.status = 'assigned';
            ord.why.push(
              `Route: re-planned ${v.id} mid-trip${cand.turned ? ' (turned back)' : ''}. New path ${formatPathNames(v.path)}.`,
            );
          }
          pushEvent(
            'route',
            'route_replanned',
            `${v.id} ${resumed ? 'resumes' : 're-planned'}${cand.turned ? ', turning back,' : ''} via ${formatPathNames(v.path)}.`,
            { orderId: v.currentOrderId, vehicleId: v.id },
          );
          replanned = true;
          break;
        }
      }

      if (!replanned) {
        v.status = 'holding';
        v.path = [cur];
        v.pathIndex = 0;
        v.segmentProgress = 0;
        v.currentLocationId = cur;
        const ord = nextOrders.find((o) => o.id === v.currentOrderId);
        if (ord) {
          ord.status = 'escalated';
          pushEvent(
            'route',
            'order_escalated',
            `${v.id} holding at ${SEED_LOCATIONS[cur]?.name ?? cur}. No safe road reaches ${SEED_LOCATIONS[ord.locationId]?.name ?? ord.locationId}. Coordinator approval needed for airdrop.`,
            { orderId: ord.id, vehicleId: v.id },
          );
        }
      }
    }

    for (const ord of nextOrders) {
      if (ord.status === 'escalated' && !ord.assignedVehicleId) {
        const reachable = HUB_IDS.some(
          (h) => planMultiStopRoute(h, [ord.locationId], state.segments) !== null,
        );
        if (reachable) {
          ord.status = 'pending';
          pushEvent(
            'route',
            'road_reopened_requeue',
            `A safe road to ${SEED_LOCATIONS[ord.locationId]?.name ?? ord.locationId} is open again. Order #${ord.orderNumber} re-queued.`,
            { orderId: ord.id },
          );
        }
      }
    }

    set((s) => ({
      vehicles: nextVehicles,
      orders: nextOrders,
      reroutes: s.reroutes + reroutesAdded,
      avoidedLegs: s.avoidedLegs + avoidedAdded,
    }));
  };

  return {
    language: 'en',
    userEmail: null,
    role: 'admin',
    locations: cloneLocations(),
    segments: createSeedSegments(),
    inventory: cloneInventory(),
    vehicles: createSeedVehicles(),
    orders: [],
    events: [
      {
        id: 'ev-boot',
        agentName: 'system',
        orderId: null,
        vehicleId: null,
        eventType: 'system_ready',
        reasoning: `Five agents online: Intake, Weather, Inventory, Route, and Dispatcher (${Object.keys(SEED_LOCATIONS).length} districts, ${HUB_IDS.length} hubs).`,
        createdAtHours: 6,
      },
    ],
    auditLog: [],
    rawWeather: {},
    wxStatus: 'loading',
    drillOn: false,
    simHours: 6,
    nextOrderNum: 1,
    reroutes: 0,
    avoidedLegs: 0,
    demoRunning: false,
    toastMessage: null,
    clarifyingQuestion: null,
    lastUsedFallback: false,
    isSubmitting: false,
    openWhyIds: {},
    focusedLocationId: null,

    setLanguage: (language) => set({ language }),
    setRole: (role, email = null) => set({ role, userEmail: email }),
    clearToast: () => set({ toastMessage: null }),
    focusLocation: (focusedLocationId) => set({ focusedLocationId }),

    toggleWhy: (orderId) =>
      set((s) => ({
        openWhyIds: { ...s.openWhyIds, [orderId]: !s.openWhyIds[orderId] },
      })),

    loadWeather: async () => {
      const ids = Object.keys(SEED_LOCATIONS);
      const BATCH_SIZE = 25;
      const nextRaw: Partial<Record<LocationId, RawWeather>> = { ...get().rawWeather };
      const staleIds = new Set<string>();
      let liveCount = 0;

      for (let start = 0; start < ids.length; start += BATCH_SIZE) {
        const batch = ids.slice(start, start + BATCH_SIZE);
        const lats = batch.map((id) => SEED_LOCATIONS[id]?.lat ?? 17).join(',');
        const lngs = batch.map((id) => SEED_LOCATIONS[id]?.lng ?? 79).join(',');
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=precipitation,wind_speed_10m&daily=precipitation_sum&forecast_days=1&timezone=auto`;

        try {
          const controller = new AbortController();
          const to = setTimeout(() => controller.abort(), 6000);
          const res = await fetch(url, { signal: controller.signal });
          clearTimeout(to);
          if (!res.ok) throw new Error('Open-Meteo HTTP error');
          const json = (await res.json()) as unknown;
          const arr = Array.isArray(json) ? json : [json];
          batch.forEach((id, idx) => {
            const item = (arr[idx] ?? {}) as {
              current?: { precipitation?: number; wind_speed_10m?: number };
              daily?: { precipitation_sum?: number[] };
            };
            nextRaw[id] = {
              rain: item.current?.precipitation ?? 0,
              wind: item.current?.wind_speed_10m ?? 0,
              day: item.daily?.precipitation_sum?.[0] ?? 0,
            };
            liveCount++;
          });
        } catch {
          batch.forEach((id) => {
            staleIds.add(id);
            if (!nextRaw[id]) nextRaw[id] = { rain: 0, wind: 8, day: 1 };
          });
        }
      }

      const wxStatus: 'live' | 'offline' = liveCount > 0 ? 'live' : 'offline';
      const state = get();
      const updated = recomputeWeatherRisks(
        state.locations,
        state.segments,
        nextRaw,
        state.drillOn,
      );
      for (const id of Object.keys(updated.locations)) {
        const loc = updated.locations[id];
        if (loc) loc.weatherStale = staleIds.has(id);
      }

      const topLoc = Object.values(updated.locations).sort((a, b) => b.risk - a.risk)[0];

      set({
        rawWeather: nextRaw,
        wxStatus,
        locations: updated.locations,
        segments: updated.segments,
      });

      pushEvent(
        'weather',
        'weather_sync',
        `${wxStatus === 'live' ? `Live weather loaded for ${liveCount}/${ids.length} locations (${staleIds.size} stale).` : 'Live weather feed unavailable, using defaults.'} Highest risk: ${topLoc?.name ?? 'N/A'} ${topLoc?.risk ?? 0}%.`,
      );
    },

    setDrill: (on) => {
      const state = get();
      const beforeClosed = new Set(
        state.segments.filter((s) => isSegmentBlocked(s)).map((s) => s.id),
      );
      const updated = recomputeWeatherRisks(state.locations, state.segments, state.rawWeather, on);
      const afterClosed = new Set(
        updated.segments.filter((s) => isSegmentBlocked(s)).map((s) => s.id),
      );

      const newlyClosed = updated.segments
        .filter((s) => afterClosed.has(s.id) && !beforeClosed.has(s.id))
        .map(
          (s) =>
            `${SEED_LOCATIONS[s.fromId]?.name ?? s.fromId}-${SEED_LOCATIONS[s.toId]?.name ?? s.toId}`,
        );

      set({
        drillOn: on,
        locations: updated.locations,
        segments: updated.segments,
      });

      if (on) {
        const top = Object.values(updated.locations)
          .sort((a, b) => b.risk - a.risk)
          .slice(0, 3);
        pushEvent(
          'weather',
          'cyclone_drill_on',
          `Cyclone drill ON (SIMULATED rain added). Highest risk: ${top.map((t) => `${t.name} ${t.risk}%`).join(', ')}.${newlyClosed.length ? ` Closed: ${newlyClosed.join(', ')}.` : ''}`,
          { isSimulated: true },
        );
      } else {
        pushEvent(
          'weather',
          'cyclone_drill_off',
          'Cyclone drill OFF. Risk restored to live Open-Meteo weather.',
          { isSimulated: false },
        );
      }

      replanAffectedVehicles();
      get().dispatchPending();
    },

    submitRequest: async (rawText, opts) => {
      const trimmed = rawText.trim();
      if (!trimmed) {
        showToast('Type a request first, or tap an example.');
        return;
      }

      set({ isSubmitting: true, clarifyingQuestion: null });

      try {
        let parsed = parseRequestFallback(trimmed);
        let usedFallback = true;

        if (isSupabaseConfigured && supabase) {
          try {
            const invokePromise = supabase.functions.invoke('intake-agent', {
              body: {
                message: trimmed,
                lat: opts?.lat,
                lng: opts?.lng,
                phone: opts?.phone,
                is_simulated: get().drillOn,
              },
            });
            const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
              setTimeout(() => resolve({ data: null, error: new Error('Supabase timeout') }), 3000),
            );
            const { data, error } = await Promise.race([invokePromise, timeoutPromise]);
            if (!error && data) {
              const resp = data as {
                status: string;
                used_fallback: boolean;
                parsed?: {
                  language: string;
                  location_text: string | null;
                  location_id: LocationId | null;
                  need_type: NeedType;
                  secondary_need_type?: NeedType | null;
                  people_count: number;
                  vulnerable_groups: string[];
                  urgency: number;
                  confidence: number;
                  clarifying_question: string | null;
                };
              };
              usedFallback = Boolean(resp.used_fallback);
              if (resp.parsed) {
                const needs: NeedType[] = [resp.parsed.need_type];
                if (
                  resp.parsed.secondary_need_type &&
                  resp.parsed.secondary_need_type !== resp.parsed.need_type
                ) {
                  needs.push(resp.parsed.secondary_need_type);
                }
                parsed = {
                  primary: resp.parsed,
                  needs,
                  assumedPeople: false,
                  assumedNeed: false,
                };
              }
              if (resp.status === 'needs_clarification') {
                set({
                  lastUsedFallback: usedFallback,
                  clarifyingQuestion:
                    resp.parsed?.clarifying_question ??
                    'Please clarify the location and needed supplies.',
                });
                showToast('Intake needs clarification — please specify a town.');
                return;
              }
            }
          } catch {
            // Fall back to deterministic rule-based parser
          }
        }

        set({ lastUsedFallback: usedFallback });

        if (!parsed.primary.location_id || parsed.primary.confidence < 0.6) {
          const question =
            parsed.primary.clarifying_question ??
            'Which town needs help? (Khammam, Bhadrachalam, Eluru, Rajahmundry, Suryapet)';
          set({ clarifyingQuestion: question });
          pushEvent(
            'intake',
            'needs_clarification',
            `Could not find a known town or confident need in request. Asked sender: ${question}`,
          );
          showToast(question);
          return;
        }

        const locId = parsed.primary.location_id;
        const state = get();
        let orderNum = state.nextOrderNum;
        const created: ReliefOrder[] = [];

        for (const need of parsed.needs) {
          const units = Math.min(40, Math.max(1, Math.ceil(parsed.primary.people_count / 5)));
          const priorityScore = computePriorityBase(
            need,
            parsed.primary.people_count,
            parsed.primary.vulnerable_groups,
          );
          const id = makeId('ord');
          const order: ReliefOrder = {
            id,
            orderNumber: orderNum++,
            locationId: locId,
            needType: need,
            peopleCount: parsed.primary.people_count,
            units,
            vulnerableGroups: parsed.primary.vulnerable_groups,
            urgency: parsed.primary.urgency,
            priorityScore,
            priorityBoost: 0,
            language: parsed.primary.language,
            rawText: trimmed,
            usedFallback,
            locationPrecision: 'exact',
            needsLocationApproval: false,
            status: 'pending',
            deliveryMethod: 'truck',
            assignedVehicleId: null,
            assignedHubId: null,
            isSimulated: state.drillOn,
            createdAtHours: state.simHours,
            why: [
              `Intake (${usedFallback ? 'rule-based fallback' : 'Gemini'}): read ${parsed.primary.language} message as ${NEEDS_META[need].label.toLowerCase()} for ${parsed.primary.people_count} people in ${SEED_LOCATIONS[locId]?.name ?? locId}${parsed.assumedPeople ? ' (assumed 25 people)' : ''}.`,
              `Priority ${priorityScore}: need weight ${NEEDS_META[need].weight}${parsed.primary.vulnerable_groups.length ? `, vulnerable (${parsed.primary.vulnerable_groups.join(', ')}) +${Math.min(2, parsed.primary.vulnerable_groups.length) * 1.5}` : ''}, group size +${Math.min(3, Math.log10(parsed.primary.people_count + 1) * 1.5).toFixed(1)}.`,
            ],
          };
          created.push(order);
        }

        set((s) => ({
          orders: [...s.orders, ...created],
          nextOrderNum: orderNum,
        }));

        pushEvent(
          'intake',
          'order_created',
          `Read ${parsed.primary.language} message: ${created.map((o) => `#${o.orderNumber} ${NEEDS_META[o.needType].label.toLowerCase()}`).join(' & ')} for ${parsed.primary.people_count} people in ${SEED_LOCATIONS[locId]?.name ?? locId}.`,
        );

        get().dispatchPending();
      } finally {
        set({ isSubmitting: false });
      }
    },

    dispatchPending: () => {
      const state = get();
      const sorted = sortPendingOrders(state.orders, state.simHours);
      if (sorted.length === 0) return;

      const nextVehicles = state.vehicles.map((v) => ({ ...v }));
      const nextInventory: InventoryMap = JSON.parse(
        JSON.stringify(state.inventory),
      ) as InventoryMap;
      const nextOrders = state.orders.map((o) => ({ ...o, why: [...o.why] }));
      let avoidedAdded = 0;

      for (const pending of sorted) {
        const order = nextOrders.find((o) => o.id === pending.id);
        if (!order || order.status !== 'pending' || order.needsLocationApproval) continue;

        const { candidate, reason } = selectBestDispatch(
          order,
          nextVehicles,
          nextInventory,
          state.segments,
        );

        if (!candidate) {
          if (reason === 'no_route') {
            order.status = 'escalated';
            pushEvent(
              'route',
              'order_escalated',
              `No safe road reaches ${SEED_LOCATIONS[order.locationId]?.name ?? order.locationId}. Order #${order.orderNumber} escalated for coordinator airdrop approval.`,
              { orderId: order.id },
            );
          }
          continue;
        }

        const v = nextVehicles.find((veh) => veh.id === candidate.vehicle.id);
        if (!v) continue;

        const hubInv = nextInventory[candidate.hubId];
        if (!hubInv) continue;
        const beforeQty = hubInv[order.needType];
        hubInv[order.needType] = beforeQty - order.units;

        v.status = 'enroute';
        v.currentOrderId = order.id;
        v.stops = [candidate.hubId, order.locationId];
        v.nextStop = 0;
        v.path = candidate.route.path;
        v.pathIndex = 0;
        v.segmentProgress = 0;

        order.status = 'assigned';
        order.assignedVehicleId = v.id;
        order.assignedHubId = candidate.hubId;
        order.assignedAtHours = state.simHours;

        const avoidedCount = candidate.route.avoidedSegments.length;
        avoidedAdded += avoidedCount;

        order.why.push(
          `Inventory: ${SEED_LOCATIONS[candidate.hubId]?.name ?? candidate.hubId} reserved ${order.units} units (${beforeQty - order.units} left).`,
        );
        order.why.push(
          `Route: ${formatPathNames(candidate.route.path)}, ${candidate.route.km} km${candidate.route.hasEstimatedDistance ? ' (estimated)' : ''} (~${candidate.route.etaHours.toFixed(1)} h). ${avoidedCount ? `Avoided ${avoidedCount} unsafe/closed leg(s).` : 'No closed roads on path.'}`,
        );
        order.why.push(`Dispatcher: assigned ${v.id} for lowest risk-weighted cost.`);

        pushEvent(
          'inventory',
          'stock_reserved',
          `${SEED_LOCATIONS[candidate.hubId]?.name ?? candidate.hubId} reserved ${order.units} units of ${NEEDS_META[order.needType].label.toLowerCase()} for #${order.orderNumber}.`,
          { orderId: order.id },
        );
        pushEvent(
          'dispatcher',
          'order_dispatched',
          `${v.id} dispatched for #${order.orderNumber} via ${formatPathNames(candidate.route.path)} (${candidate.route.km} km).`,
          { orderId: order.id, vehicleId: v.id },
        );

        while (v.nextStop < v.stops.length && v.stops[v.nextStop] === v.path[v.pathIndex]) {
          v.nextStop++;
        }
      }

      set((s) => ({
        vehicles: nextVehicles,
        inventory: nextInventory,
        orders: nextOrders,
        avoidedLegs: s.avoidedLegs + avoidedAdded,
      }));
    },

    tickSimulation: (dtSeconds) => {
      const SIM_RATE = 0.5;
      const dtHours = dtSeconds * SIM_RATE;
      const moveKm = dtHours * TRUCK_SPEED_KMH;

      const state = get();
      let changed = false;
      const nextVehicles = state.vehicles.map((v) => ({ ...v }));
      const nextOrders = state.orders.map((o) => ({ ...o }));
      const deliveredToasts: string[] = [];

      for (const v of nextVehicles) {
        if (v.status !== 'enroute') continue;
        changed = true;
        let remaining = moveKm;

        while (remaining > 0 && v.status === 'enroute') {
          if (v.pathIndex >= v.path.length - 1) {
            const node = v.path[v.pathIndex] ?? v.currentLocationId;
            v.currentLocationId = node;
            while (v.nextStop < v.stops.length && v.stops[v.nextStop] === node) {
              const stopIdx = v.nextStop;
              v.nextStop++;
              if (stopIdx === 1) {
                const ord = nextOrders.find((o) => o.id === v.currentOrderId);
                if (ord) {
                  ord.status = 'delivered';
                  ord.deliveredAtHours = state.simHours + dtHours;
                  deliveredToasts.push(
                    `#${ord.orderNumber} delivered to ${SEED_LOCATIONS[node]?.name ?? node}`,
                  );
                  pushEvent(
                    'dispatcher',
                    'order_delivered',
                    `${v.id} delivered #${ord.orderNumber} to ${SEED_LOCATIONS[node]?.name ?? node} for ${ord.peopleCount} people.`,
                    { orderId: ord.id, vehicleId: v.id },
                  );
                }
              }
            }
            if (v.nextStop >= v.stops.length) {
              v.status = 'idle';
              v.currentOrderId = null;
              v.stops = [];
              v.nextStop = 0;
              v.path = [node];
              v.pathIndex = 0;
              v.segmentProgress = 0;
              v.lat = SEED_LOCATIONS[node]?.lat ?? v.lat;
              v.lng = SEED_LOCATIONS[node]?.lng ?? v.lng;
            }
            break;
          }

          const aId = v.path[v.pathIndex];
          const bId = v.path[v.pathIndex + 1];
          if (!aId || !bId) break;
          const seg = findSegment(state.segments, aId, bId);
          const segKm = seg?.km ?? 50;
          const leftKm = segKm * (1 - v.segmentProgress);

          if (remaining >= leftKm) {
            remaining -= leftKm;
            v.pathIndex++;
            v.segmentProgress = 0;
            const arrivedNode = v.path[v.pathIndex] ?? bId;
            v.currentLocationId = arrivedNode;
            v.lat = SEED_LOCATIONS[arrivedNode]?.lat ?? v.lat;
            v.lng = SEED_LOCATIONS[arrivedNode]?.lng ?? v.lng;

            while (v.nextStop < v.stops.length && v.stops[v.nextStop] === arrivedNode) {
              const stopIdx = v.nextStop;
              v.nextStop++;
              if (stopIdx === 0) {
                const ord = nextOrders.find((o) => o.id === v.currentOrderId);
                if (ord) {
                  pushEvent(
                    'inventory',
                    'cargo_loaded',
                    `${v.id} loaded ${ord.units} units at ${SEED_LOCATIONS[arrivedNode]?.name ?? arrivedNode}.`,
                    { orderId: ord.id, vehicleId: v.id },
                  );
                }
              } else {
                const ord = nextOrders.find((o) => o.id === v.currentOrderId);
                if (ord) {
                  ord.status = 'delivered';
                  ord.deliveredAtHours = state.simHours + dtHours;
                  deliveredToasts.push(
                    `#${ord.orderNumber} delivered to ${SEED_LOCATIONS[arrivedNode]?.name ?? arrivedNode}`,
                  );
                  pushEvent(
                    'dispatcher',
                    'order_delivered',
                    `${v.id} delivered #${ord.orderNumber} to ${SEED_LOCATIONS[arrivedNode]?.name ?? arrivedNode} for ${ord.peopleCount} people.`,
                    { orderId: ord.id, vehicleId: v.id },
                  );
                }
              }
            }

            if (v.nextStop >= v.stops.length) {
              v.status = 'idle';
              v.currentOrderId = null;
              v.stops = [];
              v.nextStop = 0;
              v.path = [arrivedNode];
              v.pathIndex = 0;
              v.segmentProgress = 0;
            }
          } else {
            v.segmentProgress += remaining / segKm;
            remaining = 0;
            const a = SEED_LOCATIONS[aId];
            const b = SEED_LOCATIONS[bId];
            if (a && b) {
              v.lat = a.lat + (b.lat - a.lat) * v.segmentProgress;
              v.lng = a.lng + (b.lng - a.lng) * v.segmentProgress;
            }
          }
        }
      }

      set((s) => ({
        simHours: s.simHours + dtHours,
        vehicles: changed ? nextVehicles : s.vehicles,
        orders: changed ? nextOrders : s.orders,
      }));

      if (deliveredToasts.length > 0) {
        showToast(deliveredToasts[0] ?? 'Order delivered');
        get().dispatchPending();
      }
    },

    chaosFloodRoad: () => {
      const state = get();
      const nextSegs = state.segments.map((s) => ({ ...s }));
      let target: RoadSegment | undefined;

      for (const v of state.vehicles) {
        if (v.status !== 'enroute') continue;
        const dest = v.stops[v.stops.length - 1];
        if (!dest) continue;
        for (let i = v.pathIndex; i < v.path.length - 1; i++) {
          if (i === v.pathIndex && v.segmentProgress > 0) continue;
          const a = v.path[i];
          const b = v.path[i + 1];
          if (!a || !b) continue;
          const seg = nextSegs.find((s) => s.id === edgeKey(a, b));
          if (!seg || seg.status === 'closed') continue;
          seg.status = 'closed';
          seg.manualOverride = true;
          seg.isSimulated = true;
          if (planMultiStopRoute(a, [dest], nextSegs)) {
            target = seg;
            break;
          }
          seg.status = 'open';
          seg.manualOverride = false;
        }
        if (target) break;
      }

      if (!target) {
        const open = nextSegs.filter((s) => !isSegmentBlocked(s));
        if (open.length === 0) {
          showToast('Every road is already closed.');
          return;
        }
        target = open[0];
        if (target) {
          target.status = 'closed';
          target.manualOverride = true;
          target.isSimulated = true;
        }
      }

      if (target) {
        set({ segments: nextSegs });
        pushEvent(
          'weather',
          'simulated_flood',
          `[SIMULATED] Flash flood closed ${SEED_LOCATIONS[target.fromId]?.name ?? target.fromId} to ${SEED_LOCATIONS[target.toId]?.name ?? target.toId}.`,
          { isSimulated: true },
        );
        replanAffectedVehicles();
        get().dispatchPending();
      }
    },

    chaosBreakTruck: () => {
      const state = get();
      const v = state.vehicles.find((x) => x.status === 'enroute');
      if (!v) {
        showToast('No truck is moving yet. Send a request first.');
        return;
      }

      const loaded = v.nextStop >= 1;
      const nextInventory: InventoryMap = JSON.parse(
        JSON.stringify(state.inventory),
      ) as InventoryMap;
      const nextOrders = state.orders.map((o) => ({ ...o, why: [...o.why] }));
      const nextVehicles = state.vehicles.map((veh) =>
        veh.id === v.id ? { ...veh, status: 'broken' as const, currentOrderId: null } : veh,
      );

      const ord = nextOrders.find((o) => o.id === v.currentOrderId);
      if (ord) {
        if (!loaded && ord.assignedHubId) {
          const hubInv = nextInventory[ord.assignedHubId];
          if (hubInv) hubInv[ord.needType] += ord.units;
        }
        ord.status = 'pending';
        ord.assignedVehicleId = null;
        ord.priorityBoost += 5;
        ord.why.push(
          `Dispatcher [SIMULATED]: ${v.id} broke down (${loaded ? 'load written off' : 'stock released to hub'}). Priority +5.`,
        );
      }

      set({ vehicles: nextVehicles, orders: nextOrders, inventory: nextInventory });
      pushEvent(
        'dispatcher',
        'simulated_breakdown',
        `[SIMULATED] ${v.id} broke down. Re-dispatching ${ord ? `#${ord.orderNumber}` : 'order'} with healthy truck.`,
        { orderId: ord?.id, vehicleId: v.id, isSimulated: true },
      );
      get().dispatchPending();
    },

    chaosEmptyHub: () => {
      const state = get();
      const activeOrd = state.orders.find((o) => o.status === 'assigned' && o.assignedHubId);
      const hubId: LocationId = activeOrd?.assignedHubId ?? 'H';
      const nextInventory: InventoryMap = JSON.parse(
        JSON.stringify(state.inventory),
      ) as InventoryMap;
      nextInventory[hubId] = { water: 0, food: 0, medicine: 0, rescue: 0, shelter: 0 };

      set({ inventory: nextInventory });
      pushEvent(
        'inventory',
        'simulated_hub_empty',
        `[SIMULATED] ${SEED_LOCATIONS[hubId]?.name ?? hubId} warehouse is out of stock. Future orders will route from other hubs.`,
        { isSimulated: true },
      );
      get().dispatchPending();
    },

    restockAll: () => {
      set({ inventory: cloneInventory() });
      pushEvent('inventory', 'restock', 'All warehouses restocked to starting levels.');
      get().dispatchPending();
    },

    resetNetwork: () => {
      demoTimers.forEach(clearTimeout);
      demoTimers = [];
      const state = get();
      const updated = recomputeWeatherRisks(
        cloneLocations(),
        createSeedSegments(),
        state.rawWeather,
        false,
      );
      set({
        locations: updated.locations,
        segments: updated.segments,
        inventory: cloneInventory(),
        vehicles: createSeedVehicles(),
        orders: [],
        nextOrderNum: 1,
        simHours: 6,
        drillOn: false,
        reroutes: 0,
        avoidedLegs: 0,
        demoRunning: false,
        clarifyingQuestion: null,
        openWhyIds: {},
        events: [
          {
            id: makeId('ev'),
            agentName: 'system',
            orderId: null,
            vehicleId: null,
            eventType: 'reset',
            reasoning: 'Network reset. Five trucks idle at three warehouses.',
            createdAtHours: 6,
          },
        ],
      });
    },

    runDemo: () => {
      const state = get();
      if (state.demoRunning) return;
      if (state.orders.length > 0) {
        showToast('Press Reset first, then run the 40s demo from a clean start.');
        return;
      }
      set({ demoRunning: true });
      const steps: [number, () => void][] = [
        [400, () => get().setDrill(true)],
        [2000, () => void get().submitRequest(SAMPLE_REQUESTS[0].text)],
        [3400, () => void get().submitRequest(SAMPLE_REQUESTS[1].text)],
        [4800, () => void get().submitRequest(SAMPLE_REQUESTS[2].text)],
        [6200, () => void get().submitRequest(SAMPLE_REQUESTS[3].text)],
        [11500, () => get().chaosFloodRoad()],
        [16500, () => get().chaosBreakTruck()],
        [20500, () => get().chaosEmptyHub()],
        [22000, () => void get().submitRequest(DEMO_EXTRA_REQUEST)],
        [
          38000,
          () => {
            set({ demoRunning: false });
            showToast('Demo finished. Try the controls yourself.');
          },
        ],
      ];
      demoTimers = steps.map(([ms, fn]) => setTimeout(fn, ms));
    },

    bumpOrder: (orderId) => {
      const role = get().role;
      if (role !== 'admin' && role !== 'coordinator') {
        showToast('Coordinator or Admin role required.');
        return;
      }
      set((s) => ({
        orders: s.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                priorityBoost: o.priorityBoost + 10,
                why: [
                  ...o.why,
                  'Coordinator moved this order to the front of the queue (+10 priority).',
                ],
              }
            : o,
        ),
      }));
      recordAudit('move_to_front', 'orders', orderId, 'Priority boosted by +10');
      pushEvent(
        'dispatcher',
        'coordinator_bump',
        'Coordinator moved order to the front of the queue.',
        { orderId },
      );
      get().dispatchPending();
    },

    approveAirdrop: (orderId) => {
      const role = get().role;
      if (role !== 'admin' && role !== 'coordinator') {
        showToast('Coordinator or Admin role required.');
        return;
      }
      const state = get();
      const ord = state.orders.find((o) => o.id === orderId);
      if (!ord || ord.status !== 'escalated') return;

      set((s) => ({
        orders: s.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: 'delivered',
                deliveryMethod: 'airdrop',
                deliveredAtHours: s.simHours + 1.5,
                why: [...o.why, 'Coordinator approved emergency airdrop.'],
              }
            : o,
        ),
        vehicles: s.vehicles.map((v) =>
          v.currentOrderId === orderId
            ? { ...v, status: 'idle', currentOrderId: null, stops: [], nextStop: 0 }
            : v,
        ),
      }));
      recordAudit(
        'approve_airdrop',
        'orders',
        orderId,
        `Airdrop approved for ${ord.peopleCount} people`,
      );
      pushEvent(
        'dispatcher',
        'airdrop_approved',
        `Coordinator approved an airdrop for #${ord.orderNumber}. ${ord.peopleCount} people in ${SEED_LOCATIONS[ord.locationId]?.name ?? ord.locationId} supplied by air.`,
        { orderId },
      );
      get().dispatchPending();
    },

    approveApproximateLocation: (orderId) => {
      const role = get().role;
      if (role !== 'admin' && role !== 'coordinator') {
        showToast('Coordinator or Admin role required.');
        return;
      }
      const ord = get().orders.find((o) => o.id === orderId);
      if (!ord || !ord.needsLocationApproval) return;
      set((s) => ({
        orders: s.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                needsLocationApproval: false,
                why: [
                  ...o.why,
                  `Coordinator confirmed approximate location snapped to ${SEED_LOCATIONS[o.locationId]?.name ?? o.locationId}.`,
                ],
              }
            : o,
        ),
      }));
      recordAudit(
        'approve_location',
        'orders',
        orderId,
        `Confirmed snapped location ${ord.locationId}`,
      );
      pushEvent(
        'intake',
        'location_approved',
        `Coordinator confirmed approximate location for #${ord.orderNumber}.`,
        { orderId },
      );
      get().dispatchPending();
    },

    overrideDispatch: (orderId, vehicleId, hubId) => {
      const role = get().role;
      if (role !== 'admin' && role !== 'coordinator') {
        showToast('Coordinator or Admin role required.');
        return;
      }
      const state = get();
      const ord = state.orders.find((o) => o.id === orderId);
      const veh = state.vehicles.find((v) => v.id === vehicleId && v.status === 'idle');
      if (!ord || !veh) {
        showToast('Selected truck must be idle.');
        return;
      }
      if ((state.inventory[hubId]?.[ord.needType] ?? 0) < ord.units) {
        showToast(`${SEED_LOCATIONS[hubId]?.name ?? hubId} does not have enough stock.`);
        return;
      }
      const route = planMultiStopRoute(
        veh.currentLocationId,
        [hubId, ord.locationId],
        state.segments,
      );
      if (!route) {
        showToast('No safe road route for manual override.');
        return;
      }

      const nextInventory: InventoryMap = JSON.parse(
        JSON.stringify(state.inventory),
      ) as InventoryMap;
      const hubInv = nextInventory[hubId];
      if (hubInv) hubInv[ord.needType] -= ord.units;

      set((s) => ({
        inventory: nextInventory,
        orders: s.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: 'assigned',
                assignedVehicleId: vehicleId,
                assignedHubId: hubId,
                assignedAtHours: s.simHours,
                why: [
                  ...o.why,
                  `Coordinator override: dispatched ${vehicleId} via ${SEED_LOCATIONS[hubId]?.name ?? hubId}.`,
                ],
              }
            : o,
        ),
        vehicles: s.vehicles.map((v) =>
          v.id === vehicleId
            ? {
                ...v,
                status: 'enroute',
                currentOrderId: orderId,
                stops: [hubId, ord.locationId],
                nextStop: v.currentLocationId === hubId ? 1 : 0,
                path: route.path,
                pathIndex: 0,
                segmentProgress: 0,
              }
            : v,
        ),
      }));

      recordAudit('override_dispatch', 'orders', orderId, `Forced ${vehicleId} from ${hubId}`);
      pushEvent(
        'dispatcher',
        'manual_override',
        `Coordinator overrode dispatch for #${ord.orderNumber}: assigned ${vehicleId} via ${SEED_LOCATIONS[hubId]?.name ?? hubId}.`,
        { orderId, vehicleId },
      );
    },

    toggleRoadManual: (segmentId) => {
      const role = get().role;
      if (role !== 'admin' && role !== 'coordinator') {
        showToast('Coordinator or Admin role required to close/reopen roads.');
        return;
      }
      const state = get();
      const seg = state.segments.find((s) => s.id === segmentId);
      if (!seg) return;

      const nextStatus = seg.status === 'closed' ? 'open' : 'closed';
      set((s) => ({
        segments: s.segments.map((item) =>
          item.id === segmentId ? { ...item, status: nextStatus, manualOverride: true } : item,
        ),
      }));

      recordAudit(
        nextStatus === 'closed' ? 'manual_close_road' : 'manual_reopen_road',
        'road_segments',
        segmentId,
        `Road ${segmentId} manually set to ${nextStatus}`,
      );
      pushEvent(
        'route',
        'manual_road_override',
        `Coordinator manually set road ${SEED_LOCATIONS[seg.fromId]?.name ?? seg.fromId}–${SEED_LOCATIONS[seg.toId]?.name ?? seg.toId} to ${nextStatus.toUpperCase()}.`,
      );
      replanAffectedVehicles();
      get().dispatchPending();
    },

    initRealtime: () => {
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
    },
  };
});
