import { env } from '../../config/env.js';
import { dbClient, dbSql } from '../../db/client.js';
import { AffectedAreaRecord } from '../../db/types.js';
import { haversineDistanceKm, pointNearPolyline } from '../geo.js';

export interface RouteCalculationResult {
  distanceKm: number;
  durationMinutes: number;
  geometryGeojson: { type: 'LineString'; coordinates: number[][] };
  alternativeGeojson: { type: 'LineString'; coordinates: number[][] } | null;
  alternativeDistanceKm?: number;
  alternativeDurationMinutes?: number;
  knownHazards: Array<{
    id: string;
    name: string;
    area_type: string;
    severity: string;
    latitude: number;
    longitude: number;
    radius_meters: number;
  }>;
  safetyConfidence: 'verified_clear' | 'hazard_detected' | 'unverified';
  safetyDisclaimer: string;
  dataSource: string;
}

export async function calculateSafeRoute(params: {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  vehicleType: string;
}): Promise<RouteCalculationResult> {
  const { originLat, originLng, destLat, destLng, vehicleType } = params;

  // Fetch active reported/verified hazards from database
  const activeAreas = await dbClient.queryAll<AffectedAreaRecord>(
    `SELECT * FROM affected_areas WHERE is_active = ${dbSql.boolLit(true)}`
  );

  let geometryGeojson: { type: 'LineString'; coordinates: number[][] } = {
    type: 'LineString',
    coordinates: [
      [originLng, originLat],
      [destLng, destLat],
    ],
  };
  let alternativeGeojson: { type: 'LineString'; coordinates: number[][] } | null = null;
  let distanceKm = haversineDistanceKm(originLat, originLng, destLat, destLng);
  // Conservative emergency vehicle average speed assumption when OSRM unavailable
  const speedKmh = vehicleType === 'ambulance' ? 42 : 35;
  let durationMinutes = Math.max(2, Math.round((distanceKm / speedKmh) * 60));
  let alternativeDistanceKm: number | undefined;
  let alternativeDurationMinutes: number | undefined;
  let dataSource = 'geodesic_fallback_unverified';

  try {
    const osrmUrl = `${env.osrmBaseUrl}/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson&alternatives=true`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(osrmUrl, { signal: controller.signal });
    clearTimeout(timer);

    if (resp.ok) {
      const data = (await resp.json()) as {
        code?: string;
        routes?: Array<{
          distance: number;
          duration: number;
          geometry: { type: 'LineString'; coordinates: number[][] };
        }>;
      };
      if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
        const primary = data.routes[0];
        distanceKm = Math.round((primary.distance / 1000) * 100) / 100;
        durationMinutes = Math.max(1, Math.round(primary.duration / 60));
        geometryGeojson = primary.geometry;
        dataSource = 'osrm_public_router';

        if (data.routes.length > 1) {
          const alt = data.routes[1];
          alternativeGeojson = alt.geometry;
          alternativeDistanceKm = Math.round((alt.distance / 1000) * 100) / 100;
          alternativeDurationMinutes = Math.max(1, Math.round(alt.duration / 60));
        }
      }
    }
  } catch {
    // Fallback to geodesic distance with explicit disclaimer
  }

  const hazardsOnRoute = activeAreas
    .filter((area) =>
      pointNearPolyline(area.latitude, area.longitude, area.radius_meters, geometryGeojson.coordinates)
    )
    .map((a) => ({
      id: a.id,
      name: a.name,
      area_type: a.area_type,
      severity: a.severity,
      latitude: a.latitude,
      longitude: a.longitude,
      radius_meters: a.radius_meters,
    }));

  // Never claim a road is safe merely because a routing API returned a route
  let safetyConfidence: 'verified_clear' | 'hazard_detected' | 'unverified' = 'unverified';
  let safetyDisclaimer =
    'Route calculated from road geometry only; live ground road-safety clearance has not been independently verified. Manual authority review recommended before dispatch.';

  if (hazardsOnRoute.length > 0) {
    safetyConfidence = 'hazard_detected';
    safetyDisclaimer = `Warning: ${hazardsOnRoute.length} active hazard/closure zone(s) intersect this route. Use alternative routing or verify ground conditions before dispatch.`;
  } else if (dataSource === 'osrm_public_router' && activeAreas.some((a) => a.is_verified)) {
    safetyConfidence = 'unverified';
    safetyDisclaimer =
      'No currently reported hazards intersect this OSRM route, but real-time physical road clearance is not guaranteed. Authority confirmation required before dispatch.';
  }

  return {
    distanceKm,
    durationMinutes,
    geometryGeojson,
    alternativeGeojson,
    alternativeDistanceKm,
    alternativeDurationMinutes,
    knownHazards: hazardsOnRoute,
    safetyConfidence,
    safetyDisclaimer,
    dataSource,
  };
}
