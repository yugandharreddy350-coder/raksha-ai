import { dbClient } from '../../db/client.js';
import { WeatherAlertRecord } from '../../db/types.js';
import { CurrentWeatherResponse, fetchCurrentWeather } from '../external/openWeather.js';

export interface WeatherMonitoringOutput {
  currentWeather: CurrentWeatherResponse;
  activeAlerts: WeatherAlertRecord[];
  riskSummary: string;
}

export async function runWeatherMonitoringAgent(params: {
  latitude?: number | null;
  longitude?: number | null;
  state: string;
  district: string;
}): Promise<WeatherMonitoringOutput> {
  const currentWeather = await fetchCurrentWeather(params.latitude, params.longitude);

  const alerts = await dbClient.queryAll<WeatherAlertRecord>(
    `SELECT * FROM weather_alerts
     WHERE LOWER(state) = LOWER(?) OR LOWER(district) = LOWER(?)
     ORDER BY fetched_at DESC LIMIT 5`,
    [params.state, params.district]
  );

  const riskSummary = !currentWeather.available
    ? 'Live weather telemetry unavailable; check NDMA/IMD official bulletins.'
    : currentWeather.riskLevel === 'severe'
      ? `Severe weather risk detected (${currentWeather.condition}, source: ${currentWeather.dataSource}).`
      : currentWeather.riskLevel === 'elevated'
        ? `Elevated weather risk (${currentWeather.condition}, source: ${currentWeather.dataSource}).`
        : `Normal weather conditions (${currentWeather.condition}, source: ${currentWeather.dataSource}).`;

  return {
    currentWeather,
    activeAlerts: alerts,
    riskSummary,
  };
}
