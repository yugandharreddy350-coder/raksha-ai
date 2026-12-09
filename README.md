# RAKSHA AI – Autonomous Emergency Response & Supply Chain Logistics Swarm

**Live Deployment:** https://raksha-ai-6c6w.vercel.app/

RAKSHA AI is an India-focused, full-stack emergency management, disaster coordination, and relief supply-chain logistics swarm platform built with **React 19 + TypeScript + Vite + Tailwind CSS + Leaflet**, **Node.js + Express + Socket.IO + TypeScript**, **Supabase PostgreSQL + PostGIS + Auth + Storage**, **i18next (13 Indian languages)**, and a **Gemini API-powered 8-Agent Autonomous Orchestrator**.

> **Safety & Authenticity Principle:** RAKSHA AI strictly separates **DEMO MODE** from **LIVE MODE**. It never fabricates GPS coordinates, hospital availability, weather alerts, or official dispatch confirmations. For real life-threatening emergencies in India, always dial **112** (National Emergency) or **108** (Ambulance).

---

## Core Lifecycle & System Architecture

```text
DETECT → ANALYSE → PLAN → COORDINATE → RESPOND → MONITOR
```

```text
Browser (React + Vite SPA · Vercel Static)
   │  /api/* & /health (same-origin rewrites via vercel.json)
   ▼
Express Multi-Agent Backend (Vercel Serverless / Node HTTP · Express + TypeScript)
   ├── Google Gemini (@google/genai) Tool-Calling Engine & Central Orchestrator
   │     ├── 1. Emergency Detection Agent
   │     ├── 2. Location Intelligence Agent
   │     ├── 3. Weather Monitoring Agent
   │     ├── 4. Resource Management Agent
   │     ├── 5. Route Optimisation Agent
   │     ├── 6. Rescue Coordination Agent
   │     ├── 7. Communication Agent
   │     └── 8. Logistics Coordination Agent
   └── Supabase (PostgreSQL + PostGIS · Auth · RLS · Private Storage · Realtime)
```

---

## Multi-Agent Emergency & Supply Chain Swarm (All 8 Agents)

| # | Agent | Core Backend Responsibilities |
|---|---|---|
| 1 | **Emergency Detection Agent** | Classifies disaster types (`flood`, `fire`, `earthquake`, `cyclone`, `landslide`, `accident`, `medical`), scores severity, detects duplicate reports, and structures incident records. |
| 2 | **Location Intelligence Agent** | Processes permitted GPS coordinates, calculates Haversine/PostGIS distances, and locates nearby hospitals, ambulances, fire stations, police, and relief shelters. |
| 3 | **Weather Monitoring Agent** | Queries configured OpenWeather / Open-Meteo telemetry, tracks regional rainfall/wind hazards, identifies stale or unavailable feeds honestly, and flags severe weather alerts. |
| 4 | **Resource Management Agent** | Matches relief demand (water, food, medicines, first-aid, blankets, rescue kits) against real warehouse inventory and enforces atomic non-negative stock validation. |
| 5 | **Route Optimisation Agent** | Computes OSRM delivery/rescue paths, intersects routes against verified flood zones and road closures, compares alternates, and enforces human verification disclaimers. |
| 6 | **Rescue Coordination Agent** | Matches verified emergencies with nearby NDRF/responder units, tracks assignments, prioritizes critical SOS incidents, and monitors unaccepted escalations. |
| 7 | **Communication Agent** | Translates alerts and life-safety advisories across all 13 supported Indian languages and dispatches notifications via in-app Socket.IO, DB notifications, and configured channels. |
| 8 | **Logistics Coordination Agent** | Coordinates suppliers, warehouses, delivery vehicles, and drivers from supply allocation (`allocate_supply_order`) through dispatch and completion, reporting shortages immediately. |

All high-impact operational actions (responder dispatch, inventory allocation, route approval) enforce human-in-the-loop authority verification and auditable `ai_agent_runs` / `ai_agent_logs` + `audit_logs` records.

---

## Tech Stack & Key Capabilities

- **Frontend (`frontend/`):** React 19, TypeScript (strict + `noUnusedLocals`), Vite code-split chunks (`React.lazy`), Tailwind CSS, Leaflet + OpenStreetMap, Recharts analytics, Socket.IO client, i18next across **13 Indian languages** (`en`, `hi`, `te`, `ta`, `kn`, `ml`, `mr`, `bn`, `gu`, `pa`, `or`, `ur` RTL, `as`), offline queue & safety guide caching, accessibility modes (large text, high contrast, simple language, voice input & TTS, semantic landmarks, keyboard focus indicators).
- **Backend (`backend/`):** Express.js, TypeScript, Zod schema validation with field-level errors, Helmet, strict origin CORS allowlist, Express rate limiting, input sanitization, `pg` PostgreSQL pool with idle error resilience, and `@google/genai` function calling.
- **Database (`supabase/`):** 6 SQL migrations (`001`–`006`) covering 29+ core tables + AI conversation memory + community tables, PostGIS `GIST` geospatial indexes, Row Level Security (`003_rls_policies.sql`), atomic supply allocation function (`allocate_supply_order`), and private `incident-evidence` storage bucket.
- **Role-Based Portals:** Citizen Dashboard, Emergency Responder Portal, Hospital Administrator Portal (`/hospital`), Relief Supplier Portal, Delivery Driver Portal, and Government/Disaster Authority Command Center (`/admin/command-center`).

---

## Local Setup & Quick Start

1. **Copy environment template:**
   ```bash
   cp .env.example .env
   ```
   - `APP_MODE=demo` runs cleanly out of the box with a seeded local `node:sqlite` store (`backend/data/raksha_ai.db`).
   - `APP_MODE=live` connects to Supabase PostgreSQL + Supabase Auth + Google Gemini API.

2. **Install dependencies:**
   ```bash
   npm run install:all
   ```

3. **Run development servers:**
   ```bash
   # Terminal 1 – Backend API (Port 4000)
   npm run dev:backend

   # Terminal 2 – Frontend Vite SPA (Port 5173)
   npm run dev:frontend
   ```
   Or deploy both together under one Vercel Services project using root [vercel.json](vercel.json).

### Demo Mode Accounts (Password: `RakshaDemo@2026`)
| Role | Email | Portal Route |
| :--- | :--- | :--- |
| Citizen (Telugu default) | `citizen@raksha-demo.in` | `/dashboard` |
| Authority / Disaster Admin | `admin@raksha-demo.in` | `/admin/command-center` |
| Emergency Responder (NDRF) | `responder@raksha-demo.in` | `/responder` |
| Hospital Administrator | `hospital@raksha-demo.in` | `/hospital` |
| Relief Supplier | `supplier@raksha-demo.in` | `/supplier` |
| Delivery Driver | `driver@raksha-demo.in` | `/driver` |

---

## Security Practices

- `.env` and `.env.*` files are gitignored (only placeholder [.env.example](.env.example) is tracked).
- Server-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `GEMINI_API_KEY`, `JWT_SECRET`) are never exposed to `VITE_*` browser variables or frontend bundles.
- Public registration blocks self-escalation to `admin` (`403 ADMIN_ROLE_RESTRICTED`); Supabase Auth manages passwords and sessions in `live` mode with `profiles.password_hash = NULL`.
- All API bodies are sanitized and validated with Zod schemas, CORS enforces an origin allowlist returning `403`, and security headers (`nosniff`, `DENY`, `Permissions-Policy`) are enforced at both Express (`helmet`) and Vercel edge (`vercel.json`).

---

## Testing & Verification Commands

```bash
# Strict TypeScript typechecking (including noUnusedLocals / noUnusedParameters)
npm run typecheck

# Backend API, RBAC, Supply Chain, Routing, CORS & 8-Agent Vitest suite
npm run test:backend

# Frontend UI, 13-language i18next, Auth validation & Accessibility Vitest suite
npm run test:frontend

# Production builds (backend tsc + frontend code-split Vite bundle)
npm run build
```

---

## Documentation

- [API Documentation](docs/API.md)
- [Database & PostGIS Setup](docs/DATABASE.md)
- [Deployment Guide (Vercel + Render + Supabase)](docs/DEPLOYMENT.md)
- [Final Project Completion Report](docs/COMPLETION_REPORT.md)
