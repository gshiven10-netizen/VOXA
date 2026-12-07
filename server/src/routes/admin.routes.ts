import { Router, Response } from 'express';
import { z } from 'zod';
import { ApprovalStatus, VerificationStatus, ReportStatus, Severity, CaseStatus, RefundStatus, Role } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { emitToUser } from '../realtime/io.js';
import { AuthenticatedRequest } from '../types/index.js';

const router = Router();

// Every admin route requires an authenticated ADMIN.
router.use(requireAuth, requireRole(Role.ADMIN));

async function audit(
  adminId: string,
  action: string,
  targetType: string,
  targetId: string | null,
  ip: string | string[] | undefined,
  details?: unknown
) {
  await prisma.auditLog.create({
    data: {
      adminId,
      action,
      targetType,
      targetId,
      ipAddress: (Array.isArray(ip) ? ip[0] : ip) ?? null,
      details: details ? JSON.stringify(details) : null,
    },
  });
}

// GET /api/v1/admin/overview - aggregate platform metrics
router.get('/overview', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const [
      totalUsers,
      members,
      activeListeners,
      verifiedProfessionals,
      bookingsByStatus,
      completedSessions,
      pendingListenerApprovals,
      pendingVerifications,
      openReports,
      openSafetyCases,
      revenueAgg,
      refundAgg,
      telemetryRows,
    ] = await Promise.all([
      prisma.user.count({ where: { isActive: true } }),
      prisma.user.count({ where: { isActive: true, role: Role.MEMBER } }),
      prisma.listenerProfile.count({ where: { isApproved: true, isOnline: true } }),
      prisma.professionalProfile.count({ where: { isVerified: true } }),
      prisma.booking.groupBy({ by: ['status'], _count: true }),
      prisma.callSession.count({ where: { status: 'COMPLETED' } }),
      prisma.listenerProfile.count({ where: { approvalStatus: ApprovalStatus.PENDING } }),
      prisma.professionalProfile.count({ where: { verificationStatus: VerificationStatus.PENDING } }),
      prisma.userReport.count({ where: { status: ReportStatus.OPEN } }),
      prisma.safetyCase.count({ where: { status: CaseStatus.OPEN } }),
      prisma.payment.aggregate({ where: { status: 'CAPTURED' }, _sum: { amount: true }, _count: true }),
      prisma.refund.aggregate({ where: { status: { in: ['PROCESSING', 'COMPLETED'] } }, _sum: { amount: true }, _count: true }),
      prisma.callSession.findMany({
        where: { status: 'COMPLETED' },
        select: { qualityStats: true },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);

    const parsedStats = telemetryRows
      .map((r) => r.qualityStats as { rttMs?: number | null; jitterMs?: number | null; packetLossPct?: number | null; candidateType?: string | null; rating?: string } | null)
      .filter((q): q is NonNullable<typeof q> => !!q && typeof q === 'object');

    const rtts = parsedStats.map((q) => q.rttMs).filter((v): v is number => typeof v === 'number');
    const jitters = parsedStats.map((q) => q.jitterMs).filter((v): v is number => typeof v === 'number');
    const losses = parsedStats.map((q) => q.packetLossPct).filter((v): v is number => typeof v === 'number');

    const ratingBreakdown = { good: 0, fair: 0, poor: 0 };
    const candidateBreakdown = { host: 0, srflx: 0, relay: 0 };
    for (const q of parsedStats) {
      if (q.rating === 'good' || q.rating === 'fair' || q.rating === 'poor') ratingBreakdown[q.rating] += 1;
      if (q.candidateType === 'host' || q.candidateType === 'srflx' || q.candidateType === 'relay') {
        candidateBreakdown[q.candidateType] += 1;
      }
    }

    res.json({
      success: true,
      data: {
        users: { total: totalUsers, members, activeListeners, verifiedProfessionals },
        bookingsByStatus: bookingsByStatus.map((b) => ({ status: b.status, count: b._count })),
        completedSessions,
        pending: { listenerApprovals: pendingListenerApprovals, professionalVerifications: pendingVerifications },
        safety: { openReports, openSafetyCases },
        revenue: {
          captured: revenueAgg._sum.amount ?? 0,
          capturedCount: revenueAgg._count,
          refunded: refundAgg._sum.amount ?? 0,
          refundCount: refundAgg._count,
        },
        webrtc: {
          measuredCalls: parsedStats.length,
          avgRttMs: rtts.length ? Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length) : null,
          avgJitterMs: jitters.length ? Math.round(jitters.reduce((a, b) => a + b, 0) / jitters.length) : null,
          avgPacketLossPct: losses.length ? Number((losses.reduce((a, b) => a + b, 0) / losses.length).toFixed(2)) : null,
          ratingBreakdown,
          candidateBreakdown,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/admin/users?q=&role=&page=
router.get('/users', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const pageSize = 20;
    const role = req.query.role as Role | undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const where = {
      ...(role ? { role } : {}),
      ...(q
        ? {
            OR: [
              { email: { contains: q, mode: 'insensitive' as const } },
              { profile: { displayName: { contains: q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
          profile: { select: { displayName: true, anonymousName: true, city: true } },
        },
      }),
      prisma.user.count({ where }),
    ]);
    res.json({ success: true, data: { items, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } } });
  } catch (err) {
    next(err);
  }
});

const userStatusSchema = z.object({ isActive: z.boolean() });

// PUT /api/v1/admin/users/:id/status - activate / deactivate accounts
router.put('/users/:id/status', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { isActive } = userStatusSchema.parse(req.body);
    if (req.params.id === req.user!.id) {
      throw new AppError('You cannot deactivate your own admin account.', 400);
    }
    const user = await prisma.user.update({
      where: { id: req.params.id },
      data: { isActive },
      select: { id: true, email: true, isActive: true },
    });
    await audit(req.user!.id, isActive ? 'USER_ACTIVATE' : 'USER_DEACTIVATE', 'User', user.id, req.ip);
    res.json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/admin/listener-applications?status=
router.get('/listener-applications', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const status = (req.query.status as ApprovalStatus | undefined) ?? ApprovalStatus.PENDING;
    const items = await prisma.listenerProfile.findMany({
      where: { approvalStatus: status },
      include: { user: { select: { email: true, profile: { select: { displayName: true, city: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ success: true, data: { items } });
  } catch (err) {
    next(err);
  }
});

const approvalSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'SUSPEND']),
  reason: z.string().max(500).optional(),
});

// PUT /api/v1/admin/listeners/:id/approval
router.put('/listeners/:id/approval', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { decision, reason } = approvalSchema.parse(req.body);
    const statusMap: Record<string, ApprovalStatus> = {
      APPROVE: ApprovalStatus.APPROVED,
      REJECT: ApprovalStatus.REJECTED,
      SUSPEND: ApprovalStatus.SUSPENDED,
    };
    const listener = await prisma.listenerProfile.update({
      where: { id: req.params.id },
      data: { approvalStatus: statusMap[decision], isApproved: decision === 'APPROVE' },
    });
    await prisma.notification.create({
      data: {
        userId: listener.userId,
        title: `Listener application ${statusMap[decision].toLowerCase()}`,
        message: reason || `Your listener application has been ${statusMap[decision].toLowerCase()}.`,
        type: 'VERIFICATION_UPDATE',
      },
    });
    await audit(req.user!.id, `LISTENER_${decision}`, 'ListenerProfile', listener.id, req.ip, { reason });
    emitToUser(listener.userId, 'notification:new', { title: 'Application update' });
    res.json({ success: true, data: { listener } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/admin/professional-verifications?status=
router.get('/professional-verifications', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const status = (req.query.status as VerificationStatus | undefined) ?? VerificationStatus.PENDING;
    const items = await prisma.professionalProfile.findMany({
      where: { verificationStatus: status },
      include: {
        user: { select: { email: true, profile: { select: { displayName: true } } } },
        credentials: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ success: true, data: { items } });
  } catch (err) {
    next(err);
  }
});

const verificationSchema = z.object({
  decision: z.enum(['VERIFY', 'REJECT', 'REQUEST_CORRECTION']),
  notes: z.string().max(1000).optional(),
});

// PUT /api/v1/admin/professionals/:id/verification
router.put('/professionals/:id/verification', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { decision, notes } = verificationSchema.parse(req.body);
    const statusMap: Record<string, VerificationStatus> = {
      VERIFY: VerificationStatus.VERIFIED,
      REJECT: VerificationStatus.REJECTED,
      REQUEST_CORRECTION: VerificationStatus.CORRECTION_REQUIRED,
    };
    const professional = await prisma.professionalProfile.update({
      where: { id: req.params.id },
      data: {
        verificationStatus: statusMap[decision],
        isVerified: decision === 'VERIFY',
      },
    });
    await prisma.notification.create({
      data: {
        userId: professional.userId,
        title: `Verification ${statusMap[decision].toLowerCase().replace('_', ' ')}`,
        message: notes || `Your professional verification status is now ${statusMap[decision].replace('_', ' ').toLowerCase()}.`,
        type: 'VERIFICATION_UPDATE',
      },
    });
    await audit(req.user!.id, `PROFESSIONAL_${decision}`, 'ProfessionalProfile', professional.id, req.ip, { notes });
    emitToUser(professional.userId, 'notification:new', { title: 'Verification update' });
    res.json({ success: true, data: { professional } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/admin/reports?status=
router.get('/reports', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const status = req.query.status as ReportStatus | undefined;
    const items = await prisma.userReport.findMany({
      where: status ? { status } : {},
      include: {
        reporter: { select: { email: true, profile: { select: { displayName: true } } } },
        reportedUser: { select: { email: true, profile: { select: { displayName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ success: true, data: { items } });
  } catch (err) {
    next(err);
  }
});

const reportResolveSchema = z.object({
  status: z.nativeEnum(ReportStatus),
  resolutionNotes: z.string().max(1000).optional(),
});

// PUT /api/v1/admin/reports/:id
router.put('/reports/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const data = reportResolveSchema.parse(req.body);
    const report = await prisma.userReport.update({
      where: { id: req.params.id },
      data: {
        status: data.status,
        resolutionNotes: data.resolutionNotes,
        resolvedAt: data.status === ReportStatus.RESOLVED ? new Date() : null,
        resolvedByAdminId: req.user!.id,
      },
    });
    await audit(req.user!.id, 'REPORT_RESOLVE', 'UserReport', report.id, req.ip, data);
    res.json({ success: true, data: { report } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/admin/safety-cases
router.get('/safety-cases', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const items = await prisma.safetyCase.findMany({
      include: {
        affectedUser: { select: { email: true, profile: { select: { displayName: true } } } },
        reportedUser: { select: { email: true, profile: { select: { displayName: true } } } },
      },
      orderBy: [{ status: 'asc' }, { severity: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });
    res.json({ success: true, data: { items } });
  } catch (err) {
    next(err);
  }
});

const safetyCaseSchema = z.object({
  severity: z.nativeEnum(Severity).optional(),
  status: z.nativeEnum(CaseStatus).optional(),
  internalNotes: z.string().max(2000).optional(),
  actionTaken: z.string().max(1000).optional(),
});

// PUT /api/v1/admin/safety-cases/:id
router.put('/safety-cases/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const data = safetyCaseSchema.parse(req.body);
    const safetyCase = await prisma.safetyCase.update({
      where: { id: req.params.id },
      data: {
        ...data,
        closedAt: data.status === CaseStatus.CLOSED ? new Date() : undefined,
        handledByAdminId: req.user!.id,
      },
    });
    await audit(req.user!.id, 'SAFETY_CASE_UPDATE', 'SafetyCase', safetyCase.id, req.ip, data);
    res.json({ success: true, data: { safetyCase } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/admin/bookings?status=&page=
router.get('/bookings', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const status = req.query.status as string | undefined;
    const where = status ? { status: status as never } : {};
    const [items, total] = await Promise.all([
      prisma.booking.findMany({
        where,
        orderBy: { scheduledAt: 'desc' },
        skip: (page - 1) * 20,
        take: 20,
        include: {
          member: { select: { email: true, profile: { select: { displayName: true } } } },
          professionalProfile: { select: { title: true, user: { select: { email: true } } } },
          payment: { select: { id: true, status: true, amount: true, provider: true } },
        },
      }),
      prisma.booking.count({ where }),
    ]);
    res.json({ success: true, data: { items, pagination: { page, total, totalPages: Math.ceil(total / 20) } } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/admin/payments
router.get('/payments', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const items = await prisma.payment.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        user: { select: { email: true, profile: { select: { displayName: true } } } },
        booking: { select: { bookingNumber: true, scheduledAt: true } },
        refunds: true,
      },
    });
    res.json({ success: true, data: { items } });
  } catch (err) {
    next(err);
  }
});

const refundDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  providerRefundId: z.string().optional(),
});

// PUT /api/v1/admin/refunds/:id - process refund requests
router.put('/refunds/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { decision, providerRefundId } = refundDecisionSchema.parse(req.body);
    const refund = await prisma.refund.update({
      where: { id: req.params.id },
      data: {
        status: decision === 'APPROVE' ? RefundStatus.COMPLETED : RefundStatus.REJECTED,
        providerRefundId: decision === 'APPROVE' ? providerRefundId ?? `ref_${Date.now()}` : null,
        processedAt: new Date(),
      },
    });

    if (decision === 'APPROVE') {
      await prisma.payment.update({
        where: { id: refund.paymentId },
        data: { status: 'REFUNDED' },
      });
      await prisma.notification.create({
        data: {
          userId: (await prisma.payment.findUnique({ where: { id: refund.paymentId }, select: { userId: true } }))!.userId,
          title: 'Refund processed',
          message: `Your refund of ₹${refund.amount} has been processed.`,
          type: 'SYSTEM',
        },
      });
    }

    await audit(req.user!.id, `REFUND_${decision}`, 'Refund', refund.id, req.ip, { amount: refund.amount });
    res.json({ success: true, data: { refund } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/admin/audit-logs?page=
router.get('/audit-logs', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * 30,
        take: 30,
        include: { admin: { select: { email: true } } },
      }),
      prisma.auditLog.count(),
    ]);
    res.json({ success: true, data: { items, pagination: { page, total, totalPages: Math.ceil(total / 30) } } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/admin/sessions - session/booking management list
router.get('/sessions', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const items = await prisma.callSession.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        sessionNumber: true,
        sessionType: true,
        status: true,
        durationSeconds: true,
        createdAt: true,
        member: { select: { email: true } },
        host: { select: { email: true } },
      },
    });
    res.json({ success: true, data: { items } });
  } catch (err) {
    next(err);
  }
});

export default router;
