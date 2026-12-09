import { env } from '../../config/env.js';
import { dbClient, dbSql } from '../../db/client.js';
import { WeatherAlertRecord } from '../../db/types.js';

export interface CurrentWeatherResponse {
  available: boolean;
  mode: 'live' | 'demo';
  dataSource: string;
  isStale: boolean;
  fetchedAt: string;
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedKmh: number | null;
  rainfallMm: number | null;
  condition: string;
  riskLevel: 'normal' | 'elevated' | 'severe' | 'unknown';
  message?: string;
}

export async function fetchCurrentWeather(
  lat?: number | null,
  lng?: number | null
): Promise<CurrentWeatherResponse> {
  const nowIso = new Date().toISOString();

  // 1. Try OpenWeather API when key is configured
  if (env.openWeatherApiKey && typeof lat === 'number' && typeof lng === 'number') {
    try {
      const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lng}&units=metric&appid=${env.openWeatherApiKey}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);

      if (resp.ok) {
        const data = (await resp.json()) as {
          main?: { temp?: number; humidity?: number };
          wind?: { speed?: number };
          rain?: { '1h'?: number };
          weather?: Array<{ main?: string; description?: string }>;
        };
        const rainMm = data.rain?.['1h'] ?? 0;
        const windKmh = data.wind?.speed ? Math.round(data.wind.speed * 3.6 * 10) / 10 : 0;
        const riskLevel =
          rainMm >= 35 || windKmh >= 60 ? 'severe' : rainMm >= 10 || windKmh >= 35 ? 'elevated' : 'normal';

        return {
          available: true,
          mode: 'live',
          dataSource: 'openweathermap_api',
          isStale: false,
          fetchedAt: nowIso,
          temperatureC: data.main?.temp ?? null,
          humidityPct: data.main?.humidity ?? null,
          windSpeedKmh: windKmh,
          rainfallMm: rainMm,
          condition: data.weather?.[0]?.description || data.weather?.[0]?.main || 'Clear',
          riskLevel,
        };
      }
    } catch {
      // Fall through cleanly
    }
  }

  // 2. If in Live mode without OpenWeather key, try Open-Meteo (no key required) when coordinates exist
  if (typeof lat === 'number' && typeof lng === 'number' && env.appMode === 'live') {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (resp.ok) {
        const data = (await resp.json()) as {
          current?: {
            temperature_2m?: number;
            relative_humidity_2m?: number;
            precipitation?: number;
            wind_speed_10m?: number;
          };
        };
        const rain = data.current?.precipitation ?? 0;
        const wind = data.current?.wind_speed_10m ?? 0;
        return {
          available: true,
          mode: 'live',
          dataSource: 'open_meteo_api',
          isStale: false,
          fetchedAt: nowIso,
          temperatureC: data.current?.temperature_2m ?? null,
          humidityPct: data.current?.relative_humidity_2m ?? null,
          windSpeedKmh: wind,
          rainfallMm: rain,
          condition: rain > 5 ? 'Rain / Precipitation' : 'Observed Conditions',
          riskLevel: rain >= 35 || wind >= 60 ? 'severe' : rain >= 10 ? 'elevated' : 'normal',
        };
      }
    } catch {
      // Honest unavailable response below
    }
  }

  // 3. Demo mode fallback using seeded demo alert data (explicitly marked demo)
  if (env.appMode === 'demo') {
    const demoAlert = await dbClient.queryOne<WeatherAlertRecord>(
      `SELECT * FROM weather_alerts WHERE is_demo = ${dbSql.boolLit(true)} ORDER BY fetched_at DESC LIMIT 1`
    );

    return {
      available: true,
      mode: 'demo',
      dataSource: 'demo_seed_weather',
      isStale: Boolean(demoAlert?.is_stale),
      fetchedAt: demoAlert?.fetched_at || nowIso,
      temperatureC: demoAlert?.temperature_c ?? 28.0,
      humidityPct: 76,
      windSpeedKmh: demoAlert?.wind_speed_kmh ?? 22.0,
      rainfallMm: demoAlert?.rainfall_mm ?? 18.0,
      condition: 'Demo Mode: Simulated Monsoon Advisory',
      riskLevel: 'elevated',
      message: 'DEMO DATA: Configure OPENWEATHER_API_KEY for live weather telemetry.',
    };
  }

  return {
    available: false,
    mode: env.appMode,
    dataSource: 'unavailable',
    isStale: true,
    fetchedAt: nowIso,
    temperatureC: null,
    humidityPct: null,
    windSpeedKmh: null,
    rainfallMm: null,
    condition: 'Weather service unavailable',
    riskLevel: 'unknown',
    message: 'Live weather API unavailable or coordinates not provided.',
  };
}
