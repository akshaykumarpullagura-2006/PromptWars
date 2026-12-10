/**
 * Centralized domain and simulation constants for ReliefSwarm.
 * Eliminates magic numbers across scoring, routing, weather, and simulation modules.
 */

export const TRUCK_SPEED_KMH = 40;
export const SIM_RATE_HOURS_PER_SEC = 0.5;
export const MAX_ANIMATION_DT_SEC = 0.15;
export const DISPATCH_POLL_INTERVAL_MS = 1000;

export const WEATHER_BATCH_SIZE = 25;
export const WEATHER_FETCH_TIMEOUT_MS = 6000;
export const SUPABASE_INVOKE_TIMEOUT_MS = 3000;
export const TOAST_DURATION_MS = 4000;

export const RISKY_ROAD_THRESHOLD = 50;
export const CLOSED_ROAD_THRESHOLD = 85;

export const MAX_UNITS_PER_ORDER = 40;
export const PEOPLE_PER_UNIT = 5;
export const DEFAULT_ASSUMED_PEOPLE = 25;
export const MAX_PEOPLE_COUNT = 5000;
export const MIN_CONFIDENCE_THRESHOLD = 0.6;

export const COORDINATOR_BUMP_PRIORITY = 10;
export const BREAKDOWN_PRIORITY_BOOST = 5;
export const WAIT_TIME_WEIGHT_PER_HOUR = 0.4;
export const AIRDROP_ETA_HOURS = 1.5;

export const MAX_EVENTS_LOG = 100;
export const MAX_AUDIT_LOG = 100;
export const DEFAULT_SIM_START_HOUR = 6;
