import { useQuery } from '@tanstack/react-query';
import { Bell, PhoneOff, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useCall } from '@/hooks/useCall';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, EmptyState, PageLoader } from '@/components/ui';
import { timeAgo } from '@/lib/utils';
import type { CallSession } from '@/types';

export default function ListenerRequestsPage() {
  const { call, acceptCall } = useCall();
  const { toast } = useToast();

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['listener-requests'],
    queryFn: () => api<{ items: CallSession[] }>('/api/v1/calls/user/history?status=REQUESTED'),
    refetchInterval: 10_000,
  });

  const pending = (data?.items ?? []).filter((s) => s.status === 'REQUESTED');

  const answer = async (s: CallSession) => {
    // Open the call overlay in receiver mode; the accept handshake happens there.
    try {
      const full = await api<CallSession>(`/api/v1/calls/${s.id}`);
      // Reuse the incoming-call path: set the call context manually via a
      // synthetic event through the socket-connected session.
      window.dispatchEvent(
        new CustomEvent('voxa:incoming-call', {
          detail: { session: full, fromName: full.member?.profile?.anonymousName ?? 'A member' },
        })
      );
    } catch {
      toast('Could not load the session.', 'error');
    }
  };

  const decline = async (s: CallSession) => {
    try {
      await api(`/api/v1/calls/${s.id}/status`, { method: 'PUT', body: { status: 'DECLINED' } });
      toast('Request declined.', 'info');
      void refetch();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not decline.', 'error');
    }
  };

  if (isLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Incoming requests</h1>
        <p className="mt-1 text-ink-500">
          Members waiting for you {isFetching && <span className="text-ink-300">· refreshing…</span>}
        </p>
      </div>

      {pending.length === 0 ? (
        <EmptyState
          icon={<Bell size={28} />}
          title="No pending requests"
          description="When a member requests a call or match with you, it rings here and on your device instantly."
        />
      ) : (
        <div className="space-y-3">
          {pending.map((s) => {
            const memberName = s.member?.profile?.anonymousName ?? s.member?.profile?.displayName ?? 'Member';
            return (
              <Card key={s.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <span className="absolute inset-0 rounded-full bg-teal-500/40 animate-pulse-ring" />
                      <Avatar name={memberName} />
                    </div>
                    <div>
                      <p className="font-medium text-ink-900">{memberName}</p>
                      <p className="text-xs text-ink-300">
                        {s.category?.name ?? 'Peer support'} · requested {timeAgo(s.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => void decline(s)} icon={<PhoneOff size={15} />}>
                      Decline
                    </Button>
                    <Button onClick={() => void answer(s)} icon={<CheckCircle2 size={15} />} disabled={!!call}>
                      Accept & connect
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <p className="rounded-2xl bg-cream-100 p-4 text-xs leading-relaxed text-ink-500">
        Requests expire if unanswered. Accepting opens the secure call — the member only sees your listener name, never
        your personal details.
      </p>
    </div>
  );
}
