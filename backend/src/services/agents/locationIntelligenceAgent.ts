import { dbClient } from '../../db/client.js';
import { EmergencyServiceRecord, HospitalRecord, ShelterRecord } from '../../db/types.js';
import { haversineDistanceKm } from '../geo.js';

export interface LocationIntelligenceOutput {
  hasCoordinates: boolean;
  nearbyHospitals: Array<HospitalRecord & { distanceKm: number }>;
  nearbyServices: Array<EmergencyServiceRecord & { distanceKm: number }>;
  nearbyShelters: Array<ShelterRecord & { distanceKm: number }>;
}

export async function runLocationIntelligenceAgent(params: {
  latitude?: number | null;
  longitude?: number | null;
  state?: string;
  district?: string;
  radiusKm?: number;
}): Promise<LocationIntelligenceOutput> {
  const radiusKm = params.radiusKm ?? 50;
  const hasCoords = typeof params.latitude === 'number' && typeof params.longitude === 'number';

  const [hospitals, services, shelters] = await Promise.all([
    dbClient.queryAll<HospitalRecord>('SELECT * FROM hospitals'),
    dbClient.queryAll<EmergencyServiceRecord>('SELECT * FROM emergency_services'),
    dbClient.queryAll<ShelterRecord>('SELECT * FROM shelters'),
  ]);

  const rankByLocation = <T extends { latitude: number; longitude: number; state: string; district: string }>(
    items: T[]
  ): Array<T & { distanceKm: number }> => {
    if (hasCoords) {
      return items
        .map((item) => ({
          ...item,
          distanceKm: haversineDistanceKm(params.latitude!, params.longitude!, item.latitude, item.longitude),
        }))
        .filter((x) => x.distanceKm <= radiusKm)
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, 6);
    }

    return items
      .filter(
        (x) =>
          (!params.state || x.state.toLowerCase() === params.state.toLowerCase()) ||
          (!params.district || x.district.toLowerCase() === params.district.toLowerCase())
      )
      .map((item) => ({ ...item, distanceKm: -1 }))
      .slice(0, 6);
  };

  return {
    hasCoordinates: hasCoords,
    nearbyHospitals: rankByLocation(hospitals),
    nearbyServices: rankByLocation(services),
    nearbyShelters: rankByLocation(shelters),
  };
}
