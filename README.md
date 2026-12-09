# RAKSHA AI – Autonomous Emergency Response & Supply Chain Logistics Swarm

RAKSHA AI is an India-focused, full-stack emergency response, disaster management, and relief supply chain coordination platform built with **React + TypeScript + Vite + Tailwind CSS + Leaflet**, **Node.js + Express + Socket.IO + TypeScript**, **Supabase PostgreSQL + PostGIS** (with a transactional local `node:sqlite` Demo Mode fallback), **i18next (13 Indian languages)**, and a **Gemini-powered 8-Agent Multi-Agent Orchestrator**.

> **Safety & Authenticity Principle:** RAKSHA AI clearly separates **DEMO MODE** from **LIVE MODE**. It never fabricates GPS coordinates, hospital availability, weather alerts, or official emergency dispatch confirmations. For real life-threatening emergencies in India, always dial **112** (National Emergency) or **108** (Ambulance).

---

## Core Architecture

```
DETECT → ANALYSE → PLAN → COORDINATE → RESPOND → MONITOR
```

- **Frontend (`frontend/`)**: React 19, TypeScript, Vite, Tailwind CSS, Lucide icons, Leaflet + OpenStreetMap, Recharts analytics, Socket.IO client, i18next across 13 Indian languages (`en`, `hi`, `te`, `ta`, `kn`, `ml`, `mr`, `bn`, `gu`, `pa`, `or`, `ur`, `as`), offline queue & safety guide caching, accessibility modes (large text, high contrast, simple language, voice input & TTS).
- **Backend (`backend/`)**: Express.js, TypeScript, Socket.IO, Zod validation, Helmet, Rate Limiting, Input Sanitization, Audit Logging, 8 specialised AI agents + Central Orchestrator, OpenStreetMap Nominatim geocoding, OSRM routing with hazard intersection checks, OpenWeather / Open-Meteo integration.
- **Database (`supabase/`)**: Complete PostgreSQL + PostGIS schema across 29 core tables + community tables, UUID primary keys, GiST geospatial indexes, Row Level Security (RLS), and atomic PL/pgSQL supply allocation function (`allocate_supply_order`), plus a standalone `node:sqlite` ACID store for zero-config local execution.

---

## Prerequisites

- **Node.js 22+** (tested on Node v24.14.0)
- **npm 10+**
- Optional for Live Mode:
  - Supabase project with PostGIS extension enabled
  - Google Gemini API Key (`GEMINI_API_KEY`)
  - OpenWeather API Key (`OPENWEATHER_API_KEY`)

---

## Quick Start (Demo Mode — Zero External Keys Required)

1. **Copy environment template:**
   ```bash
   cp .env.example .env
   ```
   By default `APP_MODE=demo`, which runs against a persistent local SQLite database (`backend/data/raksha_ai.db`) seeded with clearly labelled demo records.

2. **Install dependencies:**
   ```bash
   npm run install:all
   ```

3. **Start Backend (Port 4000):**
   ```bash
   npm run dev:backend
   ```

4. **Start Frontend (Port 5173):**
   ```bash
   npm run dev:frontend
   ```

5. Open `http://localhost:5173` in your browser.

### Demo Accounts (Password: `RakshaDemo@2026`)
| Role | Email |
| :--- | :--- |
| Citizen (Telugu default) | `citizen@raksha-demo.in` |
| Authority / Disaster Admin | `admin@raksha-demo.in` |
| Emergency Responder (NDRF) | `responder@raksha-demo.in` |
| Relief Supplier | `supplier@raksha-demo.in` |
| Delivery Driver | `driver@raksha-demo.in` |
| Hospital Admin | `hospital@raksha-demo.in` |

---

## Running Tests & Builds

```bash
# Typecheck both backend and frontend
npm run typecheck

# Run backend API & Multi-Agent tests
npm run test:backend

# Run frontend UI & 13-language tests
npm run test:frontend

# Production build
npm run build
```

---

## Switching to LIVE MODE

1. Provision a Supabase PostgreSQL database with PostGIS enabled.
2. Run the SQL migrations in order (`supabase/migrations/001_initial_schema.sql` through `004_functions.sql`). See [docs/DATABASE.md](docs/DATABASE.md).
3. Populate `.env` with `APP_MODE=live`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and `OPENWEATHER_API_KEY`.
4. Restart backend and frontend.

---

## Documentation

- [API Documentation](docs/API.md)
- [Database & PostGIS Setup](docs/DATABASE.md)
- [Final Project Completion Report](docs/COMPLETION_REPORT.md)
