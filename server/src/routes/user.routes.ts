import { Router, Response } from 'express';
import { z } from 'zod';
import { ConnectionStatus } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { emitToUser, isUserOnline } from '../realtime/io.js';
import { AuthenticatedRequest } from '../types/index.js';
import { ensureUserVoxaId, normalizeVoxaId } from '../utils/voxaId.js';
import { sendPushToUser } from '../utils/push.js';

const router = Router();

// GET /api/v1/users/me - full profile for current user
router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const voxaId = await ensureUserVoxaId(req.user!.id);
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        voxaId: true,
        email: true,
        role: true,
        createdAt: true,
        profile: true,
        listenerProfile: {
          select: { id: true, approvalStatus: true, isOnline: true, isAcceptingCalls: true },
        },
        professionalProfile: {
          select: { id: true, verificationStatus: true, isAcceptingBookings: true },
        },
      },
    });
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found.' });
      return;
    }
    res.json({ success: true, data: { user: { ...user, voxaId: user.voxaId ?? voxaId } } });
  } catch (err) {
    next(err);
  }
});

const updateMeSchema = z.object({
  displayName: z.string().min(2).max(60).optional(),
  bio: z.string().max(500).optional(),
  city: z.string().max(80).optional(),
  preferredLanguage: z.string().max(40).optional(),
  preferredTopics: z.array(z.string().max(50)).max(12).optional(),
  anonymousName: z.string().min(3).max(30).optional(),
  allowAnonymousMatching: z.boolean().optional(),
  avatarUrl: z.string().url().optional().or(z.literal('')),
});

// PUT /api/v1/users/me - update member profile & preferences
router.put('/me', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const data = updateMeSchema.parse(req.body);
    const profile = await prisma.userProfile.upsert({
      where: { userId: req.user!.id },
      update: data,
      create: {
        userId: req.user!.id,
        displayName: data.displayName ?? 'Member',
        ...data,
      },
    });
    res.json({ success: true, data: { profile } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/users/me/dashboard - role-aware dashboard payload
router.get('/me/dashboard', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const role = req.user!.role;

    if (role === 'LISTENER') {
      const [profile, pendingRequests, upcoming, completed, feedback] = await Promise.all([
        prisma.listenerProfile.findUnique({ where: { userId } }),
        prisma.callSession.count({ where: { hostId: userId, status: 'REQUESTED' } }),
        prisma.callSession.count({ where: { hostId: userId, status: { in: ['ACCEPTED', 'CONNECTING'] } } }),
        prisma.callSession.findMany({
          where: { hostId: userId, status: 'COMPLETED' },
          orderBy: { updatedAt: 'desc' },
          take: 5,
          select: { id: true, sessionNumber: true, durationSeconds: true, updatedAt: true },
        }),
        prisma.sessionFeedback.aggregate({
          where: { targetUserId: userId },
          _avg: { rating: true },
          _count: true,
        }),
      ]);
      res.json({
        success: true,
        data: {
          role,
          listener: profile,
          stats: {
            pendingRequests,
            upcoming,
            completedSessions: profile?.totalSessions ?? 0,
            rating: feedback._count > 0 ? (feedback._avg.rating ?? 0) : null,
            ratingCount: feedback._count,
          },
          recentCompleted: completed,
        },
      });
      return;
    }

    if (role === 'THERAPIST') {
      const [profile, upcoming, completed, feedback] = await Promise.all([
        prisma.professionalProfile.findUnique({ where: { userId } }),
        prisma.booking.findMany({
          where: { professionalProfile: { userId }, status: 'CONFIRMED', scheduledAt: { gte: new Date() } },
          orderBy: { scheduledAt: 'asc' },
          take: 5,
          select: {
            id: true,
            bookingNumber: true,
            scheduledAt: true,
            durationMins: true,
            member: { select: { profile: { select: { displayName: true } } } },
          },
        }),
        prisma.booking.count({ where: { professionalProfile: { userId }, status: 'COMPLETED' } }),
        prisma.sessionFeedback.aggregate({
          where: { targetUserId: userId },
          _avg: { rating: true },
          _count: true,
        }),
      ]);
      res.json({
        success: true,
        data: { role, professional: profile, upcomingAppointments: upcoming, stats: { completed, rating: feedback._count > 0 ? (feedback._avg.rating ?? 0) : null, ratingCount: feedback._count } },
      });
      return;
    }

    // MEMBER (and ADMIN acting as member)
    const [recentSessions, upcomingBookings, pendingFeedback, notifications, moodRows] = await Promise.all([
      prisma.callSession.findMany({
        where: { OR: [{ memberId: userId }, { hostId: userId }] },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          sessionNumber: true,
          sessionType: true,
          status: true,
          memberId: true,
          hostId: true,
          durationSeconds: true,
          createdAt: true,
          host: { select: { profile: { select: { displayName: true, anonymousName: true } } } },
          member: { select: { profile: { select: { displayName: true, anonymousName: true } } } },
        },
      }),
      prisma.booking.findMany({
        where: { memberId: userId, status: { in: ['PENDING', 'CONFIRMED'] }, scheduledAt: { gte: new Date() } },
        orderBy: { scheduledAt: 'asc' },
        take: 5,
        select: {
          id: true,
          bookingNumber: true,
          scheduledAt: true,
          durationMins: true,
          status: true,
          professionalProfile: { select: { title: true, user: { select: { profile: { select: { displayName: true } } } } } },
        },
      }),
      prisma.callSession.count({
        where: { memberId: userId, status: 'COMPLETED', feedbacks: { none: { authorId: userId } } },
      }),
      prisma.notification.count({ where: { userId, isRead: false } }),
      prisma.moodCheckIn.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { phase: true, mood: true, score: true, callSessionId: true, createdAt: true },
      }),
    ]);

    const afterPositive = moodRows.filter((m) => m.phase === 'AFTER' && m.score >= 4).length;

    res.json({
      success: true,
      data: {
        role,
        recentSessions,
        upcomingBookings,
        stats: { pendingFeedback, unreadNotifications: notifications },
        moodSummary: {
          totalCheckins: moodRows.length,
          feltLighterCount: afterPositive,
          latestMood: moodRows[0]?.mood ?? null,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/users/me - deactivate account (data-minimization friendly)
router.delete('/me', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { isActive: false },
    });
    res.json({ success: true, message: 'Account deactivated. Contact support to permanently delete your data.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/users/lookup?voxaId=VOX-XXXXXX - find a user by their shareable unique VOXA ID
router.get('/lookup', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const raw = typeof req.query.voxaId === 'string' ? req.query.voxaId : '';
    const voxaId = normalizeVoxaId(raw);
    if (!voxaId) {
      throw new AppError('Enter a valid VOXA ID (for example VOX-ABC123).', 400);
    }

    const target = await prisma.user.findUnique({
      where: { voxaId },
      select: {
        id: true,
        voxaId: true,
        role: true,
        isActive: true,
        profile: { select: { displayName: true, city: true, bio: true } },
      },
    });

    if (!target || !target.isActive) {
      throw new AppError('No active user found with that VOXA ID.', 404);
    }

    const currentUserId = req.user!.id;
    const isBlocked = await prisma.blockedUser.count({
      where: {
        OR: [
          { blockerId: currentUserId, blockedId: target.id },
          { blockerId: target.id, blockedId: currentUserId },
        ],
      },
    });
    if (isBlocked > 0) {
      throw new AppError('No active user found with that VOXA ID.', 404);
    }

    let connectionStatus: 'SELF' | 'NONE' | 'PENDING_SENT' | 'PENDING_RECEIVED' | 'ACCEPTED' = 'NONE';
    let connectionId: string | null = null;

    if (target.id === currentUserId) {
      connectionStatus = 'SELF';
    } else {
      const existing = await prisma.userConnection.findFirst({
        where: {
          OR: [
            { requesterId: currentUserId, recipientId: target.id },
            { requesterId: target.id, recipientId: currentUserId },
          ],
        },
      });
      if (existing) {
        connectionId = existing.id;
        if (existing.status === ConnectionStatus.ACCEPTED) {
          connectionStatus = 'ACCEPTED';
        } else if (existing.status === ConnectionStatus.PENDING) {
          connectionStatus = existing.requesterId === currentUserId ? 'PENDING_SENT' : 'PENDING_RECEIVED';
        }
      }
    }

    res.json({
      success: true,
      data: {
        user: {
          id: target.id,
          voxaId: target.voxaId,
          displayName: target.profile?.displayName ?? 'VOXA Member',
          role: target.role,
          city: target.profile?.city ?? null,
          bio: target.profile?.bio ?? null,
          isOnline: isUserOnline(target.id),
          connectionStatus,
          connectionId,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/users/connections - accepted contacts and pending requests
router.get('/connections', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const rows = await prisma.userConnection.findMany({
      where: {
        OR: [{ requesterId: userId }, { recipientId: userId }],
        status: { in: [ConnectionStatus.PENDING, ConnectionStatus.ACCEPTED] },
      },
      include: {
        requester: {
          select: {
            id: true,
            voxaId: true,
            role: true,
            isActive: true,
            profile: { select: { displayName: true, city: true } },
          },
        },
        recipient: {
          select: {
            id: true,
            voxaId: true,
            role: true,
            isActive: true,
            profile: { select: { displayName: true, city: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const formatPeer = (u: {
      id: string;
      voxaId: string | null;
      role: string;
      profile: { displayName: string; city: string | null } | null;
    }) => ({
      id: u.id,
      voxaId: u.voxaId,
      displayName: u.profile?.displayName ?? 'VOXA Member',
      role: u.role,
      city: u.profile?.city ?? null,
      isOnline: isUserOnline(u.id),
    });

    const acceptedIds = rows.filter((r) => r.status === ConnectionStatus.ACCEPTED).map((r) => r.id);
    const unreadGroups = acceptedIds.length
      ? await prisma.directMessage.groupBy({
          by: ['connectionId'],
          where: {
            connectionId: { in: acceptedIds },
            senderId: { not: userId },
            readAt: null,
          },
          _count: true,
        })
      : [];
    const unreadMap = new Map<string, number>();
    for (const g of unreadGroups) {
      if (g.connectionId) unreadMap.set(g.connectionId, g._count);
    }

    const contacts = rows
      .filter((r) => r.status === ConnectionStatus.ACCEPTED)
      .map((r) => {
        const peer = r.requesterId === userId ? r.recipient : r.requester;
        if (!peer.isActive) return null;
        return {
          connectionId: r.id,
          connectedAt: r.updatedAt,
          unreadCount: unreadMap.get(r.id) ?? 0,
          user: formatPeer(peer),
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);

    const totalUnreadMessages = contacts.reduce((sum, c) => sum + c.unreadCount, 0);

    const incomingRequests = rows
      .filter((r) => r.status === ConnectionStatus.PENDING && r.recipientId === userId && r.requester.isActive)
      .map((r) => ({ connectionId: r.id, createdAt: r.createdAt, user: formatPeer(r.requester) }));

    const outgoingRequests = rows
      .filter((r) => r.status === ConnectionStatus.PENDING && r.requesterId === userId && r.recipient.isActive)
      .map((r) => ({ connectionId: r.id, createdAt: r.createdAt, user: formatPeer(r.recipient) }));

    res.json({
      success: true,
      data: { contacts, incomingRequests, outgoingRequests, totalUnreadMessages },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/users/connections - send a contact request by voxaId or userId (auto-accepts mutual requests)
router.post('/connections', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const schema = z.object({
      voxaId: z.string().optional(),
      targetUserId: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const currentUserId = req.user!.id;

    let target = null;
    if (body.voxaId) {
      const normalized = normalizeVoxaId(body.voxaId);
      if (!normalized) throw new AppError('Enter a valid VOXA ID.', 400);
      target = await prisma.user.findUnique({
        where: { voxaId: normalized },
        select: { id: true, isActive: true, profile: { select: { displayName: true } } },
      });
    } else if (body.targetUserId) {
      target = await prisma.user.findUnique({
        where: { id: body.targetUserId },
        select: { id: true, isActive: true, profile: { select: { displayName: true } } },
      });
    } else {
      throw new AppError('Provide a VOXA ID to add a contact.', 400);
    }

    if (!target || !target.isActive) {
      throw new AppError('User not found.', 404);
    }
    if (target.id === currentUserId) {
      throw new AppError('Cannot add yourself as a contact.', 400);
    }

    const blocked = await prisma.blockedUser.count({
      where: {
        OR: [
          { blockerId: currentUserId, blockedId: target.id },
          { blockerId: target.id, blockedId: currentUserId },
        ],
      },
    });
    if (blocked > 0) {
      throw new AppError('Cannot connect with this user.', 403);
    }

    const me = await prisma.user.findUnique({
      where: { id: currentUserId },
      select: { voxaId: true, profile: { select: { displayName: true } } },
    });
    const myName = me?.profile?.displayName ?? 'A VOXA member';

    const existing = await prisma.userConnection.findFirst({
      where: {
        OR: [
          { requesterId: currentUserId, recipientId: target.id },
          { requesterId: target.id, recipientId: currentUserId },
        ],
      },
    });

    if (existing) {
      if (existing.status === ConnectionStatus.ACCEPTED) {
        res.json({ success: true, message: 'You are already connected.', data: { connection: existing } });
        return;
      }
      if (existing.status === ConnectionStatus.PENDING && existing.requesterId === target.id) {
        // Mutual add: accept the incoming request immediately.
        const accepted = await prisma.userConnection.update({
          where: { id: existing.id },
          data: { status: ConnectionStatus.ACCEPTED },
        });
        await prisma.notification.create({
          data: {
            userId: target.id,
            title: 'Contact Request Accepted',
            message: `${myName} added you back. You can now call each other directly.`,
            type: 'SYSTEM',
          },
        });
        emitToUser(target.id, 'notification:new', {});
        emitToUser(target.id, 'connection:updated', {});
        res.json({ success: true, message: 'Connected! You can now call each other.', data: { connection: accepted } });
        return;
      }
      if (existing.status === ConnectionStatus.PENDING && existing.requesterId === currentUserId) {
        res.json({ success: true, message: 'Contact request already sent.', data: { connection: existing } });
        return;
      }
      // Re-request after an earlier rejection
      await prisma.userConnection.delete({ where: { id: existing.id } });
    }

    const connection = await prisma.userConnection.create({
      data: {
        requesterId: currentUserId,
        recipientId: target.id,
        status: ConnectionStatus.PENDING,
      },
    });

    await prisma.notification.create({
      data: {
        userId: target.id,
        title: 'New Contact Request',
        message: `${myName}${me?.voxaId ? ` (${me.voxaId})` : ''} wants to add you on VOXA.`,
        type: 'SYSTEM',
      },
    });
    emitToUser(target.id, 'notification:new', {});
    emitToUser(target.id, 'connection:updated', {});

    res.status(201).json({
      success: true,
      message: 'Contact request sent. Once they accept, you can call each other directly.',
      data: { connection },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/users/connections/:id - accept or reject an incoming contact request
router.put('/connections/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { action } = z.object({ action: z.enum(['ACCEPT', 'REJECT']) }).parse(req.body);
    const connection = await prisma.userConnection.findUnique({ where: { id: req.params.id } });
    if (!connection) throw new AppError('Connection request not found.', 404);
    if (connection.recipientId !== req.user!.id) {
      throw new AppError('Only the recipient can respond to this request.', 403);
    }
    if (connection.status !== ConnectionStatus.PENDING) {
      throw new AppError('This request has already been handled.', 400);
    }

    const updated = await prisma.userConnection.update({
      where: { id: connection.id },
      data: { status: action === 'ACCEPT' ? ConnectionStatus.ACCEPTED : ConnectionStatus.REJECTED },
    });

    if (action === 'ACCEPT') {
      const me = await prisma.user.findUnique({
        where: { id: req.user!.id },
        select: { profile: { select: { displayName: true } } },
      });
      await prisma.notification.create({
        data: {
          userId: connection.requesterId,
          title: 'Contact Request Accepted',
          message: `${me?.profile?.displayName ?? 'Your contact'} accepted your request. You can now call each other directly.`,
          type: 'SYSTEM',
        },
      });
      emitToUser(connection.requesterId, 'notification:new', {});
    }
    emitToUser(connection.requesterId, 'connection:updated', {});

    res.json({ success: true, data: { connection: updated } });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/users/connections/:id - cancel a sent request or remove a contact
router.delete('/connections/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const connection = await prisma.userConnection.findUnique({ where: { id: req.params.id } });
    if (!connection) throw new AppError('Connection not found.', 404);
    if (connection.requesterId !== req.user!.id && connection.recipientId !== req.user!.id) {
      throw new AppError('Unauthorized.', 403);
    }
    await prisma.userConnection.delete({ where: { id: connection.id } });
    const otherId = connection.requesterId === req.user!.id ? connection.recipientId : connection.requesterId;
    emitToUser(otherId, 'connection:updated', {});
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/users/connections/:id/messages - direct text chat history for an accepted contact
router.get('/connections/:id/messages', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const connection = await prisma.userConnection.findUnique({ where: { id: req.params.id } });
    if (!connection || connection.status !== ConnectionStatus.ACCEPTED) {
      throw new AppError('Accepted contact connection not found.', 404);
    }
    if (connection.requesterId !== userId && connection.recipientId !== userId) {
      throw new AppError('Unauthorized.', 403);
    }

    const [items] = await Promise.all([
      prisma.directMessage.findMany({
        where: { connectionId: connection.id },
        orderBy: { createdAt: 'asc' },
        take: 100,
        select: { id: true, connectionId: true, senderId: true, text: true, readAt: true, createdAt: true },
      }),
      prisma.directMessage.updateMany({
        where: { connectionId: connection.id, senderId: { not: userId }, readAt: null },
        data: { readAt: new Date() },
      }),
    ]);

    res.json({ success: true, data: { items } });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/users/connections/:id/read - mark incoming direct messages read
router.post('/connections/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const connection = await prisma.userConnection.findUnique({ where: { id: req.params.id } });
    if (!connection || connection.status !== ConnectionStatus.ACCEPTED) {
      throw new AppError('Accepted contact connection not found.', 404);
    }
    if (connection.requesterId !== userId && connection.recipientId !== userId) {
      throw new AppError('Unauthorized.', 403);
    }
    await prisma.directMessage.updateMany({
      where: { connectionId: connection.id, senderId: { not: userId }, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/users/connections/:id/messages - send a real-time message to an accepted contact
router.post('/connections/:id/messages', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const { text } = z.object({ text: z.string().trim().min(1).max(1000) }).parse(req.body);

    const connection = await prisma.userConnection.findUnique({ where: { id: req.params.id } });
    if (!connection || connection.status !== ConnectionStatus.ACCEPTED) {
      throw new AppError('Accepted contact connection not found.', 404);
    }
    if (connection.requesterId !== userId && connection.recipientId !== userId) {
      throw new AppError('Unauthorized.', 403);
    }

    const otherId = connection.requesterId === userId ? connection.recipientId : connection.requesterId;
    const blockCount = await prisma.blockedUser.count({
      where: {
        OR: [
          { blockerId: userId, blockedId: otherId },
          { blockerId: otherId, blockedId: userId },
        ],
      },
    });
    if (blockCount > 0) {
      throw new AppError('Messages cannot be sent between blocked users.', 403);
    }

    const [message, senderProfile] = await Promise.all([
      prisma.directMessage.create({
        data: {
          connectionId: connection.id,
          senderId: userId,
          text,
        },
        select: { id: true, connectionId: true, senderId: true, text: true, createdAt: true },
      }),
      prisma.userProfile.findUnique({ where: { userId }, select: { displayName: true } }),
    ]);

    const senderName = senderProfile?.displayName ?? 'Your VOXA contact';
    emitToUser(otherId, 'chat:message', { ...message, senderName });
    void sendPushToUser(otherId, {
      title: senderName,
      body: text.slice(0, 100),
      url: '/contacts',
      tag: `chat-${connection.id}`,
    });

    res.status(201).json({ success: true, data: { message } });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/users/mood - record a before/after mood check-in
router.post('/mood', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const schema = z.object({
      phase: z.enum(['BEFORE', 'AFTER']),
      mood: z.string().min(2).max(24),
      score: z.number().int().min(1).max(5).default(3),
      callSessionId: z.string().uuid().optional(),
      note: z.string().trim().max(240).optional(),
    });
    const body = schema.parse(req.body);
    const checkIn = await prisma.moodCheckIn.create({
      data: {
        userId: req.user!.id,
        phase: body.phase,
        mood: body.mood,
        score: body.score,
        callSessionId: body.callSessionId,
        note: body.note || undefined,
      },
    });
    res.status(201).json({ success: true, data: { checkIn } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/users/moods - mood check-in timeline for trend chart
router.get('/moods', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const items = await prisma.moodCheckIn.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, phase: true, mood: true, score: true, note: true, callSessionId: true, createdAt: true },
    });
    res.json({ success: true, data: { items } });
  } catch (err) {
    next(err);
  }
});

export default router;
