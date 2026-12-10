import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getServiceClient } from '../_shared/supabase.ts';
import { computeLocationRisk } from '../_shared/domain.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabase = getServiceClient();
    const { data: locations, error: locErr } = await supabase
      .from('locations')
      .select('id, name, lat, lng');

    if (locErr || !locations || locations.length === 0) {
      return jsonResponse({ error: 'Failed to load locations' }, 500);
    }

    const lats = locations.map((l) => l.lat).join(',');
    const lngs = locations.map((l) => l.lng).join(',');
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=precipitation,wind_speed_10m&daily=precipitation_sum&forecast_days=1&timezone=auto`;

    let source: 'open-meteo' | 'fallback' = 'open-meteo';
    let wxArray: Array<{
      current?: { precipitation?: number; wind_speed_10m?: number };
      daily?: { precipitation_sum?: number[] };
    }> = [];

    try {
      const controller = new AbortController();
      const to = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(to);
      if (!res.ok) throw new Error('Open-Meteo non-200');
      const json = await res.json();
      wxArray = Array.isArray(json) ? json : [json];
    } catch {
      source = 'fallback';
      wxArray = locations.map(() => ({
        current: { precipitation: 0, wind_speed_10m: 8 },
        daily: { precipitation_sum: [1] },
      }));
    }

    const riskByLoc: Record<string, number> = {};
    const readingsToInsert = [];

    for (let i = 0; i < locations.length; i++) {
      const loc = locations[i];
      const wx = wxArray[i] ?? {};
      const rain = Number(wx.current?.precipitation ?? 0);
      const wind = Number(wx.current?.wind_speed_10m ?? 0);
      const dayRain = Number(wx.daily?.precipitation_sum?.[0] ?? 0);
      const risk = computeLocationRisk(rain, dayRain, wind);
      riskByLoc[loc.id] = risk;

      readingsToInsert.push({
        location_id: loc.id,
        precipitation_mm: rain,
        wind_speed_kmh: wind,
        daily_precipitation_mm: dayRain,
        computed_risk: risk,
        source,
      });

      await supabase
        .from('locations')
        .update({ risk, last_weather_at: new Date().toISOString() })
        .eq('id', loc.id);
    }

    await supabase.from('weather_readings').insert(readingsToInsert);

    const { data: segments } = await supabase
      .from('road_segments')
      .select('id, from_id, to_id, status, manual_override');

    const closedSegments: string[] = [];
    const reopenedSegments: string[] = [];

    for (const seg of segments ?? []) {
      const rA = riskByLoc[seg.from_id] ?? 0;
      const rB = riskByLoc[seg.to_id] ?? 0;
      const segRisk = Math.round((rA + rB) / 2);

      if (seg.manual_override) {
        await supabase.from('road_segments').update({ risk: segRisk }).eq('id', seg.id);
        continue;
      }

      const nextStatus = segRisk >= 85 ? 'closed' : segRisk >= 50 ? 'risky' : 'open';
      if (seg.status !== 'closed' && nextStatus === 'closed') closedSegments.push(seg.id);
      if (seg.status === 'closed' && nextStatus !== 'closed') reopenedSegments.push(seg.id);

      await supabase
        .from('road_segments')
        .update({ risk: segRisk, status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', seg.id);
    }

    const topLoc = locations
      .map((l) => ({ name: l.name, risk: riskByLoc[l.id] ?? 0 }))
      .sort((a, b) => b.risk - a.risk)[0];

    await supabase.from('agent_events').insert({
      agent_name: 'weather',
      event_type: 'weather_sync',
      reasoning: `Weather (${source}): updated ${locations.length} locations. Highest risk: ${topLoc?.name ?? 'N/A'} (${topLoc?.risk ?? 0}%).${closedSegments.length ? ` Closed: ${closedSegments.join(', ')}.` : ''}${reopenedSegments.length ? ` Reopened: ${reopenedSegments.join(', ')}.` : ''}`,
    });

    return jsonResponse({
      source,
      risks: riskByLoc,
      closed_segments: closedSegments,
      reopened_segments: reopenedSegments,
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Internal error' }, 500);
  }
});

