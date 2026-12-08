import { Router, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { SessionStatus, SessionType, Role, ConnectionStatus } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { emitToUser, listAudioCircles } from '../realtime/io.js';
import { AuthenticatedRequest } from '../types/index.js';
import { sendPushToUser } from '../utils/push.js';

const router = Router();

// POST /api/v1/calls/initiate
router.post('/initiate', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const schema = z.object({
      hostId: z.string(), // listener or therapist user ID
      categoryId: z.string().optional(),
      sessionType: z.nativeEnum(SessionType).default(SessionType.PEER_SUPPORT),
      bookingId: z.string().optional(),
    });

    const data = schema.parse(req.body);
    const memberId = req.user!.id;

    if (data.hostId === memberId) {
      throw new AppError('Cannot initiate a call with yourself.', 400);
    }

    // Blocked users can never connect, in either direction.
    const blockCount = await prisma.blockedUser.count({
      where: {
        OR: [
          { blockerId: memberId, blockedId: data.hostId },
          { blockerId: data.hostId, blockedId: memberId },
        ],
      },
    });
    if (blockCount > 0) {
      throw new AppError('This call cannot be placed.', 403);
    }

    // The host must exist, be active, and (for listeners) be approved.
    const host = await prisma.user.findUnique({
      where: { id: data.hostId },
      select: {
        id: true,
        isActive: true,
        role: true,
        listenerProfile: { select: { isApproved: true, isAcceptingCalls: true } },
        professionalProfile: { select: { isVerified: true, isAcceptingBookings: true } },
      },
    });
    if (!host || !host.isActive) {
      throw new AppError('The person you are calling is not available.', 404);
    }

    const mutualConnection = await prisma.userConnection.findFirst({
      where: {
        status: ConnectionStatus.ACCEPTED,
        OR: [
          { requesterId: memberId, recipientId: data.hostId },
          { requesterId: data.hostId, recipientId: memberId },
        ],
      },
      select: { id: true },
    });

    if (!mutualConnection) {
      if (host.role === Role.LISTENER && !host.listenerProfile?.isApproved) {
        throw new AppError('This listener is not currently approved to take calls.', 403);
      }
      if (
        data.sessionType === SessionType.PROFESSIONAL_CONSULTATION &&
        host.role === Role.THERAPIST &&
        !host.professionalProfile?.isVerified
      ) {
        throw new AppError('This professional is pending verification and cannot take consultations.', 403);
      }
    }

    // Expire stale unaccepted rings (> 2 min old) so crashed calls never block re-dialing.
    const staleCutoff = new Date(Date.now() - 2 * 60_000);
    await prisma.callSession.updateMany({
      where: {
        memberId,
        hostId: data.hostId,
        status: { in: [SessionStatus.REQUESTED, SessionStatus.PENDING_ACCEPTANCE] },
        createdAt: { lt: staleCutoff },
      },
      data: { status: SessionStatus.CANCELLED, endedAt: new Date() },
    });

    // Duplicate-request prevention: no repeated ring while one is open (exclude scheduled booking placeholders).
    const openDuplicate = await prisma.callSession.findFirst({
      where: {
        memberId,
        hostId: data.hostId,
        ...(data.bookingId ? { id: '__never__' } : { bookingId: null }),
        status: { in: [SessionStatus.REQUESTED, SessionStatus.PENDING_ACCEPTANCE, SessionStatus.ACCEPTED, SessionStatus.CONNECTING, SessionStatus.ACTIVE] },
      },
      select: { id: true },
    });
    if (openDuplicate) {
      throw new AppError('You already have an open call request with this person.', 409);
    }

    // Simultaneous call glare check: if the recipient is already ringing us, prompt caller to accept instead.
    const reverseOpen = await prisma.callSession.findFirst({
      where: {
        memberId: data.hostId,
        hostId: memberId,
        status: { in: [SessionStatus.REQUESTED, SessionStatus.PENDING_ACCEPTANCE] },
      },
      select: { id: true },
    });
    if (reverseOpen) {
      throw new AppError('This user is already calling you — accept their incoming call.', 409);
    }

    // Busy check: avoid ringing someone who is already in an active conversation.
    const hostBusy = await prisma.callSession.findFirst({
      where: {
        OR: [{ hostId: data.hostId }, { memberId: data.hostId }],
        status: { in: [SessionStatus.CONNECTING, SessionStatus.ACTIVE] },
      },
      select: { id: true },
    });
    if (hostBusy) {
      throw new AppError('This person is currently on another call.', 409);
    }

    let callSession = data.bookingId
      ? await prisma.callSession.findUnique({
          where: { bookingId: data.bookingId },
          include: {
            member: { select: { id: true, profile: true } },
            host: { select: { id: true, profile: true } },
          },
        })
      : null;

    if (callSession) {
      if (callSession.memberId !== memberId && callSession.hostId !== memberId) {
        throw new AppError('Unauthorized access to this consultation session.', 403);
      }
      callSession = await prisma.callSession.update({
        where: { id: callSession.id },
        data: { status: SessionStatus.REQUESTED },
        include: {
          member: { select: { id: true, profile: true } },
          host: { select: { id: true, profile: true } },
        },
      });
    } else {
      const sessionNumber = `SES-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
      const roomToken = `room_${sessionNumber}_${Date.now()}`;

      callSession = await prisma.callSession.create({
        data: {
          sessionNumber,
          sessionType: data.sessionType,
          status: SessionStatus.REQUESTED,
          memberId,
          hostId: data.hostId,
          categoryId: data.categoryId,
          bookingId: data.bookingId,
          callRoomToken: roomToken,
          participants: {
            create: [
              { userId: memberId, role: req.user!.role },
              { userId: data.hostId, role: host.role },
            ],
          },
        },
        include: {
          member: { select: { id: true, profile: true } },
          host: { select: { id: true, profile: true } },
        },
      });
    }

    // Notify host of incoming call
    await prisma.notification.create({
      data: {
        userId: data.hostId,
        title: 'Incoming Voice Call',
        message: `${callSession.member.profile?.anonymousName || 'A member'} is calling you.`,
        type: 'CALL_INCOMING',
        data: JSON.stringify({ callSessionId: callSession.id, sessionNumber: callSession.sessionNumber }),
      },
    });

    const callerName = mutualConnection
      ? (callSession.member.profile?.displayName ?? callSession.member.profile?.anonymousName ?? 'A VOXA contact')
      : callSession.member.profile?.allowAnonymousMatching === false
        ? (callSession.member.profile?.displayName ?? 'A VOXA member')
        : (callSession.member.profile?.anonymousName ?? 'A VOXA member');

    // Real-time ring to the host (socket room keyed by user id).
    emitToUser(data.hostId, 'call:incoming', {
      session: {
        id: callSession.id,
        sessionNumber: callSession.sessionNumber,
        sessionType: callSession.sessionType,
        status: callSession.status,
        memberId,
        hostId: data.hostId,
        createdAt: callSession.createdAt,
      },
      fromName: callerName,
    });

    void sendPushToUser(data.hostId, {
      title: 'Incoming VOXA Voice Call',
      body: `${callerName} is calling you on VOXA.`,
      url: '/dashboard',
      tag: `call-${callSession.id}`,
      requireInteraction: true,
    });

    res.status(201).json({
      success: true,
      message: 'Call initiated. Ringing recipient...',
      data: callSession,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/calls/ice-servers - STUN + optional ephemeral HMAC-SHA1 TURN credentials
router.get('/ice-servers', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  const rawTurn = process.env.TURN_URLS || process.env.TURN_URL || '';
  const turnUrls = rawTurn.split(',').map((u) => u.trim()).filter(Boolean);
  const turnSecret = process.env.TURN_SECRET;
  if (turnUrls.length > 0 && turnSecret) {
    const ttlSeconds = 3600;
    const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
    const username = `${expiry}:${req.user!.id}`;
    const credential = crypto.createHmac('sha1', turnSecret).update(username).digest('base64');
    iceServers.push({ urls: turnUrls, username, credential });
  } else if (turnUrls.length > 0 && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
    iceServers.push({
      urls: turnUrls,
      username: process.env.TURN_USERNAME,
      credential: process.env.TURN_CREDENTIAL,
    });
  }

  res.json({ success: true, data: { iceServers } });
});

// GET /api/v1/calls/circles - active group Audio Circle rooms
router.get('/circles', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: { items: listAudioCircles() } });
});

// GET /api/v1/calls/user/history
router.get('/user/history', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const statusParam = typeof req.query.status === 'string' && req.query.status.length > 0 ? req.query.status : undefined;
    const statusFilter =
      statusParam && Object.values(SessionStatus).includes(statusParam as SessionStatus)
        ? (statusParam as SessionStatus)
        : undefined;

    const sessions = await prisma.callSession.findMany({
      where: {
        OR: [{ memberId: userId }, { hostId: userId }],
        ...(statusFilter ? { status: statusFilter } : {}),
      },
      include: {
        member: { select: { id: true, profile: { select: { displayName: true, anonymousName: true } } } },
        host: { select: { id: true, profile: { select: { displayName: true, anonymousName: true } } } },
        category: true,
        feedbacks: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const connections = await prisma.userConnection.findMany({
      where: {
        status: ConnectionStatus.ACCEPTED,
        OR: [{ requesterId: userId }, { recipientId: userId }],
      },
      select: { requesterId: true, recipientId: true },
    });
    const connectedIds = new Set(
      connections.map((c) => (c.requesterId === userId ? c.recipientId : c.requesterId))
    );

    // Strip real display names on random anonymous sessions unless the users are connected contacts.
    const sanitized = sessions.map((s) => {
      const peerId = s.memberId === userId ? s.hostId : s.memberId;
      if (s.sessionType === SessionType.COMMUNITY_VOICE && !connectedIds.has(peerId)) {
        return {
          ...s,
          member: s.member
            ? { id: s.member.id, profile: { anonymousName: s.member.profile?.anonymousName ?? 'Anonymous Peer' } }
            : s.member,
          host: s.host
            ? { id: s.host.id, profile: { anonymousName: s.host.profile?.anonymousName ?? 'Anonymous Peer' } }
            : s.host,
        };
      }
      return s;
    });

    res.json({
      success: true,
      data: { items: sanitized },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/calls/:id
router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { id } = req.params;

    const session = await prisma.callSession.findFirst({
      where: {
        OR: [{ id }, { sessionNumber: id }, { callRoomToken: id }],
      },
      include: {
        member: { select: { id: true, profile: true } },
        host: { select: { id: true, profile: true } },
        category: true,
        booking: true,
        participants: true,
      },
    });

    if (!session) {
      throw new AppError('Call session not found.', 404);
    }

    // Verify authorized user
    const isParticipant = session.memberId === req.user!.id || session.hostId === req.user!.id || req.user!.role === Role.ADMIN;
    if (!isParticipant) {
      throw new AppError('Unauthorized access to this call session.', 403);
    }

    const peerId = session.memberId === req.user!.id ? session.hostId : session.memberId;
    const isConnected = await prisma.userConnection.findFirst({
      where: {
        status: ConnectionStatus.ACCEPTED,
        OR: [
          { requesterId: req.user!.id, recipientId: peerId },
          { requesterId: peerId, recipientId: req.user!.id },
        ],
      },
      select: { id: true },
    });

    const sanitized =
      session.sessionType === SessionType.COMMUNITY_VOICE && !isConnected && req.user!.role !== Role.ADMIN
        ? {
            ...session,
            member: session.member
              ? { id: session.member.id, profile: { anonymousName: session.member.profile?.anonymousName ?? 'Anonymous Peer' } }
              : session.member,
            host: session.host
              ? { id: session.host.id, profile: { anonymousName: session.host.profile?.anonymousName ?? 'Anonymous Peer' } }
              : session.host,
          }
        : session;

    res.json({
      success: true,
      data: sanitized,
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/calls/:id/status - Transitions: ACCEPTED, CONNECTING, ACTIVE, DECLINED, FAILED
router.put('/:id/status', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const { status } = z.object({ status: z.nativeEnum(SessionStatus) }).parse(req.body);

    const session = await prisma.callSession.findUnique({ where: { id } });
    if (!session) {
      throw new AppError('Session not found.', 404);
    }

    const isParticipant = session.memberId === req.user!.id || session.hostId === req.user!.id || req.user!.role === Role.ADMIN;
    if (!isParticipant) {
      throw new AppError('Unauthorized access to this call session.', 403);
    }

    const updateData: any = { status };

    if (status === SessionStatus.ACTIVE && !session.startedAt) {
      updateData.startedAt = new Date();
    }

    const updated = await prisma.callSession.update({
      where: { id },
      data: updateData,
    });

    if (status === SessionStatus.DECLINED) {
      const otherId = session.memberId === req.user!.id ? session.hostId : session.memberId;
      emitToUser(otherId, 'call:declined', { callSessionId: session.id });
    }

    res.json({
      success: true,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/calls/:id/end
router.post('/:id/end', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;

    const session = await prisma.callSession.findUnique({ where: { id } });
    if (!session) {
      throw new AppError('Call session not found.', 404);
    }
    const isParticipant = session.memberId === req.user!.id || session.hostId === req.user!.id || req.user!.role === Role.ADMIN;
    if (!isParticipant) {
      throw new AppError('Unauthorized access to this call session.', 403);
    }

    const now = new Date();
    const started = session.startedAt || session.createdAt;
    const durationSeconds = Math.max(1, Math.round((now.getTime() - started.getTime()) / 1000));

    const { updated, didTransition } = await prisma.$transaction(async (tx) => {
      const lock = await tx.callSession.updateMany({
        where: {
          id,
          status: {
            notIn: [
              SessionStatus.COMPLETED,
              SessionStatus.DECLINED,
              SessionStatus.CANCELLED,
              SessionStatus.FAILED,
              SessionStatus.NO_SHOW,
            ],
          },
        },
        data: {
          status: SessionStatus.COMPLETED,
          endedAt: now,
          durationSeconds,
          notes: notes || session.notes,
        },
      });

      const endedSession = await tx.callSession.findUniqueOrThrow({ where: { id } });
      if (lock.count === 0) {
        return { updated: endedSession, didTransition: false };
      }

      // Update participant records
      await tx.sessionParticipant.updateMany({
        where: { callSessionId: id, leftAt: null },
        data: { leftAt: now },
      });

      // Increment total sessions for listener or therapist once per completed call
      if (session.sessionType === SessionType.PEER_SUPPORT) {
        await tx.listenerProfile.updateMany({
          where: { userId: session.hostId },
          data: { totalSessions: { increment: 1 } },
        });
      } else if (session.sessionType === SessionType.PROFESSIONAL_CONSULTATION) {
        await tx.professionalProfile.updateMany({
          where: { userId: session.hostId },
          data: { totalConsultations: { increment: 1 } },
        });
      }

      return { updated: endedSession, didTransition: true };
    });

    if (didTransition) {
      const otherId = session.memberId === req.user!.id ? session.hostId : session.memberId;
      emitToUser(otherId, 'call:ended', { callSessionId: session.id });
    }

    res.json({
      success: true,
      message: 'Call ended successfully.',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/calls/:id/stay-connected - optional post-call mutual reveal / contact add
router.post('/:id/stay-connected', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const session = await prisma.callSession.findUnique({ where: { id } });
    if (!session) {
      throw new AppError('Call session not found.', 404);
    }
    if (session.memberId !== userId && session.hostId !== userId) {
      throw new AppError('Unauthorized access to this call session.', 403);
    }

    const isMember = session.memberId === userId;
    const updated = await prisma.callSession.update({
      where: { id },
      data: isMember ? { revealConsentMember: true } : { revealConsentHost: true },
    });

    const peerId = isMember ? session.hostId : session.memberId;

    if (updated.revealConsentMember && updated.revealConsentHost) {
      // Mutual consent achieved — add as accepted contacts if not already connected.
      const existing = await prisma.userConnection.findFirst({
        where: {
          OR: [
            { requesterId: userId, recipientId: peerId },
            { requesterId: peerId, recipientId: userId },
          ],
        },
      });
      if (!existing) {
        await prisma.userConnection.create({
          data: { requesterId: session.memberId, recipientId: session.hostId, status: ConnectionStatus.ACCEPTED },
        });
      } else if (existing.status !== ConnectionStatus.ACCEPTED) {
        await prisma.userConnection.update({
          where: { id: existing.id },
          data: { status: ConnectionStatus.ACCEPTED },
        });
      }

      const [myUser, peerUser] = await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, voxaId: true, profile: { select: { displayName: true } } },
        }),
        prisma.user.findUnique({
          where: { id: peerId },
          select: { id: true, voxaId: true, profile: { select: { displayName: true } } },
        }),
      ]);

      const myPeerInfo = {
        id: myUser?.id ?? userId,
        voxaId: myUser?.voxaId ?? null,
        displayName: myUser?.profile?.displayName ?? 'VOXA Member',
      };
      const targetPeerInfo = {
        id: peerUser?.id ?? peerId,
        voxaId: peerUser?.voxaId ?? null,
        displayName: peerUser?.profile?.displayName ?? 'VOXA Member',
      };

      emitToUser(peerId, 'call:stay-connected-matched', { callSessionId: session.id, peer: myPeerInfo });
      emitToUser(peerId, 'connection:updated', {});
      emitToUser(userId, 'connection:updated', {});

      res.json({
        success: true,
        data: { status: 'CONNECTED', peer: targetPeerInfo },
      });
      return;
    }

    // Only one side opted in so far — notify peer privately without revealing identity
    emitToUser(peerId, 'call:stay-connected-pending', { callSessionId: session.id });
    res.json({
      success: true,
      data: { status: 'WAITING_FOR_PEER' },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/calls/:id/telemetry - save anonymized WebRTC quality metrics
router.post('/:id/telemetry', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const schema = z.object({
      rttMs: z.number().min(0).max(30_000).nullable().optional(),
      jitterMs: z.number().min(0).max(10_000).nullable().optional(),
      packetLossPct: z.number().min(0).max(100).nullable().optional(),
      candidateType: z.string().max(32).nullable().optional(),
      rating: z.enum(['good', 'fair', 'poor']).optional(),
    });
    const telemetry = schema.parse(req.body ?? {});

    const session = await prisma.callSession.findUnique({
      where: { id },
      select: { id: true, memberId: true, hostId: true },
    });
    if (!session) throw new AppError('Call session not found.', 404);
    if (session.memberId !== req.user!.id && session.hostId !== req.user!.id) {
      throw new AppError('Unauthorized access to this call session.', 403);
    }

    await prisma.callSession.update({
      where: { id },
      data: { qualityStats: telemetry },
    });

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
