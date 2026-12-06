import { useQuery } from '@tanstack/react-query';
import { Wallet, TrendingUp, Landmark, Receipt } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, Card, PageLoader, StatCard } from '@/components/ui';
import { formatDate, formatINR } from '@/lib/utils';

interface EarningsData {
  summary: {
    grossCompleted: number;
    platformFee: number;
    netEarnings: number;
    paidOut: number;
    outstanding: number;
    commissionRate: number;
  };
  sessions: {
    id: string;
    bookingNumber: string;
    scheduledAt: string;
    status: string;
    amount: number;
    currency: string;
    client: string;
    paymentStatus: string | null;
  }[];
  payouts: {
    id: string;
    amount: number;
    netAmount: number;
    platformFee: number;
    status: string;
    periodStart: string;
    periodEnd: string;
    createdAt: string;
  }[];
}

export default function ProEarningsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['pro', 'earnings'],
    queryFn: () => api<EarningsData>('/api/v1/professionals/earnings'),
  });

  if (isLoading || !data) return <PageLoader />;

  const s = data.summary;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Earnings & payouts</h1>
        <p className="mt-1 text-ink-500">
          Gross from completed sessions, minus the {(s.commissionRate * 100).toFixed(0)}% platform fee. Payouts are
          transferred to your registered bank account.
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Earnings summary">
        <StatCard label="Gross (completed)" value={formatINR(s.grossCompleted)} icon={<TrendingUp size={18} />} />
        <StatCard label="Platform fee" value={`− ${formatINR(s.platformFee)}`} icon={<Receipt size={18} />} />
        <StatCard label="Net earnings" value={formatINR(s.netEarnings)} icon={<Wallet size={18} />} hint={`${formatINR(s.paidOut)} paid out so far`} />
        <StatCard label="Outstanding" value={formatINR(s.outstanding)} icon={<Landmark size={18} />} hint="In next payout cycle" />
      </section>

      <Card>
        <div className="border-b border-ink-900/8 px-5 py-4">
          <h2 className="font-display text-lg text-ink-900">Session revenue</h2>
        </div>
        {data.sessions.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-ink-300">No paid sessions yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-900/6 text-left text-xs uppercase tracking-wide text-ink-300">
                  <th className="px-5 py-3 font-medium">Client</th>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Booking</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-900/4">
                {data.sessions.map((sess) => (
                  <tr key={sess.id}>
                    <td className="px-5 py-3 font-medium text-ink-900">{sess.client}</td>
                    <td className="px-5 py-3 text-ink-500">{formatDate(sess.scheduledAt)}</td>
                    <td className="px-5 py-3 text-xs text-ink-300">{sess.bookingNumber}</td>
                    <td className="px-5 py-3">
                      <Badge tone={sess.status === 'COMPLETED' ? 'green' : sess.status === 'CONFIRMED' ? 'teal' : 'neutral'}>
                        {sess.status.toLowerCase()}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-ink-900">{formatINR(sess.amount, sess.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <div className="border-b border-ink-900/8 px-5 py-4">
          <h2 className="font-display text-lg text-ink-900">Payout history</h2>
        </div>
        {data.payouts.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-ink-300">No payouts yet — they appear after your first payout cycle.</p>
        ) : (
          <ul className="divide-y divide-ink-900/6">
            {data.payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
                <div>
                  <p className="text-sm font-medium text-ink-900">
                    {formatDate(p.periodStart)} – {formatDate(p.periodEnd)}
                  </p>
                  <p className="text-xs text-ink-300">Gross {formatINR(p.amount)} · fee {formatINR(p.platformFee)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-medium text-ink-900">{formatINR(p.netAmount)}</span>
                  <Badge tone={p.status === 'PAID' ? 'green' : p.status === 'FAILED' ? 'red' : 'amber'}>{p.status.toLowerCase()}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="rounded-2xl bg-cream-100 p-4 text-xs leading-relaxed text-ink-500">
        Payout timing, GST invoicing, and TDS deductions follow Indian regulations and your professional agreement.
        This panel shows platform-side records; reconcile with your bank statement for the final ledger.
      </p>
    </div>
  );
}
