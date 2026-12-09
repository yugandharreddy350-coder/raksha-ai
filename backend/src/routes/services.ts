import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { dbClient, dbSql } from '../db/client.js';
import { EmergencyServiceRecord, HospitalRecord, ShelterRecord } from '../db/types.js';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../middleware/sanitize.js';
import { haversineDistanceKm } from '../services/geo.js';

const router = Router();

function sortByDistance<T extends { latitude: number; longitude: number }>(
  items: T[],
  lat?: number,
  lng?: number
): Array<T & { distance_km: number | null }> {
  const hasCoords = typeof lat === 'number' && Number.isFinite(lat) && typeof lng === 'number' && Number.isFinite(lng);
  const mapped = items.map((item) => ({
    ...item,
    distance_km: hasCoords ? haversineDistanceKm(lat!, lng!, item.latitude, item.longitude) : null,
  }));
  if (hasCoords) {
    mapped.sort((a, b) => (a.distance_km ?? 9999) - (b.distance_km ?? 9999));
  }
  return mapped;
}

router.get('/nearby', requireAuth, async (req, res, next) => {
  try {
    const lat = req.query.lat ? Number(req.query.lat) : undefined;
    const lng = req.query.lng ? Number(req.query.lng) : undefined;

    const [hospitalsRaw, servicesRaw, sheltersRaw] = await Promise.all([
      dbClient.queryAll<HospitalRecord>('SELECT * FROM hospitals'),
      dbClient.queryAll<EmergencyServiceRecord>('SELECT * FROM emergency_services'),
      dbClient.queryAll<ShelterRecord>('SELECT * FROM shelters'),
    ]);

    const hospitals = sortByDistance(hospitalsRaw, lat, lng);
    const services = sortByDistance(servicesRaw, lat, lng);
    const shelters = sortByDistance(sheltersRaw, lat, lng);

    res.json({
      mode: env.appMode,
      hospitals,
      ambulances: services.filter((s) => s.service_type === 'ambulance'),
      fireStations: services.filter((s) => s.service_type === 'fire_station'),
      policeStations: services.filter((s) => s.service_type === 'police_station'),
      shelters,
      officialIndiaEmergencyNumbers: [
        { label: 'National Emergency Number', number: '112' },
        { label: 'Ambulance', number: '108' },
        { label: 'Fire Brigade', number: '101' },
        { label: 'Police', number: '100' },
        { label: 'NDMA Disaster Helpline', number: '1078' },
      ],
    });
  } catch (err) {
    next(err);
  }
});

router.get('/hospitals/nearby', requireAuth, async (req, res, next) => {
  try {
    const lat = req.query.lat ? Number(req.query.lat) : undefined;
    const lng = req.query.lng ? Number(req.query.lng) : undefined;
    const hospitals = sortByDistance(
      await dbClient.queryAll<HospitalRecord>('SELECT * FROM hospitals'),
      lat,
      lng
    );
    res.json({ mode: env.appMode, hospitals });
  } catch (err) {
    next(err);
  }
});

router.get('/shelters/nearby', requireAuth, async (req, res, next) => {
  try {
    const lat = req.query.lat ? Number(req.query.lat) : undefined;
    const lng = req.query.lng ? Number(req.query.lng) : undefined;
    const shelters = sortByDistance(
      await dbClient.queryAll<ShelterRecord>('SELECT * FROM shelters'),
      lat,
      lng
    );
    res.json({ mode: env.appMode, shelters });
  } catch (err) {
    next(err);
  }
});

router.get('/affected-areas', requireAuth, async (_req, res, next) => {
  try {
    const areas = await dbClient.queryAll(
      `SELECT * FROM affected_areas WHERE is_active = ${dbSql.boolLit(true)} ORDER BY created_at DESC`
    );
    res.json({ mode: env.appMode, affectedAreas: areas });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/hospitals',
  requireAuth,
  requireRole('admin', 'hospital_admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        name: z.string().min(2).max(200),
        address: z.string().min(4).max(300),
        state: z.string().min(2).max(80),
        district: z.string().min(2).max(80),
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        phoneNumber: z.string().max(30).nullable().optional(),
        emergencyDepartmentAvailable: z.boolean().default(true),
        totalBeds: z.number().int().nonnegative().nullable().optional(),
        availableBeds: z.number().int().nonnegative().nullable().optional(),
      });
      const data = schema.parse(req.body);
      const id = dbSql.newId();
      const now = dbSql.now();

      await dbClient.execute(
        `INSERT INTO hospitals (id, name, address, state, district, latitude, longitude, phone_number, emergency_department_available, total_beds, available_beds, data_source, is_verified, is_demo, verified_by, last_verified_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified_directory', ?, ?, ?, ?, ?, ?)`,
        [
          id,
          data.name,
          data.address,
          data.state,
          data.district,
          data.latitude,
          data.longitude,
          data.phoneNumber ?? null,
          dbSql.boolParam(data.emergencyDepartmentAvailable),
          data.totalBeds ?? null,
          data.availableBeds ?? null,
          dbSql.boolParam(true),
          dbSql.boolParam(env.appMode === 'demo'),
          req.user!.id,
          now,
          now,
          now,
        ]
      );

      writeAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.primary_role,
        action: 'HOSPITAL_ADDED',
        entityType: 'hospitals',
        entityId: id,
      });

      res.status(201).json({ hospital: await dbClient.queryOne('SELECT * FROM hospitals WHERE id = ?', [id]) });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/shelters', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(200),
      address: z.string().min(4).max(300),
      state: z.string().min(2).max(80),
      district: z.string().min(2).max(80),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      capacity: z.number().int().nonnegative(),
      availableBeds: z.number().int().nonnegative(),
      foodAvailable: z.boolean().default(true),
      waterAvailable: z.boolean().default(true),
      medicalSupport: z.boolean().default(false),
      contactPhone: z.string().max(30).nullable().optional(),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.execute(
      `INSERT INTO shelters (id, name, address, state, district, latitude, longitude, capacity, available_beds, food_available, water_available, medical_support, contact_phone, data_source, is_verified, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified_directory', ?, ?, ?, ?)`,
      [
        id,
        data.name,
        data.address,
        data.state,
        data.district,
        data.latitude,
        data.longitude,
        data.capacity,
        data.availableBeds,
        dbSql.boolParam(data.foodAvailable),
        dbSql.boolParam(data.waterAvailable),
        dbSql.boolParam(data.medicalSupport),
        data.contactPhone ?? null,
        dbSql.boolParam(true),
        dbSql.boolParam(env.appMode === 'demo'),
        now,
        now,
      ]
    );

    res.status(201).json({ shelter: await dbClient.queryOne('SELECT * FROM shelters WHERE id = ?', [id]) });
  } catch (err) {
    next(err);
  }
});

router.post('/affected-areas', requireAuth, requireRole('admin', 'responder'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      areaType: z.enum(['flood_zone', 'blocked_road', 'landslide_zone', 'fire_zone', 'cyclone_corridor']),
      name: z.string().min(3).max(200),
      state: z.string().min(2).max(80),
      district: z.string().min(2).max(80),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      radiusMeters: z.number().min(100).max(50000).default(1500),
      severity: z.enum(['critical', 'high', 'medium', 'low']).default('high'),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.execute(
      `INSERT INTO affected_areas (id, area_type, name, state, district, latitude, longitude, radius_meters, severity, is_active, is_verified, is_demo, reported_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        data.areaType,
        data.name,
        data.state,
        data.district,
        data.latitude,
        data.longitude,
        data.radiusMeters,
        data.severity,
        dbSql.boolParam(true),
        dbSql.boolParam(req.user!.roles.includes('admin')),
        dbSql.boolParam(env.appMode === 'demo'),
        req.user!.id,
        now,
        now,
      ]
    );

    res.status(201).json({ affectedArea: await dbClient.queryOne('SELECT * FROM affected_areas WHERE id = ?', [id]) });
  } catch (err) {
    next(err);
  }
});

export default router;
