import bcrypt from 'bcryptjs';
import { SqliteDatabase } from './sqliteStore.js';

export function seedDemoData(store: SqliteDatabase): void {
  const existing = store.db.prepare('SELECT COUNT(*) as cnt FROM profiles WHERE is_demo = 1').get() as { cnt: number };
  if (existing.cnt > 0) return;

  const now = store.now();
  const demoPassHash = bcrypt.hashSync('RakshaDemo@2026', 10);

  store.transaction(() => {
    const users = [
      {
        id: '00000000-0000-4000-8000-000000000001',
        full_name: 'Dr. Arjun Verma (Demo Authority)',
        email: 'admin@raksha-demo.in',
        mobile: '+91-9810000001',
        state: 'Delhi',
        district: 'New Delhi',
        lang: 'en',
        role: 'admin',
        lat: 28.6139,
        lng: 77.2090,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        full_name: 'Priya Sharma (Demo Citizen)',
        email: 'citizen@raksha-demo.in',
        mobile: '+91-9810000002',
        state: 'Telangana',
        district: 'Hyderabad',
        lang: 'te',
        role: 'citizen',
        lat: 17.3850,
        lng: 78.4867,
      },
      {
        id: '00000000-0000-4000-8000-000000000003',
        full_name: 'Inspector Vikram Rathore (NDRF Demo)',
        email: 'responder@raksha-demo.in',
        mobile: '+91-9810000003',
        state: 'Delhi',
        district: 'New Delhi',
        lang: 'hi',
        role: 'responder',
        lat: 28.6289,
        lng: 77.2410,
      },
      {
        id: '00000000-0000-4000-8000-000000000004',
        full_name: 'Suresh Reddy (Demo Relief Supplier)',
        email: 'supplier@raksha-demo.in',
        mobile: '+91-9810000004',
        state: 'Telangana',
        district: 'Hyderabad',
        lang: 'te',
        role: 'supplier',
        lat: 17.4239,
        lng: 78.4738,
      },
      {
        id: '00000000-0000-4000-8000-000000000005',
        full_name: 'Manoj Kumar (Demo Relief Driver)',
        email: 'driver@raksha-demo.in',
        mobile: '+91-9810000005',
        state: 'Delhi',
        district: 'New Delhi',
        lang: 'hi',
        role: 'driver',
        lat: 28.5921,
        lng: 77.2290,
      },
      {
        id: '00000000-0000-4000-8000-000000000006',
        full_name: 'Dr. Kavita Nair (Demo Hospital Admin)',
        email: 'hospital@raksha-demo.in',
        mobile: '+91-9810000006',
        state: 'Maharashtra',
        district: 'Mumbai',
        lang: 'mr',
        role: 'hospital_admin',
        lat: 19.0022,
        lng: 72.8419,
      },
    ];

    const insertProfile = store.db.prepare(`
      INSERT INTO profiles (
        id, auth_user_id, full_name, email, password_hash, mobile_number,
        state, district, preferred_language, onboarding_completed,
        notification_sms, notification_email, notification_push, location_sharing_enabled,
        is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 1, 1, 1, 1, ?, ?)
    `);
    const insertRole = store.db.prepare(`
      INSERT INTO user_roles (id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
    `);
    const insertLang = store.db.prepare(`
      INSERT INTO language_preferences (id, user_id, language_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
    `);

    for (const u of users) {
      insertProfile.run(u.id, u.id, u.full_name, u.email, demoPassHash, u.mobile, u.state, u.district, u.lang, now, now);
      insertRole.run(store.newId(), u.id, u.role, now, now);
      insertLang.run(store.newId(), u.id, u.lang, now, now);
    }

    // Emergency Contact for demo citizen
    store.db.prepare(`
      INSERT INTO emergency_contacts (id, user_id, contact_name, relationship, phone_number, share_live_location, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).run(store.newId(), '00000000-0000-4000-8000-000000000002', 'Ramesh Sharma', 'Spouse', '+91-9810000099', now, now);

    // Demo Hospitals across India (clearly marked demo_seed)
    const hospitals = [
      ['11111111-1111-4111-8111-111111111101', 'AIIMS Emergency Trauma Centre (Demo)', 'Sri Aurobindo Marg, Ansari Nagar, New Delhi', 'Delhi', 'New Delhi', 28.5672, 77.2100, '+91-11-26588500', 1, 2400, 145],
      ['11111111-1111-4111-8111-111111111102', 'Safdarjung Hospital (Demo)', 'Ring Road, Ansari Nagar West, New Delhi', 'Delhi', 'New Delhi', 28.5680, 77.2058, '+91-11-26707444', 1, 1500, 74],
      ['11111111-1111-4111-8111-111111111103', 'Osmania General Hospital (Demo)', 'Afzalgunj, Hyderabad, Telangana', 'Telangana', 'Hyderabad', 17.3753, 78.4744, '+91-40-24600121', 1, 1168, 82],
      ['11111111-1111-4111-8111-111111111104', 'Gandhi Hospital Secunderabad (Demo)', 'Musheerabad, Secunderabad, Telangana', 'Telangana', 'Hyderabad', 17.4242, 78.5038, '+91-40-27505566', 1, 1200, 91],
      ['11111111-1111-4111-8111-111111111105', 'KEM Hospital Parel (Demo)', 'Acharya Donde Marg, Parel, Mumbai', 'Maharashtra', 'Mumbai', 19.0022, 72.8419, '+91-22-24107000', 1, 1800, 96],
      ['11111111-1111-4111-8111-111111111106', 'Rajiv Gandhi Govt General Hospital (Demo)', 'Park Town, Chennai, Tamil Nadu', 'Tamil Nadu', 'Chennai', 13.0815, 80.2768, '+91-44-25305000', 1, 2722, 110],
      ['11111111-1111-4111-8111-111111111107', 'Victoria Hospital Bengaluru (Demo)', 'Fort Road, New Tharagupet, Bengaluru', 'Karnataka', 'Bengaluru Urban', 12.9634, 77.5738, '+91-80-26701150', 1, 1000, 64],
      ['11111111-1111-4111-8111-111111111108', 'SSKM Medical College Hospital (Demo)', 'AJC Bose Rd, Kolkata, West Bengal', 'West Bengal', 'Kolkata', 22.5396, 88.3426, '+91-33-22236242', 1, 1775, 88],
    ] as const;

    const insHosp = store.db.prepare(`
      INSERT INTO hospitals (id, name, address, state, district, latitude, longitude, phone_number, emergency_department_available, total_beds, available_beds, data_source, is_verified, is_demo, last_verified_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo_seed', 1, 1, ?, ?, ?)
    `);
    for (const h of hospitals) insHosp.run(...h, now, now, now);

    // Demo Emergency Services (Ambulance, Fire, Police)
    const services = [
      ['12111111-1111-4111-8111-111111111101', 'ambulance', 'EMRI 108 Ambulance Hub Delhi (Demo)', 'Connaught Place Dispatch Bay, New Delhi', 'Delhi', 'New Delhi', 28.6315, 77.2167, '108', 'demo_available'],
      ['12111111-1111-4111-8111-111111111102', 'fire_station', 'Delhi Fire Service HQ (Demo)', 'Connaught Lane, Barakhamba, New Delhi', 'Delhi', 'New Delhi', 28.6304, 77.2249, '101', 'demo_available'],
      ['12111111-1111-4111-8111-111111111103', 'police_station', 'Parliament Street Police Station (Demo)', 'Sansad Marg, New Delhi', 'Delhi', 'New Delhi', 28.6227, 77.2131, '112', 'demo_available'],
      ['12111111-1111-4111-8111-111111111104', 'ambulance', 'Telangana 108 Ambulance Unit (Demo)', 'Nampally Station Rd, Hyderabad', 'Telangana', 'Hyderabad', 17.3910, 78.4680, '108', 'demo_available'],
      ['12111111-1111-4111-8111-111111111105', 'fire_station', 'Assembly Fire Station Hyderabad (Demo)', 'Public Gardens Rd, Saifabad, Hyderabad', 'Telangana', 'Hyderabad', 17.4018, 78.4694, '101', 'demo_available'],
      ['12111111-1111-4111-8111-111111111106', 'police_station', 'Abids Police Station (Demo)', 'Abids Road, Hyderabad', 'Telangana', 'Hyderabad', 17.3895, 78.4765, '112', 'demo_available'],
      ['12111111-1111-4111-8111-111111111107', 'ambulance', 'Mumbai 108 Emergency Fleet (Demo)', 'Dadar East, Mumbai', 'Maharashtra', 'Mumbai', 19.0178, 72.8478, '108', 'demo_available'],
    ] as const;

    const insSvc = store.db.prepare(`
      INSERT INTO emergency_services (id, service_type, name, address, state, district, latitude, longitude, phone_number, availability_status, data_source, is_verified, is_demo, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo_seed', 1, 1, ?, ?)
    `);
    for (const s of services) insSvc.run(...s, now, now);

    // Demo Shelters
    const shelters = [
      ['22222222-2222-4222-8222-222222222201', 'Yamuna Sports Complex Relief Camp (Demo)', 'Surajmal Vihar, East Delhi', 'Delhi', 'New Delhi', 28.6612, 77.3095, 500, 320, 1, 1, 1, '112'],
      ['22222222-2222-4222-8222-222222222202', 'LB Stadium Emergency Shelter (Demo)', 'Basheer Bagh, Hyderabad', 'Telangana', 'Hyderabad', 17.3994, 78.4731, 600, 410, 1, 1, 1, '112'],
      ['22222222-2222-4222-8222-222222222203', 'Andheri Sports Complex Relief Hub (Demo)', 'Andheri West, Mumbai', 'Maharashtra', 'Mumbai', 19.1264, 72.8332, 450, 275, 1, 1, 0, '112'],
    ] as const;

    const insShelter = store.db.prepare(`
      INSERT INTO shelters (id, name, address, state, district, latitude, longitude, capacity, available_beds, food_available, water_available, medical_support, contact_phone, data_source, is_verified, is_demo, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo_seed', 1, 1, ?, ?)
    `);
    for (const sh of shelters) insShelter.run(...sh, now, now);

    // Demo Weather Alerts
    store.db.prepare(`
      INSERT INTO weather_alerts (id, state, district, latitude, longitude, alert_type, severity, headline, description, temperature_c, rainfall_mm, wind_speed_kmh, data_source, is_stale, is_demo, fetched_at, created_at, updated_at)
      VALUES
        (?, 'Telangana', 'Hyderabad', 17.3850, 78.4867, 'heavy_rainfall', 'high', 'Demo Alert: Heavy Monsoon Rainfall Watch', 'Simulated demo alert: 65mm rainfall expected over Musi basin low-lying wards.', 27.5, 65.4, 28.0, 'demo_seed', 0, 1, ?, ?, ?),
        (?, 'Delhi', 'New Delhi', 28.6139, 77.2090, 'flood_watch', 'medium', 'Demo Alert: Yamuna Water Level Advisory', 'Simulated demo alert: Monitor Yamuna floodplains near ITO and Mayur Vihar.', 29.0, 22.0, 18.5, 'demo_seed', 0, 1, ?, ?, ?)
    `).run(store.newId(), now, now, now, store.newId(), now, now, now);

    // Demo Affected Areas (Flood zones / Blocked roads)
    store.db.prepare(`
      INSERT INTO affected_areas (id, area_type, name, state, district, latitude, longitude, radius_meters, severity, is_active, is_verified, is_demo, created_at, updated_at)
      VALUES
        (?, 'flood_zone', 'Musi River Low-Lying Zone (Demo)', 'Telangana', 'Hyderabad', 17.3712, 78.4804, 1800, 'high', 1, 1, 1, ?, ?),
        (?, 'blocked_road', 'Yamuna Floodplain Ring Road Section (Demo)', 'Delhi', 'New Delhi', 28.6360, 77.2490, 900, 'critical', 1, 1, 1, ?, ?)
    `).run(store.newId(), now, now, store.newId(), now, now);

    // Demo Supplier, Warehouses, Inventory
    const supplierId = '33333333-3333-4333-8333-333333333301';
    store.db.prepare(`
      INSERT INTO suppliers (id, user_id, organization_name, registration_number, contact_phone, state, district, is_verified, is_demo, created_at, updated_at)
      VALUES (?, '00000000-0000-4000-8000-000000000004', 'Deccan Relief Logistics & Medical Corp (Demo)', 'CIN-TS-2026-DEMO', '+91-9810000004', 'Telangana', 'Hyderabad', 1, 1, ?, ?)
    `).run(supplierId, now, now);

    const wh1 = '44444444-4444-4444-8444-444444444401';
    const wh2 = '44444444-4444-4444-8444-444444444402';
    store.db.prepare(`
      INSERT INTO warehouses (id, supplier_id, name, address, state, district, latitude, longitude, is_active, is_demo, created_at, updated_at)
      VALUES
        (?, ?, 'Hyderabad Central Relief Depot (Demo)', 'Sanath Nagar Industrial Estate, Hyderabad', 'Telangana', 'Hyderabad', 17.4562, 78.4441, 1, 1, ?, ?),
        (?, ?, 'Delhi NCR Rapid Logistics Hub (Demo)', 'Okhla Phase II, New Delhi', 'Delhi', 'New Delhi', 28.5355, 77.2732, 1, 1, ?, ?)
    `).run(wh1, supplierId, now, now, wh2, supplierId, now, now);

    const invItems = [
      [wh1, 'water', 'Drinking Water (20L Cans)', 'cans', 1200, 50, 150],
      [wh1, 'food', 'Ready-to-Eat Food Packets', 'packets', 2500, 100, 300],
      [wh1, 'food', 'Fortified Rice Bags (25kg)', 'bags', 450, 20, 80],
      [wh1, 'medicine', 'Emergency First-Aid Kits', 'kits', 600, 25, 100],
      [wh1, 'medicine', 'ORS & Water Purification Tablets', 'boxes', 900, 0, 120],
      [wh1, 'shelter', 'Thermal Relief Blankets', 'units', 800, 40, 100],
      [wh2, 'water', 'Drinking Water (20L Cans)', 'cans', 1500, 0, 200],
      [wh2, 'food', 'Ready-to-Eat Food Packets', 'packets', 3200, 120, 400],
      [wh2, 'medicine', 'Trauma & First-Aid Kits', 'kits', 750, 30, 100],
      [wh2, 'rescue', 'Inflatable Rescue Jackets & Ropes', 'kits', 180, 10, 30],
    ] as const;

    const insInv = store.db.prepare(`
      INSERT INTO inventory (id, warehouse_id, item_category, item_name, unit, quantity_available, quantity_reserved, reorder_threshold, is_demo, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    for (const item of invItems) insInv.run(store.newId(), ...item, now, now);

    // Demo Responder
    const responderId = '55555555-5555-4555-8555-555555555501';
    store.db.prepare(`
      INSERT INTO responders (id, user_id, unit_name, specialization, badge_id, state, district, availability_status, latitude, longitude, is_demo, created_at, updated_at)
      VALUES (?, '00000000-0000-4000-8000-000000000003', 'NDRF Rapid Swift Unit Alpha (Demo)', 'Flood & Urban Search Rescue', 'NDRF-DEL-07', 'Delhi', 'New Delhi', 'available', 28.6289, 77.2410, 1, ?, ?)
    `).run(responderId, now, now);

    // Demo Vehicles & Driver
    const veh1 = '66666666-6666-4666-8666-666666666601';
    const veh2 = '66666666-6666-4666-8666-666666666602';
    const veh3 = '66666666-6666-4666-8666-666666666603';
    store.db.prepare(`
      INSERT INTO delivery_vehicles (id, registration_number, vehicle_type, capacity_kg, status, state, district, is_demo, created_at, updated_at)
      VALUES
        (?, 'DL-01-RK-1102', 'relief_truck', 5000, 'available', 'Delhi', 'New Delhi', 1, ?, ?),
        (?, 'TS-09-RK-2204', 'water_tanker', 8000, 'on_the_way', 'Telangana', 'Hyderabad', 1, ?, ?),
        (?, 'DL-01-AM-1081', 'ambulance', 1200, 'available', 'Delhi', 'New Delhi', 1, ?, ?)
    `).run(veh1, now, now, veh2, now, now, veh3, now, now);

    store.db.prepare(`
      INSERT INTO drivers (id, user_id, license_number, assigned_vehicle_id, phone_number, is_available, is_demo, created_at, updated_at)
      VALUES (?, '00000000-0000-4000-8000-000000000005', 'DL-2020-0098412', ?, '+91-9810000005', 1, 1, ?, ?)
    `).run('77777777-7777-4777-8777-777777777701', veh1, now, now);

    store.db.prepare(`
      INSERT INTO vehicle_locations (id, vehicle_id, latitude, longitude, speed_kmh, source, is_demo, recorded_at, created_at, updated_at)
      VALUES
        (?, ?, 28.5921, 77.2290, 0, 'demo_seed', 1, ?, ?, ?),
        (?, ?, 17.4120, 78.4650, 34.5, 'demo_seed', 1, ?, ?, ?),
        (?, ?, 28.5740, 77.2180, 0, 'demo_seed', 1, ?, ?, ?)
    `).run(
      store.newId(), veh1, now, now, now,
      store.newId(), veh2, now, now, now,
      store.newId(), veh3, now, now, now
    );

    // Demo Emergency Incidents
    const inc1 = '88888888-8888-4888-8888-888888888801';
    const inc2 = '88888888-8888-4888-8888-888888888802';
    store.db.prepare(`
      INSERT INTO emergency_incidents (
        id, incident_code, reporter_id, category, severity, status, title, description,
        latitude, longitude, address, state, district, affected_people, medical_help_needed,
        required_assistance, contact_phone, is_sos, is_verified, is_demo, created_at, updated_at
      ) VALUES
        (?, 'INC-2026-DEMO01', '00000000-0000-4000-8000-000000000002', 'flood', 'critical', 'verified',
         'Demo: Musi Basin Waterlogging & Stranded Families',
         'Simulated demo report: Rising floodwater near Chaderghat low-lying bridge, 18 people requesting evacuation and drinking water.',
         17.3735, 78.4872, 'Chaderghat, Hyderabad, Telangana', 'Telangana', 'Hyderabad', 18, 3,
         '["rescue_boat","drinking_water","first_aid"]', '+91-9810000002', 0, 1, 1, ?, ?),
        (?, 'INC-2026-DEMO02', '00000000-0000-4000-8000-000000000002', 'medical', 'high', 'reported',
         'Demo: Road Accident Traffic Blockage Near ITO',
         'Simulated demo report: Multi-vehicle collision requiring ambulance support and traffic clearance.',
         28.6285, 77.2415, 'ITO Crossing, New Delhi', 'Delhi', 'New Delhi', 4, 2,
         '["ambulance","medical_kit"]', '+91-9810000002', 0, 0, 1, ?, ?)
    `).run(inc1, now, now, inc2, now, now);

    store.db.prepare(`
      INSERT INTO incident_updates (id, incident_id, actor_id, previous_status, new_status, note, created_at, updated_at)
      VALUES (?, ?, '00000000-0000-4000-8000-000000000001', 'reported', 'verified', 'Demo incident verified by Command Center administrator.', ?, ?)
    `).run(store.newId(), inc1, now, now);

    // Demo Supply Request
    store.db.prepare(`
      INSERT INTO supply_requests (id, incident_id, requester_id, item_category, item_name, quantity_requested, unit, priority, delivery_address, latitude, longitude, state, district, status, notes, is_demo, created_at, updated_at)
      VALUES (?, ?, '00000000-0000-4000-8000-000000000002', 'water', 'Drinking Water (20L Cans)', 40, 'cans', 'critical', 'Chaderghat Relief Point, Hyderabad', 17.3735, 78.4872, 'Telangana', 'Hyderabad', 'pending', 'Demo supply request for flood-affected families', 1, ?, ?)
    `).run(store.newId(), inc1, now, now);

    // Demo Notification
    store.db.prepare(`
      INSERT INTO notifications (id, user_id, title, message, language, category, related_entity_type, related_entity_id, delivery_channel, external_delivery_status, is_read, created_at, updated_at)
      VALUES
        (?, '00000000-0000-4000-8000-000000000002', 'Demo Mode Active', 'You are viewing RAKSHA AI Demo Mode with simulated emergency records. Dial 112 for real emergencies in India.', 'en', 'system', NULL, NULL, 'in_app', 'not_applicable', 0, ?, ?),
        (?, '00000000-0000-4000-8000-000000000001', 'New Demo Incident Verified', 'INC-2026-DEMO01 (Flood - Hyderabad) is awaiting responder assignment and supply allocation.', 'en', 'incident', 'emergency_incidents', ?, 'in_app', 'not_applicable', 0, ?, ?)
    `).run(store.newId(), now, now, store.newId(), inc1, now, now);
  });
}
