import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { History as HistoryIcon } from 'lucide-react';
import { api } from '@/lib/api';
import { Avatar, Badge, Card, EmptyState, PageLoader, Select } from '@/components/ui';
import { formatDuration, timeAgo } from '@/lib/utils';
import type { CallSession } from '@/types';

const tone: Record<string, 'teal' | 'amber' | 'red' | 'neutral' | 'green'> = {
  REQUESTED: 'amber', PENDING_ACCEPTANCE: 'amber', ACCEPTED: 'teal', CONNECTING: 'teal', ACTIVE: 'green',
  COMPLETED: 'neutral', CANCELLED: 'neutral', DECLINED: 'red', NO_SHOW: 'red', FAILED: 'red',
};

export default function ListenerSessionsPage() {
  const [filter, setFilter] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['listener-sessions', filter],
    queryFn: () => api<{ items: CallSession[] }>(`/api/v1/calls/user/history${filter ? `?status=${filter}` : ''}`),
  });

  if (isLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-ink-900">My sessions</h1>
          <p className="mt-1 text-ink-500">Members appear by anonymous name. Conversation content is never stored.</p>
        </div>
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="max-w-44" aria-label="Filter sessions">
          <option value="">All</option>
          <option value="COMPLETED">Completed</option>
          <option value="DECLINED">Declined</option>
        </Select>
      </div>

      {(data?.items ?? []).length === 0 && (
        <EmptyState icon={<HistoryIcon size={28} />} title="No sessions yet" description="Go online from the dashboard and members will find you." />
      )}

      <div className="space-y-3">
        {(data?.items ?? []).map((s) => {
          const memberName = s.member?.profile?.anonymousName ?? s.member?.profile?.displayName ?? 'Member';
          return (
            <Card key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3">
                <Avatar name={memberName} size="sm" />
                <div>
                  <p className="text-sm font-medium text-ink-900">{memberName}</p>
                  <p className="text-xs text-ink-300">{s.sessionNumber} · {timeAgo(s.createdAt)}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-ink-500">{s.durationSeconds > 0 ? formatDuration(s.durationSeconds) : '—'}</span>
                <Badge tone={tone[s.status] ?? 'neutral'}>{s.status.toLowerCase()}</Badge>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
