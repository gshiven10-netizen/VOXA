import { Router } from 'express';
import { Prisma, Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { AuthenticatedRequest } from '../types/index.js';
import {
  generateMoodInsights,
  getAiRuntimeInfo,
  runCompanionAgent,
  triageSafetyReport,
} from '../utils/aiAgent.js';

const router = Router();
router.use(requireAuth);

const companionPostSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty.').max(2000, 'Message is too long.'),
});

// GET /api/v1/ai/companion
router.get('/companion', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const runtime = getAiRuntimeInfo();

    const rows = await prisma.aiMessage.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.json({
      success: true,
      data: {
        providerMode: runtime.providerMode,
        model: runtime.model,
        messages: rows.reverse(),
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/ai/companion
router.post('/companion', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = companionPostSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.errors[0]?.message || 'Invalid companion message.', 400);
    }

    const userId = req.user!.id;
    const { message } = parsed.data;

    const priorRows = await prisma.aiMessage.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: { role: true, content: true },
    });

    const userMessage = await prisma.aiMessage.create({
      data: {
        userId,
        role: 'user',
        content: message,
      },
    });

    const result = await runCompanionAgent({
      userId,
      history: priorRows.reverse(),
      message,
    });

    const assistantMessage = await prisma.aiMessage.create({
      data: {
        userId,
        role: 'assistant',
        content: result.reply,
        actions: result.actions as unknown as Prisma.InputJsonValue,
      },
    });

    res.status(201).json({
      success: true,
      data: {
        reply: result.reply,
        toolCalls: result.toolCalls,
        actions: result.actions,
        providerMode: result.providerMode,
        model: result.model,
        crisisDetected: result.crisisDetected,
        userMessage,
        assistantMessage,
      },
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/ai/companion
router.delete('/companion', async (req: AuthenticatedRequest, res, next) => {
  try {
    await prisma.aiMessage.deleteMany({
      where: { userId: req.user!.id },
    });
    res.json({ success: true, data: { cleared: true } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/ai/mood-insights
router.get('/mood-insights', async (req: AuthenticatedRequest, res, next) => {
  try {
    const insights = await generateMoodInsights(req.user!.id);
    res.json({ success: true, data: insights });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/ai/triage-report/:id (Admin only, advisory triage)
router.post('/triage-report/:id', requireRole(Role.ADMIN), async (req: AuthenticatedRequest, res, next) => {
  try {
    const reportId = String(req.params.id || '').trim();
    if (!reportId) {
      throw new AppError('Report ID is required.', 400);
    }

    const triage = await triageSafetyReport(reportId);
    if (!triage) {
      throw new AppError('Report not found.', 404);
    }

    res.json({ success: true, data: triage });
  } catch (err) {
    next(err);
  }
});

export default router;
