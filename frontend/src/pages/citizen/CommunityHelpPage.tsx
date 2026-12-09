import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Users, HeartHandshake } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import { Badge, Button, Card, CardBody, CardHeader, Input } from '../../components/ui/Primitives';

export const CommunityHelpPage: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [volunteers, setVolunteers] = useState<Array<Record<string, unknown>>>([]);
  const [donations, setDonations] = useState<Array<Record<string, unknown>>>([]);
  const [skillsInput, setSkillsInput] = useState('First Aid, Translation, Logistics');
  const [itemName, setItemName] = useState('Bottled Drinking Water');
  const [quantity, setQuantity] = useState(50);
  const [unit, setUnit] = useState('bottles');
  const [pickupAddress, setPickupAddress] = useState('');

  const loadData = () => {
    Promise.all([
      apiRequest<{ volunteers: Array<Record<string, unknown>> }>('/community/volunteers'),
      apiRequest<{ donations: Array<Record<string, unknown>> }>('/community/donations'),
    ])
      .then(([v, d]) => {
        setVolunteers(v.volunteers || []);
        setDonations(d.donations || []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleVolunteerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const skills = skillsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await apiRequest('/community/volunteers', {
        method: 'POST',
        body: JSON.stringify({ skills }),
      });
      showToast('Registered as community relief volunteer.', 'success');
      loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const handleDonationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/community/donations', {
        method: 'POST',
        body: JSON.stringify({
          itemName,
          quantity: Number(quantity),
          unit,
          pickupAddress,
        }),
      });
      showToast('Donation pledge recorded!', 'success');
      setPickupAddress('');
      loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-2.5">
        <Users className="h-6 w-6 text-teal-400" />
        <h1 className="text-2xl font-bold text-white">{t('nav.communityHelp')}</h1>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader title="Volunteer Registration" subtitle="Offer verified local assistance or skills" />
          <CardBody className="space-y-4">
            <form onSubmit={handleVolunteerSubmit} className="space-y-3">
              <Input
                label="Skills (comma separated)"
                value={skillsInput}
                onChange={(e) => setSkillsInput(e.target.value)}
              />
              <Button type="submit" className="w-full">
                Register as Volunteer
              </Button>
            </form>

            <div className="space-y-2 pt-3 border-t border-slate-800">
              <h4 className="text-xs font-semibold text-slate-400">Active Volunteers ({volunteers.length})</h4>
              {volunteers.map((v) => (
                <div key={String(v.id)} className="rounded-lg bg-slate-950 border border-slate-800 p-2.5 text-xs flex justify-between">
                  <div>
                    <div className="font-semibold text-white">{String(v.full_name)}</div>
                    <div className="text-slate-400">{String(v.district)}, {String(v.state)}</div>
                  </div>
                  <Badge tone="green">{String(v.availability)}</Badge>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <HeartHandshake className="h-4 w-4 text-emerald-400" />
                Food &amp; Water Donation Pledge
              </span>
            }
          />
          <CardBody className="space-y-4">
            <form onSubmit={handleDonationSubmit} className="space-y-3">
              <Input label="Item Name" required value={itemName} onChange={(e) => setItemName(e.target.value)} />
              <div className="grid grid-cols-2 gap-3">
                <Input type="number" min={1} label="Quantity" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
                <Input label="Unit" required value={unit} onChange={(e) => setUnit(e.target.value)} />
              </div>
              <Input
                label="Pickup Address"
                required
                placeholder="Street, landmark, locality"
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
              />
              <Button type="submit" variant="success" className="w-full">
                Pledge Relief Donation
              </Button>
            </form>

            <div className="space-y-2 pt-3 border-t border-slate-800">
              <h4 className="text-xs font-semibold text-slate-400">Recent Pledges ({donations.length})</h4>
              {donations.map((d) => (
                <div key={String(d.id)} className="rounded-lg bg-slate-950 border border-slate-800 p-2.5 text-xs flex justify-between">
                  <div>
                    <div className="font-semibold text-white">
                      {String(d.item_name)} ({String(d.quantity)} {String(d.unit)})
                    </div>
                    <div className="text-slate-400">By {String(d.donor_name)} · {String(d.pickup_address)}</div>
                  </div>
                  <Badge tone="teal">{String(d.status)}</Badge>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
