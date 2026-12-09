import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell, CheckCheck } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Badge, Button, Card, CardBody, CardHeader } from '../../components/ui/Primitives';

export const NotificationsPage: React.FC = () => {
  const { t } = useTranslation();
  const { refreshUnread } = useAuth();
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);

  const load = () => {
    apiRequest<{ notifications: Array<Record<string, unknown>> }>('/notifications')
      .then((res) => setItems(res.notifications || []))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    await refreshUnread();
    load();
  };

  const markAll = async () => {
    await apiRequest('/notifications/read-all', { method: 'POST' });
    await refreshUnread();
    load();
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Bell className="h-6 w-6 text-teal-400" />
          <h1 className="text-2xl font-bold text-white">{t('nav.notifications')}</h1>
        </div>
        <Button size="sm" variant="secondary" onClick={markAll}>
          <CheckCheck className="h-4 w-4" /> Mark All Read
        </Button>
      </div>

      <Card>
        <CardHeader title="Real-Time Alert History" />
        <CardBody className="space-y-3">
          {items.length === 0 ? (
            <p className="text-sm text-slate-400">{t('common.noData')}</p>
          ) : (
            items.map((n) => (
              <div
                key={String(n.id)}
                className={`rounded-lg border p-3.5 flex items-start justify-between gap-3 ${
                  n.is_read ? 'border-slate-800 bg-slate-950/60' : 'border-teal-500/40 bg-slate-950'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white">{String(n.title)}</span>
                    <Badge tone={n.is_read ? 'slate' : 'teal'}>{String(n.category)}</Badge>
                    <Badge tone="blue">Ext: {String(n.external_delivery_status)}</Badge>
                  </div>
                  <p className="text-xs text-slate-300">{String(n.message)}</p>
                  <span className="text-[11px] text-slate-500 block">
                    {new Date(String(n.created_at)).toLocaleString()}
                  </span>
                </div>
                {!n.is_read && (
                  <Button size="sm" variant="ghost" onClick={() => markRead(String(n.id))}>
                    Mark Read
                  </Button>
                )}
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
};
