import { calculateSafeRoute, RouteCalculationResult } from '../external/osrm.js';

export async function runRouteOptimisationAgent(params: {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  vehicleType?: string;
}): Promise<RouteCalculationResult> {
  return calculateSafeRoute({
    originLat: params.originLat,
    originLng: params.originLng,
    destLat: params.destLat,
    destLng: params.destLng,
    vehicleType: params.vehicleType || 'relief_truck',
  });
}
