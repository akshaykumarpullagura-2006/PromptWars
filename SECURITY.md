# ReliefSwarm Security Model

## Threat Model & Controls

1. **Secrets Isolation**
   - `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ORS_API_KEY`, and `TELEGRAM_BOT_TOKEN` are stored **only** in Supabase Edge Function secrets (`supabase secrets set`) and never in `.env` or `VITE_*` variables.
   - `.gitignore` excludes `.env`, `.env.*` (except `.env.example`), and build artifacts.

2. **Row Level Security (RLS)**
   - RLS is enabled on all 13 database tables (`202612100003_rls_and_cron.sql`, `202612100004_expand_60_districts.sql`).
   - `viewer`: read-only across operational tables.
   - `field_reporter`: insert `relief_requests` only.
   - `coordinator` & `admin`: manage `orders`, `assignments`, manual `road_segments` overrides, and `audit_log`.
   - Service role (Edge Functions only): writes `agent_events`, `weather_readings`, `inventory`, and `geocode_cache`.

3. **Input Validation, Rate Limiting & Privacy**
   - All Edge Functions validate request bodies with **Zod** schemas before database access.
   - Gemini JSON outputs are validated against `IntakeOutputSchema` (Zod); invalid or timed-out responses fall back safely to the deterministic rule-based parser.
   - Public `intake-agent` is rate-limited per hashed IP via `check_rate_limit` (25 requests / 60s).
   - Phone numbers are SHA-256 hashed (`phone_hash`) before storage and are never logged.

4. **Browser Security Headers (`vercel.json`)**
   - `Content-Security-Policy` restricts scripts, styles, fonts, images (MapTiler/OSM tiles), and connections (Open-Meteo, Supabase HTTPS/WSS).
   - `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy` are enforced on all routes.
