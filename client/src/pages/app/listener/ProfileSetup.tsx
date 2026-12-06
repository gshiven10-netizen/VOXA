import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Headphones } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Button, Card, Field, Input, PageLoader, Select, Textarea } from '@/components/ui';

interface ListenerMe {
  id: string;
  bio: string;
  topics: string[];
  languages: string[];
  maxCallDurationMins: number;
  approvalStatus: string;
}

export default function ListenerProfileSetupPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['listener', 'me'],
    queryFn: () => api<ListenerMe>('/api/v1/listeners/me'),
  });

  const [bio, setBio] = useState('');
  const [topics, setTopics] = useState('');
  const [languages, setLanguages] = useState<string[]>([]);
  const [maxDuration, setMaxDuration] = useState(30);
  const [initialized, setInitialized] = useState(false);

  if (data && !initialized) {
    setBio(data.bio);
    setTopics(data.topics.join(', '));
    setLanguages(data.languages);
    setMaxDuration(data.maxCallDurationMins);
    setInitialized(true);
  }

  const save = async () => {
    setSaving(true);
    try {
      await api('/api/v1/listeners/profile', {
        method: 'PUT',
        body: {
          bio,
          topics: topics.split(',').map((t) => t.trim()).filter(Boolean),
          languages: languages.length ? languages : ['English'],
          maxCallDurationMins: maxDuration,
        },
      });
      void queryClient.invalidateQueries({ queryKey: ['listener'] });
      toast('Profile saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <PageLoader />;

  const toggleLanguage = (l: string) =>
    setLanguages((prev) => (prev.includes(l) ? prev.filter((x) => x !== l) : [...prev, l]));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">My listener profile</h1>
        <p className="mt-1 text-ink-500">
          This is what members see in discovery. Status:{' '}
          <span className="font-medium">{(data?.approvalStatus ?? 'PENDING').toLowerCase()}</span>
        </p>
      </div>

      <Card className="p-6 space-y-5">
        <div className="flex items-start gap-3 rounded-xl bg-teal-50 p-4 text-sm text-teal-800">
          <Headphones size={18} className="mt-0.5 shrink-0" />
          <p>
            Write warmly and honestly. Members choose listeners based on feeling understood — mention the situations
            you relate to, not qualifications you do not have. Remember: listeners never present as clinicians.
          </p>
        </div>

        <Field label="Your listener bio" htmlFor="l-bio" hint="2–4 sentences. What kind of conversations do you hold well?">
          <Textarea id="l-bio" rows={4} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="I know what exam season feels like…" />
        </Field>

        <Field label="Topics you support" htmlFor="l-topics" hint="Comma separated">
          <Input id="l-topics" value={topics} onChange={(e) => setTopics(e.target.value)} placeholder="College stress, Relationships, Loneliness" />
        </Field>

        <div>
          <p className="label-base">Languages</p>
          <div className="flex gap-2">
            {['English', 'Hindi'].map((l) => (
              <button
                key={l}
                onClick={() => toggleLanguage(l)}
                aria-pressed={languages.includes(l)}
                className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
                  languages.includes(l) ? 'border-teal-600 bg-teal-50 text-teal-700' : 'border-ink-900/12 text-ink-500'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <Field label="Maximum call length" htmlFor="l-duration" hint="Calls end automatically past this — protects both sides.">
          <Select id="l-duration" value={maxDuration} onChange={(e) => setMaxDuration(Number(e.target.value))}>
            {[15, 20, 30, 45, 60].map((n) => (
              <option key={n} value={n}>{n} minutes</option>
            ))}
          </Select>
        </Field>

        <Button onClick={() => void save()} loading={saving}>Save profile</Button>
      </Card>
    </div>
  );
}
