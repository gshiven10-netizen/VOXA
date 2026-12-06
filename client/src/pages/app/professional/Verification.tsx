import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ShieldCheck, Upload, FileBadge, Clock3, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Badge, Button, Card, Field, Input, PageLoader, Select } from '@/components/ui';
import { formatDate } from '@/lib/utils';
import type { ProfessionalCredential, ProfessionalProfile } from '@/types';

interface ProMe extends ProfessionalProfile {}

const statusCopy: Record<string, { tone: 'amber' | 'green' | 'red' | 'teal'; label: string }> = {
  PENDING: { tone: 'amber', label: 'Pending review' },
  UNDER_REVIEW: { tone: 'amber', label: 'Under review' },
  VERIFIED: { tone: 'green', label: 'Verified' },
  REJECTED: { tone: 'red', label: 'Rejected' },
  CORRECTION_REQUIRED: { tone: 'teal', label: 'Correction required' },
};

export default function ProVerificationPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [docType, setDocType] = useState('LICENSE');
  const [docName, setDocName] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['pro', 'me'],
    queryFn: () => api<ProMe>('/api/v1/professionals/me'),
  });

  const submitCredential = async () => {
    setSubmitting(true);
    try {
      await api('/api/v1/professionals/credentials', {
        method: 'POST',
        body: { documentType: docType, documentName: docName, fileUrl: docUrl },
      });
      setDocName('');
      setDocUrl('');
      void queryClient.invalidateQueries({ queryKey: ['pro'] });
      toast('Credential submitted for review.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not submit credential.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) return <PageLoader />;

  const status = statusCopy[data?.verificationStatus ?? 'PENDING'] ?? statusCopy.PENDING;
  const creds = data?.credentials ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Qualification & verification</h1>
        <p className="mt-1 text-ink-500">
          Bookings open only after our team verifies your credentials. Your documents are visible to authorised
          reviewers only — never to clients.
        </p>
      </div>

      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-lg text-ink-900">
            <ShieldCheck size={19} className="text-teal-600" /> Verification status
          </h2>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
        <p className="mt-3 text-sm text-ink-500">
          {data?.verificationStatus === 'VERIFIED'
            ? `Verified practice — licence ${data?.licenseNumber ?? 'on file'}${data?.councilName ? ` (${data.councilName})` : ''}. You can accept bookings.`
            : data?.verificationStatus === 'CORRECTION_REQUIRED'
              ? 'Our reviewers need corrected or additional documents. Please resubmit below.'
              : 'Submit your licence and registration documents below. Typical review time: 2–3 working days.'}
        </p>
        {data?.licenseNumber && (
          <p className="mt-2 text-xs text-ink-300">Licence no. {data.licenseNumber}{data.councilName ? ` · ${data.councilName}` : ''}</p>
        )}
      </Card>

      <Card className="p-6">
        <h2 className="flex items-center gap-2 font-display text-lg text-ink-900"><Upload size={18} className="text-teal-600" /> Submit a credential</h2>
        <div className="mt-4 space-y-4">
          <Field label="Document type" htmlFor="cred-type">
            <Select id="cred-type" value={docType} onChange={(e) => setDocType(e.target.value)}>
              <option value="LICENSE">Practising licence</option>
              <option value="COUNCIL_REGISTRATION">Council registration (e.g. RCI)</option>
              <option value="DEGREE">Degree certificate</option>
              <option value="ID_PROOF">Government photo ID</option>
              <option value="OTHER">Other</option>
            </Select>
          </Field>
          <Field label="Document name" htmlFor="cred-name">
            <Input id="cred-name" value={docName} onChange={(e) => setDocName(e.target.value)} placeholder="RCI licence 2024–2029" />
          </Field>
          <Field label="Link to document" htmlFor="cred-url" hint="In production this is a secure upload; this build accepts a URL to your scanned document.">
            <Input id="cred-url" type="url" value={docUrl} onChange={(e) => setDocUrl(e.target.value)} placeholder="https://…" />
          </Field>
          <Button onClick={() => void submitCredential()} loading={submitting} disabled={!docName || !docUrl}>
            Submit for review
          </Button>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="flex items-center gap-2 font-display text-lg text-ink-900"><FileBadge size={18} className="text-teal-600" /> Submitted documents</h2>
        {creds.length === 0 ? (
          <p className="mt-3 text-sm text-ink-300">No credentials submitted yet.</p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {creds.map((c: ProfessionalCredential) => {
              const cs = statusCopy[c.status] ?? statusCopy.PENDING;
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream-50 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink-900">{c.documentName}</p>
                    <p className="text-xs text-ink-300">{c.documentType.replace(/_/g, ' ').toLowerCase()} · submitted {formatDate(c.createdAt)}</p>
                    {c.rejectionReason && <p className="mt-1 text-xs text-red-600">{c.rejectionReason}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {cs.tone === 'amber' && <Clock3 size={14} className="text-amber-500" aria-label="In review" />}
                    {cs.tone === 'red' && <XCircle size={14} className="text-red-500" aria-label="Rejected" />}
                    <Badge tone={cs.tone}>{cs.label}</Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
