# RAKSHA AI — Production Deployment Guide (Vercel + Render + Supabase + Gemini)

This guide covers deploying the existing **RAKSHA AI** application to production using **Supabase** (PostgreSQL + PostGIS + Auth + Storage + Realtime), **Render** (Node.js/Express + Socket.IO backend), **Vercel** (React + Vite frontend), and **Google Gemini API**.

---

## 1. Phase 1 Audit Summary & Production Fixes Applied

- **Supabase Runtime Connectivity**: Implemented `dbClient` ([backend/src/db/client.ts](../backend/src/db/client.ts)) + `pgClient` ([backend/src/db/pgClient.ts](../backend/src/db/pgClient.ts)) so `APP_MODE=live` with `SUPABASE_DB_URL` executes all queries & transactions against Supabase PostgreSQL instead of ephemeral local disk.
- **Supabase Storage & Realtime**: Added [006_storage_and_realtime.sql](../supabase/migrations/006_storage_and_realtime.sql) (`incident-evidence` bucket + RLS policies + Realtime publication) and updated `POST /api/incidents/:id/evidence` to upload evidence to Supabase Storage when configured.
- **Render Hosting**: Added [render.yaml](../render.yaml), `GET /health` & `GET /api/health` DB-checked endpoints, `0.0.0.0` binding, `CORS_ORIGINS` allowlist, `trust proxy`, and graceful `SIGTERM` shutdown.
- **Vercel Hosting**: Added [frontend/vercel.json](../frontend/vercel.json) SPA rewrite fallback (`/(.*) -> /index.html`) + security headers; normalized `VITE_API_URL` and Socket.IO URL resolution ([api.ts](../frontend/src/lib/api.ts), [socket.ts](../frontend/src/lib/socket.ts)) with zero hardcoded `localhost` in production.
- **Security Hygiene**: Added [.gitignore](../.gitignore) excluding `.env`, `.env.*`, `backend/data/`, `backend/uploads/`, and `*.db`.

---

## 2. Supabase Configuration

1. Create a new Supabase project at [supabase.com](https://supabase.com).
2. Enable **PostGIS** under **Database → Extensions** (or let `001_initial_schema.sql` execute `CREATE EXTENSION IF NOT EXISTS "postgis"`).
3. Open **SQL Editor** and run the 6 migrations in strict numerical order:
   1. `supabase/migrations/001_initial_schema.sql`
   2. `supabase/migrations/002_indexes_and_postgis.sql`
   3. `supabase/migrations/003_rls_policies.sql`
   4. `supabase/migrations/004_functions.sql`
   5. `supabase/migrations/005_ai_conversations.sql`
   6. `supabase/migrations/006_storage_and_realtime.sql`
4. *(Optional)* Do **not** run `supabase/seed.sql` in a real production emergency DB unless you specifically want demo reference records.
5. Collect from **Project Settings → API** and **Database**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(Backend ONLY — NEVER put in Vercel)*
   - `SUPABASE_DB_URL` *(Use Supabase Connection Pooler / Session mode URI on IPv4 networks like Render Free tier)*

---

## 3. GitHub Repository Preparation

Initialize Git and push to your private/public GitHub repository (verifying `.env` is NOT committed):

```bash
cd raksha-ai
git init
git add .
git status   # Confirm NO .env or *.db files are staged
git commit -m "Prepare RAKSHA AI for production deployment"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/raksha-ai.git
git push -u origin main
```

---

## 4. Render Backend Deployment

1. In [Render Dashboard](https://dashboard.render.com), click **New + → Web Service** (or **Blueprint** using `render.yaml`).
2. Connect your GitHub repository and set:
   - **Root Directory**: `backend`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/health`
3. Add **Environment Variables** in Render:
   - `NODE_ENV=production`
   - `APP_MODE=live`
   - `FRONTEND_URL=https://YOUR-VERCEL-APP.vercel.app` *(update after Vercel deploy)*
   - `CORS_ORIGINS=https://YOUR-VERCEL-APP.vercel.app`
   - `JWT_SECRET=<generate strong 64+ char random string>`
   - `SUPABASE_URL=<your supabase url>`
   - `SUPABASE_ANON_KEY=<your anon key>`
   - `SUPABASE_SERVICE_ROLE_KEY=<your service role key>`
   - `SUPABASE_DB_URL=<your supabase postgres connection string>`
   - `GEMINI_API_KEY=<your gemini api key>`
   - `GEMINI_MODEL=gemini-2.5-flash`
   - `OPENWEATHER_API_KEY=<optional openweather key>`
4. Deploy and verify `https://YOUR-RENDER-BACKEND.onrender.com/health` returns `{"status":"healthy","database":"supabase_postgresql","postgresConnected":true}`.

---

## 5. Vercel Frontend Deployment

1. In [Vercel Dashboard](https://vercel.com), click **Add New → Project** and import your GitHub repository.
2. Set **Root Directory** to `frontend`.
3. Confirm **Framework Preset**: `Vite`, **Build Command**: `npm run build`, **Output Directory**: `dist`.
4. Add **Environment Variables** in Vercel (**NO SECRETS!**):
   - `VITE_API_URL=https://YOUR-RENDER-BACKEND.onrender.com`
   - `VITE_SOCKET_URL=https://YOUR-RENDER-BACKEND.onrender.com`
   - `VITE_APP_MODE=live`
   - `VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co`
   - `VITE_SUPABASE_ANON_KEY=<your public anon key>`
5. Deploy, copy your live `https://YOUR-VERCEL-APP.vercel.app` domain, and update `FRONTEND_URL` & `CORS_ORIGINS` on Render to match it exactly.

---

## 6. Post-Deployment Production Verification Checklist

1. Open `https://YOUR-VERCEL-APP.vercel.app` and verify React Router navigation + page refresh work on `/dashboard` and `/admin/command-center`.
2. Verify `https://YOUR-RENDER-BACKEND.onrender.com/health` and `/api/health` return `200 OK` with `postgresConnected: true`.
3. Register a new Citizen user, complete Onboarding, and verify the row exists in Supabase `profiles` and `auth.users`.
4. Sign in as an Admin user (promote via `user_roles` in Supabase SQL Editor) and click **Verify Gemini Connection** on `/admin/agents`.
5. Test language switching (English, Telugu, Hindi, Urdu RTL), browser GPS permission prompt, nearby hospital search, incident reporting with photo upload (verify object appears in Supabase Storage `incident-evidence`), Gemini chat tool calling, and Socket.IO live notification delivery.
6. Inspect Browser DevTools Network & Sources to confirm `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` never appear in any frontend bundle or response.

---

## 7. Known Limitations & Rollback

- **Render Free Tier Cold Starts**: Free Render web services spin down after 15 minutes of inactivity (~30–50s wake-up latency); Socket.IO reconnects automatically (`reconnectionAttempts: Infinity`).
- **Browser GPS**: Browsers cannot force-enable GPS when denied or guarantee background tracking after tab closure.
- **Rollback**:
  - **Vercel**: Select the previous stable deployment in **Deployments → ... → Promote to Production**.
  - **Render**: Click **Manual Deploy → Rollback to Previous Deploy** in the Render service dashboard.
  - **Supabase**: Migrations `001`–`006` are additive (`IF NOT EXISTS`); take a Supabase database snapshot/backup before applying schema changes.
