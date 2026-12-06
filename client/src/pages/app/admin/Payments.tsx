import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CreditCard, RotateCcw, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Badge, Button, Card, EmptyState, PageLoader } from '@/components/ui';
import { AdminPageHeader } from '@/components/layout/AdminShell';
import { formatDateTime, formatINR } from '@/lib/utils';

interface AdminPayment {
  id: string;
  paymentNumber: string;
  amount: number;
  currency: string;
  status: string;
  provider: string;
  providerPaymentId?: string | null;
  createdAt: string;
  user: { email: string; profile?: { displayName?: string } | null };
  booking?: { bookingNumber: string; scheduledAt: string } | null;
  refunds: { id: string; amount: number; currency: string; reason: string; status: string; createdAt: string }[];
}

export default function AdminPaymentsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'payments'],
    queryFn: () => api<{ items: AdminPayment[] }>('/api/v1/admin/payments'),
    refetchInterval: 30_000,
  });

  const decideRefund = async (refundId: string, decision: 'APPROVE' | 'REJECT') => {
    setBusyId(refundId);
    try {
      await api(`/api/v1/admin/refunds/${refundId}`, { method: 'PUT', body: { decision } });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      toast(`Refund ${decision.toLowerCase()}d.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not process refund.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) return <PageLoader />;

  const items = data?.items ?? [];
  const pendingRefunds = items.flatMap((p) => p.refunds.filter((r) => r.status === 'REQUESTED').map((r) => ({ payment: p, refund: r })));

  return (
    <div className="space-y-6">
      <AdminPageHeader title="Payments & refunds" subtitle="Transactions across the platform. Demo transactions are always labelled." />

      {pendingRefunds.length > 0 && (
        <Card className="border-amber-200 bg-amber-50 p-5">
          <p className="mb-3 flex items-center gap-2 text-sm font-medium text-amber-800">
            <RotateCcw size={15} /> {pendingRefunds.length} refund request{pendingRefunds.length > 1 ? 's' : ''} awaiting decision
          </p>
          <div className="space-y-2">
            {pendingRefunds.map(({ payment, refund }) => (
              <div key={refund.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-4 py-3">
                <div className="text-sm">
                  <p className="font-medium text-ink-900">{formatINR(refund.amount, refund.currency)} · {payment.paymentNumber}</p>
                  <p className="text-xs text-ink-500">{refund.reason} — {payment.user.email}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" icon={<XCircle size={13} />} loading={busyId === refund.id} onClick={() => void decideRefund(refund.id, 'REJECT')}>
                    Reject
                  </Button>
                  <Button size="sm" icon={<CheckCircle2 size={13} />} loading={busyId === refund.id} onClick={() => void decideRefund(refund.id, 'APPROVE')}>
                    Approve refund
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        {items.length === 0 ? (
          <EmptyState icon={<CreditCard size={26} />} title="No payments yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-900/8 text-left text-xs uppercase tracking-wide text-ink-300">
                  <th className="px-5 py-3 font-medium">Payment</th>
                  <th className="px-5 py-3 font-medium">User</th>
                  <th className="px-5 py-3 font-medium">Booking</th>
                  <th className="px-5 py-3 font-medium">Provider</th>
                  <th className="px-5 py-3 font-medium">Refunds</th>
                  <th className="px-5 py-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-900/5">
                {items.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3">
                      <p className="font-mono text-xs text-ink-500">{p.paymentNumber}</p>
                      <p className="text-xs text-ink-300">{formatDateTime(p.createdAt)}</p>
                    </td>
                    <td className="px-5 py-3 text-ink-500">{p.user.email}</td>
                    <td className="px-5 py-3 font-mono text-xs text-ink-500">{p.booking?.bookingNumber ?? '—'}</td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={p.provider === 'DEMO_PAY' ? 'amber' : 'neutral'}>{p.provider.replace('_', ' ').toLowerCase()}</Badge>
                        <Badge tone={p.status === 'CAPTURED' ? 'green' : p.status === 'REFUNDED' ? 'neutral' : p.status === 'FAILED' ? 'red' : 'amber'}>
                          {p.status.toLowerCase()}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-ink-500">
                      {p.refunds.length === 0 ? '—' : p.refunds.map((r) => `${formatINR(r.amount)} ${r.status.toLowerCase()}`).join(', ')}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-ink-900">{formatINR(p.amount, p.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
