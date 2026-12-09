import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed, Layers } from 'lucide-react';
import { useLocationContext } from '../../contexts/LocationContext';

export interface MapMarkerItem {
  id: string;
  category:
    | 'hospital'
    | 'ambulance'
    | 'fire_station'
    | 'police_station'
    | 'shelter'
    | 'incident'
    | 'vehicle'
    | 'warehouse';
  title: string;
  subtitle?: string;
  latitude: number;
  longitude: number;
  phone?: string | null;
  isDemo?: boolean;
}

export interface MapHazardArea {
  id: string;
  name: string;
  area_type: string;
  severity: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
}

interface EmergencyMapProps {
  markers?: MapMarkerItem[];
  hazards?: MapHazardArea[];
  routeGeojson?: { type: 'LineString'; coordinates: number[][] } | null;
  alternativeGeojson?: { type: 'LineString'; coordinates: number[][] } | null;
  heightClass?: string;
  centerOverride?: [number, number];
}

const CATEGORY_COLORS: Record<MapMarkerItem['category'], { color: string; label: string }> = {
  hospital: { color: '#0ea5e9', label: 'Hospitals' },
  ambulance: { color: '#ef4444', label: 'Ambulances' },
  fire_station: { color: '#f97316', label: 'Fire Stations' },
  police_station: { color: '#6366f1', label: 'Police Stations' },
  shelter: { color: '#10b981', label: 'Relief Shelters' },
  incident: { color: '#dc2626', label: 'Emergency Incidents' },
  vehicle: { color: '#eab308', label: 'Relief Vehicles' },
  warehouse: { color: '#14b8a6', label: 'Supply Warehouses' },
};

function calcDistKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export const EmergencyMap: React.FC<EmergencyMapProps> = ({
  markers = [],
  hazards = [],
  routeGeojson = null,
  alternativeGeojson = null,
  heightClass = 'h-[420px]',
  centerOverride,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const { location, requestGpsLocation } = useLocationContext();

  const [enabledCategories, setEnabledCategories] = useState<Record<string, boolean>>({
    hospital: true,
    ambulance: true,
    fire_station: true,
    police_station: true,
    shelter: true,
    incident: true,
    vehicle: true,
    warehouse: true,
  });

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const initialCenter: [number, number] = centerOverride || [
      location?.latitude ?? 20.5937,
      location?.longitude ?? 78.9629,
    ];
    const initialZoom = centerOverride || location ? 11 : 5;

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // User location marker
    if (location) {
      L.circleMarker([location.latitude, location.longitude], {
        radius: 9,
        color: '#ffffff',
        weight: 3,
        fillColor: '#14b8a6',
        fillOpacity: 1,
      })
        .bindPopup(
          `<strong>Your Permitted Location</strong><br/>${location.addressLabel || `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`}<br/>Source: ${location.source}`
        )
        .addTo(group);
    }

    // Flood / blocked road hazard zones
    for (const h of hazards) {
      L.circle([h.latitude, h.longitude], {
        radius: h.radius_meters,
        color: '#ef4444',
        weight: 2,
        fillColor: '#ef4444',
        fillOpacity: 0.18,
      })
        .bindPopup(`<strong>${h.name}</strong><br/>Type: ${h.area_type}<br/>Severity: ${h.severity}`)
        .addTo(group);
    }

    // Primary & alternative route polylines
    if (alternativeGeojson?.coordinates?.length) {
      const latLngs = alternativeGeojson.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
      L.polyline(latLngs, { color: '#94a3b8', weight: 4, dashArray: '6 6' })
        .bindPopup('Alternative Route')
        .addTo(group);
    }

    if (routeGeojson?.coordinates?.length) {
      const latLngs = routeGeojson.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
      const poly = L.polyline(latLngs, { color: '#14b8a6', weight: 5 })
        .bindPopup('Recommended Route (Review hazards before dispatch)')
        .addTo(group);
      map.fitBounds(poly.getBounds(), { padding: [30, 30] });
    }

    // Entity markers
    for (const m of markers) {
      if (!enabledCategories[m.category]) continue;
      if (!Number.isFinite(m.latitude) || !Number.isFinite(m.longitude)) continue;

      const meta = CATEGORY_COLORS[m.category];
      const dist = location
        ? `${calcDistKm(location.latitude, location.longitude, m.latitude, m.longitude)} km away`
        : '';

      const osmDirections = `https://www.openstreetmap.org/directions?to=${m.latitude}%2C${m.longitude}`;
      const popupHtml = `
        <div style="min-width:180px;font-size:12px;">
          <div style="font-weight:700;margin-bottom:2px;">${m.title}</div>
          ${m.subtitle ? `<div style="color:#475569;margin-bottom:4px;">${m.subtitle}</div>` : ''}
          ${dist ? `<div style="color:#0f766e;font-weight:600;">${dist}</div>` : ''}
          ${m.phone ? `<div>Phone: <a href="tel:${m.phone}">${m.phone}</a></div>` : ''}
          ${m.isDemo ? `<div style="color:#b45309;font-size:10px;margin-top:3px;">DEMO RECORD</div>` : ''}
          <div style="margin-top:6px;">
            <a href="${osmDirections}" target="_blank" rel="noopener noreferrer" style="color:#0284c7;text-decoration:underline;">Open Directions (OSM)</a>
          </div>
        </div>
      `;

      L.circleMarker([m.latitude, m.longitude], {
        radius: m.category === 'incident' ? 9 : 7,
        color: '#0f172a',
        weight: 2,
        fillColor: meta.color,
        fillOpacity: 0.92,
      })
        .bindPopup(popupHtml)
        .addTo(group);
    }
  }, [markers, hazards, routeGeojson, alternativeGeojson, location, enabledCategories]);

  useEffect(() => {
    if (mapRef.current && centerOverride) {
      mapRef.current.setView(centerOverride, 11);
    }
  }, [centerOverride]);

  const handleCenterOnUser = async () => {
    const loc = location || (await requestGpsLocation());
    if (loc && mapRef.current) {
      mapRef.current.setView([loc.latitude, loc.longitude], 13);
    }
  };

  const toggleCat = (cat: string) => {
    setEnabledCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  return (
    <div className="space-y-3">
      {/* Category Filters & Center Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs text-slate-400 mr-1">
            <Layers className="h-3.5 w-3.5" />
            Legend:
          </span>
          {Object.entries(CATEGORY_COLORS).map(([key, meta]) => {
            const active = enabledCategories[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleCat(key)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                  active
                    ? 'border-slate-700 bg-slate-800 text-slate-100'
                    : 'border-slate-800 bg-slate-950 text-slate-500 opacity-60'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: meta.color }}
                />
                {meta.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={handleCenterOnUser}
          className="inline-flex items-center gap-1.5 rounded-lg border border-teal-500/40 bg-teal-500/10 px-3 py-1.5 text-xs font-medium text-teal-300 hover:bg-teal-500/20"
        >
          <LocateFixed className="h-3.5 w-3.5" />
          My Location
        </button>
      </div>

      <div
        ref={mapContainerRef}
        className={`w-full rounded-xl border border-slate-800 overflow-hidden ${heightClass}`}
      />
    </div>
  );
};
