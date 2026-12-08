import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { LifeBuoy, ShieldAlert, CheckCircle2, FileX, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Badge, Button, Card, EmptyState, Field, Modal, PageLoader, Select, Textarea } from '@/components/ui';
import { AdminPageHeader } from '@/components/layout/AdminShell';
import { timeAgo } from '@/lib/utils';
import type { ReportStatus, Severity, CaseStatus } from '@prisma/client';

interface ReportItem {
  id: string;
  category: string;
  description: string;
  status: ReportStatus;
  resolutionNotes?: string | null;
  createdAt: string;
  reporter: { email: string; profile?: { displayName?: string } | null };
  reportedUser: { email: string; profile?: { displayName?: string } | null };
}

interface SafetyCaseItem {
  id: string;
  caseNumber: string;
  severity: Severity;
  status: CaseStatus;
  internalNotes?: string | null;
  actionTaken?: string | null;
  createdAt: string;
  affectedUser: { email: string; profile?: { displayName?: string } | null };
  reportedUser?: { email: string; profile?: { displayName?: string } | null } | null;
}

interface ReportTriageBrief {
  reportId: string;
  advisorySeverity: 'LOW' | 'MEDIUM' | 'HIGH';
  rationale: string;
  recommendedAction: string;
  recentReports24h: number;
  totalReportsAgainstUser: number;
  advisoryNotice: string;
}

const sevTone: Record<string, 'red' | 'amber' | 'neutral' | 'teal'> = {
  CRITICAL: 'red', HIGH: 'red', MEDIUM: 'amber', LOW: 'neutral',
};

export default function AdminReportsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [resolving, setResolving] = useState<ReportItem | null>(null);
  const [resolution, setResolution] = useState('');
  const [resolveStatus, setResolveStatus] = useState<ReportStatus>('RESOLVED');
  const [caseAction, setCaseAction] = useState<SafetyCaseItem | null>(null);
  const [caseNotes, setCaseNotes] = useState('');
  const [caseStatus, setCaseStatus] = useState<CaseStatus>('IN_REVIEW');
  const [caseSeverity, setCaseSeverity] = useState<Severity>('HIGH');
  const [triageById, setTriageById] = useState<Record<string, ReportTriageBrief>>({});
  const [triagingId, setTriagingId] = useState<string | null>(null);

  const { data: reports, isLoading } = useQuery({
    queryKey: ['admin', 'reports'],
    queryFn: () => api<{ items: ReportItem[] }>('/api/v1/admin/reports'),
    refetchInterval: 30_000,
  });

  const { data: cases } = useQuery({
    queryKey: ['admin', 'safety-cases'],
    queryFn: () => api<{ items: SafetyCaseItem[] }>('/api/v1/admin/safety-cases'),
    refetchInterval: 30_000,
  });

  const submitResolution = async () => {
    if (!resolving) return;
    try {
      await api(`/api/v1/admin/reports/${resolving.id}`, {
        method: 'PUT',
        body: { status: resolveStatus, resolutionNotes: resolution || undefined },
      });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      toast('Report updated and audit-logged.', 'success');
      setResolving(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update the report.', 'error');
    }
  };

  const submitCase = async () => {
    if (!caseAction) return;
    try {
      await api(`/api/v1/admin/safety-cases/${caseAction.id}`, {
        method: 'PUT',
        body: { status: caseStatus, severity: caseSeverity, internalNotes: caseNotes || undefined },
      });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      toast('Safety case updated.', 'success');
      setCaseAction(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update the case.', 'error');
    }
  };

  const runAiTriage = async (reportId: string) => {
    setTriagingId(reportId);
    try {
      const brief = await api<ReportTriageBrief>(`/api/v1/ai/triage-report/${reportId}`, {
        method: 'POST',
      });
      setTriageById((prev) => ({ ...prev, [reportId]: brief }));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not run AI triage brief.', 'error');
    } finally {
      setTriagingId(null);
    }
  };

  if (isLoading) return <PageLoader />;

  const reportItems = reports?.items ?? [];
  const caseItems = (cases?.items ?? []).filter((c) => c.status !== 'CLOSED');

  return (
    <div className="space-y-8">
      <AdminPageHeader title="Reports & safety cases" subtitle="Privacy-conscious handling: review only what the report contains. Access is audit-logged." />

      {/* Safety cases first — highest priority */}
      <section aria-labelledby="safety-cases">
        <h2 id="safety-cases" className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink-500">
          <ShieldAlert size={14} className="text-red-600" /> Open safety cases ({caseItems.length})
        </h2>
        {caseItems.length === 0 ? (
          <EmptyState icon={<ShieldAlert size={24} />} title="No open safety cases" />
        ) : (
          <div className="space-y-3">
            {caseItems.map((c) => (
              <Card key={c.id} className="border-red-100 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-mono text-xs text-ink-300">{c.caseNumber}</p>
                      <Badge tone={sevTone[c.severity] ?? 'neutral'}>{c.severity.toLowerCase()} severity</Badge>
                      <Badge tone={c.status === 'OPEN' ? 'red' : 'amber'}>{c.status.toLowerCase().replace('_', ' ')}</Badge>
                    </div>
                    <p className="mt-2 text-sm text-ink-700">
                      Affected: <strong>{c.affectedUser.email}</strong>
                      {c.reportedUser && <> · Reported user: <strong>{c.reportedUser.email}</strong></>}
                    </p>
                    <p className="text-xs text-ink-300">Opened {timeAgo(c.createdAt)}</p>
                  </div>
                  <Button size="sm" icon={<LifeBuoy size={14} />} onClick={() => { setCaseAction(c); setCaseStatus(c.status); setCaseSeverity(c.severity); setCaseNotes(c.internalNotes ?? ''); }}>
                    Review case
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Reports */}
      <section aria-labelledby="reports-list">
        <h2 id="reports-list" className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink-500">
          <LifeBuoy size={14} /> User reports ({reportItems.filter((r) => r.status === 'OPEN').length} open)
        </h2>
        {reportItems.length === 0 ? (
          <EmptyState icon={<LifeBuoy size={24} />} title="No reports" description="User-filed reports appear here for review." />
        ) : (
          <div className="space-y-3">
            {reportItems.map((r) => (
              <Card key={r.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={r.category === 'SAFETY_CONCERN' ? 'red' : 'amber'}>{r.category.replace(/_/g, ' ').toLowerCase()}</Badge>
                      <Badge tone={r.status === 'OPEN' ? 'red' : r.status === 'RESOLVED' ? 'green' : r.status === 'DISMISSED' ? 'neutral' : 'amber'}>
                        {r.status.toLowerCase()}
                      </Badge>
                      <span className="text-xs text-ink-300">{timeAgo(r.createdAt)}</span>
                    </div>
                    <p className="mt-2 max-w-2xl text-sm text-ink-700">{r.description}</p>
                    <p className="mt-1 text-xs text-ink-300">
                      {r.reporter.profile?.displayName ?? r.reporter.email} reported {r.reportedUser.profile?.displayName ?? r.reportedUser.email}
                    </p>
                    {r.resolutionNotes && <p className="mt-1.5 text-xs text-teal-700">Resolution: {r.resolutionNotes}</p>}
                    {triageById[r.id] && (
                      <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50/60 p-3 text-xs text-ink-700">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="flex items-center gap-1 font-semibold text-teal-900">
                            <Sparkles size={12} /> Advisory AI Triage
                          </span>
                          <Badge tone={sevTone[triageById[r.id].advisorySeverity] ?? 'neutral'}>
                            {triageById[r.id].advisorySeverity.toLowerCase()} severity
                          </Badge>
                          <span className="text-ink-500">
                            24h reports: {triageById[r.id].recentReports24h} · Total: {triageById[r.id].totalReportsAgainstUser}
                          </span>
                        </div>
                        <p className="mt-1.5 leading-relaxed">{triageById[r.id].rationale}</p>
                        <p className="mt-1 font-medium text-teal-900">
                          Suggested action: {triageById[r.id].recommendedAction}
                        </p>
                        <p className="mt-1 text-[11px] text-ink-500">{triageById[r.id].advisoryNotice}</p>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Sparkles size={14} />}
                      loading={triagingId === r.id}
                      onClick={() => void runAiTriage(r.id)}
                    >
                      AI Triage Brief
                    </Button>
                    <Button size="sm" variant="outline" icon={<CheckCircle2 size={14} />} onClick={() => { setResolving(r); setResolution(r.resolutionNotes ?? ''); setResolveStatus(r.status === 'OPEN' ? 'RESOLVED' : r.status); }}>
                      {r.status === 'OPEN' ? 'Resolve' : 'Update'}
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Resolve modal */}
      <Modal open={!!resolving} onClose={() => setResolving(null)} title="Update report">
        <div className="space-y-4">
          <Field label="Outcome" htmlFor="rep-status">
            <Select id="rep-status" value={resolveStatus} onChange={(e) => setResolveStatus(e.target.value as ReportStatus)}>
              <option value="INVESTIGATING">Investigating</option>
              <option value="RESOLVED">Resolved</option>
              <option value="DISMISSED">Dismissed</option>
            </Select>
          </Field>
          <Field label="Resolution notes" htmlFor="rep-notes" hint="Stored with the report and visible in audit logs.">
            <Textarea id="rep-notes" rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} />
          </Field>
          <Button className="w-full" icon={<FileX size={15} />} onClick={() => void submitResolution()}>
            Save outcome
          </Button>
        </div>
      </Modal>

      {/* Safety case modal */}
      <Modal open={!!caseAction} onClose={() => setCaseAction(null)} title={`Review ${caseAction?.caseNumber ?? ''}`}>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Severity" htmlFor="sc-sev">
              <Select id="sc-sev" value={caseSeverity} onChange={(e) => setCaseSeverity(e.target.value as Severity)}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </Select>
            </Field>
            <Field label="Status" htmlFor="sc-status">
              <Select id="sc-status" value={caseStatus} onChange={(e) => setCaseStatus(e.target.value as CaseStatus)}>
                <option value="OPEN">Open</option>
                <option value="IN_REVIEW">In review</option>
                <option value="ACTION_TAKEN">Action taken</option>
                <option value="CLOSED">Closed</option>
              </Select>
            </Field>
          </div>
          <Field label="Internal notes" htmlFor="sc-notes" hint="Visible to authorised safety staff only.">
            <Textarea id="sc-notes" rows={3} value={caseNotes} onChange={(e) => setCaseNotes(e.target.value)} />
          </Field>
          <Button className="w-full" onClick={() => void submitCase()}>Save case</Button>
        </div>
      </Modal>
    </div>
  );
}
