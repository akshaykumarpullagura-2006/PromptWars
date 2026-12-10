import { z } from 'https://esm.sh/zod@3.24.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getServiceClient } from '../_shared/supabase.ts';
import { findShortestSafeRoute, type DbSegment } from '../_shared/domain.ts';

const DispatchSchema = z.object({
  action: z.enum(['dispatch_pending', 'handle_breakdown']).default('dispatch_pending'),
  vehicle_id: z.string().optional(),
  loaded: z.boolean().optional().default(false),
  is_simulated: z.boolean().optional().default(false),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const body = await req.json();
    const parsed = DispatchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ error: 'Invalid input', details: parsed.error.flatten() }, 400);
    }

    const supabase = getServiceClient();

    if (parsed.data.action === 'handle_breakdown') {
      if (!parsed.data.vehicle_id) {
        return jsonResponse({ error: 'vehicle_id is required for breakdown' }, 400);
      }

      const { data: veh } = await supabase
        .from('vehicles')
        .select('*')
        .eq('id', parsed.data.vehicle_id)
        .single();

      if (!veh) return jsonResponse({ error: 'Vehicle not found' }, 404);

      if (veh.current_order_id) {
        const { data: ord } = await supabase
          .from('orders')
          .select('*')
          .eq('id', veh.current_order_id)
          .single();

        if (ord) {
          if (!parsed.data.loaded && ord.assigned_hub_id) {
            await supabase.rpc('release_inventory_stock', {
              p_hub_id: ord.assigned_hub_id,
              p_category: ord.need_type,
              p_units: ord.units,
            });
          }
          await supabase
            .from('orders')
            .update({
              status: 'pending',
              assigned_vehicle_id: null,
              priority_boost: (ord.priority_boost ?? 0) + 5,
            })
            .eq('id', ord.id);

          await supabase
            .from('assignments')
            .update({ status: 'broken' })
            .eq('order_id', ord.id)
            .eq('status', 'active');

          await supabase.from('agent_events').insert({
            agent_name: 'dispatcher',
            order_id: ord.id,
            vehicle_id: veh.id,
            event_type: 'vehicle_breakdown',
            reasoning: `Dispatcher: ${veh.id} broke down (${parsed.data.loaded ? 'load written off' : 'stock released to hub'}). Re-queued order with +5 priority boost.`,
            is_simulated: parsed.data.is_simulated,
          });
        }
      }

      await supabase
        .from('vehicles')
        .update({ status: 'broken', current_order_id: null })
        .eq('id', veh.id);

      return jsonResponse({ handled: true, vehicle_id: veh.id });
    }

    const { data: pendingOrders } = await supabase
      .from('orders')
      .select('*')
      .eq('status', 'pending')
      .eq('needs_location_approval', false)
      .order('priority_score', { ascending: false });

    const { data: idleVehicles } = await supabase
      .from('vehicles')
      .select('*')
      .eq('status', 'idle');

    const { data: inventoryRows } = await supabase.from('inventory').select('*');
    const { data: segments } = await supabase
      .from('road_segments')
      .select('id, from_id, to_id, km, status, manual_override, risk');

    const dbSegs = (segments ?? []) as DbSegment[];
    const availableVehicles = [...(idleVehicles ?? [])];
    const dispatched: string[] = [];

    const sorted = (pendingOrders ?? []).slice().sort((a, b) => {
      const waitA = (Date.now() - new Date(a.created_at).getTime()) / 3600000;
      const waitB = (Date.now() - new Date(b.created_at).getTime()) / 3600000;
      return b.priority_score + b.priority_boost + waitB * 0.4 - (a.priority_score + a.priority_boost + waitA * 0.4);
    });

    for (const ord of sorted) {
      if (availableVehicles.length === 0) break;

      const hubsWithStock = (inventoryRows ?? [])
        .filter((inv) => inv.category === ord.need_type && inv.quantity >= ord.units)
        .map((inv) => inv.hub_id as string);

      if (hubsWithStock.length === 0) continue;

      let best: {
        vehIdx: number;
        vehId: string;
        hubId: string;
        path: string[];
        km: number;
        cost: number;
        avoided: string[];
      } | null = null;

      for (let i = 0; i < availableVehicles.length; i++) {
        const v = availableVehicles[i];
        for (const hubId of hubsWithStock) {
          const leg1 = findShortestSafeRoute(v.current_location_id, hubId, dbSegs);
          const leg2 = findShortestSafeRoute(hubId, ord.location_id, dbSegs);
          if (!leg1 || !leg2) continue;
          const totalCost = leg1.cost + leg2.cost;
          if (!best || totalCost < best.cost) {
            best = {
              vehIdx: i,
              vehId: v.id,
              hubId,
              path: [...leg1.path, ...leg2.path.slice(1)],
              km: leg1.km + leg2.km,
              cost: totalCost,
              avoided: Array.from(new Set([...leg1.avoided, ...leg2.avoided])),
            };
          }
        }
      }

      if (!best) {
        await supabase.from('orders').update({ status: 'escalated' }).eq('id', ord.id);
        await supabase.from('agent_events').insert({
          agent_name: 'route',
          order_id: ord.id,
          event_type: 'order_escalated',
          reasoning: `Route: No safe road reaches ${ord.location_id}. Escalated for coordinator airdrop approval.`,
          is_simulated: parsed.data.is_simulated,
        });
        continue;
      }

      const { data: resData } = await supabase.rpc('reserve_inventory_stock', {
        p_hub_id: best.hubId,
        p_category: ord.need_type,
        p_units: ord.units,
      });
      const reserved = Array.isArray(resData) ? resData[0] : resData;
      if (!reserved?.success) continue;

      availableVehicles.splice(best.vehIdx, 1);

      await supabase
        .from('orders')
        .update({
          status: 'assigned',
          assigned_vehicle_id: best.vehId,
          assigned_hub_id: best.hubId,
          assigned_at: new Date().toISOString(),
        })
        .eq('id', ord.id);

      await supabase
        .from('vehicles')
        .update({
          status: 'enroute',
          current_order_id: ord.id,
          path: best.path,
          path_index: 0,
          segment_progress: 0,
          stops: [best.hubId, ord.location_id],
          next_stop: 0,
        })
        .eq('id', best.vehId);

      await supabase.from('assignments').insert({
        order_id: ord.id,
        vehicle_id: best.vehId,
        hub_id: best.hubId,
        path: best.path,
        km: best.km,
        eta_hours: Number((best.km / 40).toFixed(2)),
        avoided_segments: best.avoided,
        status: 'active',
        is_simulated: parsed.data.is_simulated,
      });

      await supabase.from('agent_events').insert({
        agent_name: 'dispatcher',
        order_id: ord.id,
        vehicle_id: best.vehId,
        event_type: 'order_dispatched',
        reasoning: `Dispatcher: sent ${best.vehId} from hub ${best.hubId} via ${best.path.join(' -> ')} (${best.km} km).`,
        is_simulated: parsed.data.is_simulated,
      });

      dispatched.push(ord.id);
    }

    return jsonResponse({ dispatched_count: dispatched.length, dispatched_orders: dispatched });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Internal error' }, 500);
  }
});

