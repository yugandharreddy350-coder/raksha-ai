import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { EmergencyMap, MapHazardArea, MapMarkerItem } from '../../components/map/EmergencyMap';
import { Button, Card, CardBody, CardHeader, Input } from '../../components/ui/Primitives';

export const LiveMapPage: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [markers, setMarkers] = useState<MapMarkerItem[]>([]);
  const [hazards, setHazards] = useState<MapHazardArea[]>([]);
  const [query, setQuery] = useState('');
  const [centerOverride, setCenterOverride] = useState<[number, number] | undefined>(undefined);

  useEffect(() => {
    Promise.all([
      apiRequest<{
        hospitals: Array<{ id: string; name: string; address: string; latitude: number; longitude: number; phone_number: string | null; is_demo: boolean }>;
        ambulances: Array<{ id: string; name: string; latitude: number; longitude: number; phone_number: string | null; is_demo: boolean }>;
        fireStations: Array<{ id: string; name: string; latitude: number; longitude: number; phone_number: string | null; is_demo: boolean }>;
        policeStations: Array<{ id: string; name: string; latitude: number; longitude: number; phone_number: string | null; is_demo: boolean }>;
        shelters: Array<{ id: string; name: string; available_beds: number; latitude: number; longitude: number; is_demo: boolean }>;
      }>('/services/nearby'),
      apiRequest<{ incidents: Array<{ id: string; incident_code: string; title: string; severity: string; latitude: number | null; longitude: number | null }> }>('/incidents'),
      apiRequest<{ affectedAreas: MapHazardArea[] }>('/services/affected-areas'),
      apiRequest<{ vehicles: Array<{ id: string; registration_number: string; vehicle_type: string; status: string; latest_lat: number | null; latest_lng: number | null; is_demo: boolean }> }>('/vehicles'),
      apiRequest<{ warehouses: Array<{ id: string; name: string; address: string; latitude: number; longitude: number; is_demo: boolean }> }>('/warehouses'),
    ])
      .then(([svc, inc, area, veh, wh]) => {
        const list: MapMarkerItem[] = [
          ...svc.hospitals.map((h) => ({ id: `h-${h.id}`, category: 'hospital' as const, title: h.name, subtitle: h.address, latitude: h.latitude, longitude: h.longitude, phone: h.phone_number, isDemo: h.is_demo })),
          ...svc.ambulances.map((a) => ({ id: `a-${a.id}`, category: 'ambulance' as const, title: a.name, latitude: a.latitude, longitude: a.longitude, phone: a.phone_number, isDemo: a.is_demo })),
          ...svc.fireStations.map((f) => ({ id: `f-${f.id}`, category: 'fire_station' as const, title: f.name, latitude: f.latitude, longitude: f.longitude, phone: f.phone_number, isDemo: f.is_demo })),
          ...svc.policeStations.map((p) => ({ id: `p-${p.id}`, category: 'police_station' as const, title: p.name, latitude: p.latitude, longitude: p.longitude, phone: p.phone_number, isDemo: p.is_demo })),
          ...svc.shelters.map((s) => ({ id: `s-${s.id}`, category: 'shelter' as const, title: s.name, subtitle: `Beds: ${s.available_beds}`, latitude: s.latitude, longitude: s.longitude, isDemo: s.is_demo })),
          ...inc.incidents
            .filter((i) => typeof i.latitude === 'number' && typeof i.longitude === 'number')
            .map((i) => ({ id: `i-${i.id}`, category: 'incident' as const, title: `${i.incident_code}: ${i.title}`, subtitle: `Severity: ${i.severity}`, latitude: i.latitude!, longitude: i.longitude! })),
          ...veh.vehicles
            .filter((v) => typeof v.latest_lat === 'number' && typeof v.latest_lng === 'number')
            .map((v) => ({ id: `v-${v.id}`, category: 'vehicle' as const, title: `${v.registration_number} (${v.vehicle_type})`, subtitle: `Status: ${v.status}`, latitude: v.latest_lat!, longitude: v.latest_lng!, isDemo: v.is_demo })),
          ...wh.warehouses.map((w) => ({ id: `w-${w.id}`, category: 'warehouse' as const, title: w.name, subtitle: w.address, latitude: w.latitude, longitude: w.longitude, isDemo: w.is_demo })),
        ];
        setMarkers(list);
        setHazards(area.affectedAreas || []);
      })
      .catch(() => {});
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    try {
      const res = await apiRequest<{ result: { latitude: number; longitude: number; displayName: string } }>(
        `/location/geocode?q=${encodeURIComponent(query.trim())}`
      );
      setCenterOverride([res.result.latitude, res.result.longitude]);
      showToast(`Centered on ${res.result.displayName}`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Location not found', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-white">{t('nav.liveMap')}</h1>
        <form onSubmit={handleSearch} className="flex gap-2 w-full sm:w-96">
          <div className="flex-1">
            <Input
              placeholder={t('location.searchPlaceholder')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Button type="submit" size="sm" variant="secondary">
            <Search className="h-4 w-4" />
          </Button>
        </form>
      </div>

      <Card>
        <CardHeader title="Unified Disaster Operations Map" subtitle="Filter layers, click markers for distance & directions" />
        <CardBody>
          <EmergencyMap
            markers={markers}
            hazards={hazards}
            centerOverride={centerOverride}
            heightClass="h-[70vh]"
          />
        </CardBody>
      </Card>
    </div>
  );
};
