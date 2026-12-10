-- ReliefSwarm Initial Schema with PostGIS, Tables, Indexes, and Atomic RPCs
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('admin', 'coordinator', 'field_reporter', 'viewer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE road_status AS ENUM ('open', 'risky', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE supply_category AS ENUM ('water', 'food', 'medicine', 'rescue', 'shelter');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE vehicle_status AS ENUM ('idle', 'enroute', 'holding', 'broken');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE request_status AS ENUM ('parsed', 'needs_clarification', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE order_status AS ENUM ('pending', 'assigned', 'delivered', 'escalated', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE assignment_status AS ENUM ('active', 'completed', 'replanned', 'broken', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE agent_name AS ENUM ('intake', 'weather', 'inventory', 'route', 'dispatcher', 'system');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  role user_role NOT NULL DEFAULT 'viewer',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, 'user'), '@', 1)),
    'viewer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE IF NOT EXISTS public.locations (
  id text PRIMARY KEY,
  name text NOT NULL,
  name_te text NOT NULL,
  name_hi text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  geom geometry(Point, 4326) NOT NULL,
  is_hub boolean NOT NULL DEFAULT false,
  aliases text[] NOT NULL DEFAULT '{}',
  risk integer NOT NULL DEFAULT 0 CHECK (risk >= 0 AND risk <= 100),
  last_weather_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_locations_geom ON public.locations USING gist (geom);
CREATE INDEX IF NOT EXISTS idx_locations_is_hub ON public.locations (is_hub);

CREATE TABLE IF NOT EXISTS public.road_segments (
  id text PRIMARY KEY,
  from_id text NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  to_id text NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  km integer NOT NULL CHECK (km > 0),
  geom geometry(LineString, 4326) NOT NULL,
  status road_status NOT NULL DEFAULT 'open',
  manual_override boolean NOT NULL DEFAULT false,
  risk integer NOT NULL DEFAULT 0 CHECK (risk >= 0 AND risk <= 100),
  is_simulated boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_road_segments_status ON public.road_segments (status);
CREATE INDEX IF NOT EXISTS idx_road_segments_from_to ON public.road_segments (from_id, to_id);
CREATE INDEX IF NOT EXISTS idx_road_segments_geom ON public.road_segments USING gist (geom);

CREATE TABLE IF NOT EXISTS public.inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hub_id text NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  category supply_category NOT NULL,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reorder_level integer NOT NULL DEFAULT 25 CHECK (reorder_level >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hub_id, category)
);

CREATE INDEX IF NOT EXISTS idx_inventory_hub ON public.inventory (hub_id);

CREATE TABLE IF NOT EXISTS public.vehicles (
  id text PRIMARY KEY,
  home_hub_id text NOT NULL REFERENCES public.locations(id),
  current_location_id text NOT NULL REFERENCES public.locations(id),
  status vehicle_status NOT NULL DEFAULT 'idle',
  geom geometry(Point, 4326) NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  capacity integer NOT NULL DEFAULT 100,
  current_order_id uuid,
  path jsonb NOT NULL DEFAULT '[]'::jsonb,
  path_index integer NOT NULL DEFAULT 0,
  segment_progress double precision NOT NULL DEFAULT 0,
  stops jsonb NOT NULL DEFAULT '[]'::jsonb,
  next_stop integer NOT NULL DEFAULT 0,
  is_simulated boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vehicles_status ON public.vehicles (status);
CREATE INDEX IF NOT EXISTS idx_vehicles_home_hub ON public.vehicles (home_hub_id);

CREATE TABLE IF NOT EXISTS public.relief_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  raw_text text NOT NULL,
  phone_hash text,
  lat double precision,
  lng double precision,
  reporter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  parsed_json jsonb,
  status request_status NOT NULL DEFAULT 'parsed',
  clarifying_question text,
  used_fallback boolean NOT NULL DEFAULT false,
  is_simulated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_relief_requests_status ON public.relief_requests (status);
CREATE INDEX IF NOT EXISTS idx_relief_requests_created_at ON public.relief_requests (created_at DESC);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number serial,
  request_id uuid REFERENCES public.relief_requests(id) ON DELETE SET NULL,
  location_id text NOT NULL REFERENCES public.locations(id),
  need_type supply_category NOT NULL,
  people_count integer NOT NULL CHECK (people_count > 0 AND people_count <= 10000),
  units integer NOT NULL CHECK (units > 0),
  vulnerable_groups text[] NOT NULL DEFAULT '{}',
  urgency integer NOT NULL DEFAULT 3 CHECK (urgency >= 1 AND urgency <= 5),
  priority_score double precision NOT NULL DEFAULT 0,
  priority_boost integer NOT NULL DEFAULT 0,
  language text NOT NULL DEFAULT 'English',
  status order_status NOT NULL DEFAULT 'pending',
  delivery_method text DEFAULT 'truck',
  assigned_vehicle_id text REFERENCES public.vehicles(id) ON DELETE SET NULL,
  assigned_hub_id text REFERENCES public.locations(id) ON DELETE SET NULL,
  is_simulated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  assigned_at timestamptz,
  delivered_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_location_id ON public.orders (location_id);
CREATE INDEX IF NOT EXISTS idx_orders_vehicle_id ON public.orders (assigned_vehicle_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);

CREATE TABLE IF NOT EXISTS public.assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  vehicle_id text NOT NULL REFERENCES public.vehicles(id),
  hub_id text NOT NULL REFERENCES public.locations(id),
  path jsonb NOT NULL,
  km double precision NOT NULL,
  eta_hours double precision NOT NULL,
  avoided_segments jsonb NOT NULL DEFAULT '[]'::jsonb,
  status assignment_status NOT NULL DEFAULT 'active',
  is_simulated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_assignments_status ON public.assignments (status);
CREATE INDEX IF NOT EXISTS idx_assignments_order_id ON public.assignments (order_id);
CREATE INDEX IF NOT EXISTS idx_assignments_vehicle_id ON public.assignments (vehicle_id);

CREATE TABLE IF NOT EXISTS public.weather_readings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id text NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  precipitation_mm double precision NOT NULL DEFAULT 0,
  wind_speed_kmh double precision NOT NULL DEFAULT 0,
  daily_precipitation_mm double precision NOT NULL DEFAULT 0,
  computed_risk integer NOT NULL DEFAULT 0 CHECK (computed_risk >= 0 AND computed_risk <= 100),
  source text NOT NULL DEFAULT 'open-meteo',
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_weather_readings_loc ON public.weather_readings (location_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.agent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_name agent_name NOT NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  vehicle_id text REFERENCES public.vehicles(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  reasoning text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_simulated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_events_order_id ON public.agent_events (order_id);
CREATE INDEX IF NOT EXISTS idx_agent_events_created_at ON public.agent_events (created_at DESC);

CREATE TABLE IF NOT EXISTS public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  target_table text NOT NULL,
  target_id text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON public.audit_log (created_at DESC);

CREATE TABLE IF NOT EXISTS public.rate_limits (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  count integer NOT NULL DEFAULT 1
);

CREATE OR REPLACE FUNCTION public.reserve_inventory_stock(
  p_hub_id text,
  p_category supply_category,
  p_units integer
)
RETURNS TABLE(success boolean, remaining integer, reorder_level integer, low_stock boolean)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_qty integer;
  v_reorder integer;
BEGIN
  IF p_units <= 0 THEN
    RAISE EXCEPTION 'p_units must be positive';
  END IF;

  SELECT quantity, inv.reorder_level
  INTO v_qty, v_reorder
  FROM public.inventory inv
  WHERE inv.hub_id = p_hub_id AND inv.category = p_category
  FOR UPDATE;

  IF NOT FOUND OR v_qty < p_units THEN
    RETURN QUERY SELECT false, coalesce(v_qty, 0), coalesce(v_reorder, 0), false;
    RETURN;
  END IF;

  UPDATE public.inventory
  SET quantity = quantity - p_units,
      updated_at = now()
  WHERE hub_id = p_hub_id AND category = p_category;

  RETURN QUERY SELECT true, (v_qty - p_units), v_reorder, ((v_qty - p_units) <= v_reorder);
END;
$$;

CREATE OR REPLACE FUNCTION public.release_inventory_stock(
  p_hub_id text,
  p_category supply_category,
  p_units integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_new_qty integer;
BEGIN
  IF p_units <= 0 THEN
    RAISE EXCEPTION 'p_units must be positive';
  END IF;

  UPDATE public.inventory
  SET quantity = quantity + p_units,
      updated_at = now()
  WHERE hub_id = p_hub_id AND category = p_category
  RETURNING quantity INTO v_new_qty;

  RETURN coalesce(v_new_qty, 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key text,
  p_max_requests integer DEFAULT 20,
  p_window_seconds integer DEFAULT 60
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_count integer;
  v_start timestamptz;
BEGIN
  SELECT count, window_start INTO v_count, v_start
  FROM public.rate_limits
  WHERE key = p_key
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.rate_limits (key, window_start, count)
    VALUES (p_key, v_now, 1);
    RETURN true;
  END IF;

  IF v_now - v_start > make_interval(secs => p_window_seconds) THEN
    UPDATE public.rate_limits
    SET window_start = v_now, count = 1
    WHERE key = p_key;
    RETURN true;
  END IF;

  IF v_count >= p_max_requests THEN
    RETURN false;
  END IF;

  UPDATE public.rate_limits
  SET count = count + 1
  WHERE key = p_key;
  RETURN true;
END;
$$;

