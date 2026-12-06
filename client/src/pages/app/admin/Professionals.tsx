import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ShieldCheck, BadgeCheck, FileWarning, RefreshCcw } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, EmptyState, PageLoader, Select, Field, Modal, Textarea } from '@/components/ui';
import { AdminPageHeader } from '@/components/layout/AdminShell';
import type { ProfessionalCredential } from '@/types';

interface ProApplication {
  id: string;
  title: string;
  professionalBio: string;
  specializations: string[];
  languages: string[];
  licenseNumber: string | null;
  councilName: string | null;
  experienceYears: number;
  consultationFee: number;
  currency: string;
  verificationStatus: string;
  user: { email: string; profile?: { displayName?: string } | null };
  credentials: ProfessionalCredential[];
}

export default function AdminProfessionalsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [status, setStatus] = useState('PENDING');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesFor, setNotesFor] = useState<ProApplication | null>(null);
  const [notes, setNotes] = useState('');
  const [decide, setDecide] = useState<'VERIFY' | 'REJECT' | 'REQUEST_CORRECTION'>('VERIFY');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'pro-verifications', status],
    queryFn: () => api<{ items: ProApplication[] }>(`/api/v1/admin/professional-verifications?status=${status}`),
  });

  const openDecision = (pro: ProApplication, d: 'VERIFY' | 'REJECT' | 'REQUEST_CORRECTION') => {
    setDecide(d);
    setNotes('');
    setNotesFor(pro);
  };

  const submitDecision = async () => {
    if (!notesFor) return;
    setBusyId(notesFor.id);
    try {
      await api(`/api/v1/admin/professionals/${notesFor.id}/verification`, {
        method: 'PUT',
        body: { decision: decide, notes: notes || undefined },
      });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      toast(`Verification ${decide === 'VERIFY' ? 'granted' : decide.toLowerCase().replace('_', ' ')}d.`, 'success');
      setNotesFor(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update verification.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) return <PageLoader />;

  const items = data?.items ?? [];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Professional verification"
        subtitle="Check licence numbers against the council register before verifying. Verification gates all bookings."
        action={
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-52" aria-label="Filter by status">
            <option value="PENDING">Pending</option>
            <option value="UNDER_REVIEW">Under review</option>
            <option value="VERIFIED">Verified</option>
            <option value="CORRECTION_REQUIRED">Correction required</option>
            <option value="REJECTED">Rejected</option>
          </Select>
        }
      />

      {items.length === 0 ? (
        <EmptyState icon={<ShieldCheck size={26} />} title={`No ${status.toLowerCase().replace('_', ' ')} applications`} description="Switch the filter or check back later." />
      ) : (
        <div className="space-y-4">
          {items.map((p) => (
            <Card key={p.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <Avatar name={p.user.profile?.displayName} />
                  <div className="min-w-0">
                    <p className="font-medium text-ink-900">{p.user.profile?.displayName ?? 'Applicant'}</p>
                    <p className="text-xs text-ink-300">{p.user.email} · {p.title} · {p.experienceYears} yrs</p>
                    <p className="mt-2 max-w-xl text-sm text-ink-500">{p.professionalBio}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {p.specializations.map((s) => (
                        <span key={s} className="rounded-full bg-cream-100 px-2 py-0.5 text-[11px] text-ink-500">{s}</span>
                      ))}
                      <span className="rounded-full bg-cream-100 px-2 py-0.5 text-[11px] text-ink-500">{p.languages.join(', ')}</span>
                      <span className="rounded-full bg-cream-100 px-2 py-0.5 text-[11px] text-ink-500">
                        ₹{p.consultationFee} / {p.currency}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-ink-300">
                      Licence: <strong>{p.licenseNumber ?? 'not provided'}</strong>
                      {p.councilName ? ` · ${p.councilName}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge tone={p.verificationStatus === 'VERIFIED' ? 'green' : p.verificationStatus === 'REJECTED' ? 'red' : 'amber'}>
                    {p.verificationStatus.toLowerCase().replace('_', ' ')}
                  </Badge>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button size="sm" icon={<BadgeCheck size={14} />} onClick={() => openDecision(p, 'VERIFY')}>Verify</Button>
                    <Button size="sm" variant="outline" icon={<RefreshCcw size={14} />} onClick={() => openDecision(p, 'REQUEST_CORRECTION')}>
                      Request correction
                    </Button>
                    <Button size="sm" variant="danger" icon={<FileWarning size={14} />} onClick={() => openDecision(p, 'REJECT')}>Reject</Button>
                  </div>
                </div>
              </div>
              {p.credentials.length > 0 && (
                <ul className="mt-4 space-y-1.5 border-t border-ink-900/6 pt-3">
                  {p.credentials.map((c) => (
                    <li key={c.id} className="flex items-center justify-between text-xs">
                      <span className="text-ink-700">
                        {c.documentName} <span className="text-ink-300">({c.documentType.replace(/_/g, ' ').toLowerCase()})</span>
                      </span>
                      <Badge tone={c.status === 'VERIFIED' ? 'green' : 'amber'}>{c.status.toLowerCase()}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={!!notesFor}
        onClose={() => setNotesFor(null)}
        title={
          decide === 'VERIFY' ? 'Verify professional' : decide === 'REJECT' ? 'Reject application' : 'Request correction'
        }
      >
        <div className="space-y-4">
          <Field
            label={decide === 'VERIFY' ? 'Notes (optional)' : 'What needs to change?'}
            htmlFor="ver-notes"
            hint={decide === 'VERIFY' ? 'Record what you checked, e.g. council register lookup.' : 'Shared with the applicant in their notification.'}
          >
            <Textarea id="ver-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <Button
            className="w-full"
            variant={decide === 'REJECT' ? 'danger' : 'primary'}
            loading={busyId === notesFor?.id}
            onClick={() => void submitDecision()}
            disabled={decide !== 'VERIFY' && notes.trim().length < 5}
          >
            Confirm {decide === 'VERIFY' ? 'verification' : decide === 'REJECT' ? 'rejection' : 'correction request'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
