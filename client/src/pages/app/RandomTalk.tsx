import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Shuffle, ShieldCheck, Shield, Sparkles, X, Clock, Plus, Radio, BellRing, Smile } from 'lucide-react';
import { api } from '@/lib/api';
import { socket } from '@/lib/socket';
import { useAuth } from '@/hooks/useAuth';
import { useCall } from '@/hooks/useCall';
import { useToast } from '@/hooks/useToast';
import { Button, Card, Field, Input, Select } from '@/components/ui';
import { MicTestWidget } from '@/components/call/MicTestWidget';
import { BreathingWidget } from '@/components/ui/BreathingWidget';
import { cn } from '@/lib/utils';
import type { AnonymousPeerSummary, CallSession } from '@/types';

const BEFORE_MOODS = [
  { label: 'Overwhelmed', score: 1, emoji: '🌧️' },
  { label: 'Anxious', score: 2, emoji: '🌊' },
  { label: 'Low', score: 2, emoji: '🌙' },
  { label: 'Neutral', score: 3, emoji: '☁️' },
  { label: 'Hopeful', score: 4, emoji: '🌤️' },
  { label: 'Calm', score: 5, emoji: '🌿' },
];

const SUGGESTED_LIKES = [
  'Music',
  'Late-night Thoughts',
  'Career Stress',
  'College Life',
  'Movies & Books',
  'Relationships',
  'Mental Wellness',
  'Travel & Stories',
  'Gaming',
  'Deep Talks',
];

export default function RandomTalkPage() {
  const { user, refresh } = useAuth();
  const { call, startCall, voiceMaskEnabled, setVoiceMaskEnabled } = useCall();
  const { toast } = useToast();

  const [alias, setAlias] = useState(user?.profile?.anonymousName ?? '');
  const [likes, setLikes] = useState<string[]>(user?.profile?.preferredTopics ?? []);
  const [customLike, setCustomLike] = useState('');
  const [language, setLanguage] = useState('Any');
  const [beforeMood, setBeforeMood] = useState<(typeof BEFORE_MOODS)[number] | null>(null);
  const [waitingRequestId, setWaitingRequestId] = useState<string | null>(null);
  const [waitedSeconds, setWaitedSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );

  const waitingIdRef = useRef<string | null>(null);
  waitingIdRef.current = waitingRequestId;

  const { data: poolStats } = useQuery({
    queryKey: ['matching', 'pool-stats'],
    queryFn: () => api<{ onlineUsers: number; waitingInQueue: number }>('/api/v1/matching/pool-stats'),
    refetchInterval: 10_000,
  });

  useEffect(() => {
    if (user?.profile?.anonymousName && !alias) setAlias(user.profile.anonymousName);
    if (user?.profile?.preferredTopics?.length && likes.length === 0) {
      setLikes(user.profile.preferredTopics);
    }
  }, [user?.profile?.anonymousName, user?.profile?.preferredTopics]);

  // Waiting timer + tab title indicator
  useEffect(() => {
    if (!waitingRequestId) {
      setWaitedSeconds(0);
      return;
    }
    const prevTitle = document.title;
    document.title = 'Looking for a match… — VOXA';
    const t = window.setInterval(() => setWaitedSeconds((s) => s + 1), 1000);
    return () => {
      document.title = prevTitle;
      window.clearInterval(t);
    };
  }, [waitingRequestId]);

  // Cancel queue entry if user navigates away while waiting
  useEffect(() => {
    return () => {
      const id = waitingIdRef.current;
      if (id) {
        void api(`/api/v1/matching/cancel/${id}`, { method: 'POST' }).catch(() => undefined);
      }
    };
  }, []);

  const requestRandomMatch = async (excludeUserId?: string, allowAnyLanguage = false) => {
    setSubmitting(true);
    try {
      if (!excludeUserId && beforeMood) {
        void api('/api/v1/users/mood', {
          method: 'POST',
          body: { phase: 'BEFORE', mood: beforeMood.label, score: beforeMood.score },
        }).catch(() => undefined);
      }
      await api('/api/v1/users/me', {
        method: 'PUT',
        body: {
          ...(alias.trim().length >= 3 ? { anonymousName: alias.trim() } : {}),
          preferredTopics: likes,
        },
      }).catch(() => undefined);
      void refresh();

      const result = await api<{
        status: 'MATCHED' | 'WAITING';
        isRandomMatch?: boolean;
        matchRequest: { id: string };
        peerSummary?: AnonymousPeerSummary;
        callSession?: CallSession & { host: { id: string; displayName: string } };
      }>('/api/v1/matching/request', {
        method: 'POST',
        body: {
          mode: 'RANDOM_PEER',
          preferredLanguage: language,
          excludeUserId,
          allowAnyLanguage,
        },
      });

      if (result.status === 'MATCHED' && result.callSession) {
        setWaitingRequestId(null);
        await startCall({
          hostId: result.callSession.host.id,
          hostName: result.peerSummary?.alias ?? result.callSession.host.displayName,
          sessionType: 'COMMUNITY_VOICE',
          existingSession: result.callSession,
          isRandomMatch: true,
          peerSummary: result.peerSummary,
        });
      } else {
        setWaitingRequestId(result.matchRequest.id);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not join the random queue.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Auto-expand language filter after 15s of waiting if a specific language had no match
  useEffect(() => {
    if (waitingRequestId && waitedSeconds === 15 && language !== 'Any') {
      void requestRandomMatch(undefined, true);
    }
  }, [waitingRequestId, waitedSeconds, language]);

  // Socket & skip listeners
  useEffect(() => {
    const onMatchFound = () => {
      setWaitingRequestId(null);
    };
    const onRandomWaiting = (event: Event) => {
      const detail = (event as CustomEvent<{ requestId: string }>).detail;
      if (detail?.requestId) setWaitingRequestId(detail.requestId);
    };
    const onPeerSkipped = (event: Event) => {
      const detail = (event as CustomEvent<{ excludeUserId?: string }>).detail;
      if (waitingIdRef.current || detail?.excludeUserId) {
        toast('Finding someone else for you…', 'info');
        void requestRandomMatch(detail?.excludeUserId);
      }
    };

    socket.on('match:found', onMatchFound);
    window.addEventListener('voxa:random-waiting', onRandomWaiting);
    window.addEventListener('voxa:peer-skipped', onPeerSkipped);
    return () => {
      socket.off('match:found', onMatchFound);
      window.removeEventListener('voxa:random-waiting', onRandomWaiting);
      window.removeEventListener('voxa:peer-skipped', onPeerSkipped);
    };
  }, [language, likes, alias]);

  const cancelQueue = async () => {
    if (!waitingRequestId) return;
    const id = waitingRequestId;
    setWaitingRequestId(null);
    await api(`/api/v1/matching/cancel/${id}`, { method: 'POST' }).catch(() => undefined);
    toast('Left the random queue.', 'info');
  };

  const enableNotifications = async () => {
    if (!('Notification' in window)) return;
    const res = await Notification.requestPermission();
    setNotifPerm(res);
  };

  const toggleLike = (item: string) => {
    setLikes((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : prev.length < 10 ? [...prev, item] : prev
    );
  };

  const addCustomLike = () => {
    const clean = customLike.trim();
    if (!clean || likes.includes(clean) || likes.length >= 10) return;
    setLikes((prev) => [...prev, clean]);
    setCustomLike('');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-block rounded-full bg-teal-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-teal-700">
            Random Anonymous Mode
          </span>
          <h1 className="mt-2 font-display text-3xl text-ink-900">Talk to someone random</h1>
          <p className="mt-1.5 text-ink-500">
            Connect anonymously by voice with another person online right now. Shared interests are prioritized automatically.
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          {poolStats && (
            <div className="flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-50 px-3.5 py-1.5 text-xs font-medium text-emerald-800">
              <Radio size={13} className="animate-pulse text-emerald-600" />
              <span>
                {poolStats.onlineUsers} online · {poolStats.waitingInQueue} in queue
              </span>
            </div>
          )}
          {notifPerm === 'default' && (
            <button
              type="button"
              onClick={() => void enableNotifications()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline"
            >
              <BellRing size={13} /> Enable browser call alerts
            </button>
          )}
        </div>
      </div>

      {waitingRequestId ? (
        <Card className="p-8 text-center">
          <div className="relative mx-auto h-20 w-20">
            <span className="absolute inset-0 rounded-full bg-teal-500/40 animate-pulse-ring" />
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-teal-600 text-white">
              <Shuffle size={28} aria-hidden />
            </span>
          </div>
          <h2 className="mt-6 font-display text-2xl text-ink-900">Looking for someone online…</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-500">
            As soon as another person joins, you will get an Accept / Skip prompt showing their anonymous summary, badges, and likes.
          </p>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-ink-300">
            <Clock size={12} /> Waiting {Math.floor(waitedSeconds / 60)}m {waitedSeconds % 60}s
            {waitedSeconds >= 15 && language !== 'Any' && ' · broadened to any language'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button variant="outline" icon={<X size={15} />} onClick={() => void cancelQueue()}>
              Leave queue
            </Button>
            {waitedSeconds >= 15 && (
              <Link to="/ai-companion">
                <Button variant="secondary" icon={<Sparkles size={15} />}>
                  Chat with VOXA AI Companion while waiting
                </Button>
              </Link>
            )}
          </div>
          <div className="mx-auto mt-6 max-w-md text-left">
            <BreathingWidget compact />
          </div>
        </Card>
      ) : (
        <>
          <Card className="space-y-5 p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your anonymous alias" htmlFor="rnd-alias" hint="Only this nickname is shown on random calls">
                <Input
                  id="rnd-alias"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                  placeholder="QuietRiver42"
                  maxLength={30}
                />
              </Field>
              <Field label="Language preference" htmlFor="rnd-lang" hint="Expands to any language after 15s if needed">
                <Select id="rnd-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="Any">Any language</option>
                  <option value="English">English</option>
                  <option value="Hindi">Hindi</option>
                </Select>
              </Field>
            </div>

            <div>
              <p className="label-base flex items-center gap-1.5">
                <Sparkles size={14} className="text-teal-600" /> What do you like / want to talk about?
              </p>
              <p className="mb-2.5 text-xs text-ink-500">
                Shown anonymously on your match card so the other person knows your vibe before accepting.
              </p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTED_LIKES.map((topic) => {
                  const active = likes.includes(topic);
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => toggleLike(topic)}
                      aria-pressed={active}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                        active
                          ? 'border-teal-600 bg-teal-50 text-teal-700'
                          : 'border-ink-900/12 bg-white text-ink-500 hover:border-teal-500/40'
                      )}
                    >
                      {topic}
                    </button>
                  );
                })}
                {likes
                  .filter((l) => !SUGGESTED_LIKES.includes(l))
                  .map((custom) => (
                    <button
                      key={custom}
                      type="button"
                      onClick={() => toggleLike(custom)}
                      className="rounded-full border border-teal-600 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-700"
                    >
                      {custom} ×
                    </button>
                  ))}
              </div>
              <div className="mt-3 flex gap-2">
                <Input
                  placeholder="Add your own interest (e.g. Poetry, Startups)…"
                  value={customLike}
                  onChange={(e) => setCustomLike(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomLike();
                    }
                  }}
                />
                <Button type="button" variant="outline" icon={<Plus size={14} />} onClick={addCustomLike}>
                  Add
                </Button>
              </div>
            </div>

            <div>
              <p className="label-base flex items-center gap-1.5">
                <Smile size={14} className="text-teal-600" /> How are you feeling right now? (optional)
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {BEFORE_MOODS.map((m) => {
                  const active = beforeMood?.label === m.label;
                  return (
                    <button
                      key={m.label}
                      type="button"
                      onClick={() => setBeforeMood(active ? null : m)}
                      aria-pressed={active}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                        active
                          ? 'border-teal-600 bg-teal-50 text-teal-700'
                          : 'border-ink-900/12 bg-white text-ink-600 hover:border-teal-500/40',
                      )}
                    >
                      {m.emoji} {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-ink-900/10 bg-cream-50 px-4 py-2.5 text-sm text-ink-800">
                <span className="flex items-center gap-2 font-medium">
                  <Shield size={15} className="text-teal-600" />
                  Mask my voice (tone shift privacy filter)
                </span>
                <input
                  type="checkbox"
                  checked={voiceMaskEnabled}
                  onChange={(e) => setVoiceMaskEnabled(e.target.checked)}
                  className="h-4 w-4 accent-teal-600"
                />
              </label>
              <MicTestWidget />
            </div>

            <div className="border-t border-ink-900/8 pt-4">
              <Button
                size="lg"
                className="w-full"
                icon={<Shuffle size={18} />}
                loading={submitting}
                disabled={!!call}
                onClick={() => void requestRandomMatch()}
              >
                Find someone random now
              </Button>
            </div>
          </Card>

          <p className="flex items-start gap-2.5 rounded-2xl bg-cream-100 p-4 text-xs leading-relaxed text-ink-500">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-teal-600" />
            <span>
              Your real name, email, and VOXA ID stay hidden unless both of you tap “Stay connected” after the call.
              In crisis? <Link to="/crisis-support" className="font-medium text-teal-700 underline">24/7 helplines</Link>.
            </span>
          </p>
        </>
      )}
    </div>
  );
}
