import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileWarning, Upload, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { useToast } from '../../contexts/ToastContext';
import { INDIA_STATES_DISTRICTS } from '../../lib/indiaData';
import { addToOfflineQueue, apiRequest } from '../../lib/api';
import { LocationManager } from '../../components/location/LocationManager';
import { Badge, Button, Card, CardBody, CardHeader, Input, Select, Textarea } from '../../components/ui/Primitives';

const ASSISTANCE_OPTIONS = [
  'rescue_boat',
  'ambulance',
  'drinking_water',
  'food_packets',
  'medical_kit',
  'fire_tender',
  'shelter',
];

export const ReportEmergencyPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isOnline } = useAuth();
  const { location } = useLocationContext();
  const { showToast } = useToast();

  const [category, setCategory] = useState('flood');
  const [severity, setSeverity] = useState('high');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [stateName, setStateName] = useState(user?.state || 'Telangana');
  const [district, setDistrict] = useState(user?.district || 'Hyderabad');
  const [address, setAddress] = useState('');
  const [affectedPeople, setAffectedPeople] = useState(1);
  const [medicalHelpNeeded, setMedicalHelpNeeded] = useState(0);
  const [requiredAssistance, setRequiredAssistance] = useState<string[]>(['rescue_boat']);
  const [contactPhone, setContactPhone] = useState(user?.mobile_number || '');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    code: string;
    status: string;
    duplicateCode?: string | null;
    notice: string;
  } | null>(null);

  const states = Object.keys(INDIA_STATES_DISTRICTS);
  const districts = INDIA_STATES_DISTRICTS[stateName] || [];

  const toggleAssist = (opt: string) => {
    setRequiredAssistance((prev) =>
      prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        category,
        severity,
        title: title.trim() || `${category.toUpperCase()} Emergency in ${district}`,
        description: description.trim(),
        latitude: location?.latitude ?? null,
        longitude: location?.longitude ?? null,
        address: address.trim() || location?.addressLabel || null,
        state: stateName,
        district,
        affectedPeople: Number(affectedPeople),
        medicalHelpNeeded: Number(medicalHelpNeeded),
        requiredAssistance,
        contactPhone: contactPhone.trim(),
        isSos: false,
      };

      if (!isOnline) {
        const q = addToOfflineQueue('/incidents', payload);
        setResult({
          code: q.id.toUpperCase(),
          status: 'queued_offline',
          notice: 'Offline: Report queued and will submit automatically once internet connectivity returns.',
        });
        showToast('Report queued offline.', 'info');
        return;
      }

      const res = await apiRequest<{
        incident: { id: string; incident_code: string; status: string };
        possibleDuplicate?: { code: string } | null;
        officialEmergencyNotice: string;
      }>('/incidents', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        await apiRequest(`/incidents/${res.incident.id}/evidence`, {
          method: 'POST',
          body: fd,
        });
      }

      setResult({
        code: res.incident.incident_code,
        status: res.incident.status,
        duplicateCode: res.possibleDuplicate?.code || null,
        notice: res.officialEmergencyNotice,
      });
      showToast(`Incident ${res.incident.incident_code} submitted.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Submission failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-2.5">
        <FileWarning className="h-6 w-6 text-red-400" />
        <h1 className="text-2xl font-bold text-white">{t('incidents.formTitle')}</h1>
      </div>

      <LocationManager compact />

      {result && (
        <Card className="border-emerald-500/40 bg-emerald-950/20">
          <CardBody className="space-y-3">
            <div className="flex items-center gap-2 text-emerald-400 font-bold">
              <CheckCircle2 className="h-5 w-5" />
              Emergency Incident Recorded: {result.code}
            </div>
            <div className="flex flex-wrap gap-2 items-center text-xs">
              <span>Status:</span>
              <Badge tone="amber">{result.status}</Badge>
              {result.duplicateCode && (
                <Badge tone="red">
                  <AlertTriangle className="h-3 w-3" />
                  {t('incidents.duplicateWarning')} {result.duplicateCode}
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-300">{result.notice}</p>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title="Incident Details" subtitle="Triggers AI Emergency Detection & Authority Notification" />
        <CardBody>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select label={t('incidents.category')} value={category} onChange={(e) => setCategory(e.target.value)}>
                {Object.keys(t('incidents.categories', { returnObjects: true }) as Record<string, string>).map((c) => (
                  <option key={c} value={c}>
                    {t(`incidents.categories.${c}`)}
                  </option>
                ))}
              </Select>
              <Select label={t('incidents.severity')} value={severity} onChange={(e) => setSeverity(e.target.value)}>
                <option value="critical">{t('incidents.severities.critical')}</option>
                <option value="high">{t('incidents.severities.high')}</option>
                <option value="medium">{t('incidents.severities.medium')}</option>
                <option value="low">{t('incidents.severities.low')}</option>
              </Select>
            </div>

            <Input
              label={t('incidents.title')}
              placeholder="Brief headline (e.g., Bridge flooded near main junction)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />

            <Textarea
              label={t('incidents.description')}
              required
              rows={4}
              placeholder="Describe the situation, access blockers, and urgent needs..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Select
                label={t('auth.state')}
                value={stateName}
                onChange={(e) => {
                  setStateName(e.target.value);
                  setDistrict((INDIA_STATES_DISTRICTS[e.target.value] || [])[0] || '');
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
              <Input
                label="Contact Phone"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
              />
            </div>

            <Input
              label="Landmark / Street Address"
              placeholder="Optional landmark or locality"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                type="number"
                min={1}
                label={t('incidents.affectedPeople')}
                value={affectedPeople}
                onChange={(e) => setAffectedPeople(Number(e.target.value))}
              />
              <Input
                type="number"
                min={0}
                label={t('incidents.medicalNeeded')}
                value={medicalHelpNeeded}
                onChange={(e) => setMedicalHelpNeeded(Number(e.target.value))}
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">{t('incidents.requiredAssistance')}</label>
              <div className="flex flex-wrap gap-2">
                {ASSISTANCE_OPTIONS.map((opt) => {
                  const selected = requiredAssistance.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleAssist(opt)}
                      className={`rounded-full border px-3 py-1 text-xs ${
                        selected
                          ? 'border-teal-500 bg-teal-500/20 text-teal-200'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      }`}
                    >
                      {opt.replace(/_/g, ' ')}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">{t('incidents.evidence')}</label>
              <label className="flex items-center gap-2 rounded-lg border border-dashed border-slate-700 bg-slate-950 p-3 text-xs text-slate-400 cursor-pointer hover:border-teal-500">
                <Upload className="h-4 w-4 text-teal-400" />
                <span>{file ? `${file.name} (${Math.round(file.size / 1024)} KB)` : 'Select photo or video (max 10 MB)'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <Button type="submit" variant="danger" size="lg" className="w-full" loading={submitting}>
              {t('incidents.submitReport')}
            </Button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
};
