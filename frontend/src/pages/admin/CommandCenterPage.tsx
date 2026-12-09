import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Command, CheckCircle2, UserCheck, PackageCheck, Sparkles } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { connectSocket } from '../../lib/socket';
import { useToast } from '../../contexts/ToastContext';
import { EmergencyMap, MapHazardArea, MapMarkerItem } from '../../components/map/EmergencyMap';
import { Badge, Button, Card, CardBody, CardHeader, Select, severityTone } from '../../components/ui/Primitives';

export const CommandCenterPage: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const [incidents, setIncidents] = useState<Array<Record<string, unknown>>>([]);
  const [responders, setResponders] = useState<Array<Record<string, unknown>>>([]);
  const [supplyRequests, setSupplyRequests] = useState<Array<Record<string, unknown>>>([]);
  const [inventory, setInventory] = useState<Array<Record<string, unknown>>>([]);
  const [hazards, setHazards] = useState<MapHazardArea[]>([]);
  const [selectedResponder, setSelectedResponder] = useState<Record<string, string>>({});
  const [selectedInv, setSelectedInv] = useState<Record<string, string>>({});
  const [geminiStatus, setGeminiStatus] = useState<{ status: string; connected: boolean; model: string } | null>(null);

  const loadAll = () => {
    Promise.all([
      apiRequest<{ metrics: Record<string, number> }>('/admin/dashboard'),
      apiRequest<{ incidents: Array<Record<string, unknown>> }>('/incidents'),
      apiRequest<{ responders: Array<Record<string, unknown>> }>('/admin/responders'),
      apiRequest<{ supplyRequests: Array<Record<string, unknown>> }>('/supply-requests'),
      apiRequest<{ inventory: Array<Record<string, unknown>> }>('/inventory'),
      apiRequest<{ affectedAreas: MapHazardArea[] }>('/services/affected-areas'),
      apiRequest<{ status: string; connected: boolean; model: string }>('/admin/gemini-status'),
    ])
      .then(([dash, inc, resp, sr, inv, area, gem]) => {
        setMetrics(dash.metrics || {});
        setIncidents(inc.incidents || []);
        setResponders(resp.responders || []);
        setSupplyRequests(sr.supplyRequests || []);
        setInventory(inv.inventory || []);
        setHazards(area.affectedAreas || []);
        setGeminiStatus(gem);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
    const sock = connectSocket();
    const onRefresh = () => loadAll();
    sock.on('incident:created', onRefresh);
    sock.on('incident:updated', onRefresh);
    sock.on('supply:request_created', onRefresh);
    return () => {
      sock.off('incident:created', onRefresh);
      sock.off('incident:updated', onRefresh);
      sock.off('supply:request_created', onRefresh);
    };
  }, []);

  const verifyIncident = async (id: string) => {
    try {
      await apiRequest(`/incidents/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'verified', verify: true, note: 'Verified by Command Center.' }),
      });
      showToast('Incident verified.', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Verification failed', 'error');
    }
  };

  const assignResponder = async (incidentId: string) => {
    const responderId = selectedResponder[incidentId] || String(responders[0]?.id || '');
    if (!responderId) return;
    try {
      await apiRequest('/admin/rescue-assignments', {
        method: 'POST',
        body: JSON.stringify({ incidentId, responderId }),
      });
      showToast('Responder dispatched!', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Assignment failed', 'error');
    }
  };

  const allocateSupply = async (supplyRequestId: string, qty: number) => {
    const inventoryId = selectedInv[supplyRequestId] || String(inventory[0]?.id || '');
    if (!inventoryId) return;
    try {
      await apiRequest('/supply-orders', {
        method: 'POST',
        body: JSON.stringify({ supplyRequestId, inventoryId, quantityAllocated: qty }),
      });
      showToast('Supply order approved & stock reserved atomically.', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Allocation failed', 'error');
    }
  };

  const kpiCards = [
    { label: t('admin.totalActive'), value: metrics.totalActiveIncidents ?? 0, tone: 'text-white' },
    { label: t('admin.critical'), value: metrics.criticalIncidents ?? 0, tone: 'text-red-400' },
    { label: t('admin.verified'), value: metrics.verifiedEmergencies ?? 0, tone: 'text-emerald-400' },
    { label: t('admin.ambulances'), value: metrics.availableAmbulances ?? 0, tone: 'text-sky-400' },
    { label: t('admin.reliefVehicles'), value: metrics.activeReliefVehicles ?? 0, tone: 'text-amber-400' },
    { label: t('admin.suppliesTotal'), value: metrics.availableSupplies ?? 0, tone: 'text-teal-400' },
    { label: t('admin.pendingRequests'), value: metrics.pendingSupplyRequests ?? 0, tone: 'text-amber-300' },
    { label: t('admin.activeDeliveries'), value: metrics.activeDeliveries ?? 0, tone: 'text-sky-300' },
    { label: t('admin.affectedDistricts'), value: metrics.affectedDistricts ?? 0, tone: 'text-red-300' },
  ];

  const markers: MapMarkerItem[] = incidents
    .filter((i) => typeof i.latitude === 'number' && typeof i.longitude === 'number')
    .map((i) => ({
      id: String(i.id),
      category: 'incident' as const,
      title: `${String(i.incident_code)}: ${String(i.title)}`,
      subtitle: `${String(i.severity)} · ${String(i.status)}`,
      latitude: Number(i.latitude),
      longitude: Number(i.longitude),
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Command className="h-6 w-6 text-red-400" />
          <div>
            <h1 className="text-2xl font-bold text-white">{t('admin.title')}</h1>
            <p className="text-xs text-slate-400">Real-time multi-agency disaster coordination &amp; human approval console</p>
          </div>
        </div>
        <Link
          to="/admin/agents"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs hover:border-teal-500"
        >
          <Sparkles className="h-3.5 w-3.5 text-teal-400" />
          <span className="text-slate-300">Gemini AI:</span>
          <Badge tone={geminiStatus?.connected ? 'green' : geminiStatus?.status === 'not_configured' ? 'amber' : 'red'}>
            {geminiStatus ? `${geminiStatus.status} (${geminiStatus.model})` : 'Checking...'}
          </Badge>
        </Link>
      </div>

      {/* 9 Command Center KPI Widgets */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpiCards.map((k) => (
          <Card key={k.label}>
            <CardBody className="p-4">
              <div className="text-[11px] text-slate-400">{k.label}</div>
              <div className={`mt-1 text-2xl font-extrabold ${k.tone}`}>{k.value}</div>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="Live Operations Map" />
        <CardBody>
          <EmergencyMap markers={markers} hazards={hazards} heightClass="h-[340px]" />
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Incident Verification & Responder Assignment */}
        <Card>
          <CardHeader title="Incident Triage & Responder Dispatch" />
          <CardBody className="space-y-3 max-h-[460px] overflow-y-auto">
            {incidents.map((inc) => {
              const id = String(inc.id);
              return (
                <div key={id} className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-teal-400">{String(inc.incident_code)}</span>
                      <div className="text-sm font-bold text-white">{String(inc.title)}</div>
                      <div className="text-slate-400">
                        {String(inc.district)}, {String(inc.state)} · People: {String(inc.affected_people)}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge tone={severityTone(String(inc.severity))}>{String(inc.severity)}</Badge>
                      <Badge tone="blue">{String(inc.status)}</Badge>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!inc.is_verified && (
                      <Button size="sm" variant="success" onClick={() => verifyIncident(id)}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> {t('admin.verifyIncident')}
                      </Button>
                    )}
                    {inc.status !== 'resolved' && responders.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-1">
                        <Select
                          value={selectedResponder[id] || String(responders[0]?.id || '')}
                          onChange={(e) => setSelectedResponder({ ...selectedResponder, [id]: e.target.value })}
                        >
                          {responders.map((r) => (
                            <option key={String(r.id)} value={String(r.id)}>
                              {String(r.unit_name)} ({String(r.availability_status)})
                            </option>
                          ))}
                        </Select>
                        <Button size="sm" onClick={() => assignResponder(id)}>
                          <UserCheck className="h-3.5 w-3.5" /> Assign
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </CardBody>
        </Card>

        {/* Supply Request Approval & Atomic Inventory Allocation */}
        <Card>
          <CardHeader title="Supply Allocation (Atomic Stock Check)" />
          <CardBody className="space-y-3 max-h-[460px] overflow-y-auto">
            {supplyRequests.map((sr) => {
              const id = String(sr.id);
              const qty = Number(sr.quantity_requested);
              return (
                <div key={id} className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-sm font-bold text-white">
                        {String(sr.item_name)} ({qty} {String(sr.unit)})
                      </div>
                      <div className="text-slate-400">{String(sr.delivery_address)}</div>
                    </div>
                    <Badge tone={sr.status === 'pending' ? 'amber' : 'green'}>{String(sr.status)}</Badge>
                  </div>

                  {sr.status === 'pending' && inventory.length > 0 && (
                    <div className="flex items-center gap-2">
                      <Select
                        value={selectedInv[id] || String(inventory[0]?.id || '')}
                        onChange={(e) => setSelectedInv({ ...selectedInv, [id]: e.target.value })}
                      >
                        {inventory.map((inv) => (
                          <option key={String(inv.id)} value={String(inv.id)}>
                            {String(inv.item_name)} — {String(inv.quantity_available)} {String(inv.unit)} ({String(inv.warehouse_name)})
                          </option>
                        ))}
                      </Select>
                      <Button size="sm" variant="primary" onClick={() => allocateSupply(id, qty)}>
                        <PackageCheck className="h-3.5 w-3.5" /> Allocate
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
