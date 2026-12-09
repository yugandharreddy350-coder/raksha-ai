import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { Badge, Card, CardBody, CardHeader } from '../../components/ui/Primitives';

export const AuditLogsPage: React.FC = () => {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    apiRequest<{ logs: Array<Record<string, unknown>> }>('/admin/audit-logs')
      .then((res) => setLogs(res.logs || []))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <FileText className="h-6 w-6 text-teal-400" />
        <h1 className="text-2xl font-bold text-white">{t('nav.auditLogs')}</h1>
      </div>

      <Card>
        <CardHeader title="System Security & Operational Audit Trail" />
        <CardBody className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Entity</th>
                <th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {logs.map((l) => (
                <tr key={String(l.id)}>
                  <td className="py-2.5 pr-3 text-slate-400 whitespace-nowrap">
                    {new Date(String(l.created_at)).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-3 text-white">
                    {String(l.actor_name || 'System')} <Badge tone="slate">{String(l.actor_role || 'system')}</Badge>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-teal-300">{String(l.action)}</td>
                  <td className="py-2.5 pr-3 text-slate-300">{String(l.entity_type)}</td>
                  <td className="py-2.5 text-slate-400 max-w-xs truncate">{String(l.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  );
};
