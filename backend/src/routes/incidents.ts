import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../db/index.js';
import { dbClient, dbSql } from '../db/client.js';
import { EmergencyIncidentRecord, IncidentStatus } from '../db/types.js';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../middleware/sanitize.js';
import { runCentralOrchestrator } from '../services/agents/orchestrator.js';
import { emitRealtimeEvent, notifyUsersByRole } from '../services/external/notifications.js';

const router = Router();

try {
  fs.mkdirSync(env.uploadDir, { recursive: true });
} catch {
  // Handled lazily on local file write if filesystem is read-only
}
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'];
    cb(null, allowed.includes(file.mimetype));
  },
});

const createIncidentSchema = z.object({
  category: z.enum([
    'flood',
    'fire',
    'earthquake',
    'cyclone',
    'landslide',
    'accident',
    'medical',
    'supply_disruption',
    'other',
  ]),
  severity: z.enum(['critical', 'high', 'medium', 'low']).default('high'),
  title: z.string().min(3).max(200).optional(),
  description: z.string().min(5).max(3000),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  address: z.string().max(400).nullable().optional(),
  state: z.string().min(2).max(80).optional(),
  district: z.string().min(2).max(80).optional(),
  affectedPeople: z.number().int().min(1).max(100000).default(1),
  medicalHelpNeeded: z.number().int().min(0).max(100000).default(0),
  requiredAssistance: z.array(z.string().max(60)).default([]),
  contactPhone: z.string().max(25).optional(),
  isSos: z.boolean().default(false),
});

function generateIncidentCode(): string {
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `INC-${new Date().getFullYear()}-${rand}`;
}

async function handleCreateIncident(req: AuthenticatedRequest, res: import('express').Response, next: import('express').NextFunction) {
  try {
    const data = createIncidentSchema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();
    const code = generateIncidentCode();
    const state = data.state || req.user!.state;
    const district = data.district || req.user!.district;
    const title = data.title || `${data.category.toUpperCase()} Emergency - ${district}`;

    const aiResult = await runCentralOrchestrator({
      triggerType: data.isSos ? 'sos' : 'incident_analysis',
      userId: req.user!.id,
      message: `${title}. ${data.description}`,
      preferredLanguage: req.user!.preferred_language,
      state,
      district,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      incidentId: null,
      reportedCategory: data.category,
    });

    const duplicateOf = aiResult.detection.possibleDuplicateId;

    await dbClient.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO emergency_incidents (
          id, incident_code, reporter_id, category, severity, status, title, description,
          latitude, longitude, address, state, district, affected_people, medical_help_needed,
          required_assistance, contact_phone, is_sos, is_verified, duplicate_of, ai_classification,
          is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'reported', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          code,
          req.user!.id,
          data.category,
          data.severity,
          title,
          data.description,
          data.latitude ?? null,
          data.longitude ?? null,
          data.address ?? null,
          state,
          district,
          data.affectedPeople,
          data.medicalHelpNeeded,
          JSON.stringify(data.requiredAssistance),
          data.contactPhone || req.user!.mobile_number,
          dbSql.boolParam(data.isSos),
          dbSql.boolParam(false),
          duplicateOf,
          JSON.stringify(aiResult.detection.classification),
          dbSql.boolParam(env.appMode === 'demo'),
          now,
          now,
        ]
      );

      await tx.execute(
        `INSERT INTO incident_updates (id, incident_id, actor_id, previous_status, new_status, note, created_at, updated_at)
         VALUES (?, ?, ?, NULL, 'reported', ?, ?, ?)`,
        [
          dbSql.newId(),
          id,
          req.user!.id,
          data.isSos ? 'SOS emergency report submitted by citizen.' : 'Emergency report submitted.',
          now,
          now,
        ]
      );

      await tx.execute('UPDATE ai_agent_runs SET incident_id = ? WHERE id = ?', [id, aiResult.runId]);
    });

    await notifyUsersByRole(['admin', 'responder'], {
      title: data.isSos ? `SOS Alert: ${code}` : `New Incident: ${code}`,
      message: `${data.category.toUpperCase()} (${data.severity}) reported in ${district}, ${state}.`,
      category: data.isSos ? 'sos' : 'incident',
      relatedEntityType: 'emergency_incidents',
      relatedEntityId: id,
    });

    const created = await dbClient.queryOne('SELECT * FROM emergency_incidents WHERE id = ?', [id]);
    emitRealtimeEvent('incident:created', created);

    writeAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.primary_role,
      action: data.isSos ? 'SOS_CREATED' : 'INCIDENT_CREATED',
      entityType: 'emergency_incidents',
      entityId: id,
      details: { code, category: data.category, severity: data.severity },
      ipAddress: req.ip,
    });

    res.status(201).json({
      incident: created,
      aiAnalysis: aiResult,
      possibleDuplicate: duplicateOf
        ? { id: duplicateOf, code: aiResult.detection.possibleDuplicateCode }
        : null,
      officialEmergencyNotice:
        'Incident recorded in RAKSHA AI. For immediate life-threatening emergency dispatch, dial 112 (India National Emergency) or 108 (Ambulance).',
    });
  } catch (err) {
    next(err);
  }
}

router.post('/', requireAuth, handleCreateIncident);

router.post('/sos', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  req.body = {
    category: req.body.category || 'medical',
    severity: 'critical',
    title: req.body.title || 'URGENT SOS DISTRESS SIGNAL',
    description: req.body.description || 'Citizen triggered emergency SOS button requesting immediate assistance.',
    latitude: req.body.latitude ?? null,
    longitude: req.body.longitude ?? null,
    address: req.body.address ?? null,
    state: req.body.state || req.user!.state,
    district: req.body.district || req.user!.district,
    affectedPeople: req.body.affectedPeople || 1,
    medicalHelpNeeded: req.body.medicalHelpNeeded || 1,
    requiredAssistance: req.body.requiredAssistance || ['emergency_rescue', 'medical_aid'],
    contactPhone: req.body.contactPhone || req.user!.mobile_number,
    isSos: true,
  };
  return handleCreateIncident(req, res, next);
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const isPrivileged = req.user!.roles.some((r) => ['admin', 'responder', 'hospital_admin'].includes(r));

    let rows: Array<Record<string, unknown>>;
    if (isPrivileged) {
      rows = await dbClient.queryAll<Record<string, unknown>>(
        `SELECT i.*, p.full_name as reporter_name
         FROM emergency_incidents i
         LEFT JOIN profiles p ON p.id = i.reporter_id
         ORDER BY i.created_at DESC`
      );
    } else {
      rows = await dbClient.queryAll<Record<string, unknown>>(
        `SELECT i.*, p.full_name as reporter_name
         FROM emergency_incidents i
         LEFT JOIN profiles p ON p.id = i.reporter_id
         WHERE i.reporter_id = ? OR i.is_verified = ${dbSql.boolLit(true)}
         ORDER BY i.created_at DESC`,
        [req.user!.id]
      );

      rows = rows.map((r) => {
        if (r.reporter_id !== req.user!.id) {
          return {
            ...r,
            contact_phone: null,
            reporter_name: 'Verified Public Incident',
          };
        }
        return r;
      });
    }

    res.json({ incidents: rows, mode: env.appMode });
  } catch (err) {
    next(err);
  }
});

router.get('/export/csv', requireAuth, requireRole('admin', 'responder'), async (_req, res, next) => {
  try {
    const rows = await dbClient.queryAll<Record<string, unknown>>(
      'SELECT incident_code, category, severity, status, title, state, district, affected_people, is_sos, is_verified, created_at FROM emergency_incidents ORDER BY created_at DESC'
    );

    const headers = ['incident_code', 'category', 'severity', 'status', 'title', 'state', 'district', 'affected_people', 'is_sos', 'is_verified', 'created_at'];
    const csvLines = [
      headers.join(','),
      ...rows.map((r) =>
        headers
          .map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="raksha-incidents-report.csv"');
    res.send(csvLines.join('\n'));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const incId = String(req.params.id);
    const inc = await dbClient.queryOne<EmergencyIncidentRecord & Record<string, unknown>>(
      'SELECT * FROM emergency_incidents WHERE id = ?',
      [incId]
    );

    if (!inc) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }

    const isPrivileged = req.user!.roles.some((r) => ['admin', 'responder', 'hospital_admin'].includes(r));
    if (!isPrivileged && inc.reporter_id !== req.user!.id && !inc.is_verified) {
      res.status(403).json({ error: 'Access denied to private incident details' });
      return;
    }

    const [updates, evidence] = await Promise.all([
      dbClient.queryAll(
        `SELECT u.*, p.full_name as actor_name
         FROM incident_updates u
         LEFT JOIN profiles p ON p.id = u.actor_id
         WHERE u.incident_id = ? ORDER BY u.created_at ASC`,
        [incId]
      ),
      dbClient.queryAll('SELECT * FROM incident_evidence WHERE incident_id = ? ORDER BY created_at DESC', [
        incId,
      ]),
    ]);

    res.json({
      incident:
        !isPrivileged && inc.reporter_id !== req.user!.id
          ? { ...inc, contact_phone: null }
          : inc,
      updates,
      evidence,
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/status',
  requireAuth,
  requireRole('admin', 'responder', 'hospital_admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        status: z.enum(['reported', 'verified', 'assigned', 'in_progress', 'resolved']),
        note: z.string().min(2).max(500).default('Status updated by authorised personnel.'),
        verify: z.boolean().optional(),
      });
      const data = schema.parse(req.body);
      const incId = String(req.params.id);
      const existing = await dbClient.queryOne<EmergencyIncidentRecord>(
        'SELECT * FROM emergency_incidents WHERE id = ?',
        [incId]
      );

      if (!existing) {
        res.status(404).json({ error: 'Incident not found' });
        return;
      }

      const now = dbSql.now();
      const verifiedBool = data.verify === true || data.status === 'verified' || Boolean(existing.is_verified);

      await dbClient.transaction(async (tx) => {
        await tx.execute(
          `UPDATE emergency_incidents
           SET status = ?, is_verified = ?, verified_by = COALESCE(verified_by, ?), updated_at = ?
           WHERE id = ?`,
          [data.status as IncidentStatus, dbSql.boolParam(verifiedBool), verifiedBool ? req.user!.id : null, now, incId]
        );

        await tx.execute(
          `INSERT INTO incident_updates (id, incident_id, actor_id, previous_status, new_status, note, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [dbSql.newId(), incId, req.user!.id, existing.status, data.status, data.note, now, now]
        );
      });

      const updated = await dbClient.queryOne('SELECT * FROM emergency_incidents WHERE id = ?', [incId]);
      emitRealtimeEvent('incident:updated', updated);

      await notifyUsersByRole(['admin'], {
        title: `Incident ${existing.incident_code} -> ${data.status}`,
        message: data.note,
        category: 'incident',
        relatedEntityType: 'emergency_incidents',
        relatedEntityId: incId,
      });

      writeAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.primary_role,
        action: 'INCIDENT_STATUS_UPDATED',
        entityType: 'emergency_incidents',
        entityId: incId,
        details: { previousStatus: existing.status, newStatus: data.status, note: data.note },
        ipAddress: req.ip,
      });

      res.json({ incident: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/:id/evidence', requireAuth, upload.single('file'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const incId = String(req.params.id);
    const inc = await dbClient.queryOne<{ id: string; reporter_id: string }>(
      'SELECT id, reporter_id FROM emergency_incidents WHERE id = ?',
      [incId]
    );

    if (!inc) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Valid image or video file is required' });
      return;
    }

    const id = dbSql.newId();
    const now = dbSql.now();
    const safeName = path.basename(req.file.originalname);
    let storagePath = `${id}-${safeName}`;

    // Upload to Supabase Storage bucket 'incident-evidence' when configured in LIVE mode
    const supa = getSupabaseAdmin();
    if (supa) {
      const remotePath = `${incId}/${storagePath}`;
      const { error: uploadErr } = await supa.storage
        .from('incident-evidence')
        .upload(remotePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });
      if (uploadErr) {
        res.status(502).json({ error: `Supabase Storage upload failed: ${uploadErr.message}` });
        return;
      }
      storagePath = `supabase://incident-evidence/${remotePath}`;
    } else {
      fs.mkdirSync(env.uploadDir, { recursive: true });
      fs.writeFileSync(path.join(env.uploadDir, storagePath), req.file.buffer);
    }

    await dbClient.execute(
      `INSERT INTO incident_evidence (id, incident_id, uploader_id, file_name, mime_type, storage_path, file_size_bytes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, incId, req.user!.id, safeName, req.file.mimetype, storagePath, req.file.size, now, now]
    );

    res.status(201).json({
      evidence: await dbClient.queryOne('SELECT * FROM incident_evidence WHERE id = ?', [id]),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
