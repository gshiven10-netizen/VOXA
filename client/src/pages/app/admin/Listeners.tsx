import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Headphones, CheckCircle2, XCircle, PauseCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, EmptyState, PageLoader } from '@/components/ui';
import { AdminPageHeader } from '@/components/layout/AdminShell';

interface ListenerApplication {
  id: string;
  bio: string;
  topics: string[];
  languages: string[];
  approvalStatus: string;
  totalSessions: number;
  guidelinesAcceptedAt: string | null;
  createdAt: string;
  user: { email: string; profile?: { displayName?: string; city?: string } | null };
}

export default function AdminListenersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'listener-applications'],
    queryFn: () => api<{ items: ListenerApplication[] }>('/api/v1/admin/listener-applications'),
  });

  const decide = async (id: string, decision: 'APPROVE' | 'REJECT' | 'SUSPEND') => {
    setBusyId(id);
    try {
      await api(`/api/v1/admin/listeners/${id}/approval`, { method: 'PUT', body: { decision } });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      toast(`Application ${decision.toLowerCase()}d. The listener has been notified.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update application.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) return <PageLoader />;

  const items = data?.items ?? [];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Listener applications"
        subtitle="Approve only after the guidelines acknowledgement. Listeners are peer supporters, never clinicians."
      />

      {items.length === 0 ? (
        <EmptyState icon={<Headphones size={26} />} title="No pending applications" description="New listener applications appear here for review." />
      ) : (
        <div className="space-y-4">
          {items.map((l) => (
            <Card key={l.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <Avatar name={l.user.profile?.displayName} />
                  <div className="min-w-0">
                    <p className="font-medium text-ink-900">{l.user.profile?.displayName ?? 'Applicant'}</p>
                    <p className="text-xs text-ink-300">{l.user.email}{l.user.profile?.city ? ` · ${l.user.profile.city}` : ''}</p>
                    <p className="mt-2 max-w-xl text-sm text-ink-500">{l.bio}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {l.topics.map((t) => (
                        <span key={t} className="rounded-full bg-cream-100 px-2 py-0.5 text-[11px] text-ink-500">{t}</span>
                      ))}
                      <span className="rounded-full bg-cream-100 px-2 py-0.5 text-[11px] text-ink-500">{l.languages.join(', ')}</span>
                    </div>
                    <p className="mt-2 text-xs">
                      {l.guidelinesAcceptedAt ? (
                        <Badge tone="green">Guidelines acknowledged</Badge>
                      ) : (
                        <Badge tone="amber">Guidelines NOT yet acknowledged</Badge>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={l.approvalStatus === 'APPROVED' ? 'green' : l.approvalStatus === 'SUSPENDED' ? 'red' : 'amber'}>
                    {l.approvalStatus.toLowerCase()}
                  </Badge>
                  <Button size="sm" icon={<CheckCircle2 size={14} />} loading={busyId === l.id} onClick={() => void decide(l.id, 'APPROVE')}>
                    Approve
                  </Button>
                  <Button size="sm" variant="outline" icon={<PauseCircle size={14} />} disabled={busyId === l.id} onClick={() => void decide(l.id, 'SUSPEND')}>
                    Suspend
                  </Button>
                  <Button size="sm" variant="danger" icon={<XCircle size={14} />} disabled={busyId === l.id} onClick={() => void decide(l.id, 'REJECT')}>
                    Reject
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
