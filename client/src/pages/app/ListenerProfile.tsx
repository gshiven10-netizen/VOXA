import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Clock, Languages, Mic, Phone, ShieldCheck, Star, MessageSquareWarning, Ban } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useCall } from '@/hooks/useCall';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, ErrorNote, PageLoader, Select } from '@/components/ui';
import { formatINR, timeAgo } from '@/lib/utils';
import type { PersonCard, SessionFeedback } from '@/types';

interface ListenerDetail extends PersonCard {
  feedbacks: SessionFeedback[];
}

export default function ListenerProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { call, startCall } = useCall();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const { data: listener, isLoading, isError, error } = useQuery({
    queryKey: ['listener', id],
    queryFn: () => api<ListenerDetail>(`/api/v1/listeners/${id}`),
  });

  const startSession = async () => {
    if (!listener) return;
    setBusy(true);
    try {
      await startCall({ hostId: listener.userId, hostName: listener.displayName, sessionType: 'PEER_SUPPORT' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not start the call.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <PageLoader />;
  if (isError || !listener) {
    return <ErrorNote message={error instanceof Error ? error.message : 'Listener not found.'} />;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <button onClick={() => navigate(-1)} className="text-sm text-ink-500 hover:text-ink-900">← Back</button>

      <Card className="p-6">
        <div className="flex flex-col items-start gap-5 sm:flex-row">
          <Avatar name={listener.displayName} size="xl" online={listener.isOnline} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl text-ink-900">{listener.displayName}</h1>
              {listener.isApproved && <Badge tone="teal"><ShieldCheck size={12} /> Trained listener</Badge>}
              {listener.isOnline && listener.isAcceptingCalls ? <Badge tone="green">Online</Badge> : <Badge tone="neutral">Offline</Badge>}
            </div>
            <p className="mt-2 leading-relaxed text-ink-500">{listener.bio}</p>
            <div className="mt-4 grid gap-2 text-sm text-ink-500 sm:grid-cols-2">
              <p className="flex items-center gap-2"><Languages size={15} className="text-teal-600" /> {listener.languages.join(', ')}</p>
              <p className="flex items-center gap-2"><Clock size={15} className="text-teal-600" /> Up to {listener.sessionDurationMins} min per call</p>
              <p className="flex items-center gap-2">
                <Star size={15} className="text-amber-500" />
                {listener.rating !== null && listener.ratingCount > 0 ? `${listener.rating} · ${listener.ratingCount} reviews` : 'No reviews yet'}
              </p>
              <p className="flex items-center gap-2"><Mic size={15} className="text-teal-600" /> {listener.totalSessions} sessions completed</p>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {listener.topics.map((t) => (
                <span key={t} className="rounded-full bg-cream-100 px-2.5 py-1 text-xs text-ink-500">{t}</span>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-ink-900/8 pt-5">
          <Button
            size="lg"
            disabled={listener.userId === user?.id || !listener.isOnline || !listener.isAcceptingCalls || !!call}
            loading={busy}
            onClick={() => void startSession()}
            icon={<Phone size={17} />}
          >
            {listener.userId === user?.id
              ? 'This is your profile'
              : listener.isOnline
                ? `Call ${listener.displayName.split(' ')[0]} now`
                : 'Currently offline'}
          </Button>
          <p className="text-xs text-ink-300">Free · voice-only · they will see an anonymous name unless you chose otherwise</p>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="font-display text-lg text-ink-900">Peer support, clearly bounded</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-500">
          {listener.displayName.split(' ')[0]} is a trained peer listener, not a clinician. They can listen, relate,
          and help you untangle your thoughts — they cannot diagnose, advise on medication, or provide therapy.
          If you need clinical support, our <Link to="/explore/professionals" className="font-medium text-teal-700 hover:underline">verified professionals</Link> are here.
        </p>
      </Card>

      <Card className="p-6">
        <h2 className="font-display text-lg text-ink-900">Recent feedback</h2>
        {(listener.feedbacks ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-ink-300">No public feedback yet. Be the first conversation.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {(listener.feedbacks ?? []).map((f) => (
              <li key={f.id} className="border-l-2 border-teal-100 pl-4">
                <div className="flex items-center gap-2">
                  <span className="flex" aria-label={`${f.rating} out of 5`}>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} size={12} className={i < f.rating ? 'fill-amber-400 text-amber-400' : 'text-ink-300'} />
                    ))}
                  </span>
                  <span className="text-xs text-ink-300">{f.author?.profile?.displayName ?? 'Member'} · {timeAgo(f.createdAt)}</span>
                </div>
                {f.reviewText && <p className="mt-1 text-sm text-ink-500">“{f.reviewText}”</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="flex items-center gap-4 text-sm">
        <Link to="/help" className="flex items-center gap-1.5 text-ink-500 hover:text-red-600">
          <MessageSquareWarning size={15} /> Report this listener
        </Link>
      </div>
    </div>
  );
}
