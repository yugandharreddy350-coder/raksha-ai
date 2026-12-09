import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookUser, Plus } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, CardBody, CardHeader, Input } from '../../components/ui/Primitives';

export const DirectoryUsersPage: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [hospitals, setHospitals] = useState<Array<Record<string, unknown>>>([]);

  // Add verified hospital form
  const [hName, setHName] = useState('');
  const [hAddress, setHAddress] = useState('');
  const [hState, setHState] = useState('Telangana');
  const [hDistrict, setHDistrict] = useState('Hyderabad');
  const [hLat, setHLat] = useState('17.4065');
  const [hLng, setHLng] = useState('78.4772');
  const [hPhone, setHPhone] = useState('');

  const load = () => {
    Promise.all([
      apiRequest<{ users: Array<Record<string, unknown>> }>('/admin/users'),
      apiRequest<{ hospitals: Array<Record<string, unknown>> }>('/services/hospitals/nearby'),
    ])
      .then(([u, h]) => {
        setUsers(u.users || []);
        setHospitals(h.hospitals || []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const changeUserRole = async (userId: string, role: string) => {
    try {
      await apiRequest(`/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      showToast(`Role updated to ${role}`, 'success');
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Role update failed', 'error');
    }
  };

  const addHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/services/hospitals', {
        method: 'POST',
        body: JSON.stringify({
          name: hName,
          address: hAddress,
          state: hState,
          district: hDistrict,
          latitude: Number(hLat),
          longitude: Number(hLng),
          phoneNumber: hPhone || null,
          emergencyDepartmentAvailable: true,
        }),
      });
      showToast('Verified hospital added to directory.', 'success');
      setHName('');
      setHAddress('');
      setHPhone('');
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add hospital', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <BookUser className="h-6 w-6 text-teal-400" />
        <h1 className="text-2xl font-bold text-white">{t('nav.directoryUsers')}</h1>
      </div>

      <Card>
        <CardHeader title="Registered Users & Role Management" />
        <CardBody className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Email</th>
                <th className="py-2 pr-3">Location</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2">Change Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {users.map((u) => (
                <tr key={String(u.id)}>
                  <td className="py-2.5 pr-3 font-semibold text-white">{String(u.full_name)}</td>
                  <td className="py-2.5 pr-3 text-slate-300">{String(u.email)}</td>
                  <td className="py-2.5 pr-3 text-slate-400">{String(u.district)}, {String(u.state)}</td>
                  <td className="py-2.5 pr-3">
                    <Badge tone="teal">{String(u.roles_csv || 'citizen')}</Badge>
                  </td>
                  <td className="py-2.5">
                    <select
                      aria-label="User role"
                      value={String(u.roles_csv || 'citizen').split(',')[0]}
                      onChange={(e) => changeUserRole(String(u.id), e.target.value)}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                    >
                      <option value="citizen">citizen</option>
                      <option value="responder">responder</option>
                      <option value="hospital_admin">hospital_admin</option>
                      <option value="supplier">supplier</option>
                      <option value="driver">driver</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Add Verified Hospital to Directory" />
          <CardBody>
            <form onSubmit={addHospital} className="space-y-3">
              <Input label="Hospital Name" required value={hName} onChange={(e) => setHName(e.target.value)} />
              <Input label="Address" required value={hAddress} onChange={(e) => setHAddress(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <Input label="State" required value={hState} onChange={(e) => setHState(e.target.value)} />
                <Input label="District" required value={hDistrict} onChange={(e) => setHDistrict(e.target.value)} />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Input label="Latitude" required value={hLat} onChange={(e) => setHLat(e.target.value)} />
                <Input label="Longitude" required value={hLng} onChange={(e) => setHLng(e.target.value)} />
                <Input label="Phone" value={hPhone} onChange={(e) => setHPhone(e.target.value)} />
              </div>
              <Button type="submit" className="w-full">
                <Plus className="h-4 w-4" /> Add Verified Hospital
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={`Emergency Directory (${hospitals.length} Hospitals)`} />
          <CardBody className="space-y-2 max-h-96 overflow-y-auto text-xs">
            {hospitals.map((h) => (
              <div key={String(h.id)} className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 flex justify-between">
                <div>
                  <div className="font-semibold text-white">{String(h.name)}</div>
                  <div className="text-slate-400">{String(h.address)}</div>
                </div>
                <Badge tone={h.is_verified ? 'green' : 'amber'}>
                  {h.is_verified ? 'Verified' : 'Unverified'}
                </Badge>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
