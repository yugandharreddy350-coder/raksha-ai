import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Siren, MapPin } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useLocationContext } from '../../contexts/LocationContext';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, CardBody, CardHeader, severityTone } from '../../components/ui/Primitives';

export const ResponderDashboard: React.FC = () => {
  const { t } = useTranslation();
  const { location, requestGpsLocation } = useLocationContext();
  const { showToast } = useToast();
  const [assignments, setAssignments] = useState<Array<Record<string, unknown>>>([]);

  const load = () => {
    apiRequest<{ assignments: Array<Record<string, unknown>> }>('/admin/rescue-assignments')
      .then((res) => setAssignments(res.assignments || []))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const updateStatus = async (id: string, status: string) => {
    try {
      await apiRequest(`/admin/rescue-assignments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}),
        }),
      });
      showToast(`Rescue status updated to ${status}`, 'success');
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Siren className="h-6 w-6 text-red-400" />
          <h1 className="text-2xl font-bold text-white">{t('nav.responderPortal')}</h1>
        </div>
        <Button size="sm" variant="secondary" onClick={() => requestGpsLocation()}>
          <MapPin className="h-4 w-4" /> Refresh Responder GPS
        </Button>
      </div>

      <Card>
        <CardHeader title="Assigned Rescue Missions" />
        <CardBody className="space-y-3">
          {assignments.length === 0 ? (
            <p className="text-sm text-slate-400">{t('common.noData')}</p>
          ) : (
            assignments.map((a) => (
              <div key={String(a.id)} className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-teal-400">
                      {String(a.incident_code)} · {String(a.unit_name)}
                    </div>
                    <h3 className="text-base font-bold text-white">{String(a.incident_title)}</h3>
                    <div className="text-xs text-slate-400">
                      {String(a.incident_address || 'Coordinates attached')} · {String(a.notes || '')}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <Badge tone={severityTone(String(a.incident_severity))}>
                      {String(a.incident_severity)}
                    </Badge>
                    <Badge tone="blue">{String(a.status)}</Badge>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {a.status === 'pending_acceptance' && (
                    <Button size="sm" onClick={() => updateStatus(String(a.id), 'accepted')}>
                      Accept Assignment
                    </Button>
                  )}
                  {(a.status === 'accepted' || a.status === 'pending_acceptance') && (
                    <Button size="sm" variant="secondary" onClick={() => updateStatus(String(a.id), 'en_route')}>
                      En Route
                    </Button>
                  )}
                  {a.status === 'en_route' && (
                    <Button size="sm" variant="secondary" onClick={() => updateStatus(String(a.id), 'on_scene')}>
                      On Scene
                    </Button>
                  )}
                  {a.status !== 'completed' && (
                    <Button size="sm" variant="success" onClick={() => updateStatus(String(a.id), 'completed')}>
                      Mark Resolved
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
};
