import { Router, Response } from 'express';
import { z } from 'zod';
import { MatchRequestStatus, SessionStatus, SessionType, ApprovalStatus, Role } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { emitToUser, getOnlineUserCount, isUserOnline } from '../realtime/io.js';
import { AuthenticatedRequest } from '../types/index.js';
import { getAnonymousPeerSummary } from '../utils/peerSummary.js';
import { ensureDefaultCategories } from '../utils/bootstrapDefaults.js';

const router = Router();

const OPEN_CALL_STATUSES = [
  SessionStatus.REQUESTED,
  SessionStatus.PENDING_ACCEPTANCE,
  SessionStatus.ACCEPTED,
  SessionStatus.CONNECTING,
  SessionStatus.ACTIVE,
];

const STALE_QUEUE_MS = 3 * 60_000;

async function expireStaleQueueRequests() {
  const cutoff = new Date(Date.now() - STALE_QUEUE_MS);
  await prisma.matchRequest.updateMany({
    where: { status: MatchRequestStatus.WAITING, createdAt: { lt: cutoff } },
    data: { status: MatchRequestStatus.EXPIRED },
  });
}

// GET /api/v1/matching/pool-stats - live count of connected users & waiting queue
router.get('/pool-stats', requireAuth, async (_req: AuthenticatedRequest, res: Response, next) => {
  try {
    await expireStaleQueueRequests();
    const waitingInQueue = await prisma.matchRequest.count({
      where: { status: MatchRequestStatus.WAITING },
    });
    res.json({
      success: true,
      data: {
        onlineUsers: getOnlineUserCount(),
        waitingInQueue,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/matching/request
router.post('/request', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    await expireStaleQueueRequests();
    const schema = z.object({
      categoryId: z.string().optional(),
      preferredLanguage: z.string().default('Any'),
      topic: z.string().optional(),
      mode: z.enum(['RANDOM_PEER', 'LISTENER', 'AUTO']).default('AUTO'),
      excludeUserId: z.string().optional(),
      allowAnyLanguage: z.boolean().default(false),
    });

    const data = schema.parse(req.body ?? {});
    const memberId = req.user!.id;

    // Resolve category (fallback to first active category, auto-provisioning defaults on fresh DBs)
    let categoryId = data.categoryId;
    if (!categoryId) {
      let defaultCat = await prisma.supportCategory.findFirst({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        select: { id: true },
      });
      if (!defaultCat) {
        const created = await ensureDefaultCategories();
        defaultCat = created[0] ? { id: created[0].id } : null;
      }
      if (!defaultCat) {
        throw new AppError('No support categories available.', 400);
      }
      categoryId = defaultCat.id;
    }

    // Reuse or clean up existing WAITING request for this user
    const existing = await prisma.matchRequest.findFirst({
      where: {
        memberId,
        status: MatchRequestStatus.WAITING,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existing && data.mode !== 'RANDOM_PEER' && !data.excludeUserId) {
      const hasWaitingPeer = await prisma.matchRequest.findFirst({
        where: {
          status: MatchRequestStatus.WAITING,
          memberId: { not: memberId },
        },
        select: { id: true },
      });
      if (!hasWaitingPeer) {
        res.json({
          success: true,
          message: 'You already have an active request in the queue.',
          data: { status: 'WAITING', matchRequest: existing },
        });
        return;
      }
    }

    const blockedRows = await prisma.blockedUser.findMany({
      where: { OR: [{ blockerId: memberId }, { blockedId: memberId }] },
      select: { blockerId: true, blockedId: true },
    });
    const blockedIds = blockedRows.map((b) => (b.blockerId === memberId ? b.blockedId : b.blockerId));
    const excludedIds = Array.from(new Set([memberId, ...blockedIds, ...(data.excludeUserId ? [data.excludeUserId] : [])]));

    // 1. Optional listener match when mode is LISTENER or AUTO
    if (data.mode !== 'RANDOM_PEER') {
      const langFilter = data.preferredLanguage && data.preferredLanguage !== 'Any' ? { languages: { has: data.preferredLanguage } } : {};
      const listeners = await prisma.listenerProfile.findMany({
        where: {
          isApproved: true,
          approvalStatus: ApprovalStatus.APPROVED,
          isOnline: true,
          isAcceptingCalls: true,
          userId: { notIn: excludedIds },
          ...langFilter,
          ...(data.topic ? { topics: { has: data.topic } } : {}),
        },
        include: {
          user: {
            select: {
              id: true,
              profile: true,
            },
          },
        },
        orderBy: { totalSessions: 'asc' },
        take: 10,
      });

      const availableListener =
        listeners.find((l) => process.env.NODE_ENV === 'test' || isUserOnline(l.userId)) ?? null;

      if (availableListener) {
        const sessionNumber = `SES-PEER-${Math.floor(100000 + Math.random() * 900000)}`;
        const [callerSummary, listenerSummary] = await Promise.all([
          getAnonymousPeerSummary(memberId, availableListener.userId),
          getAnonymousPeerSummary(availableListener.userId, memberId),
        ]);

        const [callSession, matchReq] = await prisma.$transaction([
          prisma.callSession.create({
            data: {
              sessionNumber,
              sessionType: SessionType.PEER_SUPPORT,
              status: SessionStatus.REQUESTED,
              memberId,
              hostId: availableListener.userId,
              categoryId,
              callRoomToken: `room_${sessionNumber}_${Date.now()}`,
              participants: {
                create: [
                  { userId: memberId, role: req.user!.role },
                  { userId: availableListener.userId, role: Role.LISTENER },
                ],
              },
            },
          }),
          existing
            ? prisma.matchRequest.update({
                where: { id: existing.id },
                data: {
                  status: MatchRequestStatus.MATCHED,
                  matchedListenerId: availableListener.id,
                  preferredLanguage: data.preferredLanguage,
                },
              })
            : prisma.matchRequest.create({
                data: {
                  memberId,
                  categoryId,
                  preferredLanguage: data.preferredLanguage,
                  status: MatchRequestStatus.MATCHED,
                  matchedListenerId: availableListener.id,
                },
              }),
        ]);

        await prisma.notification.create({
          data: {
            userId: availableListener.userId,
            title: 'Incoming Peer Support Call',
            message: `${callerSummary.alias} is requesting to connect for peer support.`,
            type: 'CALL_INCOMING',
            data: JSON.stringify({ callSessionId: callSession.id, sessionNumber }),
          },
        });

        emitToUser(availableListener.userId, 'call:incoming', {
          session: {
            id: callSession.id,
            sessionNumber: callSession.sessionNumber,
            sessionType: callSession.sessionType,
            status: callSession.status,
            memberId,
            hostId: availableListener.userId,
            durationSeconds: callSession.durationSeconds,
            createdAt: callSession.createdAt,
          },
          fromName: callerSummary.alias,
          isRandomMatch: false,
          peerSummary: callerSummary,
        });

        res.status(201).json({
          success: true,
          message: 'Matched with an available peer listener!',
          data: {
            status: 'MATCHED',
            isRandomMatch: false,
            matchRequest: matchReq,
            peerSummary: listenerSummary,
            callSession: {
              id: callSession.id,
              sessionNumber: callSession.sessionNumber,
              sessionType: callSession.sessionType,
              status: callSession.status,
              memberId: callSession.memberId,
              hostId: callSession.hostId,
              durationSeconds: callSession.durationSeconds,
              createdAt: callSession.createdAt,
              callRoomToken: callSession.callRoomToken,
              host: {
                id: availableListener.userId,
                displayName: availableListener.user.profile?.anonymousName || availableListener.user.profile?.displayName,
                bio: availableListener.bio,
              },
            },
          },
        });
        return;
      }
    }

    // 2. Peer-to-peer random anonymous matching (interest-weighted + avoids recent repeats)
    const languageCondition =
      !data.allowAnyLanguage && data.preferredLanguage && data.preferredLanguage !== 'Any'
        ? { preferredLanguage: { in: [data.preferredLanguage, 'Any'] } }
        : {};

    const [myProfile, recentCalls, waitingCandidates] = await Promise.all([
      prisma.userProfile.findUnique({
        where: { userId: memberId },
        select: { preferredTopics: true },
      }),
      prisma.callSession.findMany({
        where: {
          OR: [{ memberId }, { hostId: memberId }],
          createdAt: { gte: new Date(Date.now() - 30 * 60_000) },
        },
        select: { memberId: true, hostId: true },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.matchRequest.findMany({
        where: {
          status: MatchRequestStatus.WAITING,
          memberId: { notIn: excludedIds },
          ...languageCondition,
        },
        include: {
          member: {
            select: {
              id: true,
              role: true,
              isActive: true,
              profile: { select: { preferredTopics: true } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
        take: 30,
      }),
    ]);

    const myTopics = new Set((myProfile?.preferredTopics ?? []).map((t) => t.trim().toLowerCase()));
    const recentPeerIds = new Set(recentCalls.map((c) => (c.memberId === memberId ? c.hostId : c.memberId)));
    const nowMs = Date.now();

    const scoredCandidates = waitingCandidates
      .map((candidate) => {
        const peerTopics = candidate.member.profile?.preferredTopics ?? [];
        const overlap = peerTopics.reduce((acc, t) => acc + (myTopics.has(t.trim().toLowerCase()) ? 1 : 0), 0);
        const waitBonus = Math.min(5, Math.floor((nowMs - candidate.createdAt.getTime()) / 10_000));
        const freshBonus = recentPeerIds.has(candidate.memberId) ? 0 : 5;
        return { candidate, score: overlap * 10 + freshBonus + waitBonus };
      })
      .sort((a, b) => b.score - a.score)
      .map((x) => x.candidate);

    for (const candidate of scoredCandidates) {
      if (!candidate.member.isActive) continue;
      if (process.env.NODE_ENV !== 'test' && !isUserOnline(candidate.memberId)) continue;

      const busySession = await prisma.callSession.findFirst({
        where: {
          OR: [{ memberId: candidate.memberId }, { hostId: candidate.memberId }],
          status: { in: OPEN_CALL_STATUSES },
        },
        select: { id: true },
      });
      if (busySession) continue;

      const sessionNumber = `SES-RND-${Math.floor(100000 + Math.random() * 900000)}`;

      const claimed = await prisma.$transaction(async (tx) => {
        const lock = await tx.matchRequest.updateMany({
          where: { id: candidate.id, status: MatchRequestStatus.WAITING },
          data: { status: MatchRequestStatus.MATCHED },
        });
        if (lock.count === 0) return null;

        const myReq = existing
          ? await tx.matchRequest.update({
              where: { id: existing.id },
              data: {
                status: MatchRequestStatus.MATCHED,
                preferredLanguage: data.preferredLanguage,
                categoryId,
              },
            })
          : await tx.matchRequest.create({
              data: {
                memberId,
                categoryId,
                preferredLanguage: data.preferredLanguage,
                status: MatchRequestStatus.MATCHED,
              },
            });

        const session = await tx.callSession.create({
          data: {
            sessionNumber,
            sessionType: SessionType.COMMUNITY_VOICE,
            status: SessionStatus.REQUESTED,
            memberId,
            hostId: candidate.memberId,
            categoryId,
            callRoomToken: `room_${sessionNumber}_${Date.now()}`,
            participants: {
              create: [
                { userId: memberId, role: req.user!.role },
                { userId: candidate.memberId, role: candidate.member.role },
              ],
            },
          },
        });

        return { myReq, session };
      });

      if (!claimed) continue;

      const [callerSummary, waitingSummary] = await Promise.all([
        getAnonymousPeerSummary(memberId, candidate.memberId),
        getAnonymousPeerSummary(candidate.memberId, memberId),
      ]);

      const sessionPayload = {
        id: claimed.session.id,
        sessionNumber: claimed.session.sessionNumber,
        sessionType: claimed.session.sessionType,
        status: claimed.session.status,
        memberId: claimed.session.memberId,
        hostId: claimed.session.hostId,
        durationSeconds: claimed.session.durationSeconds,
        createdAt: claimed.session.createdAt,
        callRoomToken: claimed.session.callRoomToken,
      };

      // Ring the waiting peer with an anonymous summary + Accept/Skip prompt
      emitToUser(candidate.memberId, 'call:incoming', {
        session: sessionPayload,
        fromName: callerSummary.alias,
        isRandomMatch: true,
        peerSummary: callerSummary,
      });

      emitToUser(candidate.memberId, 'match:found', {
        matchRequestId: candidate.id,
        callSessionId: claimed.session.id,
      });

      res.status(201).json({
        success: true,
        message: 'Matched with someone online!',
        data: {
          status: 'MATCHED',
          isRandomMatch: true,
          matchRequest: claimed.myReq,
          peerSummary: waitingSummary,
          callSession: {
            ...sessionPayload,
            host: {
              id: candidate.memberId,
              displayName: waitingSummary.alias,
            },
          },
        },
      });
      return;
    }

    // 3. No immediate match: put/keep user in WAITING queue
    const matchReq = existing
      ? await prisma.matchRequest.update({
          where: { id: existing.id },
          data: {
            categoryId,
            preferredLanguage: data.preferredLanguage,
          },
        })
      : await prisma.matchRequest.create({
          data: {
            memberId,
            categoryId,
            preferredLanguage: data.preferredLanguage,
            status: MatchRequestStatus.WAITING,
          },
        });

    res.status(200).json({
      success: true,
      message: 'Looking for someone anonymous online…',
      data: {
        status: 'WAITING',
        matchRequest: matchReq,
        estimatedWaitSeconds: 20,
        alternativeSuggestions: [
          'Browse our scheduled therapist appointments',
          'Explore verified 24/7 tele-counseling hotlines on our Emergency Help page',
        ],
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/matching/status/:requestId
router.get('/status/:requestId', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { requestId } = req.params;

    const matchReq = await prisma.matchRequest.findUnique({
      where: { id: requestId },
      include: {
        matchedListener: {
          include: {
            user: {
              select: {
                id: true,
                profile: { select: { anonymousName: true, displayName: true } },
              },
            },
          },
        },
      },
    });

    if (!matchReq) {
      throw new AppError('Match request not found.', 404);
    }

    if (matchReq.memberId !== req.user!.id) {
      throw new AppError('Unauthorized access to this match request.', 403);
    }

    let activeCallSession = null;
    let peerSummary = null;
    if (matchReq.status === MatchRequestStatus.MATCHED) {
      activeCallSession = await prisma.callSession.findFirst({
        where: {
          OR: [{ memberId: req.user!.id }, { hostId: req.user!.id }],
          status: { in: [SessionStatus.REQUESTED, SessionStatus.ACCEPTED, SessionStatus.CONNECTING, SessionStatus.ACTIVE] },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (activeCallSession) {
        const peerId = activeCallSession.memberId === req.user!.id ? activeCallSession.hostId : activeCallSession.memberId;
        peerSummary = await getAnonymousPeerSummary(peerId, req.user!.id);
      }
    }

    res.json({
      success: true,
      data: {
        matchRequest: matchReq,
        callSession: activeCallSession,
        peerSummary,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/matching/cancel/:requestId
router.post('/cancel/:requestId', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { requestId } = req.params;

    const matchReq = await prisma.matchRequest.findUnique({
      where: { id: requestId },
    });

    if (!matchReq || matchReq.memberId !== req.user!.id) {
      throw new AppError('Match request not found or unauthorized.', 404);
    }

    await prisma.matchRequest.update({
      where: { id: requestId },
      data: { status: MatchRequestStatus.CANCELLED },
    });

    res.json({
      success: true,
      message: 'Match request cancelled.',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
