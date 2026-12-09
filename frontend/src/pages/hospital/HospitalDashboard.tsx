import React, { useEffect, useState } from 'react';
import { Hospital, BedDouble, PhoneCall, Plus } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { INDIA_STATES_DISTRICTS } from '../../lib/indiaData';
import { Badge, Button, Card, CardBody, CardHeader, Input, Select } from '../../components/ui/Primitives';

export const HospitalDashboard: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [hospitals, setHospitals] = useState<Array<Record<string, unknown>>>([]);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [stateName, setStateName] = useState(user?.state || 'Telangana');
  const [district, setDistrict] = useState(user?.district || 'Hyderabad');
  const [phone, setPhone] = useState('');
  const [lat, setLat] = useState('17.385');
  const [lng, setLng] = useState('78.4867');
  const [totalBeds, setTotalBeds] = useState('120');
  const [availableBeds, setAvailableBeds] = useState('45');
  const [submitting, setSubmitting] = useState(false);

  const states = Object.keys(INDIA_STATES_DISTRICTS);
  const districts = INDIA_STATES_DISTRICTS[stateName] || [];

  const loadHospitals = () => {
    apiRequest<{ hospitals: Array<Record<string, unknown>> }>('/services/hospitals/nearby')
      .then((res) => setHospitals(res.hospitals || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadHospitals();
  }, []);

  const handleAddHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/services/hospitals', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          address: address.trim(),
          state: stateName,
          district,
          latitude: Number(lat),
          longitude: Number(lng),
          phoneNumber: phone.trim() || null,
          emergencyDepartmentAvailable: true,
          totalBeds: Number(totalBeds) || null,
          availableBeds: Number(availableBeds) || null,
        }),
      });
      showToast('Verified hospital directory updated.', 'success');
      setName('');
      setAddress('');
      setPhone('');
      loadHospitals();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to register hospital', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Hospital className="h-6 w-6 text-teal-400" />
          <div>
            <h1 className="text-2xl font-bold text-white">Hospital Emergency Operations</h1>
            <p className="text-xs text-slate-400">
              Manage verified hospital beds, emergency department status, and contact directories.
            </p>
          </div>
        </div>
        <a
          href="tel:108"
          className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-600/15 px-3 py-2 text-xs font-semibold text-red-200"
        >
          <PhoneCall className="h-3.5 w-3.5" />
          Ambulance Helpline: 108
        </a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Register / Verify Hospital Facility" />
          <CardBody>
            <form onSubmit={handleAddHospital} className="space-y-3">
              <Input
                label="Hospital Name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Osmania General Hospital"
              />
              <Input
                label="Street Address"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
              <div className="grid grid-cols-2 gap-2">
                <Select
                  label="State"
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
                <Select label="District" value={district} onChange={(e) => setDistrict(e.target.value)}>
                  {districts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Input label="Latitude" required value={lat} onChange={(e) => setLat(e.target.value)} />
                <Input label="Longitude" required value={lng} onChange={(e) => setLng(e.target.value)} />
                <Input label="Emergency Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input label="Total Beds" type="number" value={totalBeds} onChange={(e) => setTotalBeds(e.target.value)} />
                <Input label="Available Beds" type="number" value={availableBeds} onChange={(e) => setAvailableBeds(e.target.value)} />
              </div>
              <Button type="submit" className="w-full" loading={submitting}>
                <Plus className="h-4 w-4" /> Save Verified Hospital
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={`Registered Hospitals (${hospitals.length})`} />
          <CardBody className="space-y-2.5 max-h-[28rem] overflow-y-auto text-xs">
            {hospitals.length === 0 ? (
              <p className="text-slate-400">No verified hospitals recorded yet. Add your hospital facility on the left.</p>
            ) : (
              hospitals.map((h) => (
                <div
                  key={String(h.id)}
                  className="rounded-lg border border-slate-800 bg-slate-950 p-3 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="font-semibold text-white">{String(h.name)}</div>
                    <div className="text-slate-400">
                      {String(h.address)}, {String(h.district)}, {String(h.state)}
                    </div>
                    <div className="flex items-center gap-3 text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <BedDouble className="h-3.5 w-3.5 text-teal-400" />
                        Beds: {String(h.available_beds ?? 'N/A')} / {String(h.total_beds ?? 'N/A')}
                      </span>
                      {h.phone_number ? <span>Tel: {String(h.phone_number)}</span> : null}
                    </div>
                  </div>
                  <Badge tone={h.is_verified ? 'green' : 'amber'}>
                    {h.is_verified ? 'Verified' : 'Pending'}
                  </Badge>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
