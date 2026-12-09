import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileWarning, Download } from 'lucide-react';
import { apiRequest, getApiBaseUrl, getStoredToken } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, CardBody, CardHeader, Select, severityTone } from '../../components/ui/Primitives';

export const IncidentManagementPage: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [incidents, setIncidents] = useState<Array<Record<string, unknown>>>([]);
  const [filterStatus, setFilterStatus] = useState('all');

  const load = () => {
    apiRequest<{ incidents: Array<Record<string, unknown>> }>('/incidents')
      .then((res) => setIncidents(res.incidents || []))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const changeStatus = async (id: string, status: string) => {
    try {
      await apiRequest(`/incidents/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          verify: status === 'verified',
          note: `Status changed to ${status} via Incident Management.`,
        }),
      });
      showToast(`Incident updated to ${status}`, 'success');
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const downloadCsv = async () => {
    const token = getStoredToken();
    const base = getApiBaseUrl();
    const resp = await fetch(`${base}/incidents/export/csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'raksha-incidents-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const filtered = filterStatus === 'all' ? incidents : incidents.filter((i) => i.status === filterStatus);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FileWarning className="h-6 w-6 text-red-400" />
          <h1 className="text-2xl font-bold text-white">{t('nav.incidentManagement')}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="all">{t('common.all')}</option>
            <option value="reported">Reported</option>
            <option value="verified">Verified</option>
            <option value="assigned">Assigned</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
          </Select>
          <Button size="sm" variant="secondary" onClick={downloadCsv}>
            <Download className="h-4 w-4" /> {t('incidents.exportCsv')}
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader title={`Incidents (${filtered.length})`} />
        <CardBody className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Title &amp; Location</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Severity</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Update Lifecycle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filtered.map((inc) => (
                <tr key={String(inc.id)}>
                  <td className="py-3 pr-3 font-mono text-teal-400">{String(inc.incident_code)}</td>
                  <td className="py-3 pr-3">
                    <div className="font-semibold text-white">{String(inc.title)}</div>
                    <div className="text-slate-400">{String(inc.district)}, {String(inc.state)}</div>
                  </td>
                  <td className="py-3 pr-3">{String(inc.category)}</td>
                  <td className="py-3 pr-3">
                    <Badge tone={severityTone(String(inc.severity))}>{String(inc.severity)}</Badge>
                  </td>
                  <td className="py-3 pr-3">
                    <Badge tone="blue">{String(inc.status)}</Badge>
                  </td>
                  <td className="py-3">
                    <select
                      aria-label="Change incident status"
                      value={String(inc.status)}
                      onChange={(e) => changeStatus(String(inc.id), e.target.value)}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                    >
                      <option value="reported">reported</option>
                      <option value="verified">verified</option>
                      <option value="assigned">assigned</option>
                      <option value="in_progress">in_progress</option>
                      <option value="resolved">resolved</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  );
};
