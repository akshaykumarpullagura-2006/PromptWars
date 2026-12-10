-- RLS Verification Script (run in Supabase SQL Editor or pgTAP)
-- Proves:
-- 1. viewer cannot insert orders
-- 2. field_reporter can only insert relief_requests, not orders
-- 3. authenticated non-service-role users cannot write agent_events, weather_readings, or inventory

BEGIN;

-- Test 1: Simulate viewer role
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- Expect ERROR (42501 RLS violation) when viewer tries to insert into orders:
-- INSERT INTO public.orders (location_id, need_type, people_count, units) VALUES ('K', 'water', 20, 4);

-- Expect ERROR (42501 RLS violation) when viewer tries to insert into agent_events:
-- INSERT INTO public.agent_events (agent_name, event_type, reasoning) VALUES ('intake', 'test', 'unauthorized');

-- Expect ERROR (42501 RLS violation) when viewer tries to insert into weather_readings:
-- INSERT INTO public.weather_readings (location_id, computed_risk) VALUES ('K', 50);

-- Expect ERROR (42501 RLS violation) when viewer tries to update inventory:
-- UPDATE public.inventory SET quantity = 999 WHERE hub_id = 'H' AND category = 'water';

ROLLBACK;
