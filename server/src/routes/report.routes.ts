import { Router, Response } from 'express';
import { z } from 'zod';
import { ReportCategory, Severity } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { emitToUser } from '../realtime/io.js';
import { AuthenticatedRequest } from '../types/index.js';

const router = Router();

const createReportSchema = z.object({
  reportedUserId: z.string().uuid(),
  callSessionId: z.string().uuid().optional(),
  category: z.nativeEnum(ReportCategory),
  description: z.string().min(10, 'Please describe what happened (at least 10 characters)').max(4000),
});

// POST /api/v1/reports - file a misconduct or safety report
router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const data = createReportSchema.parse(req.body);
    const reporterId = req.user!.id;

    if (data.reportedUserId === reporterId) {
      throw new AppError('You cannot file a report against yourself.', 400);
    }

    const reportedUser = await prisma.user.findUnique({
      where: { id: data.reportedUserId },
      select: { id: true, isActive: true },
    });
    if (!reportedUser || !reportedUser.isActive) {
      throw new AppError('Reported user not found.', 404);
    }

    // Validate session ownership if provided
    if (data.callSessionId) {
      const session = await prisma.callSession.findUnique({
        where: { id: data.callSessionId },
        select: { memberId: true, hostId: true },
      });
      if (!session || (session.memberId !== reporterId && session.hostId !== reporterId)) {
        throw new AppError('You can only report sessions you participated in.', 403);
      }
    }

    const report = await prisma.userReport.create({
      data: {
        reporterId,
        reportedUserId: data.reportedUserId,
        callSessionId: data.callSessionId,
        category: data.category,
        description: data.description,
      },
    });

    // Safety concerns escalate immediately; repeated reports (3+ in 24h) also auto-escalate.
    let shouldEscalate = data.category === ReportCategory.SAFETY_CONCERN;
    if (!shouldEscalate) {
      const recentCount = await prisma.userReport.count({
        where: {
          reportedUserId: data.reportedUserId,
          createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) },
        },
      });
      if (recentCount >= 3) {
        const existingOpenCase = await prisma.safetyCase.findFirst({
          where: { reportedUserId: data.reportedUserId, status: { in: ['OPEN', 'IN_REVIEW'] } },
          select: { id: true },
        });
        shouldEscalate = !existingOpenCase;
      }
    }

    if (shouldEscalate) {
      await prisma.safetyCase.create({
        data: {
          caseNumber: `SC-${Date.now().toString().slice(-8)}`,
          userReportId: report.id,
          callSessionId: data.callSessionId,
          affectedUserId: reporterId,
          reportedUserId: data.reportedUserId,
          severity: Severity.HIGH,
          status: 'OPEN',
        },
      });
    }

    res.status(201).json({
      success: true,
      message: 'Report submitted. Our safety team will review it.',
      data: { id: report.id },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/reports/mine - reports the current user has filed
router.get('/mine', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const reports = await prisma.userReport.findMany({
      where: { reporterId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        category: true,
        status: true,
        resolutionNotes: true,
        createdAt: true,
        reportedUser: { select: { profile: { select: { displayName: true, anonymousName: true } } } },
      },
    });
    res.json({ success: true, data: { items: reports } });
  } catch (err) {
    next(err);
  }
});

// ---- Blocking ----

const blockSchema = z.object({ userId: z.string().uuid() });

// POST /api/v1/reports/blocks - block a user
router.post('/blocks', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { userId } = blockSchema.parse(req.body);
    const blockerId = req.user!.id;

    if (userId === blockerId) {
      throw new AppError('You cannot block yourself.', 400);
    }
    const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!target) throw new AppError('User not found.', 404);

    await prisma.$transaction([
      prisma.blockedUser.upsert({
        where: { blockerId_blockedId: { blockerId, blockedId: userId } },
        update: {},
        create: { blockerId, blockedId: userId },
      }),
      prisma.userConnection.deleteMany({
        where: {
          OR: [
            { requesterId: blockerId, recipientId: userId },
            { requesterId: userId, recipientId: blockerId },
          ],
        },
      }),
    ]);

    emitToUser(blockerId, 'connection:updated', {});
    emitToUser(userId, 'connection:updated', {});

    res.status(201).json({ success: true, message: 'User blocked.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/reports/blocks
router.get('/blocks', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const blocks = await prisma.blockedUser.findMany({
      where: { blockerId: req.user!.id },
      include: {
        blocked: { select: { profile: { select: { displayName: true, anonymousName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      success: true,
      data: {
        items: blocks.map((b) => ({
          id: b.id,
          userId: b.blockedId,
          name: b.blocked.profile?.displayName ?? b.blocked.profile?.anonymousName ?? 'User',
          createdAt: b.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/reports/blocks/:userId
router.delete('/blocks/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    await prisma.blockedUser.deleteMany({
      where: { blockerId: req.user!.id, blockedId: req.params.userId },
    });
    res.json({ success: true, message: 'User unblocked.' });
  } catch (err) {
    next(err);
  }
});

// Helper used by call initiation: members cannot call someone who blocked them.
export async function isBlockedBetween(userA: string, userB: string): Promise<boolean> {
  const count = await prisma.blockedUser.count({
    where: {
      OR: [
        { blockerId: userA, blockedId: userB },
        { blockerId: userB, blockedId: userA },
      ],
    },
  });
  return count > 0;
}

export default router;
