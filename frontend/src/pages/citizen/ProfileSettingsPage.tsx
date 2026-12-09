import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Settings, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { SUPPORTED_LANGUAGES, setAppLanguage } from '../../i18n';
import { INDIA_STATES_DISTRICTS } from '../../lib/indiaData';
import { apiRequest } from '../../lib/api';
import { LocationManager } from '../../components/location/LocationManager';
import { Button, Card, CardBody, CardHeader, Input, Select } from '../../components/ui/Primitives';

export const ProfileSettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, accessibility, updateAccessibility, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [mobileNumber, setMobileNumber] = useState(user?.mobile_number || '');
  const [stateName, setStateName] = useState(user?.state || 'Delhi');
  const [district, setDistrict] = useState(user?.district || 'New Delhi');
  const [lang, setLang] = useState(user?.preferred_language || 'en');
  const [contacts, setContacts] = useState<Array<Record<string, unknown>>>([]);
  const [newContactName, setNewContactName] = useState('');
  const [newContactRel, setNewContactRel] = useState('Family');
  const [newContactPhone, setNewContactPhone] = useState('');

  const loadContacts = () => {
    apiRequest<{ contacts: Array<Record<string, unknown>> }>('/auth/emergency-contacts')
      .then((res) => setContacts(res.contacts || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadContacts();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          mobileNumber,
          state: stateName,
          district,
          preferredLanguage: lang,
        }),
      });
      setAppLanguage(lang);
      await refreshUser();
      showToast('Profile & language saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/auth/emergency-contacts', {
        method: 'POST',
        body: JSON.stringify({
          contactName: newContactName,
          relationship: newContactRel,
          phoneNumber: newContactPhone,
          shareLiveLocation: true,
        }),
      });
      setNewContactName('');
      setNewContactPhone('');
      loadContacts();
      showToast('Emergency contact added.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add contact', 'error');
    }
  };

  const deleteContact = async (id: string) => {
    await apiRequest(`/auth/emergency-contacts/${id}`, { method: 'DELETE' });
    loadContacts();
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-2.5">
        <Settings className="h-6 w-6 text-teal-400" />
        <h1 className="text-2xl font-bold text-white">{t('nav.settings')}</h1>
      </div>

      <LocationManager />

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader title="Profile & Language" />
          <CardBody>
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <Input label={t('auth.fullName')} value={fullName} onChange={(e) => setFullName(e.target.value)} />
              <Input label={t('auth.mobileNumber')} value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} />
              <Select
                label={t('auth.state')}
                value={stateName}
                onChange={(e) => {
                  setStateName(e.target.value);
                  setDistrict((INDIA_STATES_DISTRICTS[e.target.value] || [])[0] || '');
                }}
              >
                {Object.keys(INDIA_STATES_DISTRICTS).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
              <Select label={t('auth.district')} value={district} onChange={(e) => setDistrict(e.target.value)}>
                {(INDIA_STATES_DISTRICTS[stateName] || []).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </Select>
              <Select
                label={t('auth.preferredLanguage')}
                value={lang}
                onChange={(e) => setLang(e.target.value)}
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeName} ({l.name})
                  </option>
                ))}
              </Select>
              <Button type="submit" className="w-full">{t('common.save')}</Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t('common.accessibility')} />
          <CardBody className="space-y-3 text-sm">
            <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 p-3 cursor-pointer">
              <span>{t('common.largeText')}</span>
              <input
                type="checkbox"
                checked={accessibility.large_text_mode}
                onChange={(e) => updateAccessibility({ large_text_mode: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 p-3 cursor-pointer">
              <span>{t('common.highContrast')}</span>
              <input
                type="checkbox"
                checked={accessibility.high_contrast_mode}
                onChange={(e) => updateAccessibility({ high_contrast_mode: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 p-3 cursor-pointer">
              <span>{t('common.simpleLanguage')}</span>
              <input
                type="checkbox"
                checked={accessibility.simple_language_mode}
                onChange={(e) => updateAccessibility({ simple_language_mode: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 p-3 cursor-pointer">
              <span>Auto Text-to-Speech for AI Replies</span>
              <input
                type="checkbox"
                checked={accessibility.tts_enabled}
                onChange={(e) => updateAccessibility({ tts_enabled: e.target.checked })}
              />
            </label>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Family Emergency Contacts" subtitle="Contacts with permitted location sharing" />
        <CardBody className="space-y-4">
          <form onSubmit={handleAddContact} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
            <Input label="Name" required value={newContactName} onChange={(e) => setNewContactName(e.target.value)} />
            <Input label="Relationship" required value={newContactRel} onChange={(e) => setNewContactRel(e.target.value)} />
            <Input label="Phone" required value={newContactPhone} onChange={(e) => setNewContactPhone(e.target.value)} />
            <Button type="submit" size="md">
              <UserPlus className="h-4 w-4" /> Add Contact
            </Button>
          </form>

          <div className="space-y-2">
            {contacts.map((c) => (
              <div key={String(c.id)} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs">
                <div>
                  <span className="font-semibold text-white">{String(c.contact_name)}</span> ({String(c.relationship)}) ·{' '}
                  <span className="text-teal-400">{String(c.phone_number)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => deleteContact(String(c.id))}
                  className="text-slate-400 hover:text-red-400"
                  aria-label="Delete contact"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
};
