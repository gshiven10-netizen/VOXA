import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { History as HistoryIcon, MessageSquareWarning, Ban, Star, Smile, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, EmptyState, Field, Modal, PageLoader, Select, Textarea } from '@/components/ui';
import { formatDuration, timeAgo } from '@/lib/utils';
import type { CallSession } from '@/types';

interface MoodEntry {
  id: string;
  phase: 'BEFORE' | 'AFTER';
  mood: string;
  score: number;
  note?: string | null;
  createdAt: string;
}

interface MoodInsightsResponse {
  summary: string;
  highlights: string[];
  suggestion: string;
  providerMode: string;
}

const statusTone: Record<string, 'teal' | 'amber' | 'red' | 'neutral' | 'green'> = {
  REQUESTED: 'amber', PENDING_ACCEPTANCE: 'amber', ACCEPTED: 'teal', CONNECTING: 'teal', ACTIVE: 'green',
  COMPLETED: 'neutral', CANCELLED: 'neutral', DECLINED: 'red', NO_SHOW: 'red', FAILED: 'red',
};

const reportCategories = [
  { value: 'HARASSMENT', label: 'Harassment or bullying' },
  { value: 'INAPPROPRIATE_BEHAVIOR', label: 'Inappropriate behaviour' },
  { value: 'CLINICAL_VIOLATION', label: 'Claimed clinical expertise / gave medical advice' },
  { value: 'FRAUD', label: 'Fraud or solicitation' },
  { value: 'SAFETY_CONCERN', label: 'Safety concern (urgent)' },
  { value: 'OTHER', label: 'Something else' },
];

export default function HistoryPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [filter, setFilter] = useState('');
  const [reportSession, setReportSession] = useState<CallSession | null>(null);
  const [reportCategory, setReportCategory] = useState('INAPPROPRIATE_BEHAVIOR');
  const [reportText, setReportText] = useState('');
  const [blockTarget, setBlockTarget] = useState<CallSession | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['calls', 'history', filter],
    queryFn: () => api<{ items: CallSession[] }>(`/api/v1/calls/user/history${filter ? `?status=${filter}` : ''}`),
  });

  const { data: moodsData } = useQuery({
    queryKey: ['user', 'moods'],
    queryFn: () => api<{ items: MoodEntry[] }>('/api/v1/users/moods'),
  });
  const moods = moodsData?.items ?? [];

  const { data: insightsData } = useQuery({
    queryKey: ['ai', 'mood-insights', moods.length],
    queryFn: () => api<MoodInsightsResponse>('/api/v1/ai/mood-insights'),
    enabled: moods.length >= 2,
  });
  const beforeMoods = moods.filter((m) => m.phase === 'BEFORE');
  const afterMoods = moods.filter((m) => m.phase === 'AFTER');
  const avgBefore = beforeMoods.length
    ? (beforeMoods.reduce((s, m) => s + m.score, 0) / beforeMoods.length).toFixed(1)
    : null;
  const avgAfter = afterMoods.length
    ? (afterMoods.reduce((s, m) => s + m.score, 0) / afterMoods.length).toFixed(1)
    : null;

  const submitReport = async () => {
    if (!reportSession) return;
    try {
      const other = reportSession.memberId === user?.id ? reportSession.hostId : reportSession.memberId;
      await api('/api/v1/reports', {
        method: 'POST',
        body: {
          reportedUserId: other,
          callSessionId: reportSession.id,
          category: reportCategory,
          description: reportText,
        },
      });
      toast('Report submitted. Our safety team will review it.', 'success');
      setReportSession(null);
      setReportText('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not submit report.', 'error');
    }
  };

  const confirmBlock = async () => {
    if (!blockTarget) return;
    try {
      const targetUserId = blockTarget.memberId === user?.id ? blockTarget.hostId : blockTarget.memberId;
      await api('/api/v1/reports/blocks', {
        method: 'POST',
        body: { userId: targetUserId },
      });
      toast('User blocked. They can no longer call or match with you.', 'success');
      setBlockTarget(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not block user.', 'error');
    }
  };

  if (isLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-ink-900">Session history</h1>
          <p className="mt-1 text-ink-500">Your conversations — visible only to you.</p>
        </div>
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="max-w-44" aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="DECLINED">Declined</option>
          <option value="CANCELLED">Cancelled</option>
        </Select>
      </div>

      {moods.length > 0 && (
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-lg text-ink-900">
              <Smile size={18} className="text-teal-600" /> Mood Check-In Trend
            </h2>
            <div className="flex items-center gap-3 text-xs text-ink-600">
              {avgBefore && <span>Before calls avg: <strong>{avgBefore}/5</strong></span>}
              {avgAfter && <span>After calls avg: <strong className="text-teal-700">{avgAfter}/5</strong></span>}
            </div>
          </div>
          <div className="flex items-end gap-1.5 overflow-x-auto pb-1">
            {moods.slice(0, 14).reverse().map((m) => (
              <div key={m.id} className="flex min-w-[38px] flex-col items-center gap-1" title={`${m.phase}: ${m.mood}${m.note ? ` — ${m.note}` : ''}`}>
                <div className="flex h-16 w-6 items-end overflow-hidden rounded-md bg-cream-100">
                  <div
                    className={`w-full rounded-md ${m.phase === 'AFTER' ? 'bg-teal-600' : 'bg-amber-400'}`}
                    style={{ height: `${Math.max(20, m.score * 20)}%` }}
                  />
                </div>
                <span className="text-[10px] font-medium text-ink-500">{m.phase === 'BEFORE' ? 'Pre' : 'Post'}</span>
              </div>
            ))}
          </div>
          {moods.some((m) => m.note) && (
            <div className="space-y-1.5 border-t border-ink-900/8 pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Recent private notes</p>
              {moods.filter((m) => m.note).slice(0, 3).map((m) => (
                <p key={m.id} className="text-xs text-ink-600">
                  <span className="font-medium text-ink-800">{m.mood}:</span> {m.note}
                </p>
              ))}
            </div>
          )}
          {insightsData && (
            <div className="rounded-xl border border-teal-200/80 bg-teal-50/50 p-3.5 text-xs text-ink-700">
              <p className="flex items-center gap-1.5 font-semibold text-teal-800">
                <Sparkles size={13} /> AI Wellbeing Reflection
              </p>
              <p className="mt-1 leading-relaxed">{insightsData.summary}</p>
              {insightsData.highlights.length > 0 && (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-ink-600">
                  {insightsData.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              )}
              <p className="mt-1.5 font-medium text-teal-900">Next step: {insightsData.suggestion}</p>
            </div>
          )}
        </Card>
      )}

      {(data?.items ?? []).length === 0 && (
        <EmptyState
          icon={<HistoryIcon size={28} />}
          title="No sessions yet"
          description="When you talk to someone on VOXA, it shows up here with duration and feedback options."
          action={<Link to="/choose-conversation"><Button>Start your first conversation</Button></Link>}
        />
      )}

      <div className="space-y-3">
        {(data?.items ?? []).map((s) => {
          const peerProfile = s.memberId === user?.id ? s.host?.profile : s.member?.profile;
          const other =
            s.sessionType === 'COMMUNITY_VOICE'
              ? (peerProfile?.anonymousName ?? peerProfile?.displayName ?? 'Anonymous Peer')
              : (peerProfile?.displayName ?? peerProfile?.anonymousName ?? 'Session');
          const canGiveFeedback = s.status === 'COMPLETED';
          return (
            <Card key={s.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={other} />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink-900">{other}</p>
                    <p className="text-xs text-ink-300">
                      {s.sessionNumber} · {s.sessionType === 'PROFESSIONAL_CONSULTATION' ? 'Professional consultation' : 'Peer support'} · {timeAgo(s.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-ink-500">{s.durationSeconds > 0 ? formatDuration(s.durationSeconds) : '—'}</span>
                  <Badge tone={statusTone[s.status] ?? 'neutral'}>{s.status.toLowerCase().replace('_', ' ')}</Badge>
                  {canGiveFeedback && (
                    <Link to={`/sessions/${s.id}/feedback`}>
                      <Button size="sm" variant="outline" icon={<Star size={13} />}>Rate session</Button>
                    </Link>
                  )}
                  <Button size="sm" variant="ghost" icon={<MessageSquareWarning size={13} />} onClick={() => setReportSession(s)}>
                    Report
                  </Button>
                  <Button size="sm" variant="ghost" icon={<Ban size={13} />} onClick={() => setBlockTarget(s)}>
                    Block
                  </Button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Report modal */}
      <Modal open={!!reportSession} onClose={() => setReportSession(null)} title="Report this session">
        <div className="space-y-4">
          <Field label="What happened?" htmlFor="report-category">
            <Select id="report-category" value={reportCategory} onChange={(e) => setReportCategory(e.target.value)}>
              {reportCategories.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Describe it" htmlFor="report-desc" hint="Only our safety team sees this. Include what you are comfortable sharing.">
            <Textarea id="report-desc" rows={4} value={reportText} onChange={(e) => setReportText(e.target.value)} />
          </Field>
          {reportCategory === 'SAFETY_CONCERN' && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
              Safety concerns are escalated immediately. If someone may be in immediate danger, call 112 or Tele-MANAS 14416 now.
            </p>
          )}
          <Button className="w-full" onClick={() => void submitReport()} disabled={reportText.trim().length < 10}>
            Submit report
          </Button>
        </div>
      </Modal>

      {/* Block confirm */}
      <Modal open={!!blockTarget} onClose={() => setBlockTarget(null)} title="Block this person?">
        <p className="text-sm text-ink-500">
          They will not be able to call you, match with you, or see you in discovery. You can unblock later in settings.
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setBlockTarget(null)}>Cancel</Button>
          <Button variant="danger" className="flex-1" onClick={() => void confirmBlock()}>Block</Button>
        </div>
      </Modal>
    </div>
  );
}
