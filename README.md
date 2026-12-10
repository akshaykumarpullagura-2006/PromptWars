# ReliefSwarm

Production-grade multi-agent disaster relief and supply-chain coordination platform for India (full district coverage across Telangana, Andhra Pradesh & Karnataka, plus all mainland State/UT capitals and national hubs).

### Problem Statement Alignment

| Problem Statement Phrase | Feature | Implementing File(s) |
|---|---|---|
| **Monitor weather conditions** | Batched Open-Meteo polling every 15m, 0–100 risk, stale flags, auto road closure at risk ≥ 85 | [weather-agent/index.ts](supabase/functions/weather-agent/index.ts), [weatherSlice.ts](src/store/slices/weatherSlice.ts), [scoring.ts](src/lib/domain/scoring.ts) |
| **Vehicle locations** | Live GPS/interpolated truck markers, status (`idle`/`enroute`/`holding`/`broken`), fleet table | [NetworkMap.tsx](src/components/NetworkMap.tsx), [OperationsPanel.tsx](src/components/OperationsPanel.tsx), [simulationSlice.ts](src/store/slices/simulationSlice.ts) |
| **Identify available supplies** | Per-hub stock tracking, low-stock alerts, atomic `SELECT ... FOR UPDATE` reservation | [inventory-agent/index.ts](supabase/functions/inventory-agent/index.ts), [inventory.ts](src/lib/domain/inventory.ts), [202612100001_initial_schema.sql](supabase/migrations/202612100001_initial_schema.sql) |
| **Determine safe delivery routes** | Risk-weighted Dijkstra / ORS, avoided-legs tracking, mid-trip flood re-planning, airdrop escalation | [route-agent/index.ts](supabase/functions/route-agent/index.ts), [routing.ts](src/lib/domain/routing.ts) |
| **Autonomously coordinate via specialised AI agents** | 5 DB-decoupled agents (`Intake`, `Weather`, `Inventory`, `Route`, `Dispatcher`), `agent_events` timeline & "Why this plan?" | [intake-agent/index.ts](supabase/functions/intake-agent/index.ts), [dispatcher-agent/index.ts](supabase/functions/dispatcher-agent/index.ts), [HowItWorksModal.tsx](src/components/HowItWorksModal.tsx) |

---

## Architecture

```mermaid
flowchart LR
  UI["React + Vite + Tailwind + Leaflet<br/>(Supabase Realtime + Auth)"]
  OM["Open-Meteo API<br/>(No Key)"]
  GEM["Google Gemini 2.5 Flash<br/>(Structured JSON)"]
  ORS["OpenRouteService<br/>(Optional)"]

  subgraph SB["Supabase Backend (Postgres + PostGIS + Edge Functions + pg_cron)"]
    direction TB
    IA["intake-agent<br/>(Gemini + Zod + Fallback)"]
    WA["weather-agent<br/>(pg_cron 15m)"]
    INV["inventory-agent<br/>(FOR UPDATE RPC)"]
    RA["route-agent<br/>(ORS / Dijkstra)"]
    DA["dispatcher-agent<br/>(Priority + Breakdown)"]
    DB[("Postgres + PostGIS<br/>RLS + Realtime + audit_log")]
  end

  UI -- "POST /intake-agent" --> IA
  UI <-- "Realtime + RLS" --> DB
  IA --> GEM
  WA --> OM
  RA --> ORS
  IA --> DB
  WA --> DB
  INV --> DB
  RA --> DB
  DA --> DB
```

Agents communicate **only** through database rows and `agent_events`, never by calling each other directly.

---

## Quick Start (Local Development)

1. **Clone and install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   > Without Supabase keys in `.env`, the app automatically runs in **Local Simulation Mode** using the exact same deterministic parser, Dijkstra router, inventory lock, and Open-Meteo live weather feed.

3. **Run unit tests, type-check, and lint**
   ```bash
   npm run typecheck
   npm run lint
   npm test
   ```

4. **Start the dev server**
   ```bash
   npm run dev
   ```

5. **Run the Playwright end-to-end test**
   ```bash
   npx playwright install chromium
   npm run build
   npm run test:e2e
   ```

---

## Environment Variables

| Variable | Where Used | Required | Source |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Frontend `.env` | For live backend | Supabase Project Settings > API |
| `VITE_SUPABASE_ANON_KEY` | Frontend `.env` | For live backend | Supabase Project Settings > API |
| `VITE_MAPTILER_KEY` | Frontend `.env` | Optional (falls back to OpenStreetMap tiles) | [cloud.maptiler.com](https://cloud.maptiler.com) |
| `GEMINI_API_KEY` | Supabase Edge Function secret | For Gemini parsing (falls back to rule-based parser) | [aistudio.google.com](https://aistudio.google.com) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Edge Function secret | Auto-injected by Supabase (or set for local CLI) | Supabase Project Settings > API |
| `ORS_API_KEY` | Supabase Edge Function secret | Optional (falls back to Dijkstra over `road_segments`) | [openrouteservice.org](https://openrouteservice.org) |
| `TELEGRAM_BOT_TOKEN` | Supabase Edge Function secret | Optional (for Telegram intake webhook) | `@BotFather` on Telegram |

**Security rule:** Never place `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ORS_API_KEY`, or `TELEGRAM_BOT_TOKEN` in `.env` or any `VITE_` variable.

---

## Supabase Deployment Steps

1. **Login and link your project**
   ```bash
   supabase login
   supabase link --project-ref <YOUR_PROJECT_REF>
   ```

2. **Push PostGIS schema, seed data, and RLS policies**
   ```bash
   supabase db push
   ```

3. **Set Edge Function secrets**
   ```bash
   supabase secrets set GEMINI_API_KEY=<your-gemini-key>
   supabase secrets set ORS_API_KEY=<your-ors-key>
   supabase secrets set TELEGRAM_BOT_TOKEN=<your-telegram-token>
   ```
   *(Note: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase Edge Runtime.)*

4. **Deploy all five Edge Functions**
   ```bash
   supabase functions deploy intake-agent
   supabase functions deploy weather-agent
   supabase functions deploy inventory-agent
   supabase functions deploy route-agent
   supabase functions deploy dispatcher-agent
   ```

5. **Enable `pg_cron` and `pg_net` for 15-minute weather polling**
   - In Supabase Dashboard → **Database → Extensions**, enable `pg_cron` and `pg_net`.
   - Run the commented `cron.schedule(...)` block at the bottom of `supabase/migrations/202612100003_rls_and_cron.sql` in the SQL Editor with your `<PROJECT_REF>` and `<SERVICE_ROLE_KEY>`.

6. **Deploy frontend (Vercel or Netlify)**
   - Build command: `npm run build`
   - Output directory: `dist`
   - Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and optionally `VITE_MAPTILER_KEY` in hosting environment variables.

---

## Known Limitations

- **Seeded district-level network:** This repository ships with **141 seeded locations** (district HQs across Telangana, Andhra Pradesh, Karnataka, plus all mainland State/UT capitals and national hubs), **317 road segments**, **27 regional hubs**, and **56 vehicles**. Coordinates and multilingual names were retrieved from OpenStreetMap Nominatim.
- **Estimated road distances:** Where OpenRouteService (`ORS_API_KEY`) was unavailable at seed time, segment distances are marked `distance_source = 'estimated'` (computed as `haversine * 1.28`) and shown as `estimated` in the UI.
- **Approximate village locations:** Requests mentioning small villages not in the 141-node table are geocoded via Nominatim (India-restricted, 1 req/sec, cached in `geocode_cache`), snapped to the nearest district HQ (`location_precision = 'approximate'`), and **held for coordinator confirmation** before dispatch.
- **Not ready for real emergency operations:** Do **not** use this system for live disaster response without official government/NDMA road-closure feeds, verified warehouse stock integrations, partner fleet agreements, and dedicated on-call operations support.
- **Simulated Chaos Controls:** The Admin Chaos Simulator (Cyclone drill, Flood a road, Break a truck, Empty a warehouse) is strictly for testing and demonstration (`is_simulated = true`) and should be disabled or isolated in any production tenant.

