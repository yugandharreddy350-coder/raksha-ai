import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  AlertOctagon,
  FileWarning,
  Bot,
  Hospital,
  Map as MapIcon,
  Package,
  ClipboardList,
  Bell,
  ShieldCheck,
  Users,
  Settings,
  Command,
  Cpu,
  Route,
  BarChart3,
  BookUser,
  FileText,
  Truck,
  Warehouse,
  Siren,
  LogOut,
  Menu,
  X,
  Globe,
  PhoneCall,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { SUPPORTED_LANGUAGES, setAppLanguage } from '../../i18n';
import { apiRequest } from '../../lib/api';
import { Logo } from '../Logo';
import { SosModal } from '../emergency/SosModal';
import { RakshaAssistantWidget } from '../ai/RakshaAssistantWidget';
import { Badge } from '../ui/Primitives';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t, i18n } = useTranslation();
  const {
    user,
    systemMode,
    unreadCount,
    isOnline,
    pendingSyncCount,
    logout,
    triggerSync,
  } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);

  const roles = user?.roles || ['citizen'];
  const isAdmin = roles.includes('admin');
  const isResponder = roles.includes('responder') || isAdmin;
  const isHospitalAdmin = roles.includes('hospital_admin') || isAdmin;
  const isSupplier = roles.includes('supplier') || isAdmin;
  const isDriver = roles.includes('driver') || isAdmin;

  const citizenLinks = [
    { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/report-emergency', label: t('nav.reportEmergency'), icon: FileWarning },
    { to: '/assistant', label: t('nav.aiAssistant'), icon: Bot },
    { to: '/nearby-help', label: t('nav.nearbyHelp'), icon: Hospital },
    { to: '/live-map', label: t('nav.liveMap'), icon: MapIcon },
    { to: '/supply-request', label: t('nav.supplyRequest'), icon: Package },
    { to: '/my-incidents', label: t('nav.myIncidents'), icon: ClipboardList },
    { to: '/safety-guide', label: t('nav.safetyGuide'), icon: ShieldCheck },
    { to: '/community', label: t('nav.communityHelp'), icon: Users },
    { to: '/notifications', label: t('nav.notifications'), icon: Bell, badge: unreadCount },
    { to: '/settings', label: t('nav.settings'), icon: Settings },
  ];

  const roleLinks = [
    ...(isResponder ? [{ to: '/responder', label: t('nav.responderPortal'), icon: Siren }] : []),
    ...(isHospitalAdmin ? [{ to: '/hospital', label: 'Hospital Portal', icon: Hospital }] : []),
    ...(isSupplier ? [{ to: '/supplier', label: t('nav.supplierPortal'), icon: Warehouse }] : []),
    ...(isDriver ? [{ to: '/driver', label: t('nav.driverPortal'), icon: Truck }] : []),
  ];

  const adminLinks = isAdmin
    ? [
        { to: '/admin/command-center', label: t('nav.commandCenter'), icon: Command },
        { to: '/admin/incidents', label: t('nav.incidentManagement'), icon: FileWarning },
        { to: '/admin/agents', label: t('nav.agentMonitor'), icon: Cpu },
        { to: '/admin/routes', label: t('nav.routePlanning'), icon: Route },
        { to: '/admin/analytics', label: t('nav.analytics'), icon: BarChart3 },
        { to: '/admin/directory', label: t('nav.directoryUsers'), icon: BookUser },
        { to: '/admin/audit-logs', label: t('nav.auditLogs'), icon: FileText },
      ]
    : [];

  const handleLanguageChange = async (code: string) => {
    setAppLanguage(code);
    try {
      await apiRequest('/auth/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ language_code: code }),
      });
    } catch {
      // local language still updates cleanly
    }
  };

  const renderNavLink = (item: { to: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }) => {
    const active = location.pathname === item.to;
    const Icon = item.icon;
    return (
      <Link
        key={item.to}
        to={item.to}
        onClick={() => setSidebarOpen(false)}
        className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
          active
            ? 'bg-teal-600/20 text-teal-300 border border-teal-500/30'
            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
        }`}
      >
        <span className="flex items-center gap-2.5 truncate">
          <Icon className="h-4 w-4 shrink-0" />
          <span className="truncate">{item.label}</span>
        </span>
        {item.badge !== undefined && item.badge > 0 && (
          <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
            {item.badge}
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-teal-600 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>
      {/* Honest LIVE / DEMO / OFFLINE Mode Banner */}
      <div
        className={`px-4 py-1.5 text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
          !isOnline
            ? 'bg-amber-950 text-amber-200 border-b border-amber-700'
            : systemMode === 'demo'
              ? 'bg-amber-950/70 text-amber-200 border-b border-amber-800/70'
              : 'bg-emerald-950/70 text-emerald-200 border-b border-emerald-800/70'
        }`}
      >
        <span className="flex items-center gap-2">
          {!isOnline && <WifiOff className="h-3.5 w-3.5" />}
          {!isOnline
            ? t('app.offlineBanner')
            : systemMode === 'demo'
              ? t('app.demoBanner')
              : t('app.liveBanner')}
        </span>

        {pendingSyncCount > 0 && (
          <button
            type="button"
            onClick={async () => {
              const res = await triggerSync();
              showToast(`Synced ${res.synced} report(s). Remaining: ${res.remaining}`, 'info');
            }}
            className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-500"
          >
            <RefreshCw className="h-3 w-3" />
            {t('app.pendingSync')}: {pendingSyncCount} — {t('app.syncNow')}
          </button>
        )}
      </div>

      <div className="flex flex-1">
        {/* Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-slate-800 bg-slate-900 transition-transform lg:static lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          } flex flex-col`}
        >
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
            <Logo size={32} />
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="p-3">
            <button
              type="button"
              onClick={() => setSosOpen(true)}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-red-900/30 hover:bg-red-500"
            >
              <AlertOctagon className="h-4 w-4" />
              {t('dashboard.sosBtn')}
            </button>
          </div>

          <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
            <div className="space-y-1">{citizenLinks.map(renderNavLink)}</div>

            {roleLinks.length > 0 && (
              <div className="space-y-1 pt-3 border-t border-slate-800">
                <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Operations
                </div>
                {roleLinks.map(renderNavLink)}
              </div>
            )}

            {adminLinks.length > 0 && (
              <div className="space-y-1 pt-3 border-t border-slate-800">
                <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Authority Command
                </div>
                {adminLinks.map(renderNavLink)}
              </div>
            )}
          </nav>

          <div className="border-t border-slate-800 p-3 space-y-2">
            <div className="px-2 text-xs">
              <div className="font-semibold text-white truncate">{user?.full_name}</div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <Badge tone="teal">{user?.primary_role}</Badge>
                <span className="text-[11px] text-slate-400 truncate">{user?.district}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/auth');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-red-300"
            >
              <LogOut className="h-4 w-4" />
              {t('nav.logout')}
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-4 py-3 backdrop-blur">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg border border-slate-700 p-2 text-slate-300 lg:hidden"
                aria-label="Open navigation"
                aria-expanded={sidebarOpen}
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="text-xs sm:text-sm font-semibold text-slate-200 hidden sm:inline">
                {t('app.subtitle')}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <a
                href="tel:112"
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-600/15 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-600/25"
              >
                <PhoneCall className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('app.call112')}</span>
                <span className="sm:hidden">112</span>
              </a>

              <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
                <Globe className="h-3.5 w-3.5 text-teal-400" />
                <select
                  aria-label="Language Switcher"
                  value={i18n.language}
                  onChange={(e) => handleLanguageChange(e.target.value)}
                  className="bg-transparent text-xs text-slate-100 focus:outline-none"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code} className="bg-slate-900 text-white">
                      {lang.nativeName} ({lang.name})
                    </option>
                  ))}
                </select>
              </div>

              <Link
                to="/notifications"
                className="relative rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-300 hover:text-white"
                aria-label={t('nav.notifications')}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </Link>
            </div>
          </header>

          <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>

      <SosModal open={sosOpen} onClose={() => setSosOpen(false)} />
      {location.pathname !== '/assistant' && <RakshaAssistantWidget />}
    </div>
  );
};
