import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, Globe, MailCheck, MapPin, PhoneCall, ShieldCheck } from 'lucide-react';
import { getDashboardRouteForRole, useAuth } from '../../contexts/AuthContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { useToast } from '../../contexts/ToastContext';
import { SUPPORTED_LANGUAGES, setAppLanguage } from '../../i18n';
import { INDIA_STATES_DISTRICTS } from '../../lib/indiaData';
import { ApiRequestError } from '../../lib/api';
import { Logo } from '../../components/Logo';
import { Button, Card, CardBody, Input, Select } from '../../components/ui/Primitives';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_SELF_ROLES = new Set(['citizen', 'responder', 'hospital_admin', 'supplier', 'driver']);

export const AuthPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    user,
    login,
    register,
    requestPasswordReset,
    completePasswordReset,
    resendConfirmation,
    passwordRecoveryMode,
    clearPasswordRecoveryMode,
    systemMode,
  } = useAuth();
  const { requestGpsLocation } = useLocationContext();
  const { showToast } = useToast();

  const urlMode = searchParams.get('mode');
  const initialMode: 'login' | 'register' | 'forgot' | 'reset' =
    urlMode === 'register'
      ? 'register'
      : urlMode === 'reset'
        ? 'reset'
        : urlMode === 'forgot'
          ? 'forgot'
          : 'login';

  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(initialMode);
  const [showPass, setShowPass] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Login & shared email/password fields (never trim password)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [stateName, setStateName] = useState('Telangana');
  const [district, setDistrict] = useState('Hyderabad');
  const [preferredLanguage, setPreferredLanguage] = useState(
    (i18n.language || 'en').split('-')[0].toLowerCase()
  );
  const [role, setRole] = useState('citizen');
  const [allowLocation, setAllowLocation] = useState(false);
  const [capturedCoords, setCapturedCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Password reset completion fields
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const states = Object.keys(INDIA_STATES_DISTRICTS);
  const districts = INDIA_STATES_DISTRICTS[stateName] || [];

  useEffect(() => {
    if (passwordRecoveryMode) {
      setMode('reset');
    }
  }, [passwordRecoveryMode]);

  useEffect(() => {
    if (user && !passwordRecoveryMode && mode !== 'reset') {
      navigate(
        user.onboarding_completed ? getDashboardRouteForRole(user.primary_role) : '/onboarding',
        { replace: true }
      );
    }
  }, [user, passwordRecoveryMode, mode, navigate]);

  const clearErrors = () => {
    setErrorMsg('');
    setFieldErrors({});
  };

  const applyApiValidationErrors = (err: unknown, fallback: string) => {
    if (err instanceof ApiRequestError && err.details && err.details.length > 0) {
      const mapped: Record<string, string> = {};
      for (const d of err.details) {
        const key = d.field || d.path || '';
        if (key && !mapped[key]) {
          mapped[key] = d.message;
        }
      }
      setFieldErrors(mapped);
      setErrorMsg(err.message);
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : fallback);
  };

  const handleStateChange = (newState: string) => {
    setStateName(newState);
    const list = INDIA_STATES_DISTRICTS[newState] || [];
    setDistrict(list[0] || '');
    setFieldErrors((prev) => ({ ...prev, state: '', district: '' }));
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
    navigate(getDashboardRouteForRole(primaryRole));
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();
    setInfoMsg('');
    setUnconfirmedEmail('');

    const cleanEmail = email.trim();
    const errs: Record<string, string> = {};
    if (!cleanEmail) errs.email = 'Email address is required.';
    else if (!EMAIL_REGEX.test(cleanEmail)) errs.email = 'Enter a valid email address.';
    if (!password) errs.password = 'Password is required.';

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setErrorMsg(Object.values(errs)[0]);
      return;
    }

    setSubmitting(true);
    try {
      const u = await login(cleanEmail, password, rememberSession);
      showToast(`Welcome back, ${u.full_name}`, 'success');
      routeAfterAuth(u.primary_role, u.onboarding_completed);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'EMAIL_NOT_CONFIRMED') {
        setUnconfirmedEmail(cleanEmail);
      }
      applyApiValidationErrors(err, 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();
    setInfoMsg('');
    setUnconfirmedEmail('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim();
    const cleanMobile = mobileNumber.trim();
    const digitCount = (cleanMobile.match(/\d/g) || []).length;
    const normalizedLang = (preferredLanguage || 'en').split('-')[0].toLowerCase();

    const errs: Record<string, string> = {};
    if (cleanName.length < 2) errs.fullName = 'Full name must be at least 2 characters.';
    if (!cleanEmail) errs.email = 'Email address is required.';
    else if (!EMAIL_REGEX.test(cleanEmail)) errs.email = 'Enter a valid email address.';
    if (digitCount < 8 || cleanMobile.length > 20) {
      errs.mobileNumber = 'Enter a valid 10-digit mobile number (e.g. +919876543210).';
    }
    if (password.length < 8) errs.password = 'Password must be at least 8 characters.';
    if (password !== confirmPassword) errs.confirmPassword = 'Passwords do not match.';
    if (!stateName.trim()) errs.state = 'Please select your state.';
    if (!district.trim()) errs.district = 'Please select your district.';
    if (!ALLOWED_SELF_ROLES.has(role)) errs.role = 'Please select a valid user role.';

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setErrorMsg(Object.values(errs)[0]);
      return;
    }

    setSubmitting(true);
    try {
      const res = await register({
        fullName: cleanName,
        email: cleanEmail,
        password,
        mobileNumber: cleanMobile,
        state: stateName,
        district,
        preferredLanguage: normalizedLang,
        role,
        locationSharingEnabled: allowLocation && Boolean(capturedCoords),
        ...(capturedCoords ? { latitude: capturedCoords.lat, longitude: capturedCoords.lng } : {}),
      });
      setAppLanguage(normalizedLang);

      if (res.requiresEmailConfirmation) {
        setInfoMsg(
          res.message ||
            'Account created! Please check your email and confirm your address before signing in.'
        );
        setUnconfirmedEmail(cleanEmail);
        setMode('login');
        return;
      }

      showToast('Account created! Complete your quick onboarding.', 'success');
      navigate('/onboarding');
    } catch (err) {
      applyApiValidationErrors(err, 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();
    setInfoMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setFieldErrors({ email: 'Enter a valid email address.' });
      setErrorMsg('Enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const msg = await requestPasswordReset(cleanEmail);
      setInfoMsg(msg);
      showToast(msg, 'info');
      setMode('login');
    } catch (err) {
      applyApiValidationErrors(err, 'Failed to request password reset');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();
    setInfoMsg('');

    const errs: Record<string, string> = {};
    if (newPassword.length < 8) errs.newPassword = 'New password must be at least 8 characters.';
    if (newPassword !== confirmNewPassword) {
      errs.confirmNewPassword = 'Passwords do not match.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setErrorMsg(Object.values(errs)[0]);
      return;
    }

    setSubmitting(true);
    try {
      await completePasswordReset(newPassword);
      showToast('Password updated successfully!', 'success');
      setMode('login');
      setInfoMsg('Password updated. You can now continue with your new password.');
    } catch (err) {
      applyApiValidationErrors(err, 'Failed to update password');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!unconfirmedEmail) return;
    setSubmitting(true);
    try {
      const msg = await resendConfirmation(unconfirmedEmail);
      setInfoMsg(msg);
      showToast(msg, 'info');
    } catch (err) {
      applyApiValidationErrors(err, 'Could not resend confirmation email');
    } finally {
      setSubmitting(false);
    }
  };

  const demoQuickLogin = async (demoEmail: string) => {
    setSubmitting(true);
    clearErrors();
    try {
      const u = await login(demoEmail, 'RakshaDemo@2026', true);
      showToast(`Signed in to Demo Account: ${u.full_name}`, 'success');
      routeAfterAuth(u.primary_role, true);
    } catch (err) {
      applyApiValidationErrors(err, 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-between p-4 sm:p-6">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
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
      </header>

      <main className="mx-auto my-8 grid w-full max-w-5xl gap-8 lg:grid-cols-12 items-start">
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
                    : mode === 'reset'
                      ? 'Set New Password'
                      : t('auth.forgotTitle')}
              </h2>
              <div className="flex gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800" role="tablist" aria-label="Authentication mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => {
                    clearPasswordRecoveryMode();
                    setMode('login');
                    clearErrors();
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    mode === 'login' ? 'bg-teal-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t('auth.submitLogin')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => {
                    clearPasswordRecoveryMode();
                    setMode('register');
                    clearErrors();
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    mode === 'register' ? 'bg-teal-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t('auth.submitRegister')}
                </button>
              </div>
            </div>

            {infoMsg && (
              <div className="rounded-lg border border-teal-500/40 bg-teal-500/10 px-3 py-2.5 text-xs text-teal-200 flex items-start gap-2">
                <MailCheck className="h-4 w-4 shrink-0 mt-0.5 text-teal-400" />
                <div className="space-y-1.5">
                  <p>{infoMsg}</p>
                  {unconfirmedEmail && (
                    <button
                      type="button"
                      onClick={handleResendConfirmation}
                      disabled={submitting}
                      className="text-teal-300 underline hover:text-white"
                    >
                      Resend verification email to {unconfirmedEmail}
                    </button>
                  )}
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200 space-y-1.5"
              >
                <div>{errorMsg}</div>
                {unconfirmedEmail && (
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={submitting}
                    className="text-red-100 underline hover:text-white"
                  >
                    Resend confirmation email
                  </button>
                )}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  label={t('auth.email')}
                  placeholder="name@example.in"
                  value={email}
                  error={fieldErrors.email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setFieldErrors((p) => ({ ...p, email: '' }));
                  }}
                />
                <div className="space-y-1.5">
                  <label htmlFor="login-password" className="block text-xs font-medium text-slate-300">
                    {t('auth.password')}
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setFieldErrors((p) => ({ ...p, password: '' }));
                      }}
                      className={`w-full rounded-lg border bg-slate-950 px-3 py-2 pr-10 text-sm text-white focus:outline-none ${
                        fieldErrors.password
                          ? 'border-red-500 focus:border-red-400'
                          : 'border-slate-700 focus:border-teal-500'
                      }`}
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
                  {fieldErrors.password && (
                    <p className="text-xs text-red-400">{fieldErrors.password}</p>
                  )}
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
                    onClick={() => {
                      setMode('forgot');
                      clearErrors();
                    }}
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
              <form onSubmit={handleRegisterSubmit} noValidate className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label={t('auth.fullName')}
                    required
                    value={fullName}
                    error={fieldErrors.fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      setFieldErrors((p) => ({ ...p, fullName: '' }));
                    }}
                  />
                  <Input
                    label={t('auth.mobileNumber')}
                    required
                    placeholder="+919876543210"
                    value={mobileNumber}
                    error={fieldErrors.mobileNumber}
                    onChange={(e) => {
                      setMobileNumber(e.target.value);
                      setFieldErrors((p) => ({ ...p, mobileNumber: '' }));
                    }}
                  />
                </div>

                <Input
                  type="email"
                  autoComplete="email"
                  label={t('auth.email')}
                  required
                  value={email}
                  error={fieldErrors.email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setFieldErrors((p) => ({ ...p, email: '' }));
                  }}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    type={showPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    label={t('auth.password')}
                    required
                    value={password}
                    error={fieldErrors.password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setFieldErrors((p) => ({ ...p, password: '' }));
                    }}
                  />
                  <Input
                    type={showPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    label={t('auth.confirmPassword')}
                    required
                    value={confirmPassword}
                    error={fieldErrors.confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    label={t('auth.state')}
                    value={stateName}
                    error={fieldErrors.state}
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
                    error={fieldErrors.district}
                    onChange={(e) => {
                      setDistrict(e.target.value);
                      setFieldErrors((p) => ({ ...p, district: '' }));
                    }}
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
                    error={fieldErrors.preferredLanguage}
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
                    error={fieldErrors.role}
                    onChange={(e) => {
                      setRole(e.target.value);
                      setFieldErrors((p) => ({ ...p, role: '' }));
                    }}
                  >
                    <option value="citizen">{t('auth.roles.citizen')}</option>
                    <option value="responder">{t('auth.roles.responder')}</option>
                    <option value="hospital_admin">{t('auth.roles.hospital_admin')}</option>
                    <option value="supplier">{t('auth.roles.supplier')}</option>
                    <option value="driver">{t('auth.roles.driver')}</option>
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
              <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
                <Input
                  type="email"
                  autoComplete="email"
                  label={t('auth.email')}
                  required
                  value={email}
                  error={fieldErrors.email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setFieldErrors((p) => ({ ...p, email: '' }));
                  }}
                />
                <Button type="submit" className="w-full" loading={submitting}>
                  {t('auth.sendReset')}
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    clearErrors();
                  }}
                  className="text-xs text-teal-400 hover:underline"
                >
                  {t('auth.backToLogin')}
                </button>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleCompleteResetSubmit} noValidate className="space-y-4">
                <Input
                  type="password"
                  autoComplete="new-password"
                  label="New Password"
                  required
                  value={newPassword}
                  error={fieldErrors.newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setFieldErrors((p) => ({ ...p, newPassword: '' }));
                  }}
                />
                <Input
                  type="password"
                  autoComplete="new-password"
                  label="Confirm New Password"
                  required
                  value={confirmNewPassword}
                  error={fieldErrors.confirmNewPassword}
                  onChange={(e) => {
                    setConfirmNewPassword(e.target.value);
                    setFieldErrors((p) => ({ ...p, confirmNewPassword: '' }));
                  }}
                />
                <Button type="submit" className="w-full" loading={submitting}>
                  Update Password
                </Button>
              </form>
            )}
          </CardBody>
        </Card>
      </main>

      <footer className="mx-auto w-full max-w-5xl text-center text-[11px] text-slate-400">
        RAKSHA AI · Emergency Response &amp; Supply Chain Logistics Swarm · India National Emergency: 112
      </footer>
    </div>
  );
};
