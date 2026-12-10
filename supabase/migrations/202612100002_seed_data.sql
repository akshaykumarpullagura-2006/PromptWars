-- Seed 8 locations (3 hubs + 5 towns), 10 road segments, hub inventory, and 5 vehicles

INSERT INTO public.locations (id, name, name_te, name_hi, lat, lng, geom, is_hub, aliases, risk)
VALUES
  ('H', 'Hyderabad', 'హైదరాబాద్', 'हैदराबाद', 17.3850, 78.4867, ST_SetSRID(ST_MakePoint(78.4867, 17.3850), 4326), true, ARRAY['hyderabad','హైదరాబాద్','हैदराबाद'], 0),
  ('W', 'Warangal', 'వరంగల్', 'वारंगल', 17.9689, 79.5941, ST_SetSRID(ST_MakePoint(79.5941, 17.9689), 4326), true, ARRAY['warangal','వరంగల్','वारंगल'], 0),
  ('V', 'Vijayawada', 'విజయవాడ', 'विजयवाड़ा', 16.5062, 80.6480, ST_SetSRID(ST_MakePoint(80.6480, 16.5062), 4326), true, ARRAY['vijayawada','bezawada','విజయవాడ','विजयवाड़ा'], 0),
  ('S', 'Suryapet', 'సూర్యాపేట', 'सूर्यापेट', 17.1405, 79.6236, ST_SetSRID(ST_MakePoint(79.6236, 17.1405), 4326), false, ARRAY['suryapet','సూర్యాపేట','सूर्यापेट'], 0),
  ('K', 'Khammam', 'ఖమ్మం', 'खम्मम', 17.2473, 80.1514, ST_SetSRID(ST_MakePoint(80.1514, 17.2473), 4326), false, ARRAY['khammam','ఖమ్మం','खम्मम'], 0),
  ('B', 'Bhadrachalam', 'భద్రాచలం', 'भद्राचलम', 17.6688, 80.8936, ST_SetSRID(ST_MakePoint(80.8936, 17.6688), 4326), false, ARRAY['bhadrachalam','bhadradri','భద్రాచలం','भद्राचलम'], 0),
  ('E', 'Eluru', 'ఏలూరు', 'एलुरु', 16.7107, 81.0952, ST_SetSRID(ST_MakePoint(81.0952, 16.7107), 4326), false, ARRAY['eluru','ఏలూరు','एलुरु'], 0),
  ('R', 'Rajahmundry', 'రాజమండ్రి', 'राजमहेंद्रवरम', 17.0005, 81.8040, ST_SetSRID(ST_MakePoint(81.8040, 17.0005), 4326), false, ARRAY['rajahmundry','rajamahendravaram','rajamundry','రాజమండ్రి','రాజమహేంద్రవరం','राजमहेंद्रवरम','राजमुंदरी'], 0)
ON CONFLICT (id) DO NOTHING;

WITH pairs(from_id, to_id) AS (
  VALUES
    ('H','S'), ('H','W'), ('W','K'), ('S','K'), ('S','V'),
    ('K','V'), ('K','B'), ('B','R'), ('V','E'), ('E','R')
)
INSERT INTO public.road_segments (id, from_id, to_id, km, geom, status, risk)
SELECT
  p.from_id || '-' || p.to_id,
  p.from_id,
  p.to_id,
  GREATEST(1, round((ST_Distance(a.geom::geography, b.geom::geography) / 1000.0) * 1.28)::integer),
  ST_MakeLine(a.geom, b.geom),
  'open',
  0
FROM pairs p
JOIN public.locations a ON a.id = p.from_id
JOIN public.locations b ON b.id = p.to_id
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.inventory (hub_id, category, quantity, reorder_level)
VALUES
  ('H', 'water', 300, 40),
  ('H', 'food', 300, 40),
  ('H', 'medicine', 150, 20),
  ('H', 'rescue', 30, 5),
  ('H', 'shelter', 40, 10),
  ('W', 'water', 160, 30),
  ('W', 'food', 160, 30),
  ('W', 'medicine', 60, 15),
  ('W', 'rescue', 10, 3),
  ('W', 'shelter', 20, 5),
  ('V', 'water', 220, 35),
  ('V', 'food', 220, 35),
  ('V', 'medicine', 100, 20),
  ('V', 'rescue', 20, 5),
  ('V', 'shelter', 30, 8)
ON CONFLICT (hub_id, category) DO NOTHING;

INSERT INTO public.vehicles (id, home_hub_id, current_location_id, status, geom, lat, lng, capacity)
SELECT v.id, v.hub_id, v.hub_id, 'idle', l.geom, l.lat, l.lng, 100
FROM (
  VALUES
    ('V1', 'H'),
    ('V2', 'H'),
    ('V3', 'W'),
    ('V4', 'V'),
    ('V5', 'V')
) AS v(id, hub_id)
JOIN public.locations l ON l.id = v.hub_id
ON CONFLICT (id) DO NOTHING;

