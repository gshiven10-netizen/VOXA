import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { History as HistoryIcon, CalendarDays } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, Card, PageLoader, Select } from '@/components/ui';
import { AdminPageHeader, AdminTable } from '@/components/layout/AdminShell';
import { formatDateTime, formatDuration, formatINR } from '@/lib/utils';
import type { CallSession, Booking } from '@/types';

const tone: Record<string, 'teal' | 'amber' | 'red' | 'neutral' | 'green'> = {
  REQUESTED: 'amber', PENDING_ACCEPTANCE: 'amber', ACCEPTED: 'teal', CONNECTING: 'teal', ACTIVE: 'green',
  COMPLETED: 'neutral', CANCELLED: 'neutral', DECLINED: 'red', NO_SHOW: 'red', FAILED: 'red',
  CONFIRMED: 'green', PENDING: 'amber', RESCHEDULED: 'teal',
};

export default function AdminSessionsPage() {
  const [bookingStatus, setBookingStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data: sessions, isLoading: loadingSessions } = useQuery({
    queryKey: ['admin', 'sessions'],
    queryFn: () => api<{ items: (CallSession & { member: { email: string }; host: { email: string } })[] }>('/api/v1/admin/sessions'),
  });

  const { data: bookings, isLoading: loadingBookings } = useQuery({
    queryKey: ['admin', 'bookings', bookingStatus, page],
    queryFn: () =>
      api<{ items: Booking[]; pagination: { page: number; totalPages: number; total: number } }>(
        `/api/v1/admin/bookings?page=${page}${bookingStatus ? `&status=${bookingStatus}` : ''}`
      ),
  });

  if (loadingSessions || loadingBookings) return <PageLoader />;

  return (
    <div className="space-y-8">
      <AdminPageHeader title="Sessions & bookings" subtitle="Operational metadata only — conversation content is never stored or displayed." />

      <Card>
        <div className="border-b border-ink-900/8 px-5 py-4">
          <h2 className="font-display text-lg text-ink-900">Recent call sessions</h2>
        </div>
        <AdminTable headers={['Session', 'Type', 'Member', 'Host', 'Duration', 'Status']} empty={(sessions?.items.length ?? 0) === 0}>
          {(sessions?.items ?? []).slice(0, 20).map((s) => (
            <tr key={s.id}>
              <td className="px-5 py-3 font-mono text-xs text-ink-500">{s.sessionNumber}</td>
              <td className="px-5 py-3 text-ink-500">{s.sessionType === 'PROFESSIONAL_CONSULTATION' ? 'Consultation' : s.sessionType === 'PEER_SUPPORT' ? 'Peer support' : 'Community'}</td>
              <td className="px-5 py-3 text-ink-500">{s.member?.email}</td>
              <td className="px-5 py-3 text-ink-500">{s.host?.email}</td>
              <td className="px-5 py-3 text-ink-500">{s.durationSeconds > 0 ? formatDuration(s.durationSeconds) : '—'}</td>
              <td className="px-5 py-3"><Badge tone={tone[s.status] ?? 'neutral'}>{s.status.toLowerCase()}</Badge></td>
            </tr>
          ))}
        </AdminTable>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-900/8 px-5 py-4">
          <h2 className="flex items-center gap-2 font-display text-lg text-ink-900"><CalendarDays size={17} className="text-teal-600" /> Bookings</h2>
          <Select value={bookingStatus} onChange={(e) => { setBookingStatus(e.target.value); setPage(1); }} className="max-w-44" aria-label="Filter bookings">
            <option value="">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="NO_SHOW">No-show</option>
          </Select>
        </div>
        <AdminTable
          headers={['Booking', 'Client', 'Professional', 'Scheduled', 'Price', 'Payment', 'Status']}
          empty={(bookings?.items.length ?? 0) === 0}
        >
          {(bookings?.items ?? []).map((b) => (
            <tr key={b.id}>
              <td className="px-5 py-3 font-mono text-xs text-ink-500">{b.bookingNumber}</td>
              <td className="px-5 py-3 text-ink-500">{(b as unknown as { member?: { email?: string } }).member?.email ?? '—'}</td>
              <td className="px-5 py-3 text-ink-500">{(b as unknown as { professionalProfile?: { user?: { email?: string } } }).professionalProfile?.user?.email ?? '—'}</td>
              <td className="px-5 py-3 text-ink-500">{formatDateTime(b.scheduledAt)}</td>
              <td className="px-5 py-3 font-medium text-ink-900">{formatINR(b.price, b.currency)}</td>
              <td className="px-5 py-3">
                {b.payment ? (
                  <Badge tone={b.payment.status === 'CAPTURED' ? 'green' : b.payment.status === 'REFUNDED' ? 'neutral' : 'amber'}>
                    {b.payment.status.toLowerCase()}
                  </Badge>
                ) : (
                  <span className="text-xs text-ink-300">none</span>
                )}
              </td>
              <td className="px-5 py-3"><Badge tone={tone[b.status] ?? 'neutral'}>{b.status.toLowerCase()}</Badge></td>
            </tr>
          ))}
        </AdminTable>
        {bookings && bookings.pagination.totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 border-t border-ink-900/6 py-3">
            <button className="text-sm text-ink-500 disabled:opacity-40" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Prev</button>
            <span className="text-sm text-ink-500">Page {bookings.pagination.page} of {bookings.pagination.totalPages}</span>
            <button className="text-sm text-ink-500 disabled:opacity-40" disabled={page >= bookings.pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Next →</button>
          </div>
        )}
      </Card>

      <p className="flex items-center gap-2 rounded-2xl bg-cream-100 p-4 text-xs text-ink-500">
        <HistoryIcon size={14} className="shrink-0 text-teal-600" />
        Staff views deliberately exclude conversation content, transcripts, and participant audio — by design.
      </p>
    </div>
  );
}
