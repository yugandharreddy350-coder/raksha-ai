import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Hospital, Ambulance, Flame, Shield, Home, PhoneCall, ExternalLink } from 'lucide-react';
import { useLocationContext } from '../../contexts/LocationContext';
import { apiRequest } from '../../lib/api';
import { LocationManager } from '../../components/location/LocationManager';
import { Badge, Card, CardBody, SkeletonBlock } from '../../components/ui/Primitives';

type TabKey = 'hospitals' | 'ambulances' | 'fireStations' | 'policeStations' | 'shelters';

export const NearbyHelpPage: React.FC = () => {
  const { t } = useTranslation();
  const { location } = useLocationContext();
  const [tab, setTab] = useState<TabKey>('hospitals');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Record<string, Array<Record<string, unknown>>>>({});

  useEffect(() => {
    setLoading(true);
    const q = location ? `?lat=${location.latitude}&lng=${location.longitude}` : '';
    apiRequest<Record<string, Array<Record<string, unknown>>>>(`/services/nearby${q}`)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [location?.latitude, location?.longitude]);

  const tabs: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'hospitals', label: t('nearby.hospitals'), icon: Hospital },
    { key: 'ambulances', label: t('nearby.ambulances'), icon: Ambulance },
    { key: 'fireStations', label: t('nearby.fireStations'), icon: Flame },
    { key: 'policeStations', label: t('nearby.policeStations'), icon: Shield },
    { key: 'shelters', label: t('nearby.shelters'), icon: Home },
  ];

  const items = data[tab] || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">{t('nearby.title')}</h1>
        <p className="text-xs text-slate-400">
          Verified directory records &amp; demo reference entries clearly marked. Unavailable live statuses are never fabricated.
        </p>
      </div>

      <LocationManager compact />

      <div className="flex flex-wrap gap-2">
        {tabs.map((tb) => {
          const Icon = tb.icon;
          const active = tab === tb.key;
          return (
            <button
              key={tb.key}
              type="button"
              onClick={() => setTab(tb.key)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'border-teal-500 bg-teal-500/20 text-teal-200'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tb.label} ({(data[tb.key] || []).length})
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <SkeletonBlock />
          <SkeletonBlock />
        </div>
      ) : items.length === 0 ? (
        <Card>
          <CardBody className="text-sm text-slate-400">{t('common.noData')}</CardBody>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => {
            const lat = Number(item.latitude);
            const lng = Number(item.longitude);
            const phone = (item.phone_number || item.contact_phone) as string | null;
            const dist = item.distance_km as number | null;
            const isVerified = Boolean(item.is_verified);
            const isDemo = Boolean(item.is_demo);

            return (
              <Card key={String(item.id)}>
                <CardBody className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-white">{String(item.name)}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">{String(item.address)}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge tone={isVerified ? 'green' : 'amber'}>
                        {isVerified ? t('nearby.verified') : t('nearby.unverified')}
                      </Badge>
                      {isDemo && <Badge tone="amber">DEMO</Badge>}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-xs text-slate-300">
                    <span>
                      {t('nearby.distance')}:{' '}
                      <strong>{dist !== null && dist !== undefined ? `${dist} km` : 'Enable GPS'}</strong>
                    </span>
                    {item.available_beds !== undefined && item.available_beds !== null && (
                      <span>
                        {t('nearby.bedsAvailable')}: <strong>{String(item.available_beds)}</strong>
                      </span>
                    )}
                    {item.availability_status !== undefined && (
                      <span>Status: <strong>{String(item.availability_status)}</strong></span>
                    )}
                    {tab === 'shelters' && (
                      <span>
                        Food: {item.food_available ? 'Yes' : 'No'} · Water: {item.water_available ? 'Yes' : 'No'}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {phone ? (
                      <a
                        href={`tel:${phone}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-500"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        {t('nearby.call')}: {phone}
                      </a>
                    ) : (
                      <span className="text-xs text-slate-500">Phone unverified — dial 112</span>
                    )}

                    <a
                      href={`https://www.openstreetmap.org/directions?to=${lat}%2C${lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-500"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {t('nearby.directions')}
                    </a>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
