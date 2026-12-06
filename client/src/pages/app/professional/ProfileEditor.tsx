import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Button, Card, Field, Input, PageLoader, Select, Textarea } from '@/components/ui';
import type { ProfessionalProfile } from '@/types';

export default function ProProfileEditorPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['pro', 'me'],
    queryFn: () => api<ProfessionalProfile>('/api/v1/professionals/me'),
  });

  const [form, setForm] = useState({
    title: '', bio: '', specializations: '', languages: 'English, Hindi',
    fee: 1200, duration: 45, experience: 1, licenseNumber: '', councilName: '',
  });
  const [initialized, setInitialized] = useState(false);

  if (data && !initialized) {
    setForm({
      title: data.title,
      bio: data.professionalBio,
      specializations: data.specializations.join(', '),
      languages: data.languages.join(', '),
      fee: data.consultationFee,
      duration: data.sessionDurationMins,
      experience: data.experienceYears,
      licenseNumber: data.licenseNumber ?? '',
      councilName: data.councilName ?? '',
    });
    setInitialized(true);
  }

  const save = async () => {
    setSaving(true);
    try {
      await api('/api/v1/professionals/profile', {
        method: 'PUT',
        body: {
          title: form.title,
          professionalBio: form.bio,
          specializations: form.specializations.split(',').map((s) => s.trim()).filter(Boolean),
          languages: form.languages.split(',').map((s) => s.trim()).filter(Boolean),
          consultationFee: Number(form.fee),
          sessionDurationMins: Number(form.duration),
          experienceYears: Number(form.experience),
          licenseNumber: form.licenseNumber || undefined,
          councilName: form.councilName || undefined,
        },
      });
      void queryClient.invalidateQueries({ queryKey: ['pro'] });
      toast('Professional profile saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <PageLoader />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Professional profile</h1>
        <p className="mt-1 text-ink-500">What clients see in the directory. Verification status: {(data?.verificationStatus ?? 'PENDING').toLowerCase().replace('_', ' ')}.</p>
      </div>

      <Card className="p-6 space-y-5">
        <div className="flex items-start gap-3 rounded-xl bg-teal-50 p-4 text-sm text-teal-800">
          <Stethoscope size={18} className="mt-0.5 shrink-0" />
          <p>
            Describe your practice accurately and within your qualifications. Claims that overstate scope (e.g.
            “cures”, “guaranteed results”) will be flagged in review. Fee changes apply to new bookings only.
          </p>
        </div>

        <Field label="Title" htmlFor="pp-title">
          <Input id="pp-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Clinical Psychologist" />
        </Field>

        <Field label="Professional bio" htmlFor="pp-bio" hint="Approach, what clients can expect, anything about how you work.">
          <Textarea id="pp-bio" rows={4} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Specializations" htmlFor="pp-spec" hint="Comma separated">
            <Input id="pp-spec" value={form.specializations} onChange={(e) => setForm({ ...form, specializations: e.target.value })} placeholder="CBT, Anxiety, Students" />
          </Field>
          <Field label="Languages" htmlFor="pp-lang" hint="Comma separated">
            <Input id="pp-lang" value={form.languages} onChange={(e) => setForm({ ...form, languages: e.target.value })} />
          </Field>
          <Field label="Session fee (₹)" htmlFor="pp-fee">
            <Input id="pp-fee" type="number" min={0} value={form.fee} onChange={(e) => setForm({ ...form, fee: Number(e.target.value) })} />
          </Field>
          <Field label="Session duration (minutes)" htmlFor="pp-dur">
            <Select id="pp-dur" value={form.duration} onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })}>
              {[30, 45, 60, 90].map((n) => <option key={n} value={n}>{n} minutes</option>)}
            </Select>
          </Field>
          <Field label="Years of experience" htmlFor="pp-exp">
            <Input id="pp-exp" type="number" min={0} value={form.experience} onChange={(e) => setForm({ ...form, experience: Number(e.target.value) })} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Licence number" htmlFor="pp-license">
            <Input id="pp-license" value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} placeholder="RCI-A-XXXX" />
          </Field>
          <Field label="Council / registering body" htmlFor="pp-council">
            <Input id="pp-council" value={form.councilName} onChange={(e) => setForm({ ...form, councilName: e.target.value })} placeholder="Rehabilitation Council of India" />
          </Field>
        </div>

        <Button onClick={() => void save()} loading={saving}>Save profile</Button>
      </Card>
    </div>
  );
}
