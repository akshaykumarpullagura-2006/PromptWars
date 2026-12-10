-- Row Level Security (RLS), Realtime publication, and pg_cron schedule

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS user_role
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT coalesce(
    (SELECT role FROM public.profiles WHERE id = auth.uid()),
    'viewer'::user_role
  );
$$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.road_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.relief_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_read_own_or_admin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.current_user_role() = 'admin');
CREATE POLICY "profiles_admin_update" ON public.profiles
  FOR UPDATE USING (public.current_user_role() = 'admin');

CREATE POLICY "locations_read_all" ON public.locations FOR SELECT USING (true);
CREATE POLICY "road_segments_read_all" ON public.road_segments FOR SELECT USING (true);
CREATE POLICY "inventory_read_all" ON public.inventory FOR SELECT USING (true);
CREATE POLICY "vehicles_read_all" ON public.vehicles FOR SELECT USING (true);
CREATE POLICY "orders_read_all" ON public.orders FOR SELECT USING (true);
CREATE POLICY "assignments_read_all" ON public.assignments FOR SELECT USING (true);
CREATE POLICY "weather_readings_read_all" ON public.weather_readings FOR SELECT USING (true);
CREATE POLICY "agent_events_read_all" ON public.agent_events FOR SELECT USING (true);
CREATE POLICY "relief_requests_read_all" ON public.relief_requests FOR SELECT USING (true);

CREATE POLICY "audit_log_read_coord_admin" ON public.audit_log
  FOR SELECT USING (public.current_user_role() IN ('coordinator', 'admin'));
CREATE POLICY "audit_log_insert_coord_admin" ON public.audit_log
  FOR INSERT WITH CHECK (public.current_user_role() IN ('coordinator', 'admin'));

CREATE POLICY "relief_requests_insert_reporters" ON public.relief_requests
  FOR INSERT WITH CHECK (public.current_user_role() IN ('field_reporter', 'coordinator', 'admin'));

CREATE POLICY "orders_write_coord_admin" ON public.orders
  FOR ALL USING (public.current_user_role() IN ('coordinator', 'admin'))
  WITH CHECK (public.current_user_role() IN ('coordinator', 'admin'));

CREATE POLICY "assignments_write_coord_admin" ON public.assignments
  FOR ALL USING (public.current_user_role() IN ('coordinator', 'admin'))
  WITH CHECK (public.current_user_role() IN ('coordinator', 'admin'));

CREATE POLICY "road_segments_write_coord_admin" ON public.road_segments
  FOR UPDATE USING (public.current_user_role() IN ('coordinator', 'admin'))
  WITH CHECK (public.current_user_role() IN ('coordinator', 'admin'));

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.assignments;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.vehicles;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.road_segments;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_events;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Optional pg_cron schedule (run separately in SQL Editor after enabling pg_cron & pg_net):
-- SELECT cron.schedule(
--   'reliefswarm-weather-agent-15m',
--   '*/15 * * * *',
--   $$
--   SELECT net.http_post(
--     url := 'https://<PROJECT_REF>.supabase.co/functions/v1/weather-agent',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'Authorization', 'Bearer <SERVICE_ROLE_KEY>'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );

