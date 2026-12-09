import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Route as RouteIcon, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { EmergencyMap, MapHazardArea } from '../../components/map/EmergencyMap';
import { Badge, Button, Card, CardBody, CardHeader, Input, Select } from '../../components/ui/Primitives';

export const RoutePlanningPage: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [originLat, setOriginLat] = useState('17.4562');
  const [originLng, setOriginLng] = useState('78.4441');
  const [destLat, setDestLat] = useState('17.3735');
  const [destLng, setDestLng] = useState('78.4872');
  const [vehicleType, setVehicleType] = useState('relief_truck');
  const [calculating, setCalculating] = useState(false);
  const [hazards, setHazards] = useState<MapHazardArea[]>([]);
  const [result, setResult] = useState<{
    routeId: string;
    distanceKm: number;
    durationMinutes: number;
    geometryGeojson: { type: 'LineString'; coordinates: number[][] };
    alternativeGeojson: { type: 'LineString'; coordinates: number[][] } | null;
    knownHazards: Array<{ name: string; area_type: string; severity: string }>;
    safetyConfidence: string;
    safetyDisclaimer: string;
    dataSource: string;
  } | null>(null);

  useEffect(() => {
    apiRequest<{ affectedAreas: MapHazardArea[] }>('/services/affected-areas')
      .then((res) => setHazards(res.affectedAreas || []))
      .catch(() => {});
  }, []);

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCalculating(true);
    try {
      const res = await apiRequest<NonNullable<typeof result>>('/routes/optimise', {
        method: 'POST',
        body: JSON.stringify({
          originLat: Number(originLat),
          originLng: Number(originLng),
          destLat: Number(destLat),
          destLng: Number(destLng),
          vehicleType,
        }),
      });
      setResult(res);
      showToast('Route calculated and checked against known hazards.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Route calculation failed', 'error');
    } finally {
      setCalculating(false);
    }
  };

  const approveRoute = async () => {
    if (!result) return;
    try {
      await apiRequest(`/routes/${result.routeId}/approve`, { method: 'PATCH' });
      setResult({ ...result, safetyConfidence: 'verified_clear' });
      showToast('Route manually approved for dispatch.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <RouteIcon className="h-6 w-6 text-teal-400" />
        <h1 className="text-2xl font-bold text-white">{t('routes.title')}</h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardHeader title="Route Parameters" subtitle="Defaults to Hyderabad Depot → Chaderghat Flood Point" />
          <CardBody>
            <form onSubmit={handleCalculate} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Input label="Origin Lat" value={originLat} onChange={(e) => setOriginLat(e.target.value)} />
                <Input label="Origin Lng" value={originLng} onChange={(e) => setOriginLng(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input label="Dest Lat" value={destLat} onChange={(e) => setDestLat(e.target.value)} />
                <Input label="Dest Lng" value={destLng} onChange={(e) => setDestLng(e.target.value)} />
              </div>
              <Select label={t('routes.vehicleType')} value={vehicleType} onChange={(e) => setVehicleType(e.target.value)}>
                <option value="relief_truck">Relief Truck</option>
                <option value="ambulance">Ambulance</option>
                <option value="water_tanker">Water Tanker</option>
                <option value="rescue_vehicle">Rescue Vehicle</option>
              </Select>
              <Button type="submit" className="w-full" loading={calculating}>
                {t('routes.optimiseRoute')}
              </Button>
            </form>

            {result && (
              <div className="mt-4 space-y-3 border-t border-slate-800 pt-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">{t('routes.distance')}:</span>
                  <strong className="text-white">{result.distanceKm} km</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">{t('routes.duration')}:</span>
                  <strong className="text-white">{result.durationMinutes} min</strong>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">{t('routes.safetyConfidence')}:</span>
                  <Badge
                    tone={
                      result.safetyConfidence === 'verified_clear'
                        ? 'green'
                        : result.safetyConfidence === 'hazard_detected'
                          ? 'red'
                          : 'amber'
                    }
                  >
                    {result.safetyConfidence}
                  </Badge>
                </div>

                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-200 flex gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{result.safetyDisclaimer}</span>
                </div>

                {result.knownHazards.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-semibold text-red-400">Intersecting Hazards:</div>
                    {result.knownHazards.map((h, i) => (
                      <div key={i} className="text-red-200">
                        • {h.name} ({h.area_type}, {h.severity})
                      </div>
                    ))}
                  </div>
                )}

                {result.safetyConfidence !== 'verified_clear' && (
                  <Button size="sm" variant="success" className="w-full" onClick={approveRoute}>
                    <CheckCircle2 className="h-4 w-4" /> {t('routes.approveRoute')}
                  </Button>
                )}
              </div>
            )}
          </CardBody>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader title="Route & Hazard Overlay" subtitle="Teal = Primary Route · Dashed = Alternative · Red Zones = Reported Hazards" />
          <CardBody>
            <EmergencyMap
              hazards={hazards}
              routeGeojson={result?.geometryGeojson || null}
              alternativeGeojson={result?.alternativeGeojson || null}
              heightClass="h-[480px]"
            />
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
