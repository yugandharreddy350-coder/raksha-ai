import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Package } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { useToast } from '../../contexts/ToastContext';
import { apiRequest } from '../../lib/api';
import { Badge, Button, Card, CardBody, CardHeader, Input, Select, Textarea } from '../../components/ui/Primitives';

const SUPPLY_ITEMS = [
  { category: 'water', name: 'Drinking Water (20L Cans)', unit: 'cans' },
  { category: 'food', name: 'Ready-to-Eat Food Packets', unit: 'packets' },
  { category: 'food', name: 'Fortified Rice Bags (25kg)', unit: 'bags' },
  { category: 'medicine', name: 'Emergency First-Aid Kits', unit: 'kits' },
  { category: 'medicine', name: 'ORS & Water Purification Tablets', unit: 'boxes' },
  { category: 'shelter', name: 'Thermal Relief Blankets', unit: 'units' },
  { category: 'sanitation', name: 'Hygiene & Sanitation Kits', unit: 'kits' },
  { category: 'baby', name: 'Baby Care & Nutrition Supplies', unit: 'kits' },
  { category: 'clothes', name: 'Emergency Clothing Packs', unit: 'packs' },
  { category: 'rescue', name: 'Inflatable Rescue Jackets & Ropes', unit: 'kits' },
];

export const SupplyRequestPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { location } = useLocationContext();
  const { showToast } = useToast();

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [quantity, setQuantity] = useState(20);
  const [priority, setPriority] = useState('high');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [requests, setRequests] = useState<Array<Record<string, unknown>>>([]);

  const loadRequests = () => {
    apiRequest<{ supplyRequests: Array<Record<string, unknown>> }>('/supply-requests')
      .then((res) => setRequests(res.supplyRequests || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const item = SUPPLY_ITEMS[selectedIdx];
    setSubmitting(true);
    try {
      await apiRequest('/supply-requests', {
        method: 'POST',
        body: JSON.stringify({
          itemCategory: item.category,
          itemName: item.name,
          quantityRequested: Number(quantity),
          unit: item.unit,
          priority,
          deliveryAddress: deliveryAddress.trim(),
          latitude: location?.latitude ?? null,
          longitude: location?.longitude ?? null,
          state: user?.state,
          district: user?.district,
          notes: notes.trim() || undefined,
        }),
      });
      showToast('Supply request submitted to relief coordinators.', 'success');
      setDeliveryAddress('');
      setNotes('');
      loadRequests();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Request failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-2.5">
        <Package className="h-6 w-6 text-teal-400" />
        <h1 className="text-2xl font-bold text-white">{t('supplies.title')}</h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('supplies.requestSupplies')} />
          <CardBody>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Select
                label={t('supplies.itemName')}
                value={selectedIdx}
                onChange={(e) => setSelectedIdx(Number(e.target.value))}
              >
                {SUPPLY_ITEMS.map((item, idx) => (
                  <option key={item.name} value={idx}>
                    {item.name} ({item.unit})
                  </option>
                ))}
              </Select>

              <div className="grid grid-cols-2 gap-3">
                <Input
                  type="number"
                  min={1}
                  label={`${t('supplies.quantity')} (${SUPPLY_ITEMS[selectedIdx].unit})`}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                />
                <Select label={t('incidents.severity')} value={priority} onChange={(e) => setPriority(e.target.value)}>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </Select>
              </div>

              <Input
                required
                label={t('supplies.deliveryAddress')}
                placeholder="Relief camp, ward name, or street address"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
              />

              <Textarea
                label="Additional Notes"
                rows={3}
                placeholder="Number of families, road access constraints..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />

              <Button type="submit" className="w-full" loading={submitting}>
                {t('supplies.submitRequest')}
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Submitted Supply Requests" />
          <CardBody className="space-y-3 max-h-[500px] overflow-y-auto">
            {requests.length === 0 ? (
              <p className="text-xs text-slate-400">{t('common.noData')}</p>
            ) : (
              requests.map((r) => (
                <div key={String(r.id)} className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">{String(r.item_name)}</span>
                    <Badge tone={r.status === 'delivered' ? 'green' : r.status === 'allocated' ? 'teal' : 'amber'}>
                      {String(r.status)}
                    </Badge>
                  </div>
                  <div className="text-xs text-slate-300">
                    Qty: {String(r.quantity_requested)} {String(r.unit)} · Priority: {String(r.priority)}
                  </div>
                  <div className="text-xs text-slate-400">{String(r.delivery_address)}</div>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
