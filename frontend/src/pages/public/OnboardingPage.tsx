import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapPin, Bell, Globe, UserPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { useToast } from '../../contexts/ToastContext';
import { SUPPORTED_LANGUAGES, setAppLanguage } from '../../i18n';
import { INDIA_STATES_DISTRICTS } from '../../lib/indiaData';
import { apiRequest } from '../../lib/api';
import { Logo } from '../../components/Logo';
import { Button, Card, CardBody, CardHeader, Input, Select } from '../../components/ui/Primitives';

export const OnboardingPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, refreshUser } = useAuth();
  const { location, permissionStatus, requestGpsLocation } = useLocationContext();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [language, setLanguage] = useState(user?.preferred_language || 'en');
  const [stateName, setStateName] = useState(user?.state || 'Telangana');
  const [district, setDistrict] = useState(user?.district || 'Hyderabad');
  const [notifEmail, setNotifEmail] = useState(true);
  const [notifPush, setNotifPush] = useState(true);
  const [notifSms, setNotifSms] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRel, setContactRel] = useState('Family');
  const [saving, setSaving] = useState(false);

  const states = Object.keys(INDIA_STATES_DISTRICTS);
  const districts = INDIA_STATES_DISTRICTS[stateName] || [];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/auth/onboarding', {
        method: 'PATCH',
        body: JSON.stringify({
          preferredLanguage: language,
          state: stateName,
          district,
          locationSharingEnabled: Boolean(location),
          notificationSms: notifSms,
          notificationEmail: notifEmail,
          notificationPush: notifPush,
          ...(contactName.trim() && contactPhone.trim()
            ? {
                emergencyContact: {
                  contactName: contactName.trim(),
                  relationship: contactRel,
                  phoneNumber: contactPhone.trim(),
                  shareLiveLocation: Boolean(location),
                },
              }
            : {}),
        }),
      });
      setAppLanguage(language);
      await refreshUser();
      showToast('Onboarding completed!', 'success');
      const role = user?.primary_role;
      if (role === 'admin') navigate('/admin/command-center');
      else if (role === 'supplier') navigate('/supplier');
      else if (role === 'driver') navigate('/driver');
      else if (role === 'responder') navigate('/responder');
      else navigate('/dashboard');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save onboarding', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 p-4 sm:p-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex justify-center">
          <Logo size={40} />
        </div>

        <Card>
          <CardHeader title={t('auth.onboardingTitle')} subtitle={t('auth.onboardingSubtitle')} />
          <CardBody>
            <form onSubmit={handleSave} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Select
                  label={t('auth.preferredLanguage')}
                  value={language}
                  onChange={(e) => {
                    setLanguage(e.target.value);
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
                  label={t('auth.state')}
                  value={stateName}
                  onChange={(e) => {
                    const s = e.target.value;
                    setStateName(s);
                    setDistrict((INDIA_STATES_DISTRICTS[s] || [])[0] || '');
                  }}
                >
                  {states.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>

                <Select label={t('auth.district')} value={district} onChange={(e) => setDistrict(e.target.value)}>
                  {districts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                    <MapPin className="h-4 w-4 text-teal-400" />
                    {t('auth.allowLocation')}
                  </span>
                  <Button type="button" size="sm" variant="primary" onClick={() => requestGpsLocation()}>
                    {location ? 'GPS Captured' : t('location.enableGps')}
                  </Button>
                </div>
                <p className="text-xs text-slate-400">{t('auth.locationWhy')}</p>
                {location && (
                  <p className="text-xs text-emerald-400">
                    Active coordinates: {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
                  </p>
                )}
                {permissionStatus === 'denied' && (
                  <p className="text-xs text-amber-300">{t('location.gpsDenied')}</p>
                )}
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-2">
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                  <Bell className="h-4 w-4 text-sky-400" />
                  Notification Preferences
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={notifPush} onChange={(e) => setNotifPush(e.target.checked)} />
                    In-App Real-Time Alerts
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={notifEmail} onChange={(e) => setNotifEmail(e.target.checked)} />
                    Email Alerts
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={notifSms} onChange={(e) => setNotifSms(e.target.checked)} />
                    SMS Alerts (when configured)
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                  <UserPlus className="h-4 w-4 text-amber-400" />
                  {t('auth.emergencyContactName')}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Input
                    placeholder="Contact name"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                  />
                  <Input
                    placeholder="+91-98XXXXXXXX"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                  />
                  <Input
                    placeholder="Relationship"
                    value={contactRel}
                    onChange={(e) => setContactRel(e.target.value)}
                  />
                </div>
              </div>

              <Button type="submit" size="lg" className="w-full" loading={saving}>
                <Globe className="h-4 w-4" />
                {t('auth.saveAndContinue')}
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
