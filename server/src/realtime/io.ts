import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { prisma } from '../db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'voxa_dev_secret_key_change_in_prod';

let io: Server | null = null;

// userId -> set of connected socket ids (multi-device support)
const onlineUsers = new Map<string, Set<string>>();

export function isUserOnline(userId: string): boolean {
  const sockets = onlineUsers.get(userId);
  return !!sockets && sockets.size > 0;
}

export function getOnlineUserCount(): number {
  return onlineUsers.size;
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(userId).emit(event, payload);
}

interface SocketUserData {
  id: string;
  email: string;
  role: string;
}

export function initSocketServer(httpServer: HttpServer): Server {
  const allowedOrigins = Array.from(
    new Set([
      ...(process.env.CLIENT_URL?.split(',').map((s) => s.trim()).filter(Boolean) ?? ['http://localhost:5173']),
      ...(process.env.RENDER_EXTERNAL_URL ? [process.env.RENDER_EXTERNAL_URL] : []),
    ])
  );
  io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  // Socket authentication: JWT passed in handshake.auth.token.
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) {
        next(new Error('Authentication required'));
        return;
      }
      const decoded = jwt.verify(token, JWT_SECRET) as SocketUserData;
      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { id: true, email: true, role: true, isActive: true },
      });
      if (!user || !user.isActive) {
        next(new Error('Account is inactive or not found'));
        return;
      }
      socket.data.user = { id: user.id, email: user.email, role: user.role };
      next();
    } catch {
      next(new Error('Session invalid or expired'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user as SocketUserData;
    // Join a personal room named after the user id for direct delivery.
    socket.join(user.id);

    const sockets = onlineUsers.get(user.id) ?? new Set<string>();
    sockets.add(socket.id);
    onlineUsers.set(user.id, sockets);

    socket.on('disconnect', () => {
      const set = onlineUsers.get(user.id);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineUsers.delete(user.id);
          // Remove user from random waiting queue when all their tabs disconnect.
          void prisma.matchRequest
            .updateMany({
              where: { memberId: user.id, status: 'WAITING' },
              data: { status: 'CANCELLED' },
            })
            .catch(() => undefined);

          // Grace period for page reloads; if still offline, close orphaned ringing/connecting calls.
          setTimeout(() => {
            if (isUserOnline(user.id)) return;
            void (async () => {
              const stale = await prisma.callSession.findMany({
                where: {
                  OR: [{ memberId: user.id }, { hostId: user.id }],
                  status: { in: ['REQUESTED', 'PENDING_ACCEPTANCE', 'CONNECTING'] },
                },
                select: { id: true, memberId: true, hostId: true },
              });
              for (const s of stale) {
                await prisma.callSession.updateMany({
                  where: { id: s.id, status: { in: ['REQUESTED', 'PENDING_ACCEPTANCE', 'CONNECTING'] } },
                  data: { status: 'CANCELLED', endedAt: new Date() },
                });
                const otherId = s.memberId === user.id ? s.hostId : s.memberId;
                emitToUser(otherId, 'call:ended', { callSessionId: s.id, reason: 'disconnected' });
              }
            })().catch(() => undefined);
          }, 4000);
        }
      }
    });

    registerCallHandlers(socket);
  });

  return io;
}

/**
 * WebRTC call signaling. Every event validates that the sender is a
 * participant of the call session before relaying anything.
 */
function registerCallHandlers(socket: Socket) {
  const user = socket.data.user as SocketUserData;

  // Simple sliding-window per-socket rate limiter to protect signaling relays from floods.
  const eventBuckets = new Map<string, { count: number; resetAt: number }>();
  const allowEvent = (event: string, maxPerWindow: number, windowMs = 10_000) => {
    const now = Date.now();
    const b = eventBuckets.get(event);
    if (!b || b.resetAt < now) {
      eventBuckets.set(event, { count: 1, resetAt: now + windowMs });
      return true;
    }
    b.count += 1;
    return b.count <= maxPerWindow;
  };

  const loadAuthorizedSession = async (callSessionId: string) => {
    if (!callSessionId || typeof callSessionId !== 'string') return null;
    const session = await prisma.callSession.findUnique({
      where: { id: callSessionId },
      select: { id: true, memberId: true, hostId: true, status: true },
    });
    if (!session) return null;
    if (session.memberId !== user.id && session.hostId !== user.id) return null;
    return session;
  };

  const otherUserId = (session: { memberId: string; hostId: string }) =>
    session.memberId === user.id ? session.hostId : session.memberId;

  // Host accepts an incoming call request -> move to CONNECTING, tell member.
  socket.on('call:accept', async (data: { callSessionId: string }) => {
    try {
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session || session.hostId !== user.id) return;
      if (['COMPLETED', 'DECLINED', 'CANCELLED', 'FAILED', 'NO_SHOW'].includes(session.status)) return;

      await prisma.callSession.update({
        where: { id: session.id },
        data: { status: 'CONNECTING' },
      });

      emitToUser(otherUserId(session), 'call:accepted', {
        callSessionId: session.id,
      });
    } catch {
      // signaling errors are non-fatal; REST API remains source of truth
    }
  });

  socket.on('call:decline', async (data: { callSessionId: string; skip?: boolean }) => {
    try {
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session || session.hostId !== user.id) return;

      await prisma.callSession.update({
        where: { id: session.id },
        data: { status: 'DECLINED' },
      });

      emitToUser(otherUserId(session), 'call:declined', {
        callSessionId: session.id,
        skipped: !!data?.skip,
      });
    } catch {
      /* ignore */
    }
  });

  // Either participant skips a random match before/while connecting -> notify peer cleanly.
  socket.on('call:skip', async (data: { callSessionId: string }) => {
    try {
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session) return;

      if (session.status === 'REQUESTED' || session.status === 'PENDING_ACCEPTANCE') {
        await prisma.callSession.update({
          where: { id: session.id },
          data: { status: 'DECLINED' },
        });
      } else if (session.status === 'CONNECTING' || session.status === 'ACTIVE') {
        await prisma.callSession.update({
          where: { id: session.id },
          data: { status: 'COMPLETED', endedAt: new Date(), durationSeconds: 0 },
        });
      }

      emitToUser(otherUserId(session), 'call:declined', {
        callSessionId: session.id,
        skipped: true,
      });
    } catch {
      /* ignore */
    }
  });

  // Unanswered ring timeout (e.g. 30s) -> mark NO_SHOW and close cleanly on both sides.
  socket.on('call:timeout', async (data: { callSessionId: string }) => {
    try {
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session) return;
      if (!['REQUESTED', 'PENDING_ACCEPTANCE'].includes(session.status)) return;

      await prisma.callSession.updateMany({
        where: { id: session.id, status: { in: ['REQUESTED', 'PENDING_ACCEPTANCE'] } },
        data: { status: 'NO_SHOW', endedAt: new Date() },
      });

      emitToUser(otherUserId(session), 'call:ended', {
        callSessionId: session.id,
        reason: 'timeout',
      });
    } catch {
      /* ignore */
    }
  });

  socket.on('call:offer', async (data: { callSessionId: string; sdp: string; renegotiate?: boolean }) => {
    try {
      if (!allowEvent('call:offer', 10)) return;
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session || typeof data.sdp !== 'string' || data.sdp.length > 65536) return;
      emitToUser(otherUserId(session), 'call:offer', {
        callSessionId: session.id,
        sdp: data.sdp,
        renegotiate: !!data.renegotiate,
        fromUserId: user.id,
      });
    } catch {
      /* ignore */
    }
  });

  socket.on('call:answer', async (data: { callSessionId: string; sdp: string }) => {
    try {
      if (!allowEvent('call:answer', 10)) return;
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session || typeof data.sdp !== 'string' || data.sdp.length > 65536) return;
      emitToUser(otherUserId(session), 'call:answer', {
        callSessionId: session.id,
        sdp: data.sdp,
        fromUserId: user.id,
      });
    } catch {
      /* ignore */
    }
  });

  socket.on(
    'call:ice-candidate',
    async (data: { callSessionId: string; candidate: unknown }) => {
      try {
        if (!allowEvent('call:ice-candidate', 80)) return;
        const session = await loadAuthorizedSession(data?.callSessionId);
        if (!session || !data.candidate) return;
        emitToUser(otherUserId(session), 'call:ice-candidate', {
          callSessionId: session.id,
          candidate: data.candidate,
          fromUserId: user.id,
        });
      } catch {
        /* ignore */
      }
    }
  );

  // Either participant ends the call -> mark completed, compute duration.
  socket.on('call:end', async (data: { callSessionId: string }) => {
    try {
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session) return;

      const existing = await prisma.callSession.findUnique({
        where: { id: session.id },
        select: { status: true, startedAt: true },
      });
      if (!existing || existing.status === 'COMPLETED') return;

      const now = new Date();
      const durationSeconds =
        existing.startedAt &&
        (existing.status === 'ACTIVE' || existing.status === 'CONNECTING')
          ? Math.max(0, Math.floor((now.getTime() - existing.startedAt.getTime()) / 1000))
          : 0;

      await prisma.callSession.update({
        where: { id: session.id },
        data: { status: 'COMPLETED', endedAt: now, durationSeconds },
      });

      emitToUser(otherUserId(session), 'call:ended', {
        callSessionId: session.id,
        durationSeconds,
        endedBy: user.id,
      });
    } catch {
      /* ignore */
    }
  });

  // Peer reports it entered ACTIVE (media connected) -> stamp startedAt once.
  socket.on('call:active', async (data: { callSessionId: string }) => {
    try {
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session) return;
      const current = await prisma.callSession.findUnique({
        where: { id: session.id },
        select: { status: true, startedAt: true },
      });
      if (current?.status === 'CONNECTING' && !current.startedAt) {
        await prisma.callSession.update({
          where: { id: session.id },
          data: { status: 'ACTIVE', startedAt: new Date() },
        });
      }
      emitToUser(otherUserId(session), 'call:peer-active', {
        callSessionId: session.id,
      });
    } catch {
      /* ignore */
    }
  });

  // Relay mute state so the peer UI can show it.
  socket.on(
    'call:mute-state',
    async (data: { callSessionId: string; isMuted: boolean }) => {
      try {
        const session = await loadAuthorizedSession(data?.callSessionId);
        if (!session) return;
        emitToUser(otherUserId(session), 'call:peer-mute-state', {
          callSessionId: session.id,
          isMuted: !!data.isMuted,
        });
      } catch {
        /* ignore */
      }
    }
  );

  // One side lacks a microphone -> both sides run a labelled demo call.
  socket.on('call:demo-mode', async (data: { callSessionId: string }) => {
    try {
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session) return;
      emitToUser(otherUserId(session), 'call:demo-mode', {
        callSessionId: session.id,
      });
    } catch {
      /* ignore */
    }
  });
}
