import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardList, Share2 } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, CardBody, CardHeader, severityTone } from '../../components/ui/Primitives';

export const MyIncidentsPage: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [incidents, setIncidents] = useState<Array<Record<string, unknown>>>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [updates, setUpdates] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    apiRequest<{ incidents: Array<Record<string, unknown>> }>('/incidents')
      .then((res) => setIncidents(res.incidents || []))
      .catch(() => {});
  }, []);

  const loadTimeline = async (id: string) => {
    setSelectedId(id);
    try {
      const res = await apiRequest<{ updates: Array<Record<string, unknown>> }>(`/incidents/${id}`);
      setUpdates(res.updates || []);
    } catch {
      setUpdates([]);
    }
  };

  const shareIncidentCode = (code: string) => {
    const text = `RAKSHA AI Emergency Incident ID: ${code}. Track status or call 112 in emergency.`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      showToast('Incident ID copied to share with family/contacts.', 'success');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <ClipboardList className="h-6 w-6 text-teal-400" />
        <h1 className="text-2xl font-bold text-white">{t('nav.myIncidents')}</h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-3">
          {incidents.length === 0 ? (
            <Card>
              <CardBody className="text-sm text-slate-400">{t('common.noData')}</CardBody>
            </Card>
          ) : (
            incidents.map((inc) => (
              <Card
                key={String(inc.id)}
                className={`cursor-pointer transition ${selectedId === inc.id ? 'border-teal-500' : ''}`}
              >
                <CardBody className="space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div onClick={() => loadTimeline(String(inc.id))} className="flex-1">
                      <span className="text-xs font-mono text-teal-400">{String(inc.incident_code)}</span>
                      <h3 className="text-base font-bold text-white">{String(inc.title)}</h3>
                      <p className="text-xs text-slate-300 mt-1">{String(inc.description)}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge tone={severityTone(String(inc.severity))}>{String(inc.severity)}</Badge>
                      <Badge tone="blue">{String(inc.status)}</Badge>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs text-slate-400">
                    <span>
                      {String(inc.district)}, {String(inc.state)} · Affected: {String(inc.affected_people)}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => shareIncidentCode(String(inc.incident_code))}
                      >
                        <Share2 className="h-3.5 w-3.5" /> Share ID
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => loadTimeline(String(inc.id))}>
                        Timeline
                      </Button>
                    </div>
                  </div>
                </CardBody>
              </Card>
            ))
          )}
        </div>

        <Card className="lg:col-span-5 h-fit">
          <CardHeader title="Incident Lifecycle Timeline" subtitle="Reported → Verified → Assigned → In Progress → Resolved" />
          <CardBody className="space-y-3">
            {!selectedId ? (
              <p className="text-xs text-slate-400">Select an incident to inspect status history.</p>
            ) : updates.length === 0 ? (
              <p className="text-xs text-slate-400">No updates recorded yet.</p>
            ) : (
              updates.map((u) => (
                <div key={String(u.id)} className="border-l-2 border-teal-500 pl-3 py-1 space-y-0.5 text-xs">
                  <div className="font-semibold text-white">
                    {u.previous_status ? `${u.previous_status} → ` : ''}
                    {String(u.new_status)}
                  </div>
                  <div className="text-slate-300">{String(u.note)}</div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(String(u.created_at)).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
