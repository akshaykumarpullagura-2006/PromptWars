// Generates supabase/migrations/202612100004_expand_60_districts.sql from verified JSON
import fs from 'node:fs/promises';
import path from 'node:path';

function sqlStr(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}

async function main() {
  const locJson = JSON.parse(
    await fs.readFile(path.resolve('src/lib/domain/locations.generated.json'), 'utf8'),
  );
  const roadJson = JSON.parse(
    await fs.readFile(path.resolve('src/lib/domain/roads.generated.json'), 'utf8'),
  );

  const lines = [];
  lines.push(
    `-- Expansion Migration: All 33 Telangana + 26 Andhra Pradesh District HQs + Bhadrachalam (60 locations, 9 hubs, 129 road segments)`,
  );
  lines.push(`-- Source: ${locJson.source}`);
  lines.push(`-- Retrieved at: ${locJson.retrievedAt}`);
  lines.push('');
  lines.push(
    `ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'Telangana';`,
  );
  lines.push(`ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS district text;`);
  lines.push(
    `ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS weather_stale boolean NOT NULL DEFAULT false;`,
  );
  lines.push(
    `ALTER TABLE public.road_segments ADD COLUMN IF NOT EXISTS distance_source text NOT NULL DEFAULT 'estimated';`,
  );
  lines.push(
    `ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS location_precision text NOT NULL DEFAULT 'exact';`,
  );
  lines.push(
    `ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS snapped_distance_km double precision;`,
  );
  lines.push(
    `ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS needs_location_approval boolean NOT NULL DEFAULT false;`,
  );
  lines.push('');
  lines.push(`CREATE TABLE IF NOT EXISTS public.geocode_cache (`);
  lines.push(`  query text PRIMARY KEY,`);
  lines.push(`  lat double precision NOT NULL,`);
  lines.push(`  lng double precision NOT NULL,`);
  lines.push(`  display_name text NOT NULL,`);
  lines.push(`  snapped_location_id text NOT NULL REFERENCES public.locations(id),`);
  lines.push(`  snapped_distance_km double precision NOT NULL,`);
  lines.push(`  created_at timestamptz NOT NULL DEFAULT now()`);
  lines.push(`);`);
  lines.push(`ALTER TABLE public.geocode_cache ENABLE ROW LEVEL SECURITY;`);
  lines.push(`DO $$ BEGIN`);
  lines.push(
    `  CREATE POLICY "geocode_cache_read_all" ON public.geocode_cache FOR SELECT USING (true);`,
  );
  lines.push(`EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  lines.push('');

  lines.push(`-- Upsert 60 locations`);
  lines.push(
    `INSERT INTO public.locations (id, name, name_te, name_hi, district, state, lat, lng, geom, is_hub, aliases, risk) VALUES`,
  );
  lines.push(
    locJson.locations
      .map((l) => {
        const aliasesSql = `ARRAY[${l.aliases.map(sqlStr).join(',')}]`;
        return `  (${sqlStr(l.id)}, ${sqlStr(l.name)}, ${sqlStr(l.name_te)}, ${sqlStr(l.name_hi)}, ${sqlStr(l.district)}, ${sqlStr(l.state)}, ${l.lat}, ${l.lng}, ST_SetSRID(ST_MakePoint(${l.lng}, ${l.lat}), 4326), ${l.isHub}, ${aliasesSql}, 0)`;
      })
      .join(',\n'),
  );
  lines.push(
    `ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, name_te = EXCLUDED.name_te, name_hi = EXCLUDED.name_hi, district = EXCLUDED.district, state = EXCLUDED.state, lat = EXCLUDED.lat, lng = EXCLUDED.lng, geom = EXCLUDED.geom, is_hub = EXCLUDED.is_hub, aliases = EXCLUDED.aliases;`,
  );
  lines.push('');

  lines.push(`-- Upsert 129 road segments`);
  lines.push(`WITH segs(id, from_id, to_id, km, distance_source) AS (VALUES`);
  lines.push(
    roadJson.segments
      .map(
        (s) =>
          `  (${sqlStr(s.id)}, ${sqlStr(s.fromId)}, ${sqlStr(s.toId)}, ${s.km}, ${sqlStr(s.distanceSource)})`,
      )
      .join(',\n'),
  );
  lines.push(`)`);
  lines.push(
    `INSERT INTO public.road_segments (id, from_id, to_id, km, geom, status, risk, distance_source)`,
  );
  lines.push(
    `SELECT s.id, s.from_id, s.to_id, s.km, ST_MakeLine(a.geom, b.geom), 'open', 0, s.distance_source`,
  );
  lines.push(`FROM segs s`);
  lines.push(`JOIN public.locations a ON a.id = s.from_id`);
  lines.push(`JOIN public.locations b ON b.id = s.to_id`);
  lines.push(
    `ON CONFLICT (id) DO UPDATE SET km = EXCLUDED.km, geom = EXCLUDED.geom, distance_source = EXCLUDED.distance_source;`,
  );
  lines.push('');

  lines.push(`-- Seed inventory for all 27 hubs`);
  const hubs = [
    'H',
    'W',
    'V',
    'TG_KRM',
    'TG_NZB',
    'AP_GNT',
    'AP_KNL',
    'AP_TPT',
    'AP_VSP',
    'KA_BLR',
    'KA_KLB',
    'KA_DWD',
    'KA_MNG',
    'TN_CHN',
    'KL_KOC',
    'MH_MUM',
    'MH_NGP',
    'GJ_AMD',
    'MP_BPL',
    'CG_RPR',
    'OD_BBS',
    'WB_KOL',
    'BR_PAT',
    'RJ_JPR',
    'UP_LKO',
    'DL_DEL',
    'AS_GHY',
  ];
  const cats = [
    ['water', 220, 35],
    ['food', 220, 35],
    ['medicine', 100, 20],
    ['rescue', 20, 5],
    ['shelter', 30, 8],
  ];
  const invValues = [];
  for (const h of hubs) {
    for (const [cat, qty, reord] of cats) {
      invValues.push(`  (${sqlStr(h)}, ${sqlStr(cat)}, ${qty}, ${reord})`);
    }
  }
  lines.push(`INSERT INTO public.inventory (hub_id, category, quantity, reorder_level) VALUES`);
  lines.push(invValues.join(',\n'));
  lines.push(`ON CONFLICT (hub_id, category) DO NOTHING;`);
  lines.push('');

  lines.push(`-- Seed 20 vehicles (2-3 per hub across all 9 hubs)`);
  const vehs = [
    ['V1', 'H'],
    ['V2', 'H'],
    ['V6', 'H'],
    ['V3', 'W'],
    ['V7', 'W'],
    ['V4', 'V'],
    ['V5', 'V'],
    ['V8', 'V'],
    ['V9', 'TG_KRM'],
    ['V10', 'TG_KRM'],
    ['V11', 'TG_NZB'],
    ['V12', 'TG_NZB'],
    ['V13', 'AP_GNT'],
    ['V14', 'AP_GNT'],
    ['V15', 'AP_KNL'],
    ['V16', 'AP_KNL'],
    ['V17', 'AP_TPT'],
    ['V18', 'AP_TPT'],
    ['V19', 'AP_VSP'],
    ['V20', 'AP_VSP'],
    ['V21', 'KA_BLR'],
    ['V22', 'KA_BLR'],
    ['V23', 'KA_KLB'],
    ['V24', 'KA_KLB'],
    ['V25', 'KA_DWD'],
    ['V26', 'KA_DWD'],
    ['V27', 'KA_MNG'],
    ['V28', 'KA_MNG'],
    ['V29', 'TN_CHN'],
    ['V30', 'TN_CHN'],
    ['V31', 'KL_KOC'],
    ['V32', 'KL_KOC'],
    ['V33', 'MH_MUM'],
    ['V34', 'MH_MUM'],
    ['V35', 'MH_NGP'],
    ['V36', 'MH_NGP'],
    ['V37', 'GJ_AMD'],
    ['V38', 'GJ_AMD'],
    ['V39', 'MP_BPL'],
    ['V40', 'MP_BPL'],
    ['V41', 'CG_RPR'],
    ['V42', 'CG_RPR'],
    ['V43', 'OD_BBS'],
    ['V44', 'OD_BBS'],
    ['V45', 'WB_KOL'],
    ['V46', 'WB_KOL'],
    ['V47', 'BR_PAT'],
    ['V48', 'BR_PAT'],
    ['V49', 'RJ_JPR'],
    ['V50', 'RJ_JPR'],
    ['V51', 'UP_LKO'],
    ['V52', 'UP_LKO'],
    ['V53', 'DL_DEL'],
    ['V54', 'DL_DEL'],
    ['V55', 'AS_GHY'],
    ['V56', 'AS_GHY'],
  ];
  lines.push(
    `INSERT INTO public.vehicles (id, home_hub_id, current_location_id, status, geom, lat, lng, capacity)`,
  );
  lines.push(`SELECT v.id, v.hub_id, v.hub_id, 'idle', l.geom, l.lat, l.lng, 100 FROM (VALUES`);
  lines.push(vehs.map(([id, h]) => `  (${sqlStr(id)}, ${sqlStr(h)})`).join(',\n'));
  lines.push(`) AS v(id, hub_id) JOIN public.locations l ON l.id = v.hub_id`);
  lines.push(`ON CONFLICT (id) DO NOTHING;`);
  lines.push('');

  const outPath = path.resolve('supabase/migrations/202612100004_expand_60_districts.sql');
  await fs.writeFile(outPath, lines.join('\n'));
  console.log(`Wrote ${outPath}`);
}

main();
