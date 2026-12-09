# RAKSHA AI — REST & Socket.IO API Reference

Base URL: `http://localhost:4000/api`
All protected endpoints require header: `Authorization: Bearer <jwt_token>`.

## 1. Health & System Status
- `GET /api/health` — Returns backend health, mode (`demo` | `live`), timestamp.
- `GET /api/admin/system-status` — Returns integration readiness (`supabaseConfigured`, `geminiConfigured`, `openWeatherConfigured`, `smsConfigured`, etc.).

## 2. Authentication & Profile
- `POST /api/auth/register` — Register user (`fullName`, `email`, `password`, `mobileNumber`, `state`, `district`, `preferredLanguage`, `role`, optional `latitude`/`longitude`).
- `POST /api/auth/login` — Authenticate and receive JWT + profile with roles.
- `POST /api/auth/forgot-password` — Queue password reset request.
- `GET /api/auth/me` — Fetch current authenticated user, preferences, and emergency contacts.
- `PATCH /api/auth/onboarding` — Complete onboarding (language, location sharing, notifications, optional emergency contact).
- `PATCH /api/auth/profile` — Update profile & preferred language.
- `PATCH /api/auth/preferences` — Update accessibility & language preferences (`large_text_mode`, `high_contrast_mode`, `simple_language_mode`, `tts_enabled`).
- `GET /api/auth/emergency-contacts` | `POST /api/auth/emergency-contacts` | `DELETE /api/auth/emergency-contacts/:id`

## 3. Location & Geocoding
- `POST /api/location/update` — Save permitted GPS or manual coordinates (`latitude`, `longitude`, `source`: `gps` | `manual`). Reverse-geocodes via Nominatim when available.
- `GET /api/location/current` — Get user's active location & sharing toggle.
- `PATCH /api/location/privacy` — Enable/disable location sharing (`locationSharingEnabled`).
- `GET /api/location/nearby?lat=&lng=&radiusKm=` — Nearby hospitals, emergency services, and shelters.
- `GET /api/location/geocode?q=` — Search city/district in India via OpenStreetMap Nominatim.

## 4. Emergency Incidents & SOS
- `POST /api/incidents` — Report emergency incident. Runs AI detection & duplicate check, notifies admins/responders via Socket.IO.
- `POST /api/incidents/sos` — Trigger high-priority SOS incident with GPS coordinates.
- `GET /api/incidents` — List incidents (role-scoped; citizens do not see private reporter contact info of others).
- `GET /api/incidents/:id` — Incident detail, lifecycle timeline (`incident_updates`), and evidence.
- `PATCH /api/incidents/:id/status` *(Admin / Responder / Hospital Admin)* — Verify or update lifecycle (`reported` → `verified` → `assigned` → `in_progress` → `resolved`).
- `POST /api/incidents/:id/evidence` — Multipart photo/video evidence upload (`file`).
- `GET /api/incidents/export/csv` *(Admin / Responder)* — Download CSV incident report.

## 5. Nearby Services & Hazards
- `GET /api/services/nearby?lat=&lng=` — Distance-sorted hospitals, ambulances, fire stations, police stations, shelters, plus India emergency numbers (`112`, `108`, `101`, `100`, `1078`).
- `GET /api/hospitals/nearby` | `GET /api/shelters/nearby`
- `GET /api/services/affected-areas` — Active flood zones & blocked roads.
- `POST /api/services/hospitals` *(Admin / Hospital Admin)* | `POST /api/services/shelters` *(Admin)* | `POST /api/services/affected-areas` *(Admin / Responder)*

## 6. Central AI & Autonomous Gemini Tool-Calling Agent
- `POST /api/ai/chat` — Multi-turn Gemini function-calling agent (`conversationId`, `message`, `language`, `latitude`, `longitude`, `createIncidentIfEmergency`). Executes backend tools (`check_user_location`, `geocode_indian_location`, `find_nearby_hospitals`, `find_nearby_emergency_services`, `find_nearby_shelters`, `get_weather_and_alerts`, `check_supply_inventory`, `calculate_safe_route`, `create_emergency_incident`, `create_supply_request`, `get_my_incidents`, `search_disaster_knowledge_rag`, `coordinate_specialist_swarm`) and returns `toolsExecuted` trace + `needsLocationPermission` flag.
- `GET /api/ai/conversations` | `GET /api/ai/conversations/:id` | `DELETE /api/ai/conversations/:id` — Persistent multi-turn conversation history.
- `POST /api/ai/analyse-emergency` — Run 8-agent central orchestrator on a structured incident description.
- `GET /api/ai/agent-runs` | `GET /api/ai/agent-runs/:id` — Inspect orchestrator runs & step-by-step agent logs.
- `PATCH /api/ai/agent-runs/:id/approval` *(Admin)* — Approve or reject human-in-the-loop AI recommendations.

## 7. Supply Chain & Inventory
- `GET /api/inventory` — List warehouse inventory & low-stock alerts.
- `POST /api/inventory` | `PATCH /api/inventory/:id` *(Supplier / Admin)* — Add or update stock.
- `GET /api/warehouses` | `POST /api/warehouses` *(Supplier / Admin)*
- `GET /api/supply-requests` | `POST /api/supply-requests`
- `GET /api/supply-orders`
- `POST /api/supply-orders` *(Admin)* — **Atomic transactional allocation** with strict check preventing allocation beyond `quantity_available`.
- `PATCH /api/supply-orders/:id` *(Supplier / Admin / Driver)* — Accept, dispatch, deliver, or cancel (restores stock on cancel).

## 8. Vehicles, Drivers & Safe Routing
- `GET /api/vehicles` | `POST /api/vehicles` *(Admin / Supplier)*
- `POST /api/vehicles/location` *(Driver / Admin / Responder)* — Push vehicle GPS coordinates.
- `GET /api/drivers` | `GET /api/deliveries` | `POST /api/deliveries` | `PATCH /api/deliveries/:id/status`
- `POST /api/routes/optimise` — Calculate OSRM primary & alternative routes + check intersecting `affected_areas` hazards.
- `PATCH /api/routes/:id/approve` *(Admin / Responder)* — Manual route approval before dispatch.

## 9. Weather, Notifications, Community & Admin
- `GET /api/weather/current?lat=&lng=` | `GET /api/weather/alerts?state=`
- `GET /api/notifications` | `PATCH /api/notifications/:id/read` | `POST /api/notifications/read-all`
- `GET /api/community/volunteers` | `POST /api/community/volunteers`
- `GET /api/community/donations` | `POST /api/community/donations`
- `GET /api/admin/dashboard` | `GET /api/admin/users` | `PATCH /api/admin/users/:id/role`
- `GET /api/admin/gemini-status` *(Admin / Responder)* — Returns `@google/genai` SDK configuration & last verified status (never exposes API keys).
- `POST /api/admin/verify-gemini` *(Admin)* — Runs a real test request via `@google/genai` SDK and returns latency & connection/quota status.
- `GET /api/admin/responders` | `GET /api/admin/rescue-assignments` | `POST /api/admin/rescue-assignments` | `PATCH /api/admin/rescue-assignments/:id/status`
- `GET /api/admin/analytics` | `GET /api/admin/audit-logs`

## 10. Real-Time Socket.IO Events
- `notification:new` (emitted to `user:<userId>`)
- `incident:created`, `incident:updated`
- `supply:request_created`, `supply:order_created`, `supply:order_updated`
- `delivery:assigned`, `delivery:updated`, `vehicle:location_updated`
- `rescue:assigned`, `rescue:updated`, `ai:agent_run`
