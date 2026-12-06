import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Search, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, EmptyState, Input, PageLoader, Select } from '@/components/ui';
import { AdminPageHeader, AdminTable } from '@/components/layout/AdminShell';
import { formatDate } from '@/lib/utils';
import type { Role } from '@/types';

interface AdminUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  profile?: { displayName?: string; anonymousName?: string; city?: string } | null;
}

export default function AdminUsersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  const query = new URLSearchParams({ page: String(page) });
  if (q) query.set('q', q);
  if (role) query.set('role', role);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'users', query.toString()],
    queryFn: () => api<{ items: AdminUser[]; pagination: { page: number; totalPages: number; total: number } }>(`/api/v1/admin/users?${query.toString()}`),
  });

  const toggleActive = async (u: AdminUser) => {
    setBusyId(u.id);
    try {
      await api(`/api/v1/admin/users/${u.id}/status`, { method: 'PUT', body: { isActive: !u.isActive } });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      toast(`${u.email} ${u.isActive ? 'deactivated' : 'reactivated'}.`, 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update user.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const roleTone: Record<string, 'teal' | 'lavender' | 'amber' | 'neutral'> = {
    MEMBER: 'neutral', LISTENER: 'teal', THERAPIST: 'lavender', ADMIN: 'amber',
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader title="User management" subtitle="All accounts. Deactivation signs users out and hides them from matching." />

      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" aria-hidden />
          <Input className="pl-9" placeholder="Search email or name…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search users" />
        </div>
        <Select value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} aria-label="Filter by role">
          <option value="">All roles</option>
          <option value="MEMBER">Members</option>
          <option value="LISTENER">Listeners</option>
          <option value="THERAPIST">Professionals</option>
          <option value="ADMIN">Admins</option>
        </Select>
      </Card>

      <Card>
        {isLoading ? (
          <PageLoader />
        ) : (data?.items.length ?? 0) === 0 ? (
          <EmptyState icon={<Users size={26} />} title="No users found" description="Try a different search or role filter." />
        ) : (
          <AdminTable headers={['User', 'Role', 'Status', 'Joined', 'Actions']}>
            {(data?.items ?? []).map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <Avatar name={u.profile?.displayName ?? u.email} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink-900">{u.profile?.displayName ?? '—'}</p>
                      <p className="truncate text-xs text-ink-300">{u.email}{u.profile?.city ? ` · ${u.profile.city}` : ''}</p>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3.5"><Badge tone={roleTone[u.role] ?? 'neutral'}>{u.role.toLowerCase()}</Badge></td>
                <td className="px-5 py-3.5">
                  <Badge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'active' : 'deactivated'}</Badge>
                </td>
                <td className="px-5 py-3.5 text-ink-500">{formatDate(u.createdAt)}</td>
                <td className="px-5 py-3.5">
                  <Button size="sm" variant={u.isActive ? 'outline' : 'primary'} loading={busyId === u.id} onClick={() => void toggleActive(u)}>
                    {u.isActive ? 'Deactivate' : 'Reactivate'}
                  </Button>
                </td>
              </tr>
            ))}
          </AdminTable>
        )}
      </Card>

      {data && data.pagination.totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span className="text-sm text-ink-500">Page {page} of {data.pagination.totalPages} · {data.pagination.total} users</span>
          <Button variant="outline" size="sm" disabled={page >= data.pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
