import { useParams, useNavigate, Link } from 'react-router-dom';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Star, ShieldCheck, Smile } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { Button, Card, Field, Input, PageLoader, Textarea, Avatar } from '@/components/ui';
import { cn, formatDuration, timeAgo } from '@/lib/utils';
import type { CallSession } from '@/types';

const TAGS = ['Felt heard', 'Kind', 'Good listener', 'Helpful perspective', 'Calm presence', 'Respectful', 'Rushed', 'Connection issues'];
const AFTER_MOODS = [
  { label: 'Much lighter', score: 5, emoji: '✨' },
  { label: 'Calmer', score: 4, emoji: '🌿' },
  { label: 'Same as before', score: 3, emoji: '☁️' },
  { label: 'Still heavy', score: 2, emoji: '🌙' },
];

export default function SessionFeedbackPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [review, setReview] = useState('');
  const [privateNote, setPrivateNote] = useState('');
  const [afterMood, setAfterMood] = useState<(typeof AFTER_MOODS)[number] | null>(null);
  const [moodNote, setMoodNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: session, isLoading } = useQuery({
    queryKey: ['call', id],
    queryFn: () => api<CallSession>(`/api/v1/calls/${id}`),
  });

  const toggleTag = (t: string) =>
    setTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const submit = async () => {
    if (!session || rating === 0) return;
    setSubmitting(true);
    try {
      const other = session.memberId === user?.id ? session.hostId : session.memberId;
      await api('/api/v1/feedback', {
        method: 'POST',
        body: {
          callSessionId: session.id,
          targetUserId: other,
          rating,
          tags,
          reviewText: review || undefined,
          isPrivateFeedback: false,
        },
      });
      if (privateNote.trim().length >= 10) {
        await api('/api/v1/feedback', {
          method: 'POST',
          body: {
            callSessionId: session.id,
            targetUserId: other,
            rating,
            tags: [],
            reviewText: privateNote,
            isPrivateFeedback: true,
          },
        }).catch(() => undefined);
      }
      if (afterMood) {
        await api('/api/v1/users/mood', {
          method: 'POST',
          body: {
            phase: 'AFTER',
            mood: afterMood.label,
            score: afterMood.score,
            callSessionId: session.id,
            note: moodNote.trim() || undefined,
          },
        }).catch(() => undefined);
      }
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['calls'] });
      toast('Thank you — feedback recorded.', 'success');
      navigate('/history');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not submit feedback.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) return <PageLoader />;
  if (!session) return null;

  const peerProfile = session.memberId === user?.id ? session.host?.profile : session.member?.profile;
  const other =
    session.sessionType === 'COMMUNITY_VOICE'
      ? (peerProfile?.anonymousName ?? peerProfile?.displayName ?? 'Anonymous Peer')
      : (peerProfile?.displayName ?? peerProfile?.anonymousName ?? 'The listener');

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">How was your conversation?</h1>
        <p className="mt-1.5 text-ink-500">
          With {other} · {formatDuration(session.durationSeconds)} · {timeAgo(session.createdAt)}
        </p>
      </div>

      <Card className="p-6">
        <div className="flex items-center gap-4 border-b border-ink-900/8 pb-5">
          <Avatar name={other} />
          <div>
            <p className="font-medium text-ink-900">{other}</p>
            <p className="text-xs text-ink-300">{session.sessionNumber}</p>
          </div>
        </div>

        {/* Rating */}
        <div className="py-6 text-center">
          <div className="flex justify-center gap-2" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} star${n > 1 ? 's' : ''}`}
                onClick={() => setRating(n)}
                className="rounded-lg p-1 transition-transform hover:scale-110"
              >
                <Star size={34} className={n <= rating ? 'fill-amber-400 text-amber-400' : 'text-ink-300'} />
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-ink-500">
            {rating === 0 && 'Tap to rate'}
            {rating === 1 && 'Not helpful at all'}
            {rating === 2 && 'Not great'}
            {rating === 3 && 'It was okay'}
            {rating === 4 && 'Good conversation'}
            {rating === 5 && 'Exactly what I needed'}
          </p>
        </div>

        {/* Tags */}
        <p className="label-base">What stood out?</p>
        <div className="flex flex-wrap gap-2">
          {TAGS.map((t) => (
            <button
              key={t}
              onClick={() => toggleTag(t)}
              aria-pressed={tags.includes(t)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs transition-colors',
                tags.includes(t) ? 'border-teal-600 bg-teal-50 text-teal-700' : 'border-ink-900/12 text-ink-500 hover:border-teal-500/40'
              )}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="mt-5">
          <Field label="Public note (optional)" htmlFor="feedback-review" hint="Shown on their profile with your anonymous name.">
            <Textarea id="feedback-review" rows={3} value={review} onChange={(e) => setReview(e.target.value)} placeholder="What would you tell someone considering a chat with them?" />
          </Field>
        </div>

        <div className="mt-4">
          <Field label="Private note to the VOXA team (optional)" htmlFor="feedback-private" hint="Never shown to the listener. Use for anything we should know.">
            <Textarea id="feedback-private" rows={2} value={privateNote} onChange={(e) => setPrivateNote(e.target.value)} />
          </Field>
        </div>

        <div className="mt-4">
          <p className="label-base flex items-center gap-1.5">
            <Smile size={14} className="text-teal-600" /> How do you feel after this conversation? (optional)
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {AFTER_MOODS.map((m) => {
              const active = afterMood?.label === m.label;
              return (
                <button
                  key={m.label}
                  type="button"
                  onClick={() => setAfterMood(active ? null : m)}
                  aria-pressed={active}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-700'
                      : 'border-ink-900/12 text-ink-600 hover:border-teal-500/40',
                  )}
                >
                  {m.emoji} {m.label}
                </button>
              );
            })}
          </div>
          {afterMood && (
            <div className="mt-2.5">
              <Input
                value={moodNote}
                onChange={(e) => setMoodNote(e.target.value)}
                placeholder="Optional 1-line reflection note for yourself (private)…"
                maxLength={240}
              />
            </div>
          )}
        </div>

        <Button className="mt-6 w-full" size="lg" onClick={() => void submit()} loading={submitting} disabled={rating === 0}>
          Submit feedback
        </Button>
      </Card>

      <p className="flex items-start gap-2 rounded-2xl bg-cream-100 p-4 text-xs leading-relaxed text-ink-500">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-teal-600" />
        Feedback helps keep VOXA safe. Reviews with safety concerns are read by our team. If something felt wrong, you
        can also <Link to="/help" className="font-medium text-teal-700 underline">file a formal report</Link>.
      </p>
    </div>
  );
}
