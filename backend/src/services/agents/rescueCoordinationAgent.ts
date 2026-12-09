import { dbClient } from '../../db/client.js';
import { RescueAssignmentRecord, ResponderRecord } from '../../db/types.js';
import { haversineDistanceKm } from '../geo.js';

export interface RescueCoordinationOutput {
  recommendedResponders: Array<{
    responderId: string;
    unitName: string;
    specialization: string;
    availabilityStatus: string;
    distanceKm: number | null;
  }>;
  unacceptedEscalationsCount: number;
  requiresHumanApproval: boolean;
}

export async function runRescueCoordinationAgent(params: {
  latitude?: number | null;
  longitude?: number | null;
  state: string;
  category: string;
}): Promise<RescueCoordinationOutput> {
  const responders = await dbClient.queryAll<ResponderRecord>(
    `SELECT * FROM responders
     WHERE availability_status = 'available'
     ORDER BY CASE WHEN LOWER(state) = LOWER(?) THEN 0 ELSE 1 END`,
    [params.state]
  );

  const ranked = responders
    .map((r) => {
      const dist =
        typeof params.latitude === 'number' &&
        typeof params.longitude === 'number' &&
        typeof r.latitude === 'number' &&
        typeof r.longitude === 'number'
          ? haversineDistanceKm(params.latitude, params.longitude, r.latitude, r.longitude)
          : null;
      return {
        responderId: r.id,
        unitName: r.unit_name,
        specialization: r.specialization,
        availabilityStatus: r.availability_status,
        distanceKm: dist,
      };
    })
    .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999))
    .slice(0, 3);

  const escalationCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const stalePending = await dbClient.queryAll<Pick<RescueAssignmentRecord, 'id'>>(
    `SELECT id FROM rescue_assignments
     WHERE status = 'pending_acceptance' AND created_at < ?`,
    [escalationCutoff]
  );

  return {
    recommendedResponders: ranked,
    unacceptedEscalationsCount: stalePending.length,
    requiresHumanApproval: ranked.length > 0,
  };
}
