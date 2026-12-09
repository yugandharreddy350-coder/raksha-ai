-- =============================================================================
-- RAKSHA AI - Row Level Security (RLS) Policies
-- Migration: 003_rls_policies.sql
-- =============================================================================

-- Helper function to check user role
CREATE OR REPLACE FUNCTION public.has_role(target_uid UUID, required_role app_role)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE (p.auth_user_id = target_uid OR p.id = target_uid)
      AND ur.role = required_role
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Enable RLS across all sensitive tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hospitals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shelters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affected_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supply_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supply_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rescue_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.language_preferences ENABLE ROW LEVEL SECURITY;

-- Profiles: users read/update only their own; admins read all
CREATE POLICY "Users read own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = auth_user_id OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Users update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = auth_user_id);

-- Private user locations & emergency contacts: strict self-only (or admin during active SOS)
CREATE POLICY "Own locations only" ON public.user_locations
  FOR ALL USING (
    user_id IN (SELECT id FROM public.profiles WHERE auth_user_id = auth.uid())
    OR public.has_role(auth.uid(), 'admin')
  );

CREATE POLICY "Own emergency contacts only" ON public.emergency_contacts
  FOR ALL USING (
    user_id IN (SELECT id FROM public.profiles WHERE auth_user_id = auth.uid())
  );

-- Emergency incidents: reporters see own; responders see assigned; admins see all
CREATE POLICY "Incidents visibility" ON public.emergency_incidents
  FOR SELECT USING (
    reporter_id IN (SELECT id FROM public.profiles WHERE auth_user_id = auth.uid())
    OR public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.rescue_assignments ra
      JOIN public.responders r ON r.id = ra.responder_id
      JOIN public.profiles p ON p.id = r.user_id
      WHERE ra.incident_id = emergency_incidents.id AND p.auth_user_id = auth.uid()
    )
  );

CREATE POLICY "Authenticated users report incidents" ON public.emergency_incidents
  FOR INSERT WITH CHECK (
    reporter_id IN (SELECT id FROM public.profiles WHERE auth_user_id = auth.uid())
  );

CREATE POLICY "Admins update incidents" ON public.emergency_incidents
  FOR UPDATE USING (public.has_role(auth.uid(), 'admin'));

-- Public verified directory data (hospitals, services, shelters, weather, affected areas)
CREATE POLICY "Public read hospitals" ON public.hospitals FOR SELECT USING (TRUE);
CREATE POLICY "Admin manage hospitals" ON public.hospitals FOR ALL USING (
  public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'hospital_admin')
);

CREATE POLICY "Public read emergency_services" ON public.emergency_services FOR SELECT USING (TRUE);
CREATE POLICY "Admin manage emergency_services" ON public.emergency_services FOR ALL USING (
  public.has_role(auth.uid(), 'admin')
);

CREATE POLICY "Public read shelters" ON public.shelters FOR SELECT USING (TRUE);
CREATE POLICY "Admin manage shelters" ON public.shelters FOR ALL USING (
  public.has_role(auth.uid(), 'admin')
);

CREATE POLICY "Public read weather_alerts" ON public.weather_alerts FOR SELECT USING (TRUE);
CREATE POLICY "Public read affected_areas" ON public.affected_areas FOR SELECT USING (TRUE);

-- Inventory & Suppliers
CREATE POLICY "Suppliers manage own warehouses" ON public.warehouses
  FOR ALL USING (
    supplier_id IN (
      SELECT s.id FROM public.suppliers s
      JOIN public.profiles p ON p.id = s.user_id
      WHERE p.auth_user_id = auth.uid()
    )
    OR public.has_role(auth.uid(), 'admin')
  );

CREATE POLICY "Authenticated read inventory" ON public.inventory FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Suppliers and admins update inventory" ON public.inventory
  FOR ALL USING (
    public.has_role(auth.uid(), 'admin')
    OR warehouse_id IN (
      SELECT w.id FROM public.warehouses w
      JOIN public.suppliers s ON s.id = w.supplier_id
      JOIN public.profiles p ON p.id = s.user_id
      WHERE p.auth_user_id = auth.uid()
    )
  );

-- Notifications: strict user ownership
CREATE POLICY "Own notifications" ON public.notifications
  FOR ALL USING (
    user_id IN (SELECT id FROM public.profiles WHERE auth_user_id = auth.uid())
  );

-- Language preferences: strict user ownership
CREATE POLICY "Own language preferences" ON public.language_preferences
  FOR ALL USING (
    user_id IN (SELECT id FROM public.profiles WHERE auth_user_id = auth.uid())
  );

-- Audit logs & AI runs: admin only
CREATE POLICY "Admin read audit logs" ON public.audit_logs
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admin read AI runs" ON public.ai_agent_runs
  FOR SELECT USING (
    public.has_role(auth.uid(), 'admin')
    OR user_id IN (SELECT id FROM public.profiles WHERE auth_user_id = auth.uid())
  );
