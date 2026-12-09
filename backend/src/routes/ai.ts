import { Router } from 'express';
import { z } from 'zod';
import { dbClient, dbSql } from '../db/client.js';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { writeAuditLog } from '../middleware/sanitize.js';
import { runCentralOrchestrator } from '../services/agents/orchestrator.js';
import { runAutonomousAgent } from '../services/geminiAgentEngine.js';

const router = Router();

router.post('/chat', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      conversationId: z.string().nullable().optional(),
      message: z.string().min(1).max(3000),
      language: z.string().min(2).max(5).optional(),
      latitude: z.number().min(-90).max(90).nullable().optional(),
      longitude: z.number().min(-180).max(180).nullable().optional(),
      createIncidentIfEmergency: z.boolean().default(false),
    });
    const data = schema.parse(req.body);

    const agentResponse = await runAutonomousAgent({
      conversationId: data.conversationId || null,
      message: data.message,
      language: data.language || req.user!.preferred_language || 'en',
      autoReportIfEmergency: data.createIncidentIfEmergency,
      context: {
        userId: req.user!.id,
        userState: req.user!.state,
        userDistrict: req.user!.district,
        userMobile: req.user!.mobile_number,
        preferredLanguage: data.language || req.user!.preferred_language || 'en',
        locationSharingEnabled: req.user!.location_sharing_enabled,
        requestLat: data.latitude ?? null,
        requestLng: data.longitude ?? null,
      },
    });

    res.json(agentResponse);
  } catch (err) {
    next(err);
  }
});

router.get('/conversations', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversations = await dbClient.queryAll(
      `SELECT id, title, language, last_run_id, created_at, updated_at
       FROM ai_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20`,
      [req.user!.id]
    );
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const convId = String(req.params.id);
    const conv = await dbClient.queryOne(
      'SELECT * FROM ai_conversations WHERE id = ? AND user_id = ?',
      [convId, req.user!.id]
    );

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    const messages = await dbClient.queryAll(
      'SELECT * FROM ai_messages WHERE conversation_id = ? ORDER BY created_at ASC',
      [convId]
    );

    res.json({ conversation: conv, messages });
  } catch (err) {
    next(err);
  }
});

router.delete('/conversations/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const del = await dbClient.execute(
      'DELETE FROM ai_conversations WHERE id = ? AND user_id = ?',
      [String(req.params.id), req.user!.id]
    );

    if (del.changes === 0) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.post('/analyse-emergency', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      description: z.string().min(3).max(3000),
      language: z.string().min(2).max(5).optional(),
      latitude: z.number().min(-90).max(90).nullable().optional(),
      longitude: z.number().min(-180).max(180).nullable().optional(),
      state: z.string().optional(),
      district: z.string().optional(),
      incidentId: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const result = await runCentralOrchestrator({
      triggerType: 'incident_analysis',
      userId: req.user!.id,
      message: data.description,
      preferredLanguage: data.language || req.user!.preferred_language,
      state: data.state || req.user!.state,
      district: data.district || req.user!.district,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      incidentId: data.incidentId || null,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/agent-runs', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const isAdmin = req.user!.roles.some((r) => ['admin', 'responder'].includes(r));
    const runs = isAdmin
      ? await dbClient.queryAll('SELECT * FROM ai_agent_runs ORDER BY created_at DESC LIMIT 50')
      : await dbClient.queryAll(
          'SELECT * FROM ai_agent_runs WHERE user_id = ? ORDER BY created_at DESC LIMIT 25',
          [req.user!.id]
        );

    res.json({ runs });
  } catch (err) {
    next(err);
  }
});

router.get('/agent-runs/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const runId = String(req.params.id);
    const run = await dbClient.queryOne<{ user_id: string | null }>(
      'SELECT * FROM ai_agent_runs WHERE id = ?',
      [runId]
    );
    if (!run) {
      res.status(404).json({ error: 'Agent run not found' });
      return;
    }
    const isAdmin = req.user!.roles.some((r) => ['admin', 'responder'].includes(r));
    if (!isAdmin && run.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const logs = await dbClient.queryAll(
      'SELECT * FROM ai_agent_logs WHERE run_id = ? ORDER BY step_order ASC',
      [runId]
    );

    res.json({ run, logs });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/agent-runs/:id/approval',
  requireAuth,
  requireRole('admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { decision } = z.object({ decision: z.enum(['approved', 'rejected']) }).parse(req.body);
      const runId = String(req.params.id);
      const now = dbSql.now();
      const result = await dbClient.execute(
        `UPDATE ai_agent_runs
         SET approval_status = ?, approved_by = ?, updated_at = ?
         WHERE id = ?`,
        [decision, req.user!.id, now, runId]
      );

      if (result.changes === 0) {
        res.status(404).json({ error: 'Agent run not found' });
        return;
      }

      writeAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.primary_role,
        action: `AI_RECOMMENDATION_${decision.toUpperCase()}`,
        entityType: 'ai_agent_runs',
        entityId: runId,
      });

      res.json({ run: await dbClient.queryOne('SELECT * FROM ai_agent_runs WHERE id = ?', [runId]) });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
