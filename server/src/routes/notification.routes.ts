import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth } from '../middlewares/auth.js';
import { AuthenticatedRequest } from '../types/index.js';
import { getVapidPublicKey, sendPushToUser } from '../utils/push.js';

const router = Router();

// GET /api/v1/notifications - paginated list for current user
router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.pageSize ?? '20'), 10) || 20));
    const userId = req.user!.id;

    const [items, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.notification.count({ where: { userId } }),
      prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    res.json({
      success: true,
      data: {
        items,
        unreadCount,
        pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/notifications/unread-count
router.get('/unread-count', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const count = await prisma.notification.count({
      where: { userId: req.user!.id, isRead: false },
    });
    res.json({ success: true, data: { count } });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/notifications/:id/read
router.post('/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    await prisma.notification.updateMany({
      where: { id: req.params.id, userId: req.user!.id },
      data: { isRead: true },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/notifications/read-all
const readAllSchema = z.object({ ids: z.array(z.string()).optional() });

router.post('/read-all', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    readAllSchema.parse(req.body ?? {});
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, isRead: false },
      data: { isRead: true },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/notifications/preferences
// Non-essential notification opt-outs are stored on the user's profile row.
const prefsSchema = z.object({
  notifyBookingReminders: z.boolean().optional(),
  notifyCommunityUpdates: z.boolean().optional(),
  notifyVerificationUpdates: z.boolean().optional(),
});

router.patch('/preferences', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const data = prefsSchema.parse(req.body);
    const profile = await prisma.userProfile.upsert({
      where: { userId: req.user!.id },
      update: {},
      create: { userId: req.user!.id, displayName: 'Member' },
    });
    const current = (profile.notificationPrefs as Record<string, boolean> | null) ?? {};
    const notificationPrefs = { ...current, ...data };
    await prisma.userProfile.update({
      where: { userId: req.user!.id },
      data: { notificationPrefs },
    });
    res.json({ success: true, data: { notificationPrefs } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/notifications/push/vapid-key - public VAPID key + current device count
router.get('/push/vapid-key', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const publicKey = getVapidPublicKey();
    const subscriptionCount = await prisma.pushSubscription.count({ where: { userId: req.user!.id } });
    res.json({ success: true, data: { enabled: !!publicKey, publicKey, subscriptionCount } });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/notifications/push/test - send a test background notification to caller's devices
router.post('/push/test', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const result = await sendPushToUser(req.user!.id, {
      title: 'VOXA Push Test',
      body: 'Background call & message alerts are working on this device.',
      url: '/settings',
      tag: 'voxa-test',
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/notifications/push/subscribe - register Web Push endpoint
router.post('/push/subscribe', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const sub = z
      .object({
        endpoint: z.string().url(),
        keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
      })
      .parse(req.body);

    await prisma.pushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      update: { userId: req.user!.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      create: {
        userId: req.user!.id,
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
      },
    });

    res.status(201).json({ success: true });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/notifications/push/subscribe - unregister endpoint
router.delete('/push/subscribe', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { endpoint } = z.object({ endpoint: z.string().url() }).parse(req.body);
    await prisma.pushSubscription.deleteMany({
      where: { endpoint, userId: req.user!.id },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
