import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Truck, Navigation, AlertTriangle } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useLocationContext } from '../../contexts/LocationContext';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, CardBody, CardHeader } from '../../components/ui/Primitives';

export const DriverDashboard: React.FC = () => {
  const { t } = useTranslation();
  const { location, requestGpsLocation } = useLocationContext();
  const { showToast } = useToast();

  const [deliveries, setDeliveries] = useState<Array<Record<string, unknown>>>([]);
  const [vehicles, setVehicles] = useState<Array<Record<string, unknown>>>([]);

  const load = () => {
    Promise.all([
      apiRequest<{ deliveries: Array<Record<string, unknown>> }>('/deliveries'),
      apiRequest<{ vehicles: Array<Record<string, unknown>> }>('/vehicles'),
    ])
      .then(([d, v]) => {
        setDeliveries(d.deliveries || []);
        setVehicles(v.vehicles || []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const updateDeliveryStatus = async (id: string, status: string) => {
    try {
      await apiRequest(`/deliveries/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(`Delivery status updated to ${status}`, 'success');
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const pushVehicleGps = async (vehicleId: string) => {
    const loc = location || (await requestGpsLocation());
    if (!loc) {
      showToast('Enable GPS location permission first to share real vehicle coordinates.', 'error');
      return;
    }
    try {
      await apiRequest('/vehicles/location', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId,
          latitude: loc.latitude,
          longitude: loc.longitude,
          source: loc.source,
        }),
      });
      showToast('Vehicle GPS coordinates updated.', 'success');
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'GPS update failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <Truck className="h-6 w-6 text-amber-400" />
        <h1 className="text-2xl font-bold text-white">{t('nav.driverPortal')}</h1>
      </div>

      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        {t('vehicles.demoWarning')}
      </div>

      <Card>
        <CardHeader title="Assigned Relief Deliveries" />
        <CardBody className="space-y-3">
          {deliveries.length === 0 ? (
            <p className="text-sm text-slate-400">{t('common.noData')}</p>
          ) : (
            deliveries.map((d) => (
              <div key={String(d.id)} className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-teal-400">
                      {String(d.order_code)} · Vehicle {String(d.registration_number)}
                    </div>
                    <div className="text-base font-bold text-white">
                      {String(d.item_name)} ({String(d.quantity_allocated)} {String(d.unit)})
                    </div>
                    <div className="text-xs text-slate-400">Destination: {String(d.delivery_address)}</div>
                  </div>
                  <Badge tone={d.status === 'completed' ? 'green' : 'amber'}>{String(d.status)}</Badge>
                </div>

                <div className="flex flex-wrap gap-2">
                  {d.status === 'assigned' && (
                    <Button size="sm" onClick={() => updateDeliveryStatus(String(d.id), 'on_the_way')}>
                      Start Dispatch (On the Way)
                    </Button>
                  )}
                  {d.status === 'on_the_way' && (
                    <Button size="sm" variant="secondary" onClick={() => updateDeliveryStatus(String(d.id), 'arrived')}>
                      Mark Arrived
                    </Button>
                  )}
                  {(d.status === 'on_the_way' || d.status === 'arrived') && (
                    <Button size="sm" variant="success" onClick={() => updateDeliveryStatus(String(d.id), 'completed')}>
                      Complete Delivery
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => pushVehicleGps(String(d.vehicle_id))}>
                    <Navigation className="h-3.5 w-3.5" /> {t('vehicles.shareGps')}
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Fleet Vehicles" />
        <CardBody className="grid gap-3 md:grid-cols-3">
          {vehicles.map((v) => (
            <div key={String(v.id)} className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs space-y-1.5">
              <div className="flex justify-between font-bold text-white">
                <span>{String(v.registration_number)}</span>
                <Badge tone="blue">{String(v.status)}</Badge>
              </div>
              <div className="text-slate-400">Type: {String(v.vehicle_type)}</div>
              <div className="text-slate-400">
                Source: {String(v.latest_location_source || 'none')}
              </div>
              <Button size="sm" variant="secondary" className="w-full" onClick={() => pushVehicleGps(String(v.id))}>
                <Navigation className="h-3.5 w-3.5" /> Update Vehicle GPS
              </Button>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
};
