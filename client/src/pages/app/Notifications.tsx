import { useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useMyNotifications } from '@/hooks/useNotifications';
import { useToast } from '@/hooks/useToast';
import { Badge, Button, Card, EmptyState, PageLoader } from '@/components/ui';
import { timeAgo } from '@/lib/utils';
import { cn } from '@/lib/utils';
import type { Notification } from '@/types';

const typeTone: Record<string, 'teal' | 'amber' | 'red' | 'neutral' | 'green' | 'lavender'> = {
  CALL_INCOMING: 'teal',
  CALL_ACCEPTED: 'green',
  CALL_DECLINED: 'neutral',
  BOOKING_CONFIRMED: 'green',
  BOOKING_REMINDER: 'amber',
  VERIFICATION_UPDATE: 'lavender',
  SAFETY_ALERT: 'red',
  SYSTEM: 'neutral',
};

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const { data, isLoading } = useMyNotifications(page);

  const markAll = async () => {
    await api('/api/v1/notifications/read-all', { method: 'POST', body: {} });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    toast('All notifications marked as read.', 'info');
  };

  const markOne = async (n: Notification) => {
    if (n.isRead) return;
    await api(`/api/v1/notifications/${n.id}/read`, { method: 'POST' });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  if (isLoading) return <PageLoader />;

  const totalPages = data?.pagination.totalPages ?? 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-ink-900">Notifications</h1>
          <p className="mt-1 text-ink-500">
            {data?.unreadCount ?? 0} unread · call requests, bookings, and updates. Previews never contain conversation content.
          </p>
        </div>
        {(data?.unreadCount ?? 0) > 0 && (
          <Button variant="outline" size="sm" onClick={() => void markAll()} icon={<CheckCheck size={14} />}>
            Mark all read
          </Button>
        )}
      </div>

      {(data?.items ?? []).length === 0 && (
        <EmptyState icon={<Bell size={28} />} title="Nothing here yet" description="Notifications about calls, bookings, and verification will appear here." />
      )}

      <div className="space-y-2">
        {(data?.items ?? []).map((n) => (
          <button
            key={n.id}
            onClick={() => void markOne(n)}
            className={cn(
              'block w-full rounded-2xl border px-5 py-4 text-left transition-colors',
              n.isRead ? 'border-ink-900/8 bg-white' : 'border-teal-600/30 bg-teal-50/60'
            )}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {!n.isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-teal-600" aria-label="Unread" />}
                <p className={cn('text-sm', n.isRead ? 'text-ink-700' : 'font-semibold text-ink-900')}>{n.title}</p>
                <Badge tone={typeTone[n.type] ?? 'neutral'}>{n.type.replace(/_/g, ' ').toLowerCase()}</Badge>
              </div>
              <span className="shrink-0 text-xs text-ink-300">{timeAgo(n.createdAt)}</span>
            </div>
            <p className="mt-1.5 text-sm text-ink-500">{n.message}</p>
          </button>
        ))}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span className="text-sm text-ink-500">Page {page} of {totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
