import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FileClock } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, Card, PageLoader } from '@/components/ui';
import { AdminPageHeader } from '@/components/layout/AdminShell';
import { formatDateTime } from '@/lib/utils';

interface AuditItem {
  id: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  ipAddress?: string | null;
  details?: string | null;
  createdAt: string;
  admin?: { email: string } | null;
}

export default function AdminAuditLogsPage() {
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'audit-logs', page],
    queryFn: () =>
      api<{ items: AuditItem[]; pagination: { page: number; totalPages: number; total: number } }>(
        `/api/v1/admin/audit-logs?page=${page}`
      ),
  });

  if (isLoading) return <PageLoader />;

  const actionTone = (action: string): 'red' | 'amber' | 'teal' | 'neutral' => {
    if (action.includes('REJECT') || action.includes('DEACTIVATE')) return 'red';
    if (action.includes('APPROVE') || action.includes('VERIFY') || action.includes('ACTIVATE')) return 'teal';
    if (action.includes('REFUND') || action.includes('SUSPEND')) return 'amber';
    return 'neutral';
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Audit logs"
        subtitle="Every privileged administrative action, permanently recorded. Logs are append-only."
      />

      <Card>
        {(data?.items.length ?? 0) === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-300">No audit events yet — they appear as admins act.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-900/8 text-left text-xs uppercase tracking-wide text-ink-300">
                  <th className="px-5 py-3 font-medium">Time</th>
                  <th className="px-5 py-3 font-medium">Admin</th>
                  <th className="px-5 py-3 font-medium">Action</th>
                  <th className="px-5 py-3 font-medium">Target</th>
                  <th className="px-5 py-3 font-medium">IP</th>
                  <th className="px-5 py-3 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-900/5">
                {(data?.items ?? []).map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-ink-500">{formatDateTime(log.createdAt)}</td>
                    <td className="px-5 py-3 text-ink-500">{log.admin?.email ?? 'system'}</td>
                    <td className="px-5 py-3"><Badge tone={actionTone(log.action)}>{log.action.replace(/_/g, ' ').toLowerCase()}</Badge></td>
                    <td className="px-5 py-3 font-mono text-xs text-ink-500">
                      {log.targetType}
                      {log.targetId ? ` · ${log.targetId.slice(0, 8)}…` : ''}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-ink-300">{log.ipAddress ?? '—'}</td>
                    <td className="max-w-xs truncate px-5 py-3 text-xs text-ink-500" title={log.details ?? undefined}>
                      {log.details ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.pagination.totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 border-t border-ink-900/6 py-3">
            <button className="text-sm text-ink-500 disabled:opacity-40" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Prev</button>
            <span className="text-sm text-ink-500">Page {data.pagination.page} of {data.pagination.totalPages} · {data.pagination.total} events</span>
            <button className="text-sm text-ink-500 disabled:opacity-40" disabled={page >= data.pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Next →</button>
          </div>
        )}
      </Card>
    </div>
  );
}
