import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertOctagon, PhoneCall, X, CheckCircle2, MapPin } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { useToast } from '../../contexts/ToastContext';
import { addToOfflineQueue, apiRequest } from '../../lib/api';
import { Badge, Button, Select, Textarea } from '../ui/Primitives';

interface SosModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
}

export const SosModal: React.FC<SosModalProps> = ({ open, onClose, onCreated }) => {
  const { t } = useTranslation();
  const { user, isOnline } = useAuth();
  const { location, requestGpsLocation } = useLocationContext();
  const { showToast } = useToast();

  const [category, setCategory] = useState('medical');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdResult, setCreatedResult] = useState<{
    incident_code: string;
    status: string;
    notice: string;
  } | null>(null);

  if (!open) return null;

  const handleSubmitSos = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let activeLoc = location;
      if (!activeLoc) {
        activeLoc = await requestGpsLocation();
      }

      const payload = {
        category,
        severity: 'critical',
        title: `SOS: ${category.toUpperCase()} Emergency`,
        description:
          description.trim() || 'Citizen triggered emergency SOS requesting immediate assistance.',
        latitude: activeLoc?.latitude ?? null,
        longitude: activeLoc?.longitude ?? null,
        address: activeLoc?.addressLabel ?? null,
        state: user?.state || 'Delhi',
        district: user?.district || 'New Delhi',
        affectedPeople: 1,
        medicalHelpNeeded: category === 'medical' || category === 'accident' ? 1 : 0,
        requiredAssistance: ['emergency_rescue'],
        isSos: true,
      };

      if (!isOnline) {
        const queued = addToOfflineQueue('/incidents/sos', payload);
        setCreatedResult({
          incident_code: queued.id.toUpperCase(),
          status: 'queued_offline',
          notice:
            'You are currently offline. Your SOS payload has been queued and will sync automatically when connectivity returns. Dial 112 via mobile network immediately.',
        });
        showToast('Offline: SOS queued for automatic sync.', 'info');
      } else {
        const res = await apiRequest<{
          incident: { incident_code: string; status: string };
          officialEmergencyNotice: string;
        }>('/incidents/sos', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setCreatedResult({
          incident_code: res.incident.incident_code,
          status: res.incident.status,
          notice: res.officialEmergencyNotice,
        });
        showToast(`SOS recorded: ${res.incident.incident_code}`, 'success');
        onCreated?.();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send SOS', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-red-500/40 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4 bg-red-950/30 rounded-t-2xl">
          <div className="flex items-center gap-2.5 text-red-400">
            <AlertOctagon className="h-6 w-6" />
            <h2 id="sos-modal-title" className="text-lg font-bold text-white">
              {t('sos.confirmTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreatedResult(null);
              onClose();
            }}
            aria-label={t('common.close')}
            className="rounded p-1 text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Prominent 112 India National Emergency Call Action */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3.5">
            <div className="text-xs text-red-100">
              <strong className="block text-sm text-white">India National Emergency: 112</strong>
              {t('sos.disclaimer')}
            </div>
            <a
              href="tel:112"
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500"
            >
              <PhoneCall className="h-4 w-4" />
              {t('sos.call112Now')}
            </a>
          </div>

          {createdResult ? (
            <div className="space-y-4 rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-4">
              <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                <CheckCircle2 className="h-5 w-5" />
                {t('sos.incidentCreated')}
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-xs text-slate-400 block">{t('sos.incidentId')}</span>
                  <span className="font-mono font-bold text-white">{createdResult.incident_code}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-400 block">{t('sos.status')}</span>
                  <Badge tone="amber">{createdResult.status}</Badge>
                </div>
              </div>
              <p className="text-xs text-slate-300">{createdResult.notice}</p>
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => {
                  setCreatedResult(null);
                  onClose();
                }}
              >
                {t('common.close')}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmitSos} className="space-y-4">
              <p className="text-xs text-slate-300">{t('sos.confirmDesc')}</p>

              <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300">
                <MapPin className="h-4 w-4 text-teal-400 shrink-0" />
                {location ? (
                  <span>
                    GPS: {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)} (
                    {location.source})
                  </span>
                ) : (
                  <span className="text-amber-300">
                    GPS not yet captured — will request browser permission on submit.
                  </span>
                )}
              </div>

              <Select
                label={t('sos.helpType')}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="medical">{t('incidents.categories.medical')}</option>
                <option value="flood">{t('incidents.categories.flood')}</option>
                <option value="fire">{t('incidents.categories.fire')}</option>
                <option value="accident">{t('incidents.categories.accident')}</option>
                <option value="earthquake">{t('incidents.categories.earthquake')}</option>
                <option value="cyclone">{t('incidents.categories.cyclone')}</option>
                <option value="landslide">{t('incidents.categories.landslide')}</option>
                <option value="other">{t('incidents.categories.other')}</option>
              </Select>

              <Textarea
                label={t('sos.description')}
                rows={3}
                placeholder="e.g., 4 people trapped on 2nd floor near main market..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />

              <div className="flex gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  onClick={onClose}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  loading={submitting}
                  className="flex-1 font-bold"
                >
                  {t('sos.triggerSos')}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
