import type { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export class SqliteDatabase {
  public db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    const requireTarget =
      typeof import.meta !== 'undefined' && import.meta.url
        ? import.meta.url
        : path.join(process.cwd(), 'package.json');
    const localRequire = createRequire(requireTarget);
    const { DatabaseSync: SqliteSync } = localRequire('node:sqlite') as {
      DatabaseSync: typeof DatabaseSync;
    };
    this.db = new SqliteSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  public initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY,
        auth_user_id TEXT UNIQUE,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT,
        mobile_number TEXT NOT NULL,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        preferred_language TEXT NOT NULL DEFAULT 'en',
        onboarding_completed INTEGER NOT NULL DEFAULT 0,
        notification_sms INTEGER NOT NULL DEFAULT 0,
        notification_email INTEGER NOT NULL DEFAULT 1,
        notification_push INTEGER NOT NULL DEFAULT 1,
        location_sharing_enabled INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_roles (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        assigned_by TEXT REFERENCES profiles(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(user_id, role)
      );

      CREATE TABLE IF NOT EXISTS emergency_contacts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        contact_name TEXT NOT NULL,
        relationship TEXT NOT NULL,
        phone_number TEXT NOT NULL,
        share_live_location INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_locations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        accuracy_meters REAL,
        source TEXT NOT NULL DEFAULT 'gps',
        address_label TEXT,
        state TEXT,
        district TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS emergency_incidents (
        id TEXT PRIMARY KEY,
        incident_code TEXT UNIQUE NOT NULL,
        reporter_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        category TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'high',
        status TEXT NOT NULL DEFAULT 'reported',
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        latitude REAL,
        longitude REAL,
        address TEXT,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        affected_people INTEGER NOT NULL DEFAULT 1,
        medical_help_needed INTEGER NOT NULL DEFAULT 0,
        required_assistance TEXT NOT NULL DEFAULT '[]',
        contact_phone TEXT,
        is_sos INTEGER NOT NULL DEFAULT 0,
        is_verified INTEGER NOT NULL DEFAULT 0,
        verified_by TEXT REFERENCES profiles(id),
        duplicate_of TEXT REFERENCES emergency_incidents(id),
        ai_classification TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS incident_updates (
        id TEXT PRIMARY KEY,
        incident_id TEXT NOT NULL REFERENCES emergency_incidents(id) ON DELETE CASCADE,
        actor_id TEXT REFERENCES profiles(id),
        previous_status TEXT,
        new_status TEXT NOT NULL,
        note TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS incident_evidence (
        id TEXT PRIMARY KEY,
        incident_id TEXT NOT NULL REFERENCES emergency_incidents(id) ON DELETE CASCADE,
        uploader_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        storage_path TEXT NOT NULL,
        file_size_bytes INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hospitals (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        address TEXT NOT NULL,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        phone_number TEXT,
        emergency_department_available INTEGER,
        total_beds INTEGER,
        available_beds INTEGER,
        data_source TEXT NOT NULL DEFAULT 'verified_directory',
        is_verified INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        verified_by TEXT REFERENCES profiles(id),
        last_verified_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS emergency_services (
        id TEXT PRIMARY KEY,
        service_type TEXT NOT NULL,
        name TEXT NOT NULL,
        address TEXT NOT NULL,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        phone_number TEXT,
        availability_status TEXT NOT NULL DEFAULT 'unverified',
        data_source TEXT NOT NULL DEFAULT 'verified_directory',
        is_verified INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        verified_by TEXT REFERENCES profiles(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shelters (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        address TEXT NOT NULL,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        capacity INTEGER NOT NULL DEFAULT 0,
        available_beds INTEGER NOT NULL DEFAULT 0,
        food_available INTEGER NOT NULL DEFAULT 0,
        water_available INTEGER NOT NULL DEFAULT 0,
        medical_support INTEGER NOT NULL DEFAULT 0,
        contact_phone TEXT,
        data_source TEXT NOT NULL DEFAULT 'verified_directory',
        is_verified INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS weather_alerts (
        id TEXT PRIMARY KEY,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        latitude REAL,
        longitude REAL,
        alert_type TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'medium',
        headline TEXT NOT NULL,
        description TEXT NOT NULL,
        temperature_c REAL,
        rainfall_mm REAL,
        wind_speed_kmh REAL,
        data_source TEXT NOT NULL,
        is_stale INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        fetched_at TEXT NOT NULL,
        expires_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS affected_areas (
        id TEXT PRIMARY KEY,
        area_type TEXT NOT NULL,
        name TEXT NOT NULL,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        radius_meters REAL NOT NULL DEFAULT 1500,
        severity TEXT NOT NULL DEFAULT 'high',
        is_active INTEGER NOT NULL DEFAULT 1,
        is_verified INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        reported_by TEXT REFERENCES profiles(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS suppliers (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        organization_name TEXT NOT NULL,
        registration_number TEXT,
        contact_phone TEXT NOT NULL,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        is_verified INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS warehouses (
        id TEXT PRIMARY KEY,
        supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        address TEXT NOT NULL,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS inventory (
        id TEXT PRIMARY KEY,
        warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
        item_category TEXT NOT NULL,
        item_name TEXT NOT NULL,
        unit TEXT NOT NULL,
        quantity_available INTEGER NOT NULL DEFAULT 0 CHECK (quantity_available >= 0),
        quantity_reserved INTEGER NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0),
        reorder_threshold INTEGER NOT NULL DEFAULT 50,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS supply_requests (
        id TEXT PRIMARY KEY,
        incident_id TEXT REFERENCES emergency_incidents(id) ON DELETE SET NULL,
        requester_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        item_category TEXT NOT NULL,
        item_name TEXT NOT NULL,
        quantity_requested INTEGER NOT NULL CHECK (quantity_requested > 0),
        unit TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'high',
        delivery_address TEXT NOT NULL,
        latitude REAL,
        longitude REAL,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        notes TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS supply_orders (
        id TEXT PRIMARY KEY,
        order_code TEXT UNIQUE NOT NULL,
        supply_request_id TEXT NOT NULL REFERENCES supply_requests(id) ON DELETE CASCADE,
        supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
        warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
        inventory_id TEXT NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
        quantity_allocated INTEGER NOT NULL CHECK (quantity_allocated > 0),
        approved_by TEXT REFERENCES profiles(id),
        status TEXT NOT NULL DEFAULT 'pending_approval',
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS delivery_vehicles (
        id TEXT PRIMARY KEY,
        registration_number TEXT UNIQUE NOT NULL,
        vehicle_type TEXT NOT NULL,
        capacity_kg INTEGER NOT NULL DEFAULT 1000,
        status TEXT NOT NULL DEFAULT 'available',
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS drivers (
        id TEXT PRIMARY KEY,
        user_id TEXT UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        license_number TEXT NOT NULL,
        assigned_vehicle_id TEXT REFERENCES delivery_vehicles(id) ON DELETE SET NULL,
        phone_number TEXT NOT NULL,
        is_available INTEGER NOT NULL DEFAULT 1,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vehicle_locations (
        id TEXT PRIMARY KEY,
        vehicle_id TEXT NOT NULL REFERENCES delivery_vehicles(id) ON DELETE CASCADE,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        speed_kmh REAL,
        source TEXT NOT NULL DEFAULT 'gps',
        is_demo INTEGER NOT NULL DEFAULT 0,
        recorded_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS delivery_assignments (
        id TEXT PRIMARY KEY,
        supply_order_id TEXT NOT NULL REFERENCES supply_orders(id) ON DELETE CASCADE,
        vehicle_id TEXT NOT NULL REFERENCES delivery_vehicles(id) ON DELETE CASCADE,
        driver_id TEXT NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
        route_record_id TEXT,
        status TEXT NOT NULL DEFAULT 'assigned',
        eta_minutes INTEGER,
        dispatched_at TEXT,
        completed_at TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS route_records (
        id TEXT PRIMARY KEY,
        origin_lat REAL NOT NULL,
        origin_lng REAL NOT NULL,
        dest_lat REAL NOT NULL,
        dest_lng REAL NOT NULL,
        vehicle_type TEXT NOT NULL,
        distance_km REAL NOT NULL,
        duration_minutes REAL NOT NULL,
        geometry_geojson TEXT NOT NULL,
        alternative_geojson TEXT,
        known_hazards TEXT NOT NULL DEFAULT '[]',
        safety_confidence TEXT NOT NULL DEFAULT 'unverified',
        data_source TEXT NOT NULL,
        approved_by TEXT REFERENCES profiles(id),
        approved_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS responders (
        id TEXT PRIMARY KEY,
        user_id TEXT UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        unit_name TEXT NOT NULL,
        specialization TEXT NOT NULL,
        badge_id TEXT,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        availability_status TEXT NOT NULL DEFAULT 'available',
        latitude REAL,
        longitude REAL,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rescue_assignments (
        id TEXT PRIMARY KEY,
        incident_id TEXT NOT NULL REFERENCES emergency_incidents(id) ON DELETE CASCADE,
        responder_id TEXT NOT NULL REFERENCES responders(id) ON DELETE CASCADE,
        assigned_by TEXT NOT NULL REFERENCES profiles(id),
        status TEXT NOT NULL DEFAULT 'pending_acceptance',
        notes TEXT,
        escalated_at TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'en',
        category TEXT NOT NULL DEFAULT 'alert',
        related_entity_type TEXT,
        related_entity_id TEXT,
        delivery_channel TEXT NOT NULL DEFAULT 'in_app',
        external_delivery_status TEXT NOT NULL DEFAULT 'not_configured',
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_agent_runs (
        id TEXT PRIMARY KEY,
        trigger_type TEXT NOT NULL,
        user_id TEXT REFERENCES profiles(id),
        incident_id TEXT REFERENCES emergency_incidents(id),
        input_payload TEXT NOT NULL,
        output_payload TEXT,
        agents_invoked TEXT NOT NULL DEFAULT '[]',
        requires_human_approval INTEGER NOT NULL DEFAULT 0,
        approval_status TEXT NOT NULL DEFAULT 'auto_completed',
        approved_by TEXT REFERENCES profiles(id),
        model_used TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'completed',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_agent_logs (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL REFERENCES ai_agent_runs(id) ON DELETE CASCADE,
        agent_name TEXT NOT NULL,
        step_order INTEGER NOT NULL,
        input_summary TEXT NOT NULL,
        output_summary TEXT NOT NULL,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'success',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT REFERENCES profiles(id),
        actor_role TEXT,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        details TEXT NOT NULL DEFAULT '{}',
        ip_address TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS language_preferences (
        id TEXT PRIMARY KEY,
        user_id TEXT UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        language_code TEXT NOT NULL DEFAULT 'en',
        voice_input_enabled INTEGER NOT NULL DEFAULT 1,
        tts_enabled INTEGER NOT NULL DEFAULT 0,
        simple_language_mode INTEGER NOT NULL DEFAULT 0,
        large_text_mode INTEGER NOT NULL DEFAULT 0,
        high_contrast_mode INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS volunteers (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        skills TEXT NOT NULL DEFAULT '[]',
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        availability TEXT NOT NULL DEFAULT 'available',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS community_donations (
        id TEXT PRIMARY KEY,
        donor_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        item_name TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        unit TEXT NOT NULL,
        pickup_address TEXT NOT NULL,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pledged',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_conversations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        title TEXT NOT NULL DEFAULT 'RAKSHA AI Session',
        language TEXT NOT NULL DEFAULT 'en',
        last_run_id TEXT REFERENCES ai_agent_runs(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        tool_calls TEXT,
        tool_results TEXT,
        model_used TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_incidents_status ON emergency_incidents(status, severity);
      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
      CREATE INDEX IF NOT EXISTS idx_inventory_warehouse ON inventory(warehouse_id);
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_conv_user ON ai_conversations(user_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_msg_conv ON ai_messages(conversation_id, created_at ASC);
    `);
  }

  public transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public newId(): string {
    return randomUUID();
  }

  public now(): string {
    return new Date().toISOString();
  }
}
