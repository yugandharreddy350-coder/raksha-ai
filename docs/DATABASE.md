# RAKSHA AI — Database Setup & Migration Guide

## 1. PostgreSQL + PostGIS (Supabase LIVE MODE)

The `supabase/migrations/` directory contains the full production PostgreSQL schema covering all 29 core tables plus community tables (`volunteers`, `community_donations`):

1. `001_initial_schema.sql` — Tables: `profiles`, `user_roles`, `emergency_contacts`, `user_locations`, `emergency_incidents`, `incident_updates`, `incident_evidence`, `hospitals`, `emergency_services`, `shelters`, `weather_alerts`, `affected_areas`, `suppliers`, `warehouses`, `inventory`, `supply_requests`, `supply_orders`, `delivery_vehicles`, `drivers`, `vehicle_locations`, `delivery_assignments`, `route_records`, `responders`, `rescue_assignments`, `notifications`, `ai_agent_runs`, `ai_agent_logs`, `audit_logs`, `language_preferences`, `volunteers`, `community_donations`.
2. `002_indexes_and_postgis.sql` — B-tree indexes, PostGIS `GIST` geospatial indexes, and triggers syncing `latitude`/`longitude` to `GEOGRAPHY(POINT, 4326)` and `updated_at`.
3. `003_rls_policies.sql` — Row Level Security policies restricting private user locations, emergency contacts, notifications, and incident ownership while granting appropriate access to responders, suppliers, hospital admins, and disaster authorities.
4. `004_functions.sql` — Transactional `allocate_supply_order` (`FOR UPDATE` row lock) and `find_nearby_hospitals` (`ST_DWithin` / `ST_Distance`).
5. `supabase/seed.sql` — Optional demo reference data (all marked `is_demo = TRUE`).

### Applying Migrations in Supabase
Run each migration file sequentially in the **Supabase SQL Editor** or via Supabase CLI:
```bash
supabase db push
```

## 2. Local SQLite Store (DEMO MODE)

When `APP_MODE=demo` (the default), the backend automatically initializes `backend/data/raksha_ai.db` using Node.js built-in `node:sqlite` (`DatabaseSync`) with WAL mode, foreign key enforcement, ACID transactions, and safe demo seed data (`backend/src/db/seed.ts`).
