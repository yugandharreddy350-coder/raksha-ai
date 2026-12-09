import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertOctagon,
  CloudRain,
  FileWarning,
  Hospital,
  Ambulance,
  Flame,
  Shield,
  Package,
  PhoneCall,
  Bot,
  LifeBuoy,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { apiRequest, loadEmergencyCache, saveEmergencyCache } from '../../lib/api';
import { OFFLINE_SAFETY_GUIDES } from '../../lib/safetyGuides';
import { INDIA_EMERGENCY_NUMBERS } from '../../lib/indiaData';
import { LocationManager } from '../../components/location/LocationManager';
import { EmergencyMap, MapHazardArea, MapMarkerItem } from '../../components/map/EmergencyMap';
import { SosModal } from '../../components/emergency/SosModal';
import { Badge, Button, Card, CardBody, CardHeader, SkeletonBlock, severityTone } from '../../components/ui/Primitives';

export const CitizenDashboard: React.FC = () => {
  const { t } = useTranslation();
  const { user, isOnline } = useAuth();
  const { location } = useLocationContext();

  const [loading, setLoading] = useState(true);
  const [sosOpen, setSosOpen] = useState(false);
  const [weather, setWeather] = useState<{
    available: boolean;
    mode: string;
    dataSource: string;
    temperatureC: number | null;
    rainfallMm: number | null;
    windSpeedKmh: number | null;
    condition: string;
    riskLevel: string;
  } | null>(null);
  const [alerts, setAlerts] = useState<Array<{ id: string; headline: string; description: string; severity: string; is_demo: boolean }>>([]);
  const [nearby, setNearby] = useState<{
    hospitals: Array<{ id: string; name: string; address: string; phone_number: string | null; distance_km: number | null; latitude: number; longitude: number; is_verified: boolean; is_demo: boolean }>;
    ambulances: Array<{ id: string; name: string; phone_number: string | null; availability_status: string; distance_km: number | null; latitude: number; longitude: number; is_demo: boolean }>;
    fireStations: Array<{ id: string; name: string; phone_number: string | null; distance_km: number | null; latitude: number; longitude: number; is_demo: boolean }>;
    policeStations: Array<{ id: string; name: string; phone_number: string | null; distance_km: number | null; latitude: number; longitude: number; is_demo: boolean }>;
    shelters: Array<{ id: string; name: string; available_beds: number; distance_km: number | null; latitude: number; longitude: number; is_demo: boolean }>;
  } | null>(null);
  const [incidents, setIncidents] = useState<Array<{ id: string; incident_code: string; title: string; category: string; severity: string; status: string; latitude: number | null; longitude: number | null; district: string; created_at: string }>>([]);
  const [hazards, setHazards] = useState<MapHazardArea[]>([]);
  const [cacheTimestamp, setCacheTimestamp] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    const latQ = location ? `?lat=${location.latitude}&lng=${location.longitude}` : '';
    try {
      const [wRes, aRes, nRes, iRes, hRes] = await Promise.all([
        apiRequest<typeof weather>(`/weather/current${latQ}`),
        apiRequest<{ alerts: typeof alerts }>(`/weather/alerts${user?.state ? `?state=${encodeURIComponent(user.state)}` : ''}`),
        apiRequest<typeof nearby>(`/services/nearby${latQ}`),
        apiRequest<{ incidents: typeof incidents }>('/incidents'),
        apiRequest<{ affectedAreas: MapHazardArea[] }>('/services/affected-areas'),
      ]);
      setWeather(wRes);
      setAlerts(aRes.alerts || []);
      setNearby(nRes);
      setIncidents(iRes.incidents || []);
      setHazards(hRes.affectedAreas || []);
      saveEmergencyCache({ weather: wRes, alerts: aRes.alerts, nearby: nRes, incidents: iRes.incidents });
      setCacheTimestamp(null);
    } catch {
      const cached = loadEmergencyCache();
      if (cached) {
        const d = cached.data as Record<string, unknown>;
        setWeather((d.weather as typeof weather) || null);
        setAlerts((d.alerts as typeof alerts) || []);
        setNearby((d.nearby as typeof nearby) || null);
        setIncidents((d.incidents as typeof incidents) || []);
        setCacheTimestamp(cached.savedAt);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [location?.latitude, location?.longitude, isOnline]);

  const mapMarkers: MapMarkerItem[] = [
    ...(nearby?.hospitals || []).map((h) => ({
      id: `h-${h.id}`,
      category: 'hospital' as const,
      title: h.name,
      subtitle: h.address,
      latitude: h.latitude,
      longitude: h.longitude,
      phone: h.phone_number,
      isDemo: h.is_demo,
    })),
    ...(nearby?.ambulances || []).map((a) => ({
      id: `a-${a.id}`,
      category: 'ambulance' as const,
      title: a.name,
      subtitle: `Status: ${a.availability_status}`,
      latitude: a.latitude,
      longitude: a.longitude,
      phone: a.phone_number,
      isDemo: a.is_demo,
    })),
    ...(nearby?.fireStations || []).map((f) => ({
      id: `f-${f.id}`,
      category: 'fire_station' as const,
      title: f.name,
      latitude: f.latitude,
      longitude: f.longitude,
      phone: f.phone_number,
      isDemo: f.is_demo,
    })),
    ...(nearby?.policeStations || []).map((p) => ({
      id: `p-${p.id}`,
      category: 'police_station' as const,
      title: p.name,
      latitude: p.latitude,
      longitude: p.longitude,
      phone: p.phone_number,
      isDemo: p.is_demo,
    })),
    ...(nearby?.shelters || []).map((s) => ({
      id: `s-${s.id}`,
      category: 'shelter' as const,
      title: s.name,
      subtitle: `Available beds: ${s.available_beds}`,
      latitude: s.latitude,
      longitude: s.longitude,
      isDemo: s.is_demo,
    })),
    ...incidents
      .filter((i) => typeof i.latitude === 'number' && typeof i.longitude === 'number')
      .map((i) => ({
        id: `inc-${i.id}`,
        category: 'incident' as const,
        title: `${i.incident_code}: ${i.title}`,
        subtitle: `${i.category} · ${i.severity} · ${i.status}`,
        latitude: i.latitude!,
        longitude: i.longitude!,
      })),
  ];

  return (
    <div className="space-y-6">
      {/* Top Emergency Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">{t('dashboard.title')}</h1>
          <p className="text-xs text-slate-400">
            {user?.district}, {user?.state}
            {cacheTimestamp && ` · Showing cached info from ${new Date(cacheTimestamp).toLocaleString()}`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="danger" onClick={() => setSosOpen(true)}>
            <AlertOctagon className="h-4 w-4" />
            {t('dashboard.sosBtn')}
          </Button>
          <Link to="/report-emergency">
            <Button variant="primary">
              <FileWarning className="h-4 w-4" />
              {t('dashboard.reportEmergencyBtn')}
            </Button>
          </Link>
          <Link to="/report-emergency?type=rescue">
            <Button variant="secondary">
              <LifeBuoy className="h-4 w-4" />
              {t('dashboard.requestRescueBtn')}
            </Button>
          </Link>
          <Link to="/supply-request">
            <Button variant="secondary">
              <Package className="h-4 w-4" />
              {t('dashboard.requestSuppliesBtn')}
            </Button>
          </Link>
          <Link to="/assistant">
            <Button variant="secondary">
              <Bot className="h-4 w-4 text-teal-400" />
              {t('dashboard.openAssistant')}
            </Button>
          </Link>
        </div>
      </div>

      {/* Location + Weather + Verified Emergency Helplines */}
      <div className="grid gap-4 lg:grid-cols-3">
        <LocationManager compact />

        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <CloudRain className="h-4 w-4 text-sky-400" />
                {t('dashboard.currentWeather')}
              </span>
            }
            action={
              weather && (
                <Badge tone={weather.riskLevel === 'severe' ? 'red' : weather.riskLevel === 'elevated' ? 'amber' : 'green'}>
                  {weather.dataSource}
                </Badge>
              )
            }
          />
          <CardBody className="space-y-3">
            {loading ? (
              <SkeletonBlock className="h-24" />
            ) : weather?.available ? (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-bold text-white">
                    {weather.temperatureC !== null ? `${weather.temperatureC}°C` : 'N/A'}
                  </span>
                  <span className="text-xs text-slate-300">{weather.condition}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-400">
                  <div>Rain: {weather.rainfallMm ?? 0} mm</div>
                  <div>Wind: {weather.windSpeedKmh ?? 0} km/h</div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Weather service unavailable or coordinates missing.</p>
            )}

            {alerts.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-800 pt-2">
                <div className="text-[11px] font-semibold text-amber-300">{t('dashboard.activeAlerts')}</div>
                {alerts.slice(0, 2).map((al) => (
                  <div key={al.id} className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-2 text-xs">
                    <div className="font-semibold text-amber-200">{al.headline}</div>
                    <div className="text-[11px] text-slate-300">{al.description}</div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <PhoneCall className="h-4 w-4 text-red-400" />
                Official India Helplines
              </span>
            }
          />
          <CardBody className="space-y-2">
            {INDIA_EMERGENCY_NUMBERS.slice(0, 5).map((item) => (
              <a
                key={item.number}
                href={`tel:${item.number}`}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs hover:border-red-500/50 transition"
              >
                <span className="text-slate-200">{item.label}</span>
                <span className="font-mono font-bold text-red-400">{item.number}</span>
              </a>
            ))}
          </CardBody>
        </Card>
      </div>

      {/* Live Interactive Emergency Map */}
      <Card>
        <CardHeader
          title={t('nav.liveMap')}
          subtitle="Interactive OpenStreetMap with nearby hospitals, services, shelters, incidents, and hazard zones"
          action={
            <Link to="/live-map" className="text-xs text-teal-400 hover:underline">
              Expand Full Map →
            </Link>
          }
        />
        <CardBody>
          <EmergencyMap markers={mapMarkers} hazards={hazards} heightClass="h-[360px]" />
        </CardBody>
      </Card>

      {/* Nearby Emergency Services Summary Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader
            title={<span className="inline-flex items-center gap-1.5 text-sm"><Hospital className="h-4 w-4 text-sky-400" />{t('dashboard.nearbyHospitals')}</span>}
          />
          <CardBody className="space-y-2.5 text-xs">
            {(nearby?.hospitals || []).slice(0, 3).map((h) => (
              <div key={h.id} className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 space-y-1">
                <div className="font-semibold text-white">{h.name}</div>
                <div className="text-slate-400">{h.distance_km !== null ? `${h.distance_km} km` : h.address}</div>
                {h.phone_number && (
                  <a href={`tel:${h.phone_number}`} className="text-teal-400 hover:underline block">
                    {h.phone_number}
                  </a>
                )}
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={<span className="inline-flex items-center gap-1.5 text-sm"><Ambulance className="h-4 w-4 text-red-400" />{t('dashboard.nearbyAmbulances')}</span>}
          />
          <CardBody className="space-y-2.5 text-xs">
            {(nearby?.ambulances || []).slice(0, 3).map((a) => (
              <div key={a.id} className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 space-y-1">
                <div className="font-semibold text-white">{a.name}</div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">{a.distance_km !== null ? `${a.distance_km} km` : ''}</span>
                  <Badge tone="blue">{a.availability_status}</Badge>
                </div>
                {a.phone_number && (
                  <a href={`tel:${a.phone_number}`} className="text-red-400 font-semibold block">
                    Call {a.phone_number}
                  </a>
                )}
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={<span className="inline-flex items-center gap-1.5 text-sm"><Flame className="h-4 w-4 text-orange-400" />{t('dashboard.nearbyFire')}</span>}
          />
          <CardBody className="space-y-2.5 text-xs">
            {(nearby?.fireStations || []).slice(0, 3).map((f) => (
              <div key={f.id} className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 space-y-1">
                <div className="font-semibold text-white">{f.name}</div>
                <div className="text-slate-400">{f.distance_km !== null ? `${f.distance_km} km` : ''}</div>
                {f.phone_number && (
                  <a href={`tel:${f.phone_number}`} className="text-orange-300 font-semibold block">
                    Call {f.phone_number}
                  </a>
                )}
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={<span className="inline-flex items-center gap-1.5 text-sm"><Shield className="h-4 w-4 text-indigo-400" />{t('dashboard.nearbyPolice')}</span>}
          />
          <CardBody className="space-y-2.5 text-xs">
            {(nearby?.policeStations || []).slice(0, 3).map((p) => (
              <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 space-y-1">
                <div className="font-semibold text-white">{p.name}</div>
                <div className="text-slate-400">{p.distance_km !== null ? `${p.distance_km} km` : ''}</div>
                {p.phone_number && (
                  <a href={`tel:${p.phone_number}`} className="text-indigo-300 font-semibold block">
                    Call {p.phone_number}
                  </a>
                )}
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      {/* Recent Emergency Reports & Offline-Cached Safety Instructions */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={t('dashboard.recentIncidents')}
            action={
              <Link to="/my-incidents" className="text-xs text-teal-400 hover:underline">
                View All →
              </Link>
            }
          />
          <CardBody className="space-y-2.5">
            {incidents.length === 0 ? (
              <p className="text-xs text-slate-400">{t('common.noData')}</p>
            ) : (
              incidents.slice(0, 4).map((inc) => (
                <div key={inc.id} className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 p-3">
                  <div className="space-y-1">
                    <div className="text-xs font-mono text-teal-400">{inc.incident_code}</div>
                    <div className="text-sm font-semibold text-white">{inc.title}</div>
                    <div className="text-xs text-slate-400">
                      {inc.district} · {new Date(inc.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={severityTone(inc.severity)}>{inc.severity}</Badge>
                    <Badge tone="slate">{inc.status}</Badge>
                  </div>
                </div>
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                {t('dashboard.safetyInstructions')} (Offline Ready)
              </span>
            }
            action={
              <Link to="/safety-guide" className="text-xs text-teal-400 hover:underline">
                Full Guide →
              </Link>
            }
          />
          <CardBody className="space-y-3">
            {OFFLINE_SAFETY_GUIDES.slice(0, 2).map((g) => (
              <div key={g.id} className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">{g.title}</span>
                  <Badge tone="green">{g.helpline}</Badge>
                </div>
                <ul className="list-disc pl-4 text-xs text-slate-300 space-y-0.5">
                  {g.doItems.slice(0, 2).map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <SosModal open={sosOpen} onClose={() => setSosOpen(false)} onCreated={loadDashboard} />
    </div>
  );
};
