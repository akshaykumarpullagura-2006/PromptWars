import { z } from 'https://esm.sh/zod@3.24.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getServiceClient } from '../_shared/supabase.ts';
import { findShortestSafeRoute, type DbSegment } from '../_shared/domain.ts';

const RouteRequestSchema = z.object({
  action: z.enum(['plan', 'replan_active']).default('plan'),
  from_id: z.enum(['H', 'W', 'V', 'S', 'K', 'B', 'E', 'R']).optional(),
  to_id: z.enum(['H', 'W', 'V', 'S', 'K', 'B', 'E', 'R']).optional(),
  is_simulated: z.boolean().optional().default(false),
});

async function tryOrsDirections(
  fromCoords: [number, number],
  toCoords: [number, number],
): Promise<{ km: number; etaHours: number } | null> {
  const orsKey = Deno.env.get('ORS_API_KEY');
  if (!orsKey) return null;
  try {
    const controller = new AbortController();
    const to = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://api.openrouteservice.org/v2/directions/driving-hgv', {
      method: 'POST',
      headers: {
        Authorization: orsKey,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({ coordinates: [fromCoords, toCoords] }),
    });
    clearTimeout(to);
    if (!res.ok) return null;
    const json = await res.json();
    const summary = json?.routes?.[0]?.summary;
    if (!summary) return null;
    return {
      km: Math.round(summary.distance / 1000),
      etaHours: Number((summary.duration / 3600).toFixed(2)),
    };
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const body = await req.json();
    const parsed = RouteRequestSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ error: 'Invalid input', details: parsed.error.flatten() }, 400);
    }

    const supabase = getServiceClient();
    const { data: segments } = await supabase
      .from('road_segments')
      .select('id, from_id, to_id, km, status, manual_override, risk');

    const dbSegs = (segments ?? []) as DbSegment[];

    if (parsed.data.action === 'plan') {
      if (!parsed.data.from_id || !parsed.data.to_id) {
        return jsonResponse({ error: 'from_id and to_id required for plan' }, 400);
      }
      const route = findShortestSafeRoute(parsed.data.from_id, parsed.data.to_id, dbSegs);
      if (!route) {
        return jsonResponse({ reachable: false, route: null }, 200);
      }

      let etaHours = Number((route.km / 40).toFixed(2));
      let routingSource = 'dijkstra';

      const { data: locs } = await supabase
        .from('locations')
        .select('id, lat, lng')
        .in('id', [parsed.data.from_id, parsed.data.to_id]);

      const fromLoc = locs?.find((l) => l.id === parsed.data.from_id);
      const toLoc = locs?.find((l) => l.id === parsed.data.to_id);
      if (fromLoc && toLoc) {
        const ors = await tryOrsDirections([fromLoc.lng, fromLoc.lat], [toLoc.lng, toLoc.lat]);
        if (ors) {
          etaHours = ors.etaHours;
          routingSource = 'openrouteservice+dijkstra';
        }
      }

      return jsonResponse({
        reachable: true,
        routing_source: routingSource,
        path: route.path,
        km: route.km,
        eta_hours: etaHours,
        avoided_segments: route.avoided,
      });
    }

    const { data: activeAssignments } = await supabase
      .from('assignments')
      .select('id, order_id, vehicle_id, hub_id, path')
      .eq('status', 'active');

    let replanned = 0;
    let escalated = 0;

    for (const asgn of activeAssignments ?? []) {
      const path = (asgn.path as string[]) ?? [];
      let blocked = false;
      for (let i = 0; i < path.length - 1; i++) {
        const seg = dbSegs.find(
          (s) =>
            (s.from_id === path[i] && s.to_id === path[i + 1]) ||
            (s.from_id === path[i + 1] && s.to_id === path[i]),
        );
        if (seg && (seg.status === 'closed' || (!seg.manual_override && seg.risk >= 85))) {
          blocked = true;
          break;
        }
      }
      if (!blocked) continue;

      const { data: veh } = await supabase
        .from('vehicles')
        .select('id, current_location_id')
        .eq('id', asgn.vehicle_id)
        .single();

      const dest = path[path.length - 1];
      const start = veh?.current_location_id ?? path[0];
      const newRoute = dest ? findShortestSafeRoute(start, dest, dbSegs) : null;

      if (newRoute) {
        await supabase.from('assignments').update({ status: 'replanned' }).eq('id', asgn.id);
        await supabase.from('assignments').insert({
          order_id: asgn.order_id,
          vehicle_id: asgn.vehicle_id,
          hub_id: asgn.hub_id,
          path: newRoute.path,
          km: newRoute.km,
          eta_hours: Number((newRoute.km / 40).toFixed(2)),
          avoided_segments: newRoute.avoided,
          status: 'active',
          is_simulated: parsed.data.is_simulated,
        });
        await supabase
          .from('vehicles')
          .update({ path: newRoute.path, path_index: 0, segment_progress: 0, status: 'enroute' })
          .eq('id', asgn.vehicle_id);

        replanned++;
        await supabase.from('agent_events').insert({
          agent_name: 'route',
          order_id: asgn.order_id,
          vehicle_id: asgn.vehicle_id,
          event_type: 'route_replanned',
          reasoning: `Route: re-planned ${asgn.vehicle_id} mid-trip via ${newRoute.path.join(' -> ')} (${newRoute.km} km).`,
          is_simulated: parsed.data.is_simulated,
        });
      } else {
        await supabase.from('orders').update({ status: 'escalated' }).eq('id', asgn.order_id);
        await supabase.from('vehicles').update({ status: 'holding' }).eq('id', asgn.vehicle_id);
        escalated++;
        await supabase.from('agent_events').insert({
          agent_name: 'route',
          order_id: asgn.order_id,
          vehicle_id: asgn.vehicle_id,
          event_type: 'order_escalated',
          reasoning: `Route: ${asgn.vehicle_id} holding at ${start}. No safe road reaches ${dest}. Coordinator approval required.`,
          is_simulated: parsed.data.is_simulated,
        });
      }
    }

    return jsonResponse({ replanned, escalated });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Internal error' }, 500);
  }
});

