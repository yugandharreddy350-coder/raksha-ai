import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bot,
  Send,
  Mic,
  Volume2,
  X,
  Maximize2,
  Minimize2,
  Wrench,
  MapPin,
  CheckCircle2,
  Plus,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { useToast } from '../../contexts/ToastContext';
import { apiRequest } from '../../lib/api';
import { Badge, Button } from '../ui/Primitives';

interface ToolTraceItem {
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
  durationMs: number;
  success: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: {
    modelUsed?: string;
    engineStatus?: string;
    toolsExecuted?: ToolTraceItem[];
    needsLocationPermission?: boolean;
    createdIncidentCode?: string | null;
    swarmRunId?: string | null;
  };
}

export const RakshaAssistantWidget: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { t, i18n } = useTranslation();
  const { user, accessibility } = useAuth();
  const { location, requestGpsLocation } = useLocationContext();
  const { showToast } = useToast();

  const [isOpen, setIsOpen] = useState(embedded);
  const [isFullScreen, setIsFullScreen] = useState(embedded);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [autoReport, setAutoReport] = useState(false);
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [lastUserQuery, setLastUserQuery] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Namaste! I am RAKSHA AI Assistant (Gemini Autonomous Tool-Calling Agent). Ask anything in English, Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi, Odia, Urdu, Assamese, or mixed language (e.g., "nearest hospital?", "maa area lo varadalu vachayi").',
    },
  ]);

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = i18n.language || 'en';
    window.speechSynthesis.speak(utter);
  };

  const handleVoiceInput = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      showToast('Voice recognition is not supported in this browser.', 'info');
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      start: () => void;
    };
    recognition.lang = i18n.language || 'en-IN';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) setInput(transcript);
    };
    recognition.onerror = () => showToast('Could not capture voice input.', 'error');
    recognition.start();
  };

  const handleNewChat = () => {
    setConversationId(null);
    setLastUserQuery(null);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: 'Started a new conversation. How can I help you right now?',
      },
    ]);
  };

  const handleSend = async (customText?: string, overrideCoords?: { lat: number; lng: number }) => {
    const text = (customText ?? input).trim();
    if (!text || sending) return;

    setLastUserQuery(text);
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text };
    setMessages((prev) => [...prev, userMsg]);
    if (!customText) setInput('');
    setSending(true);

    try {
      const res = await apiRequest<{
        conversationId: string;
        reply: string;
        modelUsed: string;
        engineStatus: string;
        toolsExecuted: ToolTraceItem[];
        needsLocationPermission: boolean;
        createdIncidentCode: string | null;
        swarmRunId: string | null;
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId,
          message: text,
          language: i18n.language || user?.preferred_language || 'en',
          latitude: overrideCoords?.lat ?? location?.latitude ?? null,
          longitude: overrideCoords?.lng ?? location?.longitude ?? null,
          createIncidentIfEmergency: autoReport,
        }),
      });

      setConversationId(res.conversationId);

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.reply,
        meta: {
          modelUsed: res.modelUsed,
          engineStatus: res.engineStatus,
          toolsExecuted: res.toolsExecuted || [],
          needsLocationPermission: res.needsLocationPermission,
          createdIncidentCode: res.createdIncidentCode,
          swarmRunId: res.swarmRunId,
        },
      };
      setMessages((prev) => [...prev, assistantMsg]);
      if (accessibility.tts_enabled) {
        speakText(res.reply);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'AI assistant error', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleEnableGpsAndContinue = async () => {
    const loc = await requestGpsLocation();
    if (loc) {
      showToast('GPS location enabled! Continuing with your request...', 'success');
      await handleSend(lastUserQuery || 'Please retry using my permitted GPS location now.', {
        lat: loc.latitude,
        lng: loc.longitude,
      });
    } else {
      showToast('GPS permission was denied. Tell the assistant your city or district name instead.', 'info');
    }
  };

  if (!isOpen && !embedded) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={t('ai.title')}
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-2xl hover:bg-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-400"
      >
        <Bot className="h-5 w-5" />
        <span className="hidden sm:inline">{t('dashboard.openAssistant')}</span>
      </button>
    );
  }

  const containerClasses = embedded
    ? 'flex flex-col h-[76vh] rounded-xl border border-slate-800 bg-slate-900'
    : isFullScreen
      ? 'fixed inset-0 z-50 flex flex-col bg-slate-950'
      : 'fixed bottom-4 right-4 z-50 flex h-[560px] w-[calc(100vw-2rem)] sm:w-[440px] flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl';

  return (
    <div className={containerClasses} role={embedded ? undefined : 'dialog'} aria-label={t('ai.title')}>
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 bg-slate-900 rounded-t-2xl">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/20 text-teal-400">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">{t('ai.title')}</h3>
            <span className="text-[11px] text-slate-400">
              Autonomous Tool-Calling Agent · {i18n.language.toUpperCase()}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleNewChat}
            title="New Conversation"
            className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
          >
            <Plus className="h-3 w-3" /> New
          </button>
          {!embedded && (
            <>
              <button
                type="button"
                onClick={() => setIsFullScreen((v) => !v)}
                aria-label="Toggle fullscreen"
                className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                {isFullScreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label={t('common.close')}
                className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Natural, short, & mixed-language sample prompts */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-slate-800/80 px-3 py-2 bg-slate-950/60">
        {[
          'nearest hospital?',
          'maa area lo floods vachayi help kavali',
          'mujhe ambulance aur oxygen chahiye',
          'food and water needed for 25 people',
        ].map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => handleSend(q)}
            className="shrink-0 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-teal-500 hover:text-white"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((m) => {
          const traceOpen = expandedTools[m.id] || false;
          const tools = m.meta?.toolsExecuted || [];
          return (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-sm ${
                  m.role === 'user'
                    ? 'bg-teal-600 text-white'
                    : 'border border-slate-800 bg-slate-950 text-slate-100'
                }`}
              >
                <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>

                {m.meta && (
                  <div className="mt-2.5 space-y-2 border-t border-slate-800 pt-2 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {m.meta.createdIncidentCode && (
                        <Badge tone="green">
                          <CheckCircle2 className="h-3 w-3" />
                          Incident: {m.meta.createdIncidentCode}
                        </Badge>
                      )}
                      {tools.length > 0 && (
                        <button
                          type="button"
                          aria-expanded={traceOpen}
                          onClick={() =>
                            setExpandedTools((prev) => ({ ...prev, [m.id]: !traceOpen }))
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-teal-500/30 bg-teal-500/10 px-2.5 py-0.5 text-[11px] font-medium text-teal-300 hover:bg-teal-500/20"
                        >
                          <Wrench className="h-3 w-3" />
                          {tools.length} tool{tools.length > 1 ? 's' : ''} executed
                          {traceOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                        </button>
                      )}
                    </div>

                    {m.meta.needsLocationPermission && (
                      <button
                        type="button"
                        onClick={handleEnableGpsAndContinue}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-500"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        Enable GPS &amp; Continue
                      </button>
                    )}

                    {traceOpen && tools.length > 0 && (
                      <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-900 p-2">
                        {tools.map((tl, idx) => (
                          <div key={idx} className="text-[11px] border-b border-slate-800 pb-1 last:border-none last:pb-0">
                            <div className="flex items-center justify-between font-mono text-teal-300">
                              <span>{tl.toolName}</span>
                              <span className="text-slate-500">{tl.durationMs}ms</span>
                            </div>
                            <pre className="mt-1 max-h-28 overflow-auto text-[10px] text-slate-400">
                              {JSON.stringify(tl.result, null, 2)}
                            </pre>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1">
                      <span>Engine: {m.meta.modelUsed}</span>
                      <button
                        type="button"
                        onClick={() => speakText(m.text)}
                        className="inline-flex items-center gap-1 text-teal-400 hover:text-teal-300"
                      >
                        <Volume2 className="h-3 w-3" />
                        {t('ai.speakReply')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {sending && (
          <div className="text-xs text-teal-400 animate-pulse">
            Reasoning &amp; calling backend tools...
          </div>
        )}
      </div>

      <div className="border-t border-slate-800 p-3 space-y-2 bg-slate-900 rounded-b-2xl">
        <label className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={autoReport}
            onChange={(e) => setAutoReport(e.target.checked)}
            className="rounded border-slate-700 bg-slate-950"
          />
          Allow assistant to auto-create emergency incident when disaster is reported
        </label>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <button
            type="button"
            onClick={handleVoiceInput}
            aria-label={t('ai.voiceInput')}
            className="rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-300 hover:text-teal-400"
          >
            <Mic className="h-4 w-4" />
          </button>
          <input
            aria-label={t('ai.placeholder')}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('ai.placeholder')}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-400 focus:border-teal-500 focus:outline-none"
          />
          <Button type="submit" size="sm" loading={sending} aria-label={t('ai.send')}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </div>
  );
};
