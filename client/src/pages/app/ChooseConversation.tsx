import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Ear, GraduationCap, HeartHandshake, Users, Stethoscope, Mic, MicOff } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useCall } from '@/hooks/useCall';
import { useToast } from '@/hooks/useToast';
import { Button, Card, Select, Spinner } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { AnonymousPeerSummary, CallSession, SupportCategory, PersonCard } from '@/types';

const iconMap: Record<string, typeof Ear> = { Ear, GraduationCap, HeartHandshake, Users, Stethoscope };

export default function ChooseConversationPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { call, startCall } = useCall();
  const { toast } = useToast();
  const [selectedCategory, setSelectedCategory] = useState<string | null>(params.get('category'));
  const [language, setLanguage] = useState('English');
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: categories } = useQuery({
    queryKey: ['public', 'categories'],
    queryFn: () => api<SupportCategory[]>('/api/v1/categories'),
  });

  const { data: listeners, isLoading: loadingListeners } = useQuery({
    queryKey: ['listeners', 'available', language],
    queryFn: () => api<{ items: PersonCard[] }>('/api/v1/listeners?isOnline=true&pageSize=6'),
    enabled: !!selectedCategory,
  });

  const category = categories?.find((c) => c.id === selectedCategory);

  const requestMatch = async () => {
    if (!selectedCategory) return;
    try {
      const result = await api<{
        status: 'MATCHED' | 'WAITING';
        isRandomMatch?: boolean;
        matchRequest: { id: string };
        peerSummary?: AnonymousPeerSummary;
        callSession?: CallSession & { host: { id: string; displayName: string } };
      }>('/api/v1/matching/request', {
        method: 'POST',
        body: { categoryId: selectedCategory, preferredLanguage: language },
      });
      if (result.status === 'MATCHED' && result.callSession) {
        // Attach the matched session created by /matching/request (which already rang the listener).
        await startCall({
          hostId: result.callSession.host.id,
          hostName: result.peerSummary?.alias ?? result.callSession.host.displayName,
          categoryId: selectedCategory,
          sessionType: result.callSession.sessionType ?? 'PEER_SUPPORT',
          existingSession: result.callSession,
          isRandomMatch: result.isRandomMatch,
          peerSummary: result.peerSummary,
        });
      } else {
        navigate(`/matching?requestId=${result.matchRequest.id}&category=${selectedCategory}`);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not request a match.', 'error');
    }
  };

  const callListener = async (l: PersonCard) => {
    setBusyId(l.userId);
    try {
      await startCall({ hostId: l.userId, hostName: l.displayName, categoryId: selectedCategory ?? undefined, sessionType: 'PEER_SUPPORT' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not start the call.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <button onClick={() => navigate(-1)} className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
          <ArrowLeft size={15} /> Back
        </button>
        <h1 className="font-display text-3xl text-ink-900">Choose your conversation</h1>
        <p className="mt-1.5 text-ink-500">
          Pick what fits right now — this guides matching, it is not a diagnosis, and you can change it anytime.
        </p>
      </div>

      {/* Step 1: category */}
      <section aria-labelledby="step1">
        <h2 id="step1" className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink-500">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-600 text-xs text-white">1</span> What do you need?
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {(categories ?? []).map((c) => {
            const Icon = iconMap[c.iconName] ?? Ear;
            const active = selectedCategory === c.id;
            return (
              <button
                key={c.id}
                onClick={() => setSelectedCategory(c.id)}
                aria-pressed={active}
                className={cn(
                  'flex items-start gap-3 rounded-2xl border p-4 text-left transition-all',
                  active ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600' : 'border-ink-900/10 bg-white hover:border-teal-500/40'
                )}
              >
                <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', active ? 'bg-teal-600 text-white' : 'bg-cream-100 text-teal-700')}>
                  <Icon size={19} aria-hidden />
                </span>
                <span>
                  <span className="block font-medium text-ink-900">{c.name}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-ink-500">{c.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Step 2: language */}
      <section aria-labelledby="step2">
        <h2 id="step2" className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink-500">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-600 text-xs text-white">2</span> Preferred language
        </h2>
        <div className="max-w-xs">
          <Select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Preferred language">
            <option>English</option>
            <option>Hindi</option>
          </Select>
        </div>
      </section>

      {/* Step 3: options */}
      {selectedCategory && (
        <section aria-labelledby="step3">
          <h2 id="step3" className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink-500">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-600 text-xs text-white">3</span> Connect
          </h2>

          <Card className="flex flex-col items-center justify-between gap-4 p-5 sm:flex-row">
            <div>
              <p className="font-medium text-ink-900">Instant match</p>
              <p className="mt-0.5 text-sm text-ink-500">We pair you with the best available listener for “{category?.name}”.</p>
            </div>
            <Button size="lg" onClick={() => void requestMatch()} disabled={!!call} icon={<Mic size={17} />}>
              Match me now
            </Button>
          </Card>

          {loadingListeners ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : (
            <>
              <p className="mb-3 mt-6 text-sm font-medium text-ink-700">Or pick someone directly — online right now</p>
              {(listeners?.items ?? []).length === 0 ? (
                <div className="rounded-2xl border border-dashed border-ink-900/15 bg-white p-8 text-center">
                  <MicOff className="mx-auto text-ink-300" size={26} aria-hidden />
                  <p className="mt-2 font-medium text-ink-900">No listeners online in {language} right now</p>
                  <p className="mx-auto mt-1 max-w-md text-sm text-ink-500">
                    You can request a match anyway (we will queue you), schedule with a professional, or use a 24/7
                    helpline from our crisis resources.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => void requestMatch()}>Join the queue</Button>
                    <Link to="/explore/professionals"><Button variant="outline" size="sm">Book a professional</Button></Link>
                    <Link to="/crisis-support"><Button variant="outline" size="sm">Crisis resources</Button></Link>
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(listeners?.items ?? []).filter((l) => l.userId !== user?.id).map((l) => (
                    <Card key={l.id} className="flex items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink-900">{l.displayName}</p>
                        <p className="truncate text-xs text-ink-500">{l.languages.join(', ')} · {l.topics.slice(0, 2).join(', ')}</p>
                      </div>
                      <Button size="sm" onClick={() => void callListener(l)} loading={busyId === l.userId} disabled={!!call} icon={<Mic size={14} />}>
                        Call
                      </Button>
                    </Card>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {!selectedCategory && (
        <p className="rounded-2xl bg-cream-100 p-4 text-sm text-ink-500">
          Choose a category above to see available listeners — {user?.profile?.preferredLanguage ?? 'English'} is selected by default. <ArrowRight size={13} className="inline" />
        </p>
      )}
    </div>
  );
}
