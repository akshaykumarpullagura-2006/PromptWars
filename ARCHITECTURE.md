# ReliefSwarm Architecture

## Overview
ReliefSwarm is a multi-agent disaster relief and supply-chain coordination platform built on **React + TypeScript + Vite** (frontend) and **Supabase** (Postgres + PostGIS + Auth + Realtime + Deno Edge Functions + `pg_cron`).

Agents communicate **strictly through database rows and `agent_events`**—never by calling each other directly.

## Five Specialised Agents

| Agent | Trigger | Responsibility | Output / Hand-off |
|---|---|---|---|
| **1. Intake Agent** | Public form / field reporter (`POST /functions/v1/intake-agent`) | Parses English, Telugu, Hindi, and romanised Telugu via Gemini `gemini-2.5-flash` (`responseSchema` + Zod) or rule-based fallback; snaps unknown villages via Nominatim (`geocode_cache`). | Creates `relief_requests`, `orders` (`pending`), and `agent_events`. |
| **2. Weather Agent** | `pg_cron` every 15 min (`POST /functions/v1/weather-agent`) | Batches Open-Meteo requests across all 141 locations; computes 0–100 risk; closes segments at risk `>= 85`, reopens when risk drops; flags stale on partial failure. | Updates `locations`, `road_segments`, `weather_readings`, and `agent_events`. |
| **3. Inventory Agent** | Dispatch / breakdown (`POST /functions/v1/inventory-agent`) | Owns per-hub stock; atomically reserves/releases units using Postgres `SELECT ... FOR UPDATE` (`reserve_inventory_stock` RPC) and flags low stock. | Updates `inventory` and writes `agent_events`. |
| **4. Route Agent** | Dispatch / road status change (`POST /functions/v1/route-agent`) | Computes lowest risk-weighted path (OpenRouteService if `ORS_API_KEY` set, else Dijkstra over `road_segments`), tracks avoided risky/closed legs, re-plans mid-trip, or escalates. | Updates `assignments`, `vehicles`, `orders` (`escalated`), and `agent_events`. |
| **5. Dispatcher Agent** | Pending orders / truck breakdown (`POST /functions/v1/dispatcher-agent`) | Scores pending orders (need weight + vulnerable groups + people + wait time + coordinator boost), selects optimal idle truck + hub, and re-queues breakdowns. | Updates `orders` (`assigned`), `vehicles`, `assignments`, and `agent_events`. |

## Frontend Module Structure

- `src/lib/domain/`: Pure, deterministic, unit-tested business logic (`config.ts`, `types.ts`, `network.ts`, `parser.ts`, `scoring.ts`, `routing.ts`, `inventory.ts`, `dispatcher.ts`).
- `src/store/`: Modular Zustand store composed from focused slices:
  - `helpers.ts` — safe location lookups (`getLocation`, `getLocationName`), weather risk recomputation, event/audit builders
  - `slices/weatherSlice.ts` — batched Open-Meteo sync & cyclone drill toggle
  - `slices/ordersSlice.ts` — multilingual intake, priority dispatch, coordinator overrides & approvals
  - `slices/simulationSlice.ts` — vehicle movement tick, mid-trip re-planning, chaos simulator, demo runner
- `src/components/`: Accessible, responsive UI (`Header`, `IntakePanel`, `ChaosToolbar`, `NetworkMap` + `NetworkTextView`, `OperationsPanel`, `HowItWorksModal`, `AuthModal`).
