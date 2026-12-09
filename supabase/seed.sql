-- =============================================================================
-- RAKSHA AI - Safe Demo Seed Data (All records marked is_demo = TRUE)
-- Never run this in a verified LIVE production emergency database without review.
-- =============================================================================

-- Demo Profiles (passwords hashed in backend runtime seeder; placeholders here for SQL parity)
INSERT INTO public.hospitals (id, name, address, state, district, latitude, longitude, phone_number, emergency_department_available, total_beds, available_beds, data_source, is_verified, is_demo)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'AIIMS New Delhi (Demo Reference)', 'Sri Aurobindo Marg, Ansari Nagar, New Delhi 110029', 'Delhi', 'New Delhi', 28.5672, 77.2100, '+91-11-26588500', TRUE, 2400, 145, 'demo_seed', TRUE, TRUE),
  ('11111111-1111-4111-8111-111111111102', 'Osmania General Hospital (Demo Reference)', 'Afzalgunj, Hyderabad, Telangana 500012', 'Telangana', 'Hyderabad', 17.3753, 78.4744, '+91-40-24600121', TRUE, 1168, 82, 'demo_seed', TRUE, TRUE),
  ('11111111-1111-4111-8111-111111111103', 'KEM Hospital Mumbai (Demo Reference)', 'Acharya Donde Marg, Parel, Mumbai, Maharashtra 400012', 'Maharashtra', 'Mumbai', 19.0022, 72.8419, '+91-22-24107000', TRUE, 1800, 96, 'demo_seed', TRUE, TRUE),
  ('11111111-1111-4111-8111-111111111104', 'Rajiv Gandhi Govt General Hospital (Demo Reference)', 'Poonamallee High Rd, Park Town, Chennai, Tamil Nadu 600003', 'Tamil Nadu', 'Chennai', 13.0815, 80.2768, '+91-44-25305000', TRUE, 2722, 110, 'demo_seed', TRUE, TRUE),
  ('11111111-1111-4111-8111-111111111105', 'Victoria Hospital Bengaluru (Demo Reference)', 'Fort Road, New Tharagupet, Bengaluru, Karnataka 560002', 'Karnataka', 'Bengaluru Urban', 12.9634, 77.5738, '+91-80-26701150', TRUE, 1000, 64, 'demo_seed', TRUE, TRUE)
ON CONFLICT DO NOTHING;

INSERT INTO public.shelters (id, name, address, state, district, latitude, longitude, capacity, available_beds, food_available, water_available, medical_support, contact_phone, data_source, is_verified, is_demo)
VALUES
  ('22222222-2222-4222-8222-222222222201', 'Yamuna Sports Complex Relief Camp (Demo)', 'Surajmal Vihar, Delhi 110092', 'Delhi', 'East Delhi', 28.6612, 77.3095, 500, 320, TRUE, TRUE, TRUE, '112', 'demo_seed', TRUE, TRUE),
  ('22222222-2222-4222-8222-222222222202', 'LB Stadium Emergency Shelter (Demo)', 'Basheer Bagh, Hyderabad, Telangana 500001', 'Telangana', 'Hyderabad', 17.3994, 78.4731, 600, 410, TRUE, TRUE, TRUE, '112', 'demo_seed', TRUE, TRUE),
  ('22222222-2222-4222-8222-222222222203', 'Andheri Sports Complex Relief Hub (Demo)', 'Veera Desai Rd, Andheri West, Mumbai 400053', 'Maharashtra', 'Mumbai', 19.1264, 72.8332, 450, 275, TRUE, TRUE, FALSE, '112', 'demo_seed', TRUE, TRUE)
ON CONFLICT DO NOTHING;
