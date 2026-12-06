import { Router, Response } from 'express';
import { z } from 'zod';
import { ApprovalStatus, Role } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { AuthenticatedRequest } from '../types/index.js';

const router = Router();

// GET /api/v1/listeners - Public & Member Discovery
router.get('/', async (req, res, next) => {
  try {
    const { topic, language, isOnline, search } = req.query;

    const whereClause: any = {
      isApproved: true,
      approvalStatus: ApprovalStatus.APPROVED,
    };

    if (isOnline === 'true') {
      whereClause.isOnline = true;
      whereClause.isAcceptingCalls = true;
    }

    if (topic && typeof topic === 'string') {
      whereClause.topics = { has: topic };
    }

    if (language && typeof language === 'string') {
      whereClause.languages = { has: language };
    }

    if (search && typeof search === 'string') {
      whereClause.OR = [
        { bio: { contains: search, mode: 'insensitive' } },
        { user: { profile: { displayName: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.pageSize ?? '50'), 10) || 50));

    const listeners = await prisma.listenerProfile.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            profile: {
              select: {
                displayName: true,
                avatarUrl: true,
                anonymousName: true,
                city: true,
                country: true,
              },
            },
          },
        },
      },
      orderBy: [
        { isOnline: 'desc' },
        { totalSessions: 'desc' },
      ],
      take: pageSize,
    });

    const formatted = listeners.map((l) => ({
      id: l.id,
      userId: l.userId,
      displayName: l.user.profile?.displayName || l.user.profile?.anonymousName || 'Peer Listener',
      avatarUrl: l.user.profile?.avatarUrl,
      role: 'LISTENER' as const,
      bio: l.bio,
      topics: l.topics,
      languages: l.languages,
      isOnline: l.isOnline,
      isAcceptingCalls: l.isAcceptingCalls,
      isApproved: l.isApproved,
      city: l.user.profile?.city,
      sessionDurationMins: l.maxCallDurationMins,
      totalSessions: l.totalSessions,
      rating: l.ratingCount > 0 ? Number((l.ratingSum / l.ratingCount).toFixed(1)) : null,
      ratingCount: l.ratingCount,
      price: null,
      currency: 'INR',
    }));

    res.json({
      success: true,
      data: { items: formatted },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/listeners/guidelines/acknowledge
router.post('/guidelines/acknowledge', requireAuth, requireRole(Role.LISTENER), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const updated = await prisma.listenerProfile.update({
      where: { userId: req.user!.id },
      data: { guidelinesAcceptedAt: new Date() },
      select: { guidelinesAcceptedAt: true },
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/listeners/me - the signed-in listener's own profile
router.get('/me', requireAuth, requireRole(Role.LISTENER), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const profile = await prisma.listenerProfile.findUnique({
      where: { userId: req.user!.id },
      select: {
        id: true,
        bio: true,
        topics: true,
        languages: true,
        maxCallDurationMins: true,
        approvalStatus: true,
        isApproved: true,
        isOnline: true,
        isAcceptingCalls: true,
      },
    });
    if (!profile) throw new AppError('Listener profile not found. Complete onboarding first.', 404);
    res.json({ success: true, data: profile });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/listeners/availability - own recurring weekly slots
router.get('/availability', requireAuth, requireRole(Role.LISTENER), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const profile = await prisma.listenerProfile.findUnique({ where: { userId: req.user!.id }, select: { id: true } });
    if (!profile) throw new AppError('Listener profile not found.', 404);
    const slots = await prisma.availabilitySlot.findMany({
      where: { listenerProfileId: profile.id },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
    res.json({ success: true, data: { items: slots } });
  } catch (err) {
    next(err);
  }
});

const listenerSlotSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm'),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm'),
});

// POST /api/v1/listeners/availability - add a recurring weekly window
router.post('/availability', requireAuth, requireRole(Role.LISTENER), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const data = listenerSlotSchema.parse(req.body);
    if (data.endTime <= data.startTime) {
      throw new AppError('End time must be after start time.', 400);
    }
    const profile = await prisma.listenerProfile.findUnique({ where: { userId: req.user!.id }, select: { id: true } });
    if (!profile) throw new AppError('Listener profile not found.', 404);

    // Prevent overlapping windows on the same day.
    const existing = await prisma.availabilitySlot.findMany({ where: { listenerProfileId: profile.id, dayOfWeek: data.dayOfWeek } });
    const overlaps = existing.some((s) => data.startTime < s.endTime && data.endTime > s.startTime);
    if (overlaps) {
      throw new AppError('That window overlaps an existing slot on the same day.', 409);
    }

    const slot = await prisma.availabilitySlot.create({
      data: {
        listenerProfileId: profile.id,
        dayOfWeek: data.dayOfWeek,
        startTime: data.startTime,
        endTime: data.endTime,
        isRecurring: true,
      },
    });
    res.status(201).json({ success: true, data: { slot } });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/listeners/availability/:id
router.delete('/availability/:id', requireAuth, requireRole(Role.LISTENER), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const profile = await prisma.listenerProfile.findUnique({ where: { userId: req.user!.id }, select: { id: true } });
    if (!profile) throw new AppError('Listener profile not found.', 404);
    const result = await prisma.availabilitySlot.deleteMany({
      where: { id: req.params.id, listenerProfileId: profile.id },
    });
    if (result.count === 0) throw new AppError('Slot not found.', 404);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/listeners/:id
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    const listener = await prisma.listenerProfile.findFirst({
      where: {
        OR: [{ id }, { userId: id }],
      },
      include: {
        user: {
          select: {
            id: true,
            profile: true,
            receivedFeedbacks: {
              where: { isPrivateFeedback: false },
              select: {
                id: true,
                rating: true,
                tags: true,
                reviewText: true,
                createdAt: true,
                author: {
                  select: {
                    profile: {
                      select: {
                        anonymousName: true,
                        displayName: true,
                      },
                    },
                  },
                },
              },
              take: 10,
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
    });

    if (!listener) {
      throw new AppError('Listener not found.', 404);
    }

    res.json({
      success: true,
      data: {
        id: listener.id,
        userId: listener.userId,
        displayName: listener.user.profile?.displayName || listener.user.profile?.anonymousName,
        bio: listener.bio,
        topics: listener.topics,
        languages: listener.languages,
        isOnline: listener.isOnline,
        isAcceptingCalls: listener.isAcceptingCalls,
        maxCallDurationMins: listener.maxCallDurationMins,
        totalSessions: listener.totalSessions,
        averageRating: listener.ratingCount > 0 ? Number((listener.ratingSum / listener.ratingCount).toFixed(1)) : 5.0,
        ratingCount: listener.ratingCount,
        feedbacks: listener.user.receivedFeedbacks.map((f) => ({
          id: f.id,
          rating: f.rating,
          tags: f.tags,
          reviewText: f.reviewText,
          authorName: f.author.profile?.anonymousName || 'Member',
          createdAt: f.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/listeners/profile (Listener updates their own profile)
router.put('/profile', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const schema = z.object({
      bio: z.string().min(10).optional(),
      topics: z.array(z.string()).optional(),
      languages: z.array(z.string()).optional(),
      maxCallDurationMins: z.number().min(15).max(60).optional(),
    });

    const data = schema.parse(req.body);

    const updated = await prisma.listenerProfile.update({
      where: { userId: req.user!.id },
      data,
    });

    res.json({
      success: true,
      message: 'Listener profile updated successfully.',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/listeners/status (Online / Accepting Calls toggle)
router.put('/status', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const schema = z.object({
      isOnline: z.boolean().optional(),
      isAcceptingCalls: z.boolean().optional(),
    });

    const data = schema.parse(req.body);

    const updated = await prisma.listenerProfile.update({
      where: { userId: req.user!.id },
      data,
    });

    res.json({
      success: true,
      message: `Status updated: ${updated.isOnline ? 'Online' : 'Offline'}`,
      data: {
        isOnline: updated.isOnline,
        isAcceptingCalls: updated.isAcceptingCalls,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
