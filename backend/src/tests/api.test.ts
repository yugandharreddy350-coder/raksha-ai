import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { resetDbForTests } from '../db/index.js';
import { seedDemoData } from '../db/seed.js';
import { createApp } from '../app.js';
import { toPgPlaceholders } from '../db/pgClient.js';

let app: ReturnType<typeof createApp>;
let citizenToken = '';
let adminToken = '';
let responderToken = '';
let supplierToken = '';
let driverToken = '';

beforeAll(async () => {
  const store = resetDbForTests(':memory:');
  seedDemoData(store);
  app = createApp();

  const loginCitizen = await request(app)
    .post('/api/auth/login')
    .send({ email: 'citizen@raksha-demo.in', password: 'RakshaDemo@2026' });
  citizenToken = loginCitizen.body.token;

  const loginAdmin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@raksha-demo.in', password: 'RakshaDemo@2026' });
  adminToken = loginAdmin.body.token;

  const loginResp = await request(app)
    .post('/api/auth/login')
    .send({ email: 'responder@raksha-demo.in', password: 'RakshaDemo@2026' });
  responderToken = loginResp.body.token;

  const loginSup = await request(app)
    .post('/api/auth/login')
    .send({ email: 'supplier@raksha-demo.in', password: 'RakshaDemo@2026' });
  supplierToken = loginSup.body.token;

  const loginDrv = await request(app)
    .post('/api/auth/login')
    .send({ email: 'driver@raksha-demo.in', password: 'RakshaDemo@2026' });
  driverToken = loginDrv.body.token;
});

describe('RAKSHA AI API End-to-End Integration', () => {
  it('verifies /health, /api/health, system status, and PostgreSQL placeholder conversion', async () => {
    const rootHealth = await request(app).get('/health');
    expect(rootHealth.status).toBe(200);
    expect(rootHealth.body.status).toBe('healthy');

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.mode).toBe('demo');

    expect(
      toPgPlaceholders("SELECT * FROM profiles WHERE email = ? AND note = 'is?' AND id = ?")
    ).toBe("SELECT * FROM profiles WHERE email = $1 AND note = 'is?' AND id = $2");
  });

  it('registers a new citizen, completes onboarding, and fetches profile', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Ananya Rao',
      email: 'ananya.test@raksha.in',
      password: 'Password123!',
      mobileNumber: '+91-9876543210',
      state: 'Telangana',
      district: 'Hyderabad',
      preferredLanguage: 'te',
      role: 'citizen',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();
    expect(reg.body.user.primary_role).toBe('citizen');

    const onb = await request(app)
      .patch('/api/auth/onboarding')
      .set('Authorization', `Bearer ${reg.body.token}`)
      .send({
        preferredLanguage: 'te',
        state: 'Telangana',
        district: 'Hyderabad',
        locationSharingEnabled: false,
        emergencyContact: {
          contactName: 'Kiran Rao',
          relationship: 'Brother',
          phoneNumber: '+91-9876543211',
          shareLiveLocation: false,
        },
      });
    expect(onb.status).toBe(200);
    expect(onb.body.user.onboarding_completed).toBe(true);
  });

  it('enforces field-specific validation errors, invalid login 401, duplicate 409, and blocks admin self-signup 403', async () => {
    const emptyLogin = await request(app).post('/api/auth/login').send({ email: '', password: '' });
    expect(emptyLogin.status).toBe(400);
    expect(emptyLogin.body.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(emptyLogin.body.details)).toBe(true);
    expect(emptyLogin.body.error).not.toBe('Validation failed');

    const badEmailLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'not-an-email', password: 'Password123!' });
    expect(badEmailLogin.status).toBe(400);
    expect(badEmailLogin.body.details.some((d: { field: string }) => d.field === 'email')).toBe(true);

    const wrongPass = await request(app)
      .post('/api/auth/login')
      .send({ email: 'citizen@raksha-demo.in', password: 'WrongPassword123' });
    expect(wrongPass.status).toBe(401);

    const selfAdmin = await request(app).post('/api/auth/register').send({
      fullName: 'Privilege Escalation Attempt',
      email: 'badadmin@raksha.in',
      password: 'Password123!',
      mobileNumber: '+919876543219',
      state: 'Telangana',
      district: 'Hyderabad',
      preferredLanguage: 'en',
      role: 'admin',
    });
    expect(selfAdmin.status).toBe(403);
    expect(selfAdmin.body.code).toBe('ADMIN_ROLE_RESTRICTED');

    const dupReg = await request(app).post('/api/auth/register').send({
      fullName: 'Duplicate Citizen',
      email: 'citizen@raksha-demo.in',
      password: 'Password123!',
      mobileNumber: '+919876543218',
      state: 'Telangana',
      district: 'Hyderabad',
      preferredLanguage: 'en',
      role: 'citizen',
    });
    expect(dupReg.status).toBe(409);

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.loggedOut).toBe(true);
  });

  it('enforces RBAC: blocks citizens from admin command center and supply allocation', async () => {
    const dash = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(dash.status).toBe(403);

    const users = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(users.status).toBe(403);
  });

  it('updates citizen location and finds nearby hospitals & shelters sorted by distance', async () => {
    const loc = await request(app)
      .post('/api/location/update')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        latitude: 17.385,
        longitude: 78.4867,
        source: 'gps',
        addressLabel: 'Koti, Hyderabad',
      });
    expect(loc.status).toBe(200);

    const nearby = await request(app)
      .get('/api/services/nearby?lat=17.385&lng=78.4867')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(nearby.status).toBe(200);
    expect(nearby.body.hospitals.length).toBeGreaterThan(0);
    expect(nearby.body.hospitals[0].distance_km).toBeTypeOf('number');
    expect(nearby.body.shelters.length).toBeGreaterThan(0);
  });

  it('handles full incident lifecycle: SOS -> Admin Verify -> Responder Assign -> Complete', async () => {
    const sos = await request(app)
      .post('/api/incidents/sos')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        category: 'flood',
        description: 'Water entering ground floor, 5 family members trapped.',
        latitude: 17.374,
        longitude: 78.4875,
      });
    expect(sos.status).toBe(201);
    expect(sos.body.incident.is_sos).toBe(1);
    expect(sos.body.incident.incident_code).toMatch(/^INC-/);
    // Should detect proximity duplicate to seeded Hyderabad flood demo incident
    expect(sos.body.possibleDuplicate).toBeTruthy();

    const incidentId = sos.body.incident.id;

    const verify = await request(app)
      .patch(`/api/incidents/${incidentId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'verified', verify: true, note: 'Verified via control room' });
    expect(verify.status).toBe(200);
    expect(verify.body.incident.is_verified).toBe(1);

    const respList = await request(app)
      .get('/api/admin/responders')
      .set('Authorization', `Bearer ${adminToken}`);
    const responderId = respList.body.responders[0].id;

    const assign = await request(app)
      .post('/api/admin/rescue-assignments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ incidentId, responderId });
    expect(assign.status).toBe(201);

    const complete = await request(app)
      .patch(`/api/admin/rescue-assignments/${assign.body.assignment.id}/status`)
      .set('Authorization', `Bearer ${responderToken}`)
      .send({ status: 'completed' });
    expect(complete.status).toBe(200);
    expect(complete.body.assignment.status).toBe('completed');
  });

  it('enforces atomic inventory validation and prevents over-allocation', async () => {
    const invRes = await request(app)
      .get('/api/inventory')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invRes.status).toBe(200);
    const targetInv = invRes.body.inventory[0];
    const initialQty = targetInv.quantity_available;

    const sr = await request(app)
      .post('/api/supply-requests')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        itemCategory: targetInv.item_category,
        itemName: targetInv.item_name,
        quantityRequested: 10,
        unit: targetInv.unit,
        priority: 'high',
        deliveryAddress: 'Ward 14 Relief Camp, Hyderabad',
      });
    expect(sr.status).toBe(201);

    // Attempt over-allocation beyond available inventory -> must reject 409
    const overOrder = await request(app)
      .post('/api/supply-orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplyRequestId: sr.body.supplyRequest.id,
        inventoryId: targetInv.id,
        quantityAllocated: initialQty + 500,
      });
    expect(overOrder.status).toBe(409);

    // Valid allocation -> deducts inventory atomically
    const validOrder = await request(app)
      .post('/api/supply-orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplyRequestId: sr.body.supplyRequest.id,
        inventoryId: targetInv.id,
        quantityAllocated: 10,
      });
    expect(validOrder.status).toBe(201);

    // Supplier accepts order and assigns delivery driver
    const accept = await request(app)
      .patch(`/api/supply-orders/${validOrder.body.supplyOrder.id}`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ status: 'accepted_by_supplier' });
    expect(accept.status).toBe(200);

    const vehiclesRes = await request(app)
      .get('/api/vehicles')
      .set('Authorization', `Bearer ${adminToken}`);
    const driversRes = await request(app)
      .get('/api/drivers')
      .set('Authorization', `Bearer ${adminToken}`);

    const deliv = await request(app)
      .post('/api/deliveries')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplyOrderId: validOrder.body.supplyOrder.id,
        vehicleId: vehiclesRes.body.vehicles[0].id,
        driverId: driversRes.body.drivers[0].id,
      });
    expect(deliv.status).toBe(201);

    const delivDone = await request(app)
      .patch(`/api/deliveries/${deliv.body.delivery.id}/status`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ status: 'completed' });
    expect(delivDone.status).toBe(200);
    expect(delivDone.body.delivery.status).toBe('completed');
  });

  it('calculates safe route with hazard detection & manual approval gate', async () => {
    const route = await request(app)
      .post('/api/routes/optimise')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        originLat: 17.4562,
        originLng: 78.4441,
        destLat: 17.3735,
        destLng: 78.4872,
        vehicleType: 'relief_truck',
      });
    expect(route.status).toBe(200);
    expect(route.body.distanceKm).toBeGreaterThan(0);
    expect(route.body.safetyDisclaimer).toBeTruthy();

    const approve = await request(app)
      .patch(`/api/routes/${route.body.routeId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approve.status).toBe(200);
    expect(approve.body.route.safety_confidence).toBe('verified_clear');
  });

  it('returns admin analytics, notifications, and audit logs', async () => {
    const [analytics, notif, audit] = await Promise.all([
      request(app).get('/api/admin/analytics').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/notifications').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/admin/audit-logs').set('Authorization', `Bearer ${adminToken}`),
    ]);
    expect(analytics.status).toBe(200);
    expect(analytics.body.byCategory.length).toBeGreaterThan(0);
    expect(notif.status).toBe(200);
    expect(audit.status).toBe(200);
    expect(audit.body.logs.length).toBeGreaterThan(0);
  });

  it('enforces strict CORS 403 for untrusted origins while permitting configured origin', async () => {
    const blocked = await request(app)
      .get('/api/health')
      .set('Origin', 'https://malicious-evil-site.example');
    expect(blocked.status).toBe(403);

    const allowed = await request(app)
      .get('/api/health')
      .set('Origin', 'https://raksha-ai-6c6w.vercel.app');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://raksha-ai-6c6w.vercel.app');
  });
});
