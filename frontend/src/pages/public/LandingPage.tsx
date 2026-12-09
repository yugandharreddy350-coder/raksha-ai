import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ShieldAlert,
  Bot,
  MapPin,
  Truck,
  Hospital,
  Globe,
  PhoneCall,
  ArrowRight,
  Cpu,
} from 'lucide-react';
import { Logo } from '../../components/Logo';
import { SUPPORTED_LANGUAGES, setAppLanguage } from '../../i18n';
import { Button, Card, CardBody } from '../../components/ui/Primitives';

export const LandingPage: React.FC = () => {
  const { t, i18n } = useTranslation();

  const pipeline = [
    { step: 'DETECT', desc: 'Multilingual AI & citizen SOS classify disasters and detect duplicate reports.' },
    { step: 'ANALYSE', desc: 'Location intelligence & weather monitoring evaluate local risks and gaps.' },
    { step: 'PLAN', desc: 'Resource & route optimisation agents match real stock and hazard-checked roads.' },
    { step: 'COORDINATE', desc: 'Human-approved rescue dispatches & supply orders across agencies.' },
    { step: 'RESPOND', desc: 'Verified hospitals, NDRF responders, suppliers & drivers execute on ground.' },
    { step: 'MONITOR', desc: 'Real-time Socket.IO command center tracks deliveries, ETAs & audit trails.' },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <Logo size={38} />
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5">
              <Globe className="h-4 w-4 text-teal-400" />
              <select
                aria-label="Language"
                value={i18n.language}
                onChange={(e) => setAppLanguage(e.target.value)}
                className="bg-transparent text-xs text-white focus:outline-none"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-slate-900">
                    {l.nativeName}
                  </option>
                ))}
              </select>
            </div>
            <a
              href="tel:112"
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-600/15 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-600/25"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              112 India Emergency
            </a>
            <Link to="/auth">
              <Button size="sm" variant="primary">
                {t('auth.submitLogin')} / {t('auth.submitRegister')}
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-12 space-y-16">
        <section className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-300">
              <Cpu className="h-3.5 w-3.5" />
              8-Agent Autonomous Disaster &amp; Supply Chain Platform
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
              {t('auth.welcomeTitle')}
            </h1>
            <p className="text-base sm:text-lg text-slate-300">{t('auth.welcomeSubtitle')}</p>
            <div className="flex flex-wrap gap-3">
              <Link to="/auth?mode=register">
                <Button size="lg" variant="primary">
                  Get Started <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/auth">
                <Button size="lg" variant="secondary">
                  {t('auth.submitLogin')}
                </Button>
              </Link>
            </div>
            <p className="text-xs text-slate-400">
              Supports 13 Indian languages · Permission-based Browser GPS · OpenStreetMap &amp; OSRM · Gemini Multi-Agent Orchestrator
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { icon: ShieldAlert, title: 'SOS & Incident Triage', desc: 'Instant GPS-tagged emergency reporting with duplicate detection & 112 calling.' },
              { icon: Bot, title: 'Multilingual AI Swarm', desc: 'Understands Telugu, Hindi, Tamil, Bengali, Urdu & 8 more Indian languages.' },
              { icon: Hospital, title: 'Verified Nearby Help', desc: 'Hospitals, ambulances, fire stations, police & relief shelters sorted by distance.' },
              { icon: Truck, title: 'Supply & Route Intelligence', desc: 'Atomic inventory validation prevents over-allocation; hazard-checked OSRM routing.' },
            ].map((item) => (
              <Card key={item.title}>
                <CardBody className="space-y-2">
                  <item.icon className="h-6 w-6 text-teal-400" />
                  <h3 className="text-sm font-bold text-white">{item.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
                </CardBody>
              </Card>
            ))}
          </div>
        </section>

        <section className="space-y-5">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <MapPin className="h-5 w-5 text-red-400" />
            End-to-End Emergency Response Lifecycle
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {pipeline.map((p, idx) => (
              <Card key={p.step}>
                <CardBody className="space-y-1.5">
                  <span className="text-xs font-bold text-teal-400">
                    0{idx + 1}. {p.step}
                  </span>
                  <p className="text-xs text-slate-300 leading-relaxed">{p.desc}</p>
                </CardBody>
              </Card>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
};
