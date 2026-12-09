import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, Globe, MapPin, PhoneCall, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { useToast } from '../../contexts/ToastContext';
import { SUPPORTED_LANGUAGES, setAppLanguage } from '../../i18n';
import { INDIA_STATES_DISTRICTS } from '../../lib/indiaData';
import { apiRequest } from '../../lib/api';
import { Logo } from '../../components/Logo';
import { Button, Card, CardBody, Input, Select } from '../../components/ui/Primitives';

export const AuthPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { login, register, systemMode } = useAuth();
  const { requestGpsLocation } = useLocationContext();
  const { showToast } = useToast();

  const initialMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [showPass, setShowPass] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [stateName, setStateName] = useState('Telangana');
  const [district, setDistrict] = useState('Hyderabad');
  const [preferredLanguage, setPreferredLanguage] = useState(i18n.language || 'en');
  const [role, setRole] = useState('citizen');
  const [allowLocation, setAllowLocation] = useState(false);
  const [capturedCoords, setCapturedCoords] = useState<{ lat: number; lng: number } | null>(null);

  const states = Object.keys(INDIA_STATES_DISTRICTS);
  const districts = INDIA_STATES_DISTRICTS[stateName] || [];

  const handleStateChange = (newState: string) => {
    setStateName(newState);
    const list = INDIA_STATES_DISTRICTS[newState] || [];
    setDistrict(list[0] || '');
  };

  const handleLocationToggle = async (checked: boolean) => {
    setAllowLocation(checked);
    if (checked) {
      const loc = await requestGpsLocation();
      if (loc) {
        setCapturedCoords({ lat: loc.latitude, lng: loc.longitude });
        showToast('GPS location permission granted.', 'success');
      } else {
        setAllowLocation(false);
        showToast('Location permission denied or unavailable. You can enter it manually later.', 'info');
      }
    } else {
      setCapturedCoords(null);
    }
  };

  const routeAfterAuth = (primaryRole: string, onboardingDone: boolean) => {
    if (!onboardingDone) {
      navigate('/onboarding');
      return;
    }
    if (primaryRole === 'admin') navigate('/admin/command-center');
    else if (primaryRole === 'supplier') navigate('/supplier');
    else if (primaryRole === 'driver') navigate('/driver');
    else if (primaryRole === 'responder') navigate('/responder');
    else navigate('/dashboard');
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || !password) {
      setErrorMsg('Please enter both email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      const u = await login(email.trim(), password, rememberSession);
      showToast(`Welcome back, ${u.full_name}`, 'success');
      routeAfterAuth(u.primary_role, u.onboarding_completed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const u = await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        mobileNumber: mobileNumber.trim(),
        state: stateName,
        district,
        preferredLanguage,
        role,
        locationSharingEnabled: allowLocation && Boolean(capturedCoords),
        ...(capturedCoords ? { latitude: capturedCoords.lat, longitude: capturedCoords.lng } : {}),
      });
      setAppLanguage(preferredLanguage);
      showToast('Account created! Complete your quick onboarding.', 'success');
      navigate('/onboarding');
      void u;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      showToast(res.message, 'info');
      setMode('login');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to request reset');
    } finally {
      setSubmitting(false);
    }
  };

  const demoQuickLogin = async (demoEmail: string) => {
    setSubmitting(true);
    setErrorMsg('');
    try {
      const u = await login(demoEmail, 'RakshaDemo@2026', true);
      showToast(`Signed in to Demo Account: ${u.full_name}`, 'success');
      routeAfterAuth(u.primary_role, true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-between p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Logo size={36} />
        <div className="flex items-center gap-2">
          <a
            href="tel:112"
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-600/15 px-3 py-1.5 text-xs font-semibold text-red-300"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            112
          </a>
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5">
            <Globe className="h-3.5 w-3.5 text-teal-400" />
            <select
              aria-label="Language"
              value={i18n.language}
              onChange={(e) => {
                setAppLanguage(e.target.value);
                setPreferredLanguage(e.target.value);
              }}
              className="bg-transparent text-xs text-white focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} className="bg-slate-900">
                  {l.nativeName}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="mx-auto my-8 grid w-full max-w-5xl gap-8 lg:grid-cols-12 items-start">
        {/* Left info panel */}
        <div className="lg:col-span-5 space-y-5 pt-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs text-teal-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            {systemMode === 'demo' ? 'DEMO MODE ACTIVE' : 'LIVE VERIFIED MODE'}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white leading-snug">
            {t('auth.welcomeTitle')}
          </h1>
          <p className="text-sm text-slate-300">{t('auth.welcomeSubtitle')}</p>

          {systemMode === 'demo' && (
            <Card>
              <CardBody className="space-y-3">
                <div className="text-xs font-semibold text-amber-300">{t('auth.demoAccounts')}</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Citizen (TE)', email: 'citizen@raksha-demo.in' },
                    { label: 'Authority Admin', email: 'admin@raksha-demo.in' },
                    { label: 'NDRF Responder', email: 'responder@raksha-demo.in' },
                    { label: 'Relief Supplier', email: 'supplier@raksha-demo.in' },
                    { label: 'Delivery Driver', email: 'driver@raksha-demo.in' },
                    { label: 'Hospital Admin', email: 'hospital@raksha-demo.in' },
                  ].map((d) => (
                    <button
                      key={d.email}
                      type="button"
                      disabled={submitting}
                      onClick={() => demoQuickLogin(d.email)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-left text-xs text-slate-200 hover:border-teal-500 hover:text-white transition"
                    >
                      <div className="font-semibold">{d.label}</div>
                      <div className="text-[10px] text-slate-400 truncate">{d.email}</div>
                    </button>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}
        </div>

        {/* Right Auth Form Card */}
        <Card className="lg:col-span-7">
          <CardBody className="p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-lg font-bold text-white">
                {mode === 'login'
                  ? t('auth.loginTitle')
                  : mode === 'register'
                    ? t('auth.registerTitle')
                    : t('auth.forgotTitle')}
              </h2>
              <div className="flex gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg('');
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    mode === 'login' ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t('auth.submitLogin')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg('');
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    mode === 'register' ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t('auth.submitRegister')}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <Input
                  id="login-email"
                  type="email"
                  required
                  label={t('auth.email')}
                  placeholder="name@example.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <div className="space-y-1.5">
                  <label htmlFor="login-password" className="block text-xs font-medium text-slate-300">
                    {t('auth.password')}
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPass ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 pr-10 text-sm text-white focus:border-teal-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label="Toggle password visibility"
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white"
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberSession}
                      onChange={(e) => setRememberSession(e.target.checked)}
                    />
                    {t('auth.rememberSession')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setMode('forgot')}
                    className="text-teal-400 hover:underline"
                  >
                    {t('auth.forgotPassword')}
                  </button>
                </div>

                <Button type="submit" className="w-full" loading={submitting}>
                  {t('auth.submitLogin')}
                </Button>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label={t('auth.fullName')}
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                  <Input
                    label={t('auth.mobileNumber')}
                    required
                    placeholder="+91-98XXXXXXXX"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                  />
                </div>

                <Input
                  type="email"
                  label={t('auth.email')}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    type={showPass ? 'text' : 'password'}
                    label={t('auth.password')}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Input
                    type={showPass ? 'text' : 'password'}
                    label={t('auth.confirmPassword')}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    label={t('auth.state')}
                    value={stateName}
                    onChange={(e) => handleStateChange(e.target.value)}
                  >
                    {states.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </Select>
                  <Select
                    label={t('auth.district')}
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                  >
                    {districts.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    label={t('auth.preferredLanguage')}
                    value={preferredLanguage}
                    onChange={(e) => {
                      setPreferredLanguage(e.target.value);
                      setAppLanguage(e.target.value);
                    }}
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.nativeName} ({l.name})
                      </option>
                    ))}
                  </Select>

                  <Select
                    label={t('auth.role')}
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  >
                    <option value="citizen">{t('auth.roles.citizen')}</option>
                    <option value="responder">{t('auth.roles.responder')}</option>
                    <option value="hospital_admin">{t('auth.roles.hospital_admin')}</option>
                    <option value="supplier">{t('auth.roles.supplier')}</option>
                    <option value="driver">{t('auth.roles.driver')}</option>
                    <option value="admin">{t('auth.roles.admin')}</option>
                  </Select>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-1.5">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowLocation}
                      onChange={(e) => handleLocationToggle(e.target.checked)}
                    />
                    <MapPin className="h-3.5 w-3.5 text-teal-400" />
                    {t('auth.allowLocation')}
                  </label>
                  <p className="text-[11px] text-slate-400">{t('auth.locationWhy')}</p>
                </div>

                <Button type="submit" className="w-full" loading={submitting}>
                  {t('auth.submitRegister')}
                </Button>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <Input
                  type="email"
                  label={t('auth.email')}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button type="submit" className="w-full" loading={submitting}>
                  {t('auth.sendReset')}
                </Button>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-xs text-teal-400 hover:underline"
                >
                  {t('auth.backToLogin')}
                </button>
              </form>
            )}
          </CardBody>
        </Card>
      </div>

      <footer className="mx-auto w-full max-w-5xl text-center text-[11px] text-slate-500">
        RAKSHA AI · Emergency Response &amp; Supply Chain Logistics Swarm · India National Emergency: 112
      </footer>
    </div>
  );
};
