export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function isValidCoordinates(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function pointNearPolyline(
  pointLat: number,
  pointLng: number,
  radiusMeters: number,
  coordinatesLngLat: number[][]
): boolean {
  const radiusKm = radiusMeters / 1000;
  for (let i = 0; i < coordinatesLngLat.length; i++) {
    const [lng, lat] = coordinatesLngLat[i];
    if (haversineDistanceKm(pointLat, pointLng, lat, lng) <= radiusKm) {
      return true;
    }
  }
  return false;
}
