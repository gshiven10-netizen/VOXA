import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { History as HistoryIcon, MessageSquareWarning, Ban, Star } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, EmptyState, Field, Modal, PageLoader, Select, Textarea } from '@/components/ui';
import { formatDuration, timeAgo } from '@/lib/utils';
import type { CallSession } from '@/types';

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
