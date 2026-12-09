import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, RefreshCw, ShieldOff, Search, Navigation } from 'lucide-react';
import { useLocationContext } from '../../contexts/LocationContext';
import { useToast } from '../../contexts/ToastContext';
import { apiRequest } from '../../lib/api';
import { Badge, Button, Card, CardBody, CardHeader, Input } from '../ui/Primitives';

export const LocationManager: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const {
    location,
    permissionStatus,
    sharingEnabled,
    loadingLocation,
    errorMsg,
    requestGpsLocation,
    setManualLocation,
    toggleSharing,
  } = useLocationContext();

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [showManual, setShowManual] = useState(false);

  const handleGeocode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await apiRequest<{
        result: { latitude: number; longitude: number; displayName: string };
      }>(`/location/geocode?q=${encodeURIComponent(searchQuery.trim())}`);
      await setManualLocation(res.result.latitude, res.result.longitude, res.result.displayName);
      showToast('Location updated via OpenStreetMap Nominatim.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Location search failed', 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleManualCoords = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      showToast('Please enter valid latitude (-90..90) and longitude (-180..180).', 'error');
      return;
    }
    await setManualLocation(lat, lng, `Manual (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    setShowManual(false);
    showToast('Manual coordinates applied.', 'success');
  };

  return (
    <Card>
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <MapPin className="h-4 w-4 text-teal-400" />
            {t('dashboard.currentLocation')}
          </span>
        }
        action={
          <Badge tone={sharingEnabled && location ? 'green' : permissionStatus === 'denied' ? 'red' : 'slate'}>
            {sharingEnabled && location
              ? location.source === 'gps'
                ? t('location.sharingEnabled')
                : 'Manual Location'
              : t('location.sharingDisabled')}
          </Badge>
        }
      />
      <CardBody className="space-y-3">
        {location ? (
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs space-y-1">
            <div className="font-medium text-slate-100">
              {location.addressLabel || `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`}
            </div>
            <div className="flex flex-wrap gap-3 text-slate-400">
              <span>
                Coords: {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
              </span>
              {location.accuracyMeters !== null && <span>Accuracy: ±{location.accuracyMeters}m</span>}
              <span>
                {t('location.lastUpdated')}: {new Date(location.updatedAt).toLocaleTimeString()}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            {permissionStatus === 'denied' ? t('location.gpsDenied') : t('auth.locationWhy')}
          </p>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="primary"
            loading={loadingLocation}
            onClick={() => requestGpsLocation()}
          >
            {location ? <RefreshCw className="h-3.5 w-3.5" /> : <Navigation className="h-3.5 w-3.5" />}
            {location ? t('location.refreshLocation') : t('location.enableGps')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowManual((s) => !s)}
          >
            {t('location.manualEntry')}
          </Button>
          {sharingEnabled && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => toggleSharing(false)}
            >
              <ShieldOff className="h-3.5 w-3.5" />
              Disable Sharing
            </Button>
          )}
        </div>

        {(!compact || showManual) && (
          <div className="space-y-3 pt-2 border-t border-slate-800">
            <form onSubmit={handleGeocode} className="flex gap-2">
              <div className="flex-1">
                <Input
                  placeholder={t('location.searchPlaceholder')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm" variant="secondary" loading={searching}>
                <Search className="h-3.5 w-3.5" />
                {t('common.search')}
              </Button>
            </form>

            {showManual && (
              <form onSubmit={handleManualCoords} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                <Input
                  label="Latitude"
                  placeholder="e.g. 17.3850"
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                />
                <Input
                  label="Longitude"
                  placeholder="e.g. 78.4867"
                  value={manualLng}
                  onChange={(e) => setManualLng(e.target.value)}
                />
                <Button type="submit" size="sm" variant="primary">
                  {t('location.applyManual')}
                </Button>
              </form>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
};
