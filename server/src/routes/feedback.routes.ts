import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { AuthenticatedRequest } from '../types/index.js';

const router = Router();

// POST /api/v1/feedback
router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const schema = z.object({
      callSessionId: z.string(),
      targetUserId: z.string(),
      rating: z.number().min(1).max(5),
      tags: z.array(z.string()).default([]),
      reviewText: z.string().optional(),
      isPrivateFeedback: z.boolean().default(false),
      reportedConcern: z.boolean().default(false),
    });

    const data = schema.parse(req.body);
    const authorId = req.user!.id;

    if (authorId === data.targetUserId) {
      throw new AppError('Cannot submit feedback for yourself.', 400);
    }

    // Check if session exists and author participated
    const session = await prisma.callSession.findUnique({
      where: { id: data.callSessionId },
    });

    if (!session) {
      throw new AppError('Call session not found.', 404);
    }

    const feedback = await prisma.$transaction(async (tx) => {
      const newFeedback = await tx.sessionFeedback.create({
        data: {
          callSessionId: data.callSessionId,
          authorId,
          targetUserId: data.targetUserId,
          rating: data.rating,
          tags: data.tags,
          reviewText: data.reviewText || '',
          isPrivateFeedback: data.isPrivateFeedback,
          reportedConcern: data.reportedConcern,
        },
      });

      // Update ratings for listener if applicable
      await tx.listenerProfile.updateMany({
        where: { userId: data.targetUserId },
        data: {
          ratingSum: { increment: data.rating },
          ratingCount: { increment: 1 },
        },
      });

      // Update ratings for professional if applicable
      await tx.professionalProfile.updateMany({
        where: { userId: data.targetUserId },
        data: {
          ratingSum: { increment: data.rating },
          ratingCount: { increment: 1 },
        },
      });

      // Create notification
      await tx.notification.create({
        data: {
          userId: data.targetUserId,
          title: 'New Feedback Received',
          message: `You received a ${data.rating}-star rating for your recent voice conversation.`,
          type: 'SYSTEM',
        },
      });

      return newFeedback;
    });

    res.status(201).json({
      success: true,
      message: 'Feedback submitted successfully. Thank you for supporting the community.',
      data: feedback,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/feedback/user/:userId
router.get('/user/:userId', async (req, res, next) => {
  try {
    const { userId } = req.params;

    const feedbacks = await prisma.sessionFeedback.findMany({
      where: {
        targetUserId: userId,
        isPrivateFeedback: false,
      },
      include: {
        author: {
          select: {
            profile: {
              select: {
                displayName: true,
                anonymousName: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    const formatted = feedbacks.map((f) => ({
      id: f.id,
      rating: f.rating,
      tags: f.tags,
      reviewText: f.reviewText,
      authorName: f.author.profile?.anonymousName || 'Member',
      createdAt: f.createdAt,
    }));

    res.json({
      success: true,
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
