import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ClipboardCheck, ShieldAlert, HeartHandshake, Lock, Stethoscope, Phone } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Button, Card, PageLoader } from '@/components/ui';
import { formatDate } from '@/lib/utils';

const modules = [
  {
    icon: HeartHandshake,
    title: 'The VOXA listening stance',
    points: [
      'Your job is to listen, reflect, and be present — not to fix.',
      'Validate feelings before offering perspective. "That sounds really hard" beats advice almost every time.',
      'Silence is okay. People often need a moment to find their words.',
      'Ask open questions: "What was that like for you?" rather than "Why did you do that?"',
    ],
  },
  {
    icon: Stethoscope,
    title: 'What listeners never do',
    points: [
      'Never diagnose ("you have depression") or suggest medication in any direction.',
      'Never present yourself as a clinician, counsellor, or therapist.',
      'Never promise outcomes or emergency intervention.',
      'If clinical help seems needed, it is always okay to say: "This sounds like something a professional could really help with — would you like to look at verified options?"',
    ],
  },
  {
    icon: ShieldAlert,
    title: 'Safety escalation',
    points: [
      'If someone mentions harming themselves or others, stay calm and encourage immediate help: Tele-MANAS 14416 (24/7) or emergency services 112.',
      'Do not promise secrecy you cannot keep; do say you care about their safety.',
      'Report the session immediately after it ends so our safety team is aware.',
      'You are never expected to handle a crisis alone — escalate, always.',
    ],
  },
  {
    icon: Lock,
    title: 'Privacy commitments',
    points: [
      'Never record calls — VOXA does not record and neither may you.',
      'Never share a member\'s story with anyone, including other listeners.',
      'Do not request personal contact details or continue the relationship off-platform.',
      'What is heard on VOXA stays on VOXA.',
    ],
  },
];

export default function ListenerGuidelinesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [acknowledging, setAcknowledging] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['listener', 'me'],
    queryFn: () => api<{ guidelinesAcceptedAt: string | null; approvalStatus: string }>('/api/v1/listeners/me'),
  });

  const acknowledge = async () => {
    setAcknowledging(true);
    try {
      await api('/api/v1/listeners/guidelines/acknowledge', { method: 'POST' });
      void queryClient.invalidateQueries({ queryKey: ['listener'] });
      toast('Thank you — guidelines acknowledged.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not record acknowledgement.', 'error');
    } finally {
      setAcknowledging(false);
    }
  };

  if (isLoading) return <PageLoader />;

  const acknowledgedAt = data?.guidelinesAcceptedAt;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-display text-3xl text-ink-900">
          <ClipboardCheck className="text-teal-600" size={26} /> Training & listener guidelines
        </h1>
        <p className="mt-1.5 text-ink-500">
          Read these carefully — they define what peer listening on VOXA is. Acknowledgement is required before approval.
        </p>
      </div>

      {acknowledgedAt && (
        <Card className="border-teal-200 bg-teal-50 p-4">
          <p className="text-sm text-teal-800">
            ✓ You acknowledged these guidelines on {formatDate(acknowledgedAt)}. Status:{' '}
            <span className="font-medium">{(data?.approvalStatus ?? '').toLowerCase()}</span>
          </p>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {modules.map((m) => (
          <Card key={m.title} className="p-6">
            <m.icon size={22} className="text-teal-600" aria-hidden />
            <h2 className="mt-3 font-display text-lg text-ink-900">{m.title}</h2>
            <ul className="mt-3 space-y-2">
              {m.points.map((pt) => (
                <li key={pt} className="flex gap-2.5 text-sm leading-relaxed text-ink-500">
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-teal-500" aria-hidden />
                  {pt}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <Card className="p-6">
        <h2 className="font-display text-lg text-ink-900">Emergency contacts</h2>
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <p className="flex items-center gap-2 rounded-xl bg-cream-50 px-3 py-2.5">
            <Phone size={14} className="text-teal-600" /> Tele-MANAS: <strong>14416</strong>
          </p>
          <p className="flex items-center gap-2 rounded-xl bg-cream-50 px-3 py-2.5">
            <Phone size={14} className="text-teal-600" /> Emergency (India): <strong>112</strong>
          </p>
        </div>
        {!acknowledgedAt && (
          <Button className="mt-5" onClick={() => void acknowledge()} loading={acknowledging}>
            I have read and will follow these guidelines
          </Button>
        )}
      </Card>
    </div>
  );
}
