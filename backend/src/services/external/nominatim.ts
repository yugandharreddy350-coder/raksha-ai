import { env } from '../../config/env.js';

interface GeocodeResult {
  latitude: number;
  longitude: number;
  displayName: string;
  state?: string;
  district?: string;
  source: 'nominatim' | 'unavailable';
}

const geocodeCache = new Map<string, { data: GeocodeResult; ts: number }>();
let lastNominatimCallMs = 0;

async function throttleNominatim(): Promise<void> {
  const now = Date.now();
  const wait = 1100 - (now - lastNominatimCallMs);
  if (wait > 0) {
    await new Promise((r) => setTimeout(r, wait));
  }
  lastNominatimCallMs = Date.now();
}

export async function geocodeLocation(query: string): Promise<GeocodeResult | null> {
  const key = query.trim().toLowerCase();
  if (!key) return null;

  const cached = geocodeCache.get(key);
  if (cached && Date.now() - cached.ts < 15 * 60 * 1000) {
    return cached.data;
  }

  try {
    await throttleNominatim();
    const url = `${env.nominatimBaseUrl}/search?format=json&countrycodes=in&limit=1&addressdetails=1&q=${encodeURIComponent(query)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    const resp = await fetch(url, {
      headers: {
        'User-Agent': env.nominatimUserAgent,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!resp.ok) return null;
    const rows = (await resp.json()) as Array<{
      lat: string;
      lon: string;
      display_name: string;
      address?: { state?: string; state_district?: string; county?: string; city?: string };
    }>;

    if (!rows || rows.length === 0) return null;
    const top = rows[0];
    const result: GeocodeResult = {
      latitude: Number(top.lat),
      longitude: Number(top.lon),
      displayName: top.display_name,
      state: top.address?.state,
      district: top.address?.state_district || top.address?.county || top.address?.city,
      source: 'nominatim',
    };
    geocodeCache.set(key, { data: result, ts: Date.now() });
    return result;
  } catch {
    return null;
  }
}

export async function reverseGeocode(lat: number, lng: number): Promise<GeocodeResult | null> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = geocodeCache.get(key);
  if (cached && Date.now() - cached.ts < 15 * 60 * 1000) {
    return cached.data;
  }

  try {
    await throttleNominatim();
    const url = `${env.nominatimBaseUrl}/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    const resp = await fetch(url, {
      headers: {
        'User-Agent': env.nominatimUserAgent,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      display_name?: string;
      address?: { state?: string; state_district?: string; county?: string; city?: string };
    };
    if (!data.display_name) return null;

    const result: GeocodeResult = {
      latitude: lat,
      longitude: lng,
      displayName: data.display_name,
      state: data.address?.state,
      district: data.address?.state_district || data.address?.county || data.address?.city,
      source: 'nominatim',
    };
    geocodeCache.set(key, { data: result, ts: Date.now() });
    return result;
  } catch {
    return null;
  }
}
