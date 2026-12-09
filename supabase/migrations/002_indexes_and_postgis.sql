-- =============================================================================
-- RAKSHA AI - Indexes & PostGIS Geospatial Triggers
-- Migration: 002_indexes_and_postgis.sql
-- =============================================================================

-- Standard B-Tree indexes
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_state_district ON public.profiles(state, district);
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_locations_user_id ON public.user_locations(user_id);
CREATE INDEX IF NOT EXISTS idx_incidents_status_severity ON public.emergency_incidents(status, severity);
CREATE INDEX IF NOT EXISTS idx_incidents_reporter ON public.emergency_incidents(reporter_id);
CREATE INDEX IF NOT EXISTS idx_incidents_state_district ON public.emergency_incidents(state, district);
CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON public.emergency_incidents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incident_updates_incident_id ON public.incident_updates(incident_id);
CREATE INDEX IF NOT EXISTS idx_inventory_warehouse ON public.inventory(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_supply_requests_status ON public.supply_requests(status);
CREATE INDEX IF NOT EXISTS idx_supply_orders_status ON public.supply_orders(status);
CREATE INDEX IF NOT EXISTS idx_vehicle_locations_vehicle ON public.vehicle_locations(vehicle_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_rescue_assignments_incident ON public.rescue_assignments(incident_id);
CREATE INDEX IF NOT EXISTS idx_rescue_assignments_responder ON public.rescue_assignments(responder_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_created ON public.ai_agent_runs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_agent_logs_run_id ON public.ai_agent_logs(run_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- PostGIS GIST Geospatial indexes
CREATE INDEX IF NOT EXISTS idx_user_locations_geom ON public.user_locations USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_incidents_geom ON public.emergency_incidents USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_hospitals_geom ON public.hospitals USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_emergency_services_geom ON public.emergency_services USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_shelters_geom ON public.shelters USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_affected_areas_geom ON public.affected_areas USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_warehouses_geom ON public.warehouses USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_vehicle_locations_geom ON public.vehicle_locations USING GIST (geom);

-- Trigger to auto-populate PostGIS geography point and updated_at timestamp
CREATE OR REPLACE FUNCTION public.sync_geo_and_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    NEW.geom = ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY[
    'user_locations', 'emergency_incidents', 'hospitals', 'emergency_services',
    'shelters', 'affected_areas', 'warehouses', 'vehicle_locations'
  ])
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_geo_%I ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_geo_%I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sync_geo_and_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;
