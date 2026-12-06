import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AudioWaveform, Phone, X, Clock } from 'lucide-react';
import { api } from '@/lib/api';
import { useCall } from '@/hooks/useCall';
import { useToast } from '@/hooks/useToast';
import { Button, Card, Spinner } from '@/components/ui';
import type { AnonymousPeerSummary, CallSession } from '@/types';

interface MatchStatus {
  matchRequest: {
    id: string;
    status: 'WAITING' | 'MATCHED' | 'CANCELLED' | 'EXPIRED';
    preferredLanguage: string;
    matchedListener?: { userId: string; user?: { profile?: { anonymousName?: string; displayName?: string } } };
  };
  callSession: CallSession | null;
  peerSummary?: AnonymousPeerSummary | null;
}

export default function MatchingQueuePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const requestId = params.get('requestId');
  const { startCall } = useCall();
  const { toast } = useToast();
  const [waited, setWaited] = useState(0);

  const { data, refetch } = useQuery({
    queryKey: ['matching', requestId],
    queryFn: () => api<MatchStatus>(`/api/v1/matching/status/${requestId}`),
    enabled: !!requestId,
    refetchInterval: 5000,
  });

  useEffect(() => {
    const t = window.setInterval(() => setWaited((w) => w + 5), 5000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    // If matched (a listener accepted), offer the call.
    if (data?.matchRequest.status === 'MATCHED' && data.callSession) {
      void refetch();
    }
  }, [data?.matchRequest.status, data?.callSession, refetch]);

  const cancel = async () => {
    try {
      await api(`/api/v1/matching/cancel/${requestId}`, { method: 'POST' });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast('Match request cancelled.', 'info');
      navigate('/choose-conversation');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not cancel.', 'error');
    }
  };

  if (!requestId) {
    return (
      <Card className="p-8 text-center">
        <p className="text-ink-500">No active match request.</p>
        <Button className="mt-4" onClick={() => navigate('/choose-conversation')}>Start a conversation</Button>
      </Card>
    );
  }

  const waiting = data?.matchRequest.status === 'WAITING';
  const matched = data?.matchRequest.status === 'MATCHED';
  const cancelled = data?.matchRequest.status === 'CANCELLED';

  const listenerName =
    data?.peerSummary?.alias ??
    data?.matchRequest.matchedListener?.user?.profile?.anonymousName ??
    data?.matchRequest.matchedListener?.user?.profile?.displayName ??
    'an anonymous peer';

  return (
    <div className="mx-auto max-w-lg">
      <Card className="p-8 text-center">
        {waiting && (
          <>
            <div className="relative mx-auto h-20 w-20">
              <span className="absolute inset-0 rounded-full bg-teal-500/40 animate-pulse-ring" />
              <span className="flex h-20 w-20 items-center justify-center rounded-full bg-teal-600 text-white">
                <AudioWaveform size={30} aria-hidden />
              </span>
            </div>
            <h1 className="mt-6 font-display text-2xl text-ink-900">Finding the right listener…</h1>
            <p className="mx-auto mt-2 max-w-sm text-sm text-ink-500">
              We are matching you with someone available who fits your language and category. You can safely leave this
              page — we will notify you.
            </p>
            <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-ink-300">
              <Clock size={12} /> Waiting {Math.floor(waited / 60)}m {waited % 60}s
            </p>
            <div className="mt-6 flex justify-center gap-2">
              <Button variant="outline" onClick={() => void cancel()} icon={<X size={15} />}>Cancel request</Button>
              <Button variant="ghost" onClick={() => navigate('/explore/listeners')}>Browse listeners meanwhile</Button>
            </div>
            <div className="mt-8 rounded-2xl bg-cream-100 p-4 text-left text-xs leading-relaxed text-ink-500">
              <p className="font-semibold text-ink-700">While you wait</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>Tele-MANAS 24/7 (Govt of India): 14416 — free, 20+ languages</li>
                <li>KIRAN helpline: 1800-599-0019</li>
                <li><Link to="/crisis-support" className="text-teal-700 underline">All crisis resources</Link></li>
              </ul>
            </div>
          </>
        )}

        {matched && (
          <>
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <Phone size={26} aria-hidden />
            </span>
            <h1 className="mt-5 font-display text-2xl text-ink-900">Matched with {listenerName}!</h1>
            <p className="mt-2 text-sm text-ink-500">Your call is ready. Start whenever you are.</p>
            <Button
              size="lg"
              className="mt-6"
              icon={<Phone size={17} />}
              onClick={async () => {
                try {
                  const hostId = data?.matchRequest.matchedListener?.userId ?? data?.callSession?.hostId;
                  if (!hostId) return;
                  await startCall({
                    hostId,
                    hostName: listenerName,
                    sessionType: data?.callSession?.sessionType ?? 'PEER_SUPPORT',
                    existingSession: data?.callSession ?? undefined,
                    isRandomMatch: !data?.matchRequest.matchedListener,
                    peerSummary: data?.peerSummary ?? undefined,
                  });
                } catch (err) {
                  toast(err instanceof Error ? err.message : 'Could not start the call.', 'error');
                }
              }}
            >
              Start the call
            </Button>
          </>
        )}

        {cancelled && (
          <>
            <h1 className="font-display text-2xl text-ink-900">Request cancelled</h1>
            <Button className="mt-5" onClick={() => navigate('/choose-conversation')}>Try again</Button>
          </>
        )}

        {!data && (
          <div className="flex justify-center py-6"><Spinner /></div>
        )}
      </Card>
    </div>
  );
}
