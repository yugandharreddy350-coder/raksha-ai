import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Cpu, Check, X, RefreshCw, Sparkles } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, CardBody, CardHeader } from '../../components/ui/Primitives';

interface GeminiStatus {
  configured: boolean;
  connected: boolean;
  status: 'connected' | 'not_configured' | 'quota_exceeded' | 'invalid_key' | 'error';
  model: string;
  latencyMs: number | null;
  checkedAt: string;
  message: string;
}

export const AgentMonitorPage: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [runs, setRuns] = useState<Array<Record<string, unknown>>>([]);
  const [selectedLogs, setSelectedLogs] = useState<Array<Record<string, unknown>>>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [geminiStatus, setGeminiStatus] = useState<GeminiStatus | null>(null);
  const [verifying, setVerifying] = useState(false);

  const loadRuns = () => {
    apiRequest<{ runs: Array<Record<string, unknown>> }>('/ai/agent-runs')
      .then((res) => setRuns(res.runs || []))
      .catch(() => {});
  };

  const loadGeminiStatus = () => {
    apiRequest<GeminiStatus>('/admin/gemini-status')
      .then(setGeminiStatus)
      .catch(() => {});
  };

  useEffect(() => {
    loadRuns();
    loadGeminiStatus();
  }, []);

  const verifyGemini = async () => {
    setVerifying(true);
    try {
      const res = await apiRequest<GeminiStatus>('/admin/verify-gemini', { method: 'POST' });
      setGeminiStatus(res);
      showToast(res.message, res.connected ? 'success' : 'error');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Verification failed', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const inspectRun = async (id: string) => {
    setSelectedRunId(id);
    const res = await apiRequest<{ logs: Array<Record<string, unknown>> }>(`/ai/agent-runs/${id}`);
    setSelectedLogs(res.logs || []);
  };

  const handleDecision = async (id: string, decision: 'approved' | 'rejected') => {
    try {
      await apiRequest(`/ai/agent-runs/${id}/approval`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      showToast(`AI recommendation ${decision}.`, 'success');
      loadRuns();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Cpu className="h-6 w-6 text-teal-400" />
          <div>
            <h1 className="text-2xl font-bold text-white">{t('nav.agentMonitor')}</h1>
            <p className="text-xs text-slate-400">
              Official @google/genai SDK Connection Status, Auditable Multi-Agent Runs &amp; Human Approval Gates
            </p>
          </div>
        </div>
      </div>

      {/* Gemini Connection Status Panel */}
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-teal-400" />
              Gemini API Connection Status (Backend Only)
            </span>
          }
          action={
            <div className="flex items-center gap-2">
              {geminiStatus && (
                <Badge
                  tone={
                    geminiStatus.connected
                      ? 'green'
                      : geminiStatus.status === 'not_configured'
                        ? 'amber'
                        : 'red'
                  }
                >
                  {geminiStatus.status.toUpperCase()}
                </Badge>
              )}
              <Button size="sm" variant="secondary" loading={verifying} onClick={verifyGemini}>
                <RefreshCw className="h-3.5 w-3.5" />
                Verify Gemini Connection
              </Button>
            </div>
          }
        />
        <CardBody className="flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <div className="text-slate-200">{geminiStatus?.message || 'Checking backend status...'}</div>
            <div className="text-slate-400">
              Model: <span className="font-mono text-teal-300">{geminiStatus?.model || 'gemini-2.5-flash'}</span>
              {geminiStatus?.latencyMs !== null && geminiStatus?.latencyMs !== undefined && (
                <span> · Latency: {geminiStatus.latencyMs}ms</span>
              )}
              {geminiStatus?.checkedAt && (
                <span> · Checked: {new Date(geminiStatus.checkedAt).toLocaleTimeString()}</span>
              )}
            </div>
          </div>
          <div className="text-[11px] text-slate-400">
            Key storage: <span className="font-mono text-slate-200">process.env.GEMINI_API_KEY</span> (Never exposed to frontend)
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader title="Recent Orchestrator & Gemini Tool Runs" />
          <CardBody className="space-y-3 max-h-[540px] overflow-y-auto">
            {runs.length === 0 ? (
              <p className="text-xs text-slate-400">{t('common.noData')}</p>
            ) : (
              runs.map((r) => {
                const id = String(r.id);
                const agents = JSON.parse(String(r.agents_invoked || '[]')) as string[];
                return (
                  <div
                    key={id}
                    onClick={() => inspectRun(id)}
                    className={`rounded-lg border p-3 text-xs space-y-2 cursor-pointer ${
                      selectedRunId === id ? 'border-teal-500 bg-slate-900' : 'border-slate-800 bg-slate-950'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white uppercase">{String(r.trigger_type)}</span>
                      <Badge
                        tone={
                          r.approval_status === 'pending_approval'
                            ? 'amber'
                            : r.approval_status === 'approved'
                              ? 'green'
                              : 'blue'
                        }
                      >
                        {String(r.approval_status)}
                      </Badge>
                    </div>
                    <div className="text-slate-400">
                      Model: {String(r.model_used)} · {agents.length} step(s)
                    </div>
                    {r.approval_status === 'pending_approval' && (
                      <div className="flex gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                        <Button size="sm" variant="success" onClick={() => handleDecision(id, 'approved')}>
                          <Check className="h-3.5 w-3.5" /> {t('ai.approve')}
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => handleDecision(id, 'rejected')}>
                          <X className="h-3.5 w-3.5" /> {t('ai.reject')}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </CardBody>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader title="Specialist Agent / Tool Execution Log" />
          <CardBody className="space-y-2.5 max-h-[540px] overflow-y-auto">
            {!selectedRunId ? (
              <p className="text-xs text-slate-400">Click a run to inspect individual agent and tool outputs.</p>
            ) : selectedLogs.length === 0 ? (
              <p className="text-xs text-slate-400">No step logs recorded for this run.</p>
            ) : (
              selectedLogs.map((log) => (
                <div key={String(log.id)} className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-teal-300">
                      #{String(log.step_order)} {String(log.agent_name)}
                    </span>
                    <span className="text-[11px] text-slate-400">{String(log.duration_ms)} ms</span>
                  </div>
                  <pre className="overflow-x-auto text-[11px] text-slate-300 bg-slate-900 p-2 rounded">
                    {JSON.stringify(JSON.parse(String(log.output_summary || '{}')), null, 2)}
                  </pre>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
