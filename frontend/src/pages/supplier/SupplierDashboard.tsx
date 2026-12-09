import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Warehouse, PackagePlus, AlertTriangle } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, CardBody, CardHeader, Input, Select } from '../../components/ui/Primitives';

export const SupplierDashboard: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [inventory, setInventory] = useState<Array<Record<string, unknown>>>([]);
  const [shortages, setShortages] = useState<Array<Record<string, unknown>>>([]);
  const [warehouses, setWarehouses] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [editQty, setEditQty] = useState<Record<string, number>>({});

  // Add inventory form
  const [whId, setWhId] = useState('');
  const [itemCat, setItemCat] = useState('water');
  const [itemName, setItemName] = useState('');
  const [unit, setUnit] = useState('units');
  const [qty, setQty] = useState(100);

  const loadAll = () => {
    Promise.all([
      apiRequest<{ inventory: Array<Record<string, unknown>>; shortages: Array<Record<string, unknown>> }>('/inventory'),
      apiRequest<{ warehouses: Array<Record<string, unknown>> }>('/warehouses'),
      apiRequest<{ supplyOrders: Array<Record<string, unknown>> }>('/supply-orders'),
    ])
      .then(([inv, wh, ord]) => {
        setInventory(inv.inventory || []);
        setShortages(inv.shortages || []);
        setWarehouses(wh.warehouses || []);
        if (wh.warehouses?.length && !whId) setWhId(String(wh.warehouses[0].id));
        setOrders(ord.supplyOrders || []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  const updateStock = async (id: string) => {
    const val = editQty[id];
    if (val === undefined || val < 0) return;
    try {
      await apiRequest(`/inventory/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantityAvailable: Number(val) }),
      });
      showToast('Inventory updated.', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const addInventoryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whId) {
      showToast('Select a warehouse first.', 'error');
      return;
    }
    try {
      await apiRequest('/inventory', {
        method: 'POST',
        body: JSON.stringify({
          warehouseId: whId,
          itemCategory: itemCat,
          itemName,
          unit,
          quantityAvailable: Number(qty),
        }),
      });
      showToast('Stock item added.', 'success');
      setItemName('');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add item', 'error');
    }
  };

  const updateOrderStatus = async (orderId: string, status: string) => {
    try {
      await apiRequest(`/supply-orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(`Order marked ${status}.`, 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Order update failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <Warehouse className="h-6 w-6 text-teal-400" />
        <h1 className="text-2xl font-bold text-white">{t('nav.supplierPortal')}</h1>
      </div>

      {shortages.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            {t('supplies.shortages')} ({shortages.length})
          </div>
          <div className="text-xs text-amber-100">
            {shortages.map((s) => `${String(s.item_name)} (${String(s.quantity_available)} ${String(s.unit)})`).join(' · ')}
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={t('supplies.inventory')} subtitle={`${warehouses.length} active warehouse(s)`} />
          <CardBody className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Item</th>
                  <th className="py-2 pr-3">Warehouse</th>
                  <th className="py-2 pr-3">Available</th>
                  <th className="py-2 pr-3">Reserved</th>
                  <th className="py-2">Update Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {inventory.map((item) => {
                  const id = String(item.id);
                  return (
                    <tr key={id}>
                      <td className="py-2.5 pr-3 font-medium text-white">
                        {String(item.item_name)}
                        <div className="text-[10px] text-slate-400">{String(item.item_category)}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">{String(item.warehouse_name)}</td>
                      <td className="py-2.5 pr-3 font-semibold text-teal-300">
                        {String(item.quantity_available)} {String(item.unit)}
                      </td>
                      <td className="py-2.5 pr-3 text-amber-300">{String(item.quantity_reserved)}</td>
                      <td className="py-2.5 flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          placeholder={String(item.quantity_available)}
                          value={editQty[id] ?? ''}
                          onChange={(e) => setEditQty({ ...editQty, [id]: Number(e.target.value) })}
                          className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                        />
                        <Button size="sm" variant="secondary" onClick={() => updateStock(id)}>
                          Save
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={<span className="inline-flex items-center gap-2"><PackagePlus className="h-4 w-4 text-teal-400" />Add Inventory Stock</span>} />
          <CardBody>
            <form onSubmit={addInventoryItem} className="space-y-3">
              <Select label="Warehouse" value={whId} onChange={(e) => setWhId(e.target.value)}>
                {warehouses.map((w) => (
                  <option key={String(w.id)} value={String(w.id)}>
                    {String(w.name)}
                  </option>
                ))}
              </Select>
              <Select label="Category" value={itemCat} onChange={(e) => setItemCat(e.target.value)}>
                <option value="water">Water</option>
                <option value="food">Food</option>
                <option value="medicine">Medicine</option>
                <option value="shelter">Blankets &amp; Shelter</option>
                <option value="sanitation">Sanitation</option>
                <option value="rescue">Rescue Equipment</option>
              </Select>
              <Input label="Item Name" required value={itemName} onChange={(e) => setItemName(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <Input type="number" min={0} label="Quantity" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
                <Input label="Unit" required value={unit} onChange={(e) => setUnit(e.target.value)} />
              </div>
              <Button type="submit" className="w-full">Add Stock Item</Button>
            </form>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Allocated Supply Orders" subtitle="Accept and dispatch orders approved by authorities" />
        <CardBody className="space-y-3">
          {orders.length === 0 ? (
            <p className="text-xs text-slate-400">{t('common.noData')}</p>
          ) : (
            orders.map((o) => (
              <div key={String(o.id)} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs">
                <div>
                  <span className="font-mono font-bold text-teal-400">{String(o.order_code)}</span>
                  <div className="text-sm font-semibold text-white">
                    {String(o.item_name)} — {String(o.quantity_allocated)} {String(o.unit)}
                  </div>
                  <div className="text-slate-400">Deliver to: {String(o.delivery_address)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="blue">{String(o.status)}</Badge>
                  {o.status === 'approved' && (
                    <Button size="sm" onClick={() => updateOrderStatus(String(o.id), 'accepted_by_supplier')}>
                      Accept Order
                    </Button>
                  )}
                  {o.status === 'accepted_by_supplier' && (
                    <Button size="sm" variant="success" onClick={() => updateOrderStatus(String(o.id), 'dispatched')}>
                      Mark Dispatched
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
