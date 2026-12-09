import { dbClient } from '../../db/client.js';
import { EmergencyIncidentRecord } from '../../db/types.js';
import { runStructuredAiAnalysis, StructuredAiClassification } from '../aiProvider.js';
import { haversineDistanceKm } from '../geo.js';

export interface EmergencyDetectionOutput {
  classification: StructuredAiClassification;
  possibleDuplicateId: string | null;
  possibleDuplicateCode: string | null;
  affectedDistrict: string;
  affectedState: string;
}

export async function runEmergencyDetectionAgent(params: {
  message: string;
  targetLanguage: string;
  latitude?: number | null;
  longitude?: number | null;
  state: string;
  district: string;
  contextSummary: string;
  reportedCategory?: string;
}): Promise<EmergencyDetectionOutput> {
  const classification = await runStructuredAiAnalysis({
    message: params.message,
    targetLanguage: params.targetLanguage,
    contextSummary: params.contextSummary,
  });

  let duplicateId: string | null = null;
  let duplicateCode: string | null = null;

  if (typeof params.latitude === 'number' && typeof params.longitude === 'number') {
    const cutoff = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
    const cats = Array.from(
      new Set([classification.category, params.reportedCategory].filter((x): x is string => Boolean(x)))
    );
    const placeholders = cats.map(() => '?').join(',');
    const recent = await dbClient.queryAll<Pick<EmergencyIncidentRecord, 'id' | 'incident_code' | 'category' | 'latitude' | 'longitude'>>(
      `SELECT id, incident_code, category, latitude, longitude
       FROM emergency_incidents
       WHERE status != 'resolved' AND created_at >= ? AND category IN (${placeholders})`,
      [cutoff, ...cats]
    );

    for (const row of recent) {
      if (typeof row.latitude === 'number' && typeof row.longitude === 'number') {
        const dist = haversineDistanceKm(params.latitude, params.longitude, row.latitude, row.longitude);
        if (dist <= 2.0) {
          duplicateId = row.id;
          duplicateCode = row.incident_code;
          break;
        }
      }
    }
  }

  return {
    classification,
    possibleDuplicateId: duplicateId,
    possibleDuplicateCode: duplicateCode,
    affectedDistrict: params.district,
    affectedState: params.state,
  };
}
