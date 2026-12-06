import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AudioWaveform, Clock, Phone, Search, ShieldCheck, Star, Users, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useCall } from '@/hooks/useCall';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, EmptyState, Input, Select, Spinner } from '@/components/ui';
import type { PersonCard } from '@/types';

export default function ListenerDiscoveryPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const { call, startCall } = useCall();
  const { toast } = useToast();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [language, setLanguage] = useState(params.get('language') ?? '');
  const [topic, setTopic] = useState(params.get('topic') ?? '');
  const [busyId, setBusyId] = useState<string | null>(null);

  const query = new URLSearchParams();
  if (search) query.set('search', search);
  if (language) query.set('language', language);
  if (topic) query.set('topic', topic);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['listeners', query.toString()],
    queryFn: () => api<{ items: PersonCard[] }>(`/api/v1/listeners?${query.toString()}`),
  });

  useEffect(() => {
    const t = window.setTimeout(() => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (search) next.set('q', search);
        else next.delete('q');
        if (language) next.set('language', language);
        else next.delete('language');
        if (topic) next.set('topic', topic);
        else next.delete('topic');
        return next;
      });
    }, 350);
    return () => window.clearTimeout(t);
  }, [search, language, topic, setParams]);

  const callListener = async (l: PersonCard) => {
    setBusyId(l.userId);
    try {
      await startCall({ hostId: l.userId, hostName: l.displayName, sessionType: 'PEER_SUPPORT' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not start the call.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Find a listener</h1>
        <p className="mt-1.5 text-ink-500">Trained peer listeners — free, non-clinical, human. Online listeners can connect right away.</p>
      </div>

      {/* Filters */}
      <Card className="grid gap-3 p-4 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" aria-hidden />
          <Input
            className="pl-9"
            placeholder="Search name or bio…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search listeners"
          />
        </div>
        <Select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Language filter">
          <option value="">Any language</option>
          <option>English</option>
          <option>Hindi</option>
        </Select>
        <Select value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic filter">
          <option value="">Any topic</option>
          <option>College Stress</option>
          <option>Relationships</option>
          <option>Loneliness</option>
          <option>Anxiety</option>
          <option>Career</option>
        </Select>
      </Card>

      {isLoading && <div className="flex justify-center py-12"><Spinner className="h-7 w-7" /></div>}
      {isError && (
        <EmptyState
          title="Could not load listeners"
          description={error instanceof Error ? error.message : 'Please try again shortly.'}
        />
      )}

      {!isLoading && !isError && (data?.items.length ?? 0) === 0 && (
        <EmptyState
          icon={<Users size={28} />}
          title="No listeners match those filters"
          description="Try clearing the search or language filter — or request an instant match from the New Conversation page."
          action={<Button variant="outline" onClick={() => navigate('/choose-conversation')}>Request a match</Button>}
        />
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {(data?.items ?? []).map((l) => (
          <Card key={l.id} className="p-5">
            <div className="flex items-start gap-4">
              <Avatar name={l.displayName} online={l.isOnline} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/listeners/${l.id}`} className="truncate font-medium text-ink-900 hover:text-teal-700">
                    {l.displayName}
                  </Link>
                  {l.isApproved && <Badge tone="teal">Trained listener</Badge>}
                  {l.isOnline && l.isAcceptingCalls && <Badge tone="green">Available</Badge>}
                </div>
                <p className="mt-1.5 line-clamp-2 text-sm text-ink-500">{l.bio}</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {l.topics.slice(0, 3).map((t) => (
                    <span key={t} className="rounded-full bg-cream-100 px-2 py-0.5 text-[11px] text-ink-500">{t}</span>
                  ))}
                </div>
                <div className="mt-2.5 flex items-center gap-3 text-xs text-ink-300">
                  <span>{l.languages.join(', ')}</span>
                  {l.rating !== null && l.ratingCount > 0 && (
                    <span className="flex items-center gap-1"><Star size={11} className="text-amber-500" /> {l.rating} ({l.ratingCount})</span>
                  )}
                  <span className="flex items-center gap-1"><Clock size={11} /> up to {l.sessionDurationMins}m</span>
                  <span>{l.totalSessions} sessions</span>
                </div>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-ink-900/6 pt-4">
              <p className="flex items-center gap-1.5 text-xs text-ink-300">
                <ShieldCheck size={13} className="text-teal-600" /> Peer support — not clinical care
              </p>
              <div className="flex gap-2">
                <Link to={`/listeners/${l.id}`}>
                  <Button variant="ghost" size="sm">Profile</Button>
                </Link>
                <Button
                  size="sm"
                  disabled={l.userId === user?.id || !l.isOnline || !l.isAcceptingCalls || !!call}
                  loading={busyId === l.userId}
                  onClick={() => void callListener(l)}
                  icon={<Phone size={14} />}
                >
                  {l.userId === user?.id ? 'You' : l.isOnline ? 'Call now' : 'Offline'}
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {(data?.items.length ?? 0) > 0 && (
        <div className="flex items-center justify-center gap-2 rounded-2xl bg-teal-50 p-4 text-sm text-teal-800">
          <AudioWaveform size={16} aria-hidden />
          Nobody feels right? <Link to="/choose-conversation" className="font-medium underline">Request an instant match</Link> instead.
        </div>
      )}

      {search || language || topic ? (
        <button onClick={() => { setSearch(''); setLanguage(''); setTopic(''); }} className="mx-auto flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
          <X size={14} /> Clear filters
        </button>
      ) : null}
    </div>
  );
}
