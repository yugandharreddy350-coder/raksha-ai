export type UserRole =
  | 'citizen'
  | 'responder'
  | 'hospital_admin'
  | 'supplier'
  | 'driver'
  | 'admin';

export type IncidentCategory =
  | 'flood'
  | 'fire'
  | 'earthquake'
  | 'cyclone'
  | 'landslide'
  | 'accident'
  | 'medical'
  | 'supply_disruption'
  | 'other';

export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low';
export type IncidentStatus = 'reported' | 'verified' | 'assigned' | 'in_progress' | 'resolved';

export interface ProfileRecord {
  id: string;
  auth_user_id: string | null;
  full_name: string;
  email: string;
  password_hash: string | null;
  mobile_number: string;
  state: string;
  district: string;
  preferred_language: string;
  onboarding_completed: boolean;
  notification_sms: boolean;
  notification_email: boolean;
  notification_push: boolean;
  location_sharing_enabled: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProfileWithRoles extends Omit<ProfileRecord, 'password_hash'> {
  roles: UserRole[];
  primary_role: UserRole;
}

export interface EmergencyContactRecord {
  id: string;
  user_id: string;
  contact_name: string;
  relationship: string;
  phone_number: string;
  share_live_location: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserLocationRecord {
  id: string;
  user_id: string;
  latitude: number;
  longitude: number;
  accuracy_meters: number | null;
  source: 'gps' | 'manual';
  address_label: string | null;
  state: string | null;
  district: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmergencyIncidentRecord {
  id: string;
  incident_code: string;
  reporter_id: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  status: IncidentStatus;
  title: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  state: string;
  district: string;
  affected_people: number;
  medical_help_needed: number;
  required_assistance: string[];
  contact_phone: string | null;
  is_sos: boolean;
  is_verified: boolean;
  verified_by: string | null;
  duplicate_of: string | null;
  ai_classification: Record<string, unknown> | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface IncidentUpdateRecord {
  id: string;
  incident_id: string;
  actor_id: string | null;
  previous_status: IncidentStatus | null;
  new_status: IncidentStatus;
  note: string;
  created_at: string;
}

export interface IncidentEvidenceRecord {
  id: string;
  incident_id: string;
  uploader_id: string;
  file_name: string;
  mime_type: string;
  storage_path: string;
  file_size_bytes: number;
  created_at: string;
}

export interface HospitalRecord {
  id: string;
  name: string;
  address: string;
  state: string;
  district: string;
  latitude: number;
  longitude: number;
  phone_number: string | null;
  emergency_department_available: boolean | null;
  total_beds: number | null;
  available_beds: number | null;
  data_source: string;
  is_verified: boolean;
  is_demo: boolean;
  verified_by: string | null;
  last_verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmergencyServiceRecord {
  id: string;
  service_type: 'ambulance' | 'fire_station' | 'police_station';
  name: string;
  address: string;
  state: string;
  district: string;
  latitude: number;
  longitude: number;
  phone_number: string | null;
  availability_status: string;
  data_source: string;
  is_verified: boolean;
  is_demo: boolean;
  verified_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShelterRecord {
  id: string;
  name: string;
  address: string;
  state: string;
  district: string;
  latitude: number;
  longitude: number;
  capacity: number;
  available_beds: number;
  food_available: boolean;
  water_available: boolean;
  medical_support: boolean;
  contact_phone: string | null;
  data_source: string;
  is_verified: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface WeatherAlertRecord {
  id: string;
  state: string;
  district: string;
  latitude: number | null;
  longitude: number | null;
  alert_type: string;
  severity: IncidentSeverity;
  headline: string;
  description: string;
  temperature_c: number | null;
  rainfall_mm: number | null;
  wind_speed_kmh: number | null;
  data_source: string;
  is_stale: boolean;
  is_demo: boolean;
  fetched_at: string;
  expires_at: string | null;
  created_at: string;
}

export interface AffectedAreaRecord {
  id: string;
  area_type: 'flood_zone' | 'blocked_road' | 'landslide_zone' | 'fire_zone' | 'cyclone_corridor';
  name: string;
  state: string;
  district: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  severity: IncidentSeverity;
  is_active: boolean;
  is_verified: boolean;
  is_demo: boolean;
  reported_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupplierRecord {
  id: string;
  user_id: string;
  organization_name: string;
  registration_number: string | null;
  contact_phone: string;
  state: string;
  district: string;
  is_verified: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface WarehouseRecord {
  id: string;
  supplier_id: string;
  name: string;
  address: string;
  state: string;
  district: string;
  latitude: number;
  longitude: number;
  is_active: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface InventoryRecord {
  id: string;
  warehouse_id: string;
  item_category: string;
  item_name: string;
  unit: string;
  quantity_available: number;
  quantity_reserved: number;
  reorder_threshold: number;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  warehouse_name?: string;
  supplier_id?: string;
  supplier_name?: string;
  state?: string;
  district?: string;
  latitude?: number;
  longitude?: number;
}

export interface SupplyRequestRecord {
  id: string;
  incident_id: string | null;
  requester_id: string;
  item_category: string;
  item_name: string;
  quantity_requested: number;
  unit: string;
  priority: IncidentSeverity;
  delivery_address: string;
  latitude: number | null;
  longitude: number | null;
  state: string;
  district: string;
  status: 'pending' | 'approved' | 'allocated' | 'dispatched' | 'delivered' | 'rejected';
  notes: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface SupplyOrderRecord {
  id: string;
  order_code: string;
  supply_request_id: string;
  supplier_id: string;
  warehouse_id: string;
  inventory_id: string;
  quantity_allocated: number;
  approved_by: string | null;
  status: 'pending_approval' | 'approved' | 'accepted_by_supplier' | 'dispatched' | 'in_transit' | 'delivered' | 'cancelled';
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  item_name?: string;
  unit?: string;
  warehouse_name?: string;
  supplier_name?: string;
  delivery_address?: string;
}

export interface DeliveryVehicleRecord {
  id: string;
  registration_number: string;
  vehicle_type: 'ambulance' | 'relief_truck' | 'water_tanker' | 'food_delivery' | 'rescue_vehicle' | 'fire_service';
  capacity_kg: number;
  status: 'available' | 'assigned' | 'on_the_way' | 'arrived' | 'completed' | 'offline';
  state: string;
  district: string;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  latest_lat?: number | null;
  latest_lng?: number | null;
  latest_location_source?: string | null;
  latest_recorded_at?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
}

export interface DriverRecord {
  id: string;
  user_id: string;
  license_number: string;
  assigned_vehicle_id: string | null;
  phone_number: string;
  is_available: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface DeliveryAssignmentRecord {
  id: string;
  supply_order_id: string;
  vehicle_id: string;
  driver_id: string;
  route_record_id: string | null;
  status: 'assigned' | 'on_the_way' | 'arrived' | 'completed' | 'cancelled';
  eta_minutes: number | null;
  dispatched_at: string | null;
  completed_at: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  order_code?: string;
  registration_number?: string;
  vehicle_type?: string;
  driver_name?: string;
  delivery_address?: string;
  item_name?: string;
  quantity_allocated?: number;
}

export interface RouteRecord {
  id: string;
  origin_lat: number;
  origin_lng: number;
  dest_lat: number;
  dest_lng: number;
  vehicle_type: string;
  distance_km: number;
  duration_minutes: number;
  geometry_geojson: Record<string, unknown>;
  alternative_geojson: Record<string, unknown> | null;
  known_hazards: Array<Record<string, unknown>>;
  safety_confidence: 'verified_clear' | 'hazard_detected' | 'unverified';
  data_source: string;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
}

export interface ResponderRecord {
  id: string;
  user_id: string;
  unit_name: string;
  specialization: string;
  badge_id: string | null;
  state: string;
  district: string;
  availability_status: 'available' | 'dispatched' | 'busy' | 'off_duty';
  latitude: number | null;
  longitude: number | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  full_name?: string;
  mobile_number?: string;
}

export interface RescueAssignmentRecord {
  id: string;
  incident_id: string;
  responder_id: string;
  assigned_by: string;
  status: 'pending_acceptance' | 'accepted' | 'en_route' | 'on_scene' | 'completed' | 'escalated';
  notes: string | null;
  escalated_at: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  incident_code?: string;
  incident_title?: string;
  incident_category?: string;
  incident_severity?: string;
  incident_address?: string | null;
  incident_lat?: number | null;
  incident_lng?: number | null;
  unit_name?: string;
  responder_name?: string;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  title: string;
  message: string;
  language: string;
  category: string;
  related_entity_type: string | null;
  related_entity_id: string | null;
  delivery_channel: string;
  external_delivery_status: string;
  is_read: boolean;
  created_at: string;
}

export interface AiAgentRunRecord {
  id: string;
  trigger_type: string;
  user_id: string | null;
  incident_id: string | null;
  input_payload: Record<string, unknown>;
  output_payload: Record<string, unknown> | null;
  agents_invoked: string[];
  requires_human_approval: boolean;
  approval_status: 'auto_completed' | 'pending_approval' | 'approved' | 'rejected';
  approved_by: string | null;
  model_used: string;
  status: 'running' | 'completed' | 'failed';
  created_at: string;
  updated_at: string;
}

export interface AiAgentLogRecord {
  id: string;
  run_id: string;
  agent_name: string;
  step_order: number;
  input_summary: Record<string, unknown>;
  output_summary: Record<string, unknown>;
  duration_ms: number;
  status: string;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface LanguagePreferenceRecord {
  id: string;
  user_id: string;
  language_code: string;
  voice_input_enabled: boolean;
  tts_enabled: boolean;
  simple_language_mode: boolean;
  large_text_mode: boolean;
  high_contrast_mode: boolean;
  created_at: string;
  updated_at: string;
}

export interface VolunteerRecord {
  id: string;
  user_id: string;
  skills: string[];
  state: string;
  district: string;
  availability: string;
  created_at: string;
  full_name?: string;
}

export interface CommunityDonationRecord {
  id: string;
  donor_id: string;
  item_name: string;
  quantity: number;
  unit: string;
  pickup_address: string;
  state: string;
  district: string;
  status: string;
  created_at: string;
  donor_name?: string;
}
