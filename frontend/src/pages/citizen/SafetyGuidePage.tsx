import React from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, PhoneCall, CheckCircle2, XCircle } from 'lucide-react';
import { OFFLINE_SAFETY_GUIDES } from '../../lib/safetyGuides';
import { INDIA_EMERGENCY_NUMBERS } from '../../lib/indiaData';
import { Badge, Card, CardBody, CardHeader } from '../../components/ui/Primitives';

export const SafetyGuidePage: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-6 w-6 text-emerald-400" />
          <div>
            <h1 className="text-2xl font-bold text-white">{t('nav.safetyGuide')}</h1>
            <p className="text-xs text-slate-400">
              Cached locally for offline emergency access across floods, fires, earthquakes, cyclones, and first aid.
            </p>
          </div>
        </div>
        <Badge tone="green">Offline Available</Badge>
      </div>

      <Card>
        <CardHeader title="India Official Emergency Helplines" />
        <CardBody className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {INDIA_EMERGENCY_NUMBERS.map((num) => (
            <a
              key={num.number}
              href={`tel:${num.number}`}
              className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 hover:border-red-500/40"
            >
              <span className="text-xs text-slate-200">{num.label}</span>
              <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-red-400">
                <PhoneCall className="h-3.5 w-3.5" />
                {num.number}
              </span>
            </a>
          ))}
        </CardBody>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        {OFFLINE_SAFETY_GUIDES.map((guide) => (
          <Card key={guide.id}>
            <CardHeader
              title={guide.title}
              action={<Badge tone="red">Helpline: {guide.helpline}</Badge>}
            />
            <CardBody className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <div className="font-semibold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" /> DO
                </div>
                <ul className="space-y-1 text-slate-200 list-disc pl-4">
                  {guide.doItems.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1.5">
                <div className="font-semibold text-red-400 flex items-center gap-1.5">
                  <XCircle className="h-4 w-4" /> DO NOT
                </div>
                <ul className="space-y-1 text-slate-300 list-disc pl-4">
                  {guide.dontItems.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
};
