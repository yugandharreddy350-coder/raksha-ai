import type { Server as SocketIOServer } from 'socket.io';
import { env } from '../../config/env.js';
import { dbClient, dbSql } from '../../db/client.js';
import { UserRole } from '../../db/types.js';

let ioInstance: SocketIOServer | null = null;

export function setSocketServer(io: SocketIOServer): void {
  ioInstance = io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export function emitRealtimeEvent(event: string, payload: unknown, room?: string): void {
  if (!ioInstance) return;
  if (room) {
    ioInstance.to(room).emit(event, payload);
  } else {
    ioInstance.emit(event, payload);
  }
}

export async function createNotification(params: {
  userId: string;
  title: string;
  message: string;
  language?: string;
  category?: string;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  sendExternal?: boolean;
}): Promise<{ id: string; externalDeliveryStatus: string }> {
  const id = dbSql.newId();
  const now = dbSql.now();

  let externalStatus = 'not_configured';
  if (params.sendExternal) {
    if (env.twilioAccountSid && env.twilioAuthToken && env.twilioPhoneNumber) {
      externalStatus = 'provider_ready_not_dispatched';
    } else if (env.smtpHost && env.smtpUser) {
      externalStatus = 'smtp_ready_not_dispatched';
    }
  }

  await dbClient.execute(
    `INSERT INTO notifications (
      id, user_id, title, message, language, category,
      related_entity_type, related_entity_id, delivery_channel,
      external_delivery_status, is_read, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'in_app', ?, ?, ?, ?)`,
    [
      id,
      params.userId,
      params.title,
      params.message,
      params.language || 'en',
      params.category || 'alert',
      params.relatedEntityType || null,
      params.relatedEntityId || null,
      externalStatus,
      dbSql.boolParam(false),
      now,
      now,
    ]
  );

  const notificationObj = {
    id,
    user_id: params.userId,
    title: params.title,
    message: params.message,
    language: params.language || 'en',
    category: params.category || 'alert',
    related_entity_type: params.relatedEntityType || null,
    related_entity_id: params.relatedEntityId || null,
    external_delivery_status: externalStatus,
    is_read: false,
    created_at: now,
  };

  emitRealtimeEvent('notification:new', notificationObj, `user:${params.userId}`);
  return { id, externalDeliveryStatus: externalStatus };
}

export async function notifyUsersByRole(
  roles: UserRole[],
  params: {
    title: string;
    message: string;
    category?: string;
    relatedEntityType?: string | null;
    relatedEntityId?: string | null;
  }
): Promise<number> {
  const placeholders = roles.map(() => '?').join(',');
  const rows = await dbClient.queryAll<{ id: string; preferred_language: string }>(
    `SELECT DISTINCT p.id, p.preferred_language
     FROM profiles p
     JOIN user_roles ur ON ur.user_id = p.id
     WHERE ur.role IN (${placeholders})`,
    roles
  );

  for (const row of rows) {
    await createNotification({
      userId: row.id,
      title: params.title,
      message: params.message,
      language: row.preferred_language || 'en',
      category: params.category || 'alert',
      relatedEntityType: params.relatedEntityType,
      relatedEntityId: params.relatedEntityId,
    });
  }
  return rows.length;
}
