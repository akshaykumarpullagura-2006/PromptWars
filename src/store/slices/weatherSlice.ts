import { WEATHER_BATCH_SIZE, WEATHER_FETCH_TIMEOUT_MS } from '../../lib/domain/config';
import { SEED_LOCATIONS } from '../../lib/domain/network';
import { isSegmentBlocked } from '../../lib/domain/scoring';
import type { LocationId } from '../../lib/domain/types';
import { getLocationName, recomputeWeatherRisks } from '../helpers';
import type { RawWeather, ReliefSliceCreator, ReliefState, WeatherSlice } from '../types';

async function fetchWeatherBatch(ids: string[]): Promise<RawWeather[]> {
  const lats = ids.map((id) => SEED_LOCATIONS[id]?.lat ?? 17).join(',');
  const lngs = ids.map((id) => SEED_LOCATIONS[id]?.lng ?? 79).join(',');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=precipitation,wind_speed_10m&daily=precipitation_sum&forecast_days=1&timezone=auto`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEATHER_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error('Open-Meteo HTTP error');
    const json = (await res.json()) as unknown;
    const arr = Array.isArray(json) ? json : [json];
    return ids.map((_, idx) => {
      const item = (arr[idx] ?? {}) as {
        current?: { precipitation?: number; wind_speed_10m?: number };
        daily?: { precipitation_sum?: number[] };
      };
      return {
        rain: item.current?.precipitation ?? 0,
        wind: item.current?.wind_speed_10m ?? 0,
        day: item.daily?.precipitation_sum?.[0] ?? 0,
      };
    });
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

async function fetchAllWeatherBatches(
  ids: string[],
  existing: Partial<Record<LocationId, RawWeather>>,
): Promise<{
  nextRaw: Partial<Record<LocationId, RawWeather>>;
  staleIds: Set<string>;
  liveCount: number;
}> {
  const nextRaw = { ...existing };
  const staleIds = new Set<string>();
  let liveCount = 0;

  for (let start = 0; start < ids.length; start += WEATHER_BATCH_SIZE) {
    const batch = ids.slice(start, start + WEATHER_BATCH_SIZE);
    try {
      const readings = await fetchWeatherBatch(batch);
      batch.forEach((id, idx) => {
        const reading = readings[idx];
        if (!reading) return;
        nextRaw[id] = reading;
        liveCount++;
      });
    } catch {
      batch.forEach((id) => {
        staleIds.add(id);
        if (!nextRaw[id]) nextRaw[id] = { rain: 0, wind: 8, day: 1 };
      });
    }
  }

  return { nextRaw, staleIds, liveCount };
}

async function loadWeatherImpl(
  set: (partial: Partial<ReliefState>) => void,
  get: () => ReliefState,
): Promise<void> {
  const ids = Object.keys(SEED_LOCATIONS);
  const { nextRaw, staleIds, liveCount } = await fetchAllWeatherBatches(ids, get().rawWeather);
  const wxStatus: 'live' | 'offline' = liveCount > 0 ? 'live' : 'offline';
  const state = get();
  const updated = recomputeWeatherRisks(state.locations, state.segments, nextRaw, state.drillOn);

  for (const loc of Object.values(updated.locations)) {
    loc.weatherStale = staleIds.has(loc.id);
  }

  const topLoc = Object.values(updated.locations).sort((a, b) => b.risk - a.risk)[0];
  set({
    rawWeather: nextRaw,
    wxStatus,
    weatherLastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    weatherStaleCount: staleIds.size,
    locations: updated.locations,
    segments: updated.segments,
  });

  const msg =
    wxStatus === 'live'
      ? `Open-Meteo live sync: ${liveCount}/${ids.length} locations (${staleIds.size} stale).`
      : 'Open-Meteo unavailable, using default readings.';
  get().pushEvent(
    'weather',
    'weather_sync',
    `${msg} Highest risk: ${topLoc?.name ?? 'N/A'} ${topLoc?.risk ?? 0}%.`,
  );
}

function setDrillImpl(
  on: boolean,
  set: (partial: Partial<ReliefState>) => void,
  get: () => ReliefState,
): void {
  const state = get();
  const beforeClosed = new Set(state.segments.filter(isSegmentBlocked).map((s) => s.id));
  const updated = recomputeWeatherRisks(state.locations, state.segments, state.rawWeather, on);
  const afterClosed = new Set(updated.segments.filter(isSegmentBlocked).map((s) => s.id));

  const newlyClosed = updated.segments
    .filter((s) => afterClosed.has(s.id) && !beforeClosed.has(s.id))
    .map((s) => `${getLocationName(s.fromId)}-${getLocationName(s.toId)}`);

  set({ drillOn: on, locations: updated.locations, segments: updated.segments });

  if (on) {
    const top = Object.values(updated.locations)
      .sort((a, b) => b.risk - a.risk)
      .slice(0, 3);
    const closedText = newlyClosed.length ? ` Closed: ${newlyClosed.join(', ')}.` : '';
    get().pushEvent(
      'weather',
      'cyclone_drill_on',
      `Cyclone drill ON (SIMULATED). Highest risk: ${top.map((t) => `${t.name} ${t.risk}%`).join(', ')}.${closedText}`,
      { isSimulated: true },
    );
  } else {
    get().pushEvent('weather', 'cyclone_drill_off', 'Cyclone drill OFF. Restored live weather.', {
      isSimulated: false,
    });
  }

  get().replanAffectedVehicles();
  get().dispatchPending();
}

export const createWeatherSlice: ReliefSliceCreator<WeatherSlice> = (set, get) => ({
  rawWeather: {},
  wxStatus: 'loading',
  weatherLastUpdated: null,
  weatherStaleCount: 0,
  drillOn: false,
  loadWeather: () => loadWeatherImpl(set, get),
  setDrill: (on) => setDrillImpl(on, set, get),
});
