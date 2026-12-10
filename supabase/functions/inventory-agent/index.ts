import { z } from 'https://esm.sh/zod@3.24.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getServiceClient } from '../_shared/supabase.ts';

const InventoryActionSchema = z.object({
  action: z.enum(['reserve', 'release', 'check_low_stock']),
  hub_id: z.enum(['H', 'W', 'V']).optional(),
  category: z.enum(['water', 'food', 'medicine', 'rescue', 'shelter']).optional(),
  units: z.number().int().min(1).max(1000).optional(),
  order_id: z.string().uuid().optional(),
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
    const parsed = InventoryActionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ error: 'Invalid input', details: parsed.error.flatten() }, 400);
    }

    const supabase = getServiceClient();
    const { action, hub_id, category, units, order_id, is_simulated } = parsed.data;

    if (action === 'reserve') {
      if (!hub_id || !category || !units) {
        return jsonResponse({ error: 'hub_id, category, and units are required' }, 400);
      }

      const { data, error } = await supabase.rpc('reserve_inventory_stock', {
        p_hub_id: hub_id,
        p_category: category,
        p_units: units,
      });
      if (error) return jsonResponse({ error: error.message }, 500);

      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.success) {
        return jsonResponse({ success: false, remaining: row?.remaining ?? 0 }, 409);
      }

      await supabase.from('agent_events').insert({
        agent_name: 'inventory',
        order_id: order_id ?? null,
        event_type: row.low_stock ? 'low_stock_alert' : 'stock_reserved',
        reasoning: `Inventory: hub ${hub_id} reserved ${units} units of ${category} (${row.remaining} remaining${row.low_stock ? `, LOW STOCK <= ${row.reorder_level}` : ''}).`,
        is_simulated,
      });

      return jsonResponse({ success: true, ...row });
    }

    if (action === 'release') {
      if (!hub_id || !category || !units) {
        return jsonResponse({ error: 'hub_id, category, and units are required' }, 400);
      }
      const { data: newQty, error } = await supabase.rpc('release_inventory_stock', {
        p_hub_id: hub_id,
        p_category: category,
        p_units: units,
      });
      if (error) return jsonResponse({ error: error.message }, 500);

      await supabase.from('agent_events').insert({
        agent_name: 'inventory',
        order_id: order_id ?? null,
        event_type: 'stock_released',
        reasoning: `Inventory: released ${units} units of ${category} back to hub ${hub_id} (now ${newQty}).`,
        is_simulated,
      });

      return jsonResponse({ success: true, quantity: newQty });
    }

    const { data: items } = await supabase.from('inventory').select('*');
    const lowItems = (items ?? []).filter((i) => i.quantity <= i.reorder_level);
    return jsonResponse({ low_stock_items: lowItems });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Internal error' }, 500);
  }
});

