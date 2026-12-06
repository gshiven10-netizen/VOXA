import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CreditCard, Download, RotateCcw, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Badge, Button, Card, EmptyState, Field, Modal, PageLoader, Textarea } from '@/components/ui';
import { formatDateTime, formatINR } from '@/lib/utils';
import type { Payment } from '@/types';

const payTone: Record<string, 'teal' | 'amber' | 'red' | 'neutral' | 'green'> = {
  PENDING: 'amber', AUTHORIZED: 'teal', CAPTURED: 'green', FAILED: 'red', REFUNDED: 'neutral',
};

export default function PaymentsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [refundPayment, setRefundPayment] = useState<Payment | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['payments', 'my'],
    queryFn: () => api<{ items: Payment[] }>('/api/v1/payments/my'),
  });

  const requestRefund = async () => {
    if (!refundPayment) return;
    setSubmitting(true);
    try {
      await api('/api/v1/payments/refund-request', {
        method: 'POST',
        body: { paymentId: refundPayment.id, reason: refundReason },
      });
      toast('Refund request submitted for review.', 'success');
      setRefundPayment(null);
      setRefundReason('');
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not request refund.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Payments & receipts</h1>
        <p className="mt-1 text-ink-500">
          Professional session payments. Card details never touch VOXA — they are handled entirely by the payment provider.
        </p>
      </div>

      {(data?.items ?? []).length === 0 && (
        <EmptyState
          icon={<CreditCard size={28} />}
          title="No payments yet"
          description="Peer support is free. Professional consultations you pay for will appear here with receipts."
          action={<Button variant="outline" onClick={() => window.location.assign('/explore/professionals')}>Browse professionals</Button>}
        />
      )}

      <div className="space-y-3">
        {(data?.items ?? []).map((p) => (
          <Card key={p.id} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-ink-900">{p.booking?.professionalProfile?.user.profile?.displayName ?? 'VOXA session'}</p>
                  <Badge tone={payTone[p.status] ?? 'neutral'}>{p.status.toLowerCase()}</Badge>
                  {p.isDemo && <Badge tone="amber">Demo transaction</Badge>}
                </div>
                <p className="mt-1 text-xs text-ink-300">
                  {p.paymentNumber} · {p.provider.replace('_', ' ')} · {formatDateTime(p.createdAt)}
                </p>
                {p.booking && (
                  <p className="mt-1 text-sm text-ink-500">
                    Session on {formatDateTime(p.booking.scheduledAt)} ({p.booking.professionalProfile?.title ?? 'consultation'})
                  </p>
                )}
                {p.refunds && p.refunds.length > 0 && (
                  <p className="mt-1.5 text-xs text-ink-500">
                    Refund: {p.refunds[p.refunds.length - 1].status.toLowerCase()} · {formatINR(p.refunds[p.refunds.length - 1].amount, p.refunds[p.refunds.length - 1].currency)}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <p className="font-display text-xl text-ink-900">{formatINR(p.amount, p.currency)}</p>
                <div className="flex gap-2">
                  {p.status === 'CAPTURED' && !p.refunds?.some((r) => r.status !== 'REJECTED') && (
                    <Button size="sm" variant="ghost" icon={<RotateCcw size={13} />} onClick={() => setRefundPayment(p)}>
                      Request refund
                    </Button>
                  )}
                  {p.status === 'CAPTURED' && (
                    <Button size="sm" variant="outline" icon={<Download size={13} />} onClick={() => window.print()}>
                      Receipt
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={!!refundPayment} onClose={() => setRefundPayment(null)} title="Request a refund">
        <div className="space-y-4">
          <p className="text-sm text-ink-500">
            Refunds for {refundPayment && formatINR(refundPayment.amount, refundPayment.currency)} are reviewed by our
            team and processed back to the original payment method.
          </p>
          <Field label="Why are you requesting it?" htmlFor="refund-reason">
            <Textarea id="refund-reason" rows={3} value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="e.g. Professional cancelled after payment, charged twice…" />
          </Field>
          <Button className="w-full" onClick={() => void requestRefund()} loading={submitting} disabled={refundReason.trim().length < 5}>
            Submit refund request
          </Button>
        </div>
      </Modal>

      <p className="flex items-center gap-2 rounded-2xl bg-cream-100 p-4 text-xs text-ink-500">
        <ShieldCheck size={15} className="shrink-0 text-teal-600" />
        Payments are verified server-side. We never mark a booking as paid until the provider confirms it. Demo-mode
        payments are simulated and always labelled.
      </p>
    </div>
  );
}
