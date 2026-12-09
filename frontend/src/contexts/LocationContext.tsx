import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiRequest } from '../lib/api';
import { useAuth } from './AuthContext';

export type GpsPermissionStatus = 'prompt' | 'granted' | 'denied' | 'unavailable';

export interface ActiveLocation {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  source: 'gps' | 'manual';
  addressLabel: string | null;
  updatedAt: string;
}

interface LocationContextValue {
  location: ActiveLocation | null;
  permissionStatus: GpsPermissionStatus;
  sharingEnabled: boolean;
  loadingLocation: boolean;
  errorMsg: string | null;
  requestGpsLocation: () => Promise<ActiveLocation | null>;
  setManualLocation: (lat: number, lng: number, label?: string) => Promise<void>;
  toggleSharing: (enabled: boolean) => Promise<void>;
}

const LocationContext = createContext<LocationContextValue | null>(null);

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [location, setLocation] = useState<ActiveLocation | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<GpsPermissionStatus>('prompt');
  const [sharingEnabled, setSharingEnabled] = useState(false);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setLocation(null);
      return;
    }
    setSharingEnabled(user.location_sharing_enabled);
    apiRequest<{
      locationSharingEnabled: boolean;
      location: {
        latitude: number;
        longitude: number;
        accuracy_meters: number | null;
        source: 'gps' | 'manual';
        address_label: string | null;
        updated_at: string;
      } | null;
    }>('/location/current')
      .then((res) => {
        setSharingEnabled(res.locationSharingEnabled);
        if (res.location) {
          setLocation({
            latitude: res.location.latitude,
            longitude: res.location.longitude,
            accuracyMeters: res.location.accuracy_meters,
            source: res.location.source,
            addressLabel: res.location.address_label,
            updatedAt: res.location.updated_at,
          });
        }
      })
      .catch(() => {});
  }, [user]);

  const requestGpsLocation = useCallback(async (): Promise<ActiveLocation | null> => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setPermissionStatus('unavailable');
      setErrorMsg('Browser Geolocation API is not available on this device.');
      return null;
    }

    setLoadingLocation(true);
    setErrorMsg(null);

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          setPermissionStatus('granted');
          const loc: ActiveLocation = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: Math.round(pos.coords.accuracy),
            source: 'gps',
            addressLabel: null,
            updatedAt: new Date().toISOString(),
          };

          if (user) {
            try {
              const saved = await apiRequest<{
                location: { address_label: string | null; updated_at: string };
              }>('/location/update', {
                method: 'POST',
                body: JSON.stringify({
                  latitude: loc.latitude,
                  longitude: loc.longitude,
                  accuracyMeters: loc.accuracyMeters ?? undefined,
                  source: 'gps',
                }),
              });
              loc.addressLabel = saved.location.address_label;
              loc.updatedAt = saved.location.updated_at;
              setSharingEnabled(true);
            } catch {
              // Keep local coordinates even if offline
            }
          }

          setLocation(loc);
          setLoadingLocation(false);
          resolve(loc);
        },
        (err) => {
          setLoadingLocation(false);
          if (err.code === err.PERMISSION_DENIED) {
            setPermissionStatus('denied');
            setErrorMsg('Location permission was denied. Please enable it in browser settings or enter location manually.');
          } else {
            setPermissionStatus('unavailable');
            setErrorMsg(err.message || 'Unable to retrieve GPS coordinates.');
          }
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    });
  }, [user]);

  const setManualLocation = useCallback(
    async (lat: number, lng: number, label?: string) => {
      setErrorMsg(null);
      const loc: ActiveLocation = {
        latitude: lat,
        longitude: lng,
        accuracyMeters: null,
        source: 'manual',
        addressLabel: label || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        updatedAt: new Date().toISOString(),
      };
      if (user) {
        const res = await apiRequest<{
          location: { address_label: string | null; updated_at: string };
        }>('/location/update', {
          method: 'POST',
          body: JSON.stringify({
            latitude: lat,
            longitude: lng,
            source: 'manual',
            addressLabel: label,
          }),
        });
        loc.addressLabel = res.location.address_label || loc.addressLabel;
        loc.updatedAt = res.location.updated_at;
        setSharingEnabled(true);
      }
      setLocation(loc);
    },
    [user]
  );

  const toggleSharing = useCallback(
    async (enabled: boolean) => {
      setSharingEnabled(enabled);
      if (user) {
        await apiRequest('/location/privacy', {
          method: 'PATCH',
          body: JSON.stringify({ locationSharingEnabled: enabled }),
        });
      }
      if (!enabled) {
        setLocation(null);
      }
    },
    [user]
  );

  // Automatic location refresh while application is active and permission granted
  useEffect(() => {
    if (!user || !sharingEnabled || permissionStatus !== 'granted') return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        requestGpsLocation();
      }
    }, 120000);
    return () => clearInterval(interval);
  }, [user, sharingEnabled, permissionStatus, requestGpsLocation]);

  return (
    <LocationContext.Provider
      value={{
        location,
        permissionStatus,
        sharingEnabled,
        loadingLocation,
        errorMsg,
        requestGpsLocation,
        setManualLocation,
        toggleSharing,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export function useLocationContext() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocationContext must be used inside LocationProvider');
  return ctx;
}
