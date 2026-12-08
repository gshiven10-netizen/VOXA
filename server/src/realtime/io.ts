import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { prisma } from '../db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'voxa_dev_secret_key_change_in_prod';

let io: Server | null = null;

// userId -> set of connected socket ids (multi-device support)
const onlineUsers = new Map<string, Set<string>>();

export interface CircleParticipant {
  socketId: string;
  userId: string;
  alias: string;
  isMuted: boolean;
  handRaised: boolean;
}

export interface AudioCircleRoom {
  id: string;
  title: string;
  topic: string;
  isStanding: boolean;
  maxParticipants: number;
  participants: Map<string, CircleParticipant>;
  hostUserId: string | null;
}

const audioCircles = new Map<string, AudioCircleRoom>([
  [
    'late-night-study',
    { id: 'late-night-study', title: 'Late-Night Study & Co-Work', topic: 'Study & Focus', isStanding: true, maxParticipants: 6, hostUserId: null, participants: new Map() },
  ],
  [
    'career-vent',
    { id: 'career-vent', title: 'Career & Placement Vent', topic: 'Career Stress', isStanding: true, maxParticipants: 6, hostUserId: null, participants: new Map() },
  ],
  [
    'music-chill',
    { id: 'music-chill', title: 'Music, Stories & Chill', topic: 'Music & Books', isStanding: true, maxParticipants: 6, hostUserId: null, participants: new Map() },
  ],
  [
    'calm-hangout',
    { id: 'calm-hangout', title: 'Calm Evening Hangout', topic: 'General Empathy', isStanding: true, maxParticipants: 6, hostUserId: null, participants: new Map() },
  ],
]);

export function listAudioCircles() {
  return Array.from(audioCircles.values()).map((r) => ({
    id: r.id,
    title: r.title,
    topic: r.topic,
    isStanding: r.isStanding,
    maxParticipants: r.maxParticipants,
    hostUserId: r.hostUserId,
    participantCount: r.participants.size,
  }));
}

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
      'capacitor://localhost',
      'ionic://localhost',
      'http://localhost',
      'https://localhost',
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
      // Remove from any Audio Circle room first
      for (const [roomId, room] of audioCircles) {
        if (room.participants.delete(socket.id)) {
          socket.to(`circle:${roomId}`).emit('circle:peer-left', { socketId: socket.id, roomId });
          if (!room.isStanding && room.participants.size === 0) {
            audioCircles.delete(roomId);
          }
          io?.emit('circles:updated', listAudioCircles());
        }
      }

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
    registerCircleHandlers(socket);
    registerChatHandlers(socket);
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

  // Ephemeral in-call text chat fallback (relayed only, never persisted)
  socket.on('call:chat', async (data: { callSessionId: string; id: string; text: string; at: number }) => {
    try {
      if (!allowEvent('call:chat', 30)) return;
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session || typeof data?.text !== 'string') return;
      const text = data.text.trim().slice(0, 500);
      if (!text) return;
      emitToUser(otherUserId(session), 'call:chat', {
        callSessionId: session.id,
        id: String(data.id ?? Date.now()),
        text,
        at: typeof data.at === 'number' ? data.at : Date.now(),
      });
    } catch {
      /* ignore */
    }
  });

  socket.on('call:reaction', async (data: { callSessionId: string; emoji: string }) => {
    try {
      if (!allowEvent('call:reaction', 30)) return;
      const session = await loadAuthorizedSession(data?.callSessionId);
      if (!session || typeof data?.emoji !== 'string') return;
      const emoji = data.emoji.slice(0, 8);
      emitToUser(otherUserId(session), 'call:reaction', {
        callSessionId: session.id,
        emoji,
      });
    } catch {
      /* ignore */
    }
  });
}

/**
 * Group Audio Circles: 3-6 person topic rooms with WebRTC mesh signaling and live room chat.
 */
function registerCircleHandlers(socket: Socket) {
  const user = socket.data.user as SocketUserData;

  const leaveAllCircles = () => {
    for (const [roomId, room] of audioCircles) {
      const removed = room.participants.get(socket.id);
      if (removed && room.participants.delete(socket.id)) {
        socket.leave(`circle:${roomId}`);
        socket.to(`circle:${roomId}`).emit('circle:peer-left', { socketId: socket.id, roomId });
        if (!room.isStanding && room.participants.size === 0) {
          audioCircles.delete(roomId);
        } else if (room.hostUserId === removed.userId) {
          const nextHost = room.participants.values().next().value as CircleParticipant | undefined;
          room.hostUserId = nextHost?.userId ?? null;
        }
      }
    }
    io?.emit('circles:updated', listAudioCircles());
  };

  socket.on('circle:join', async (data: { roomId?: string; title?: string; topic?: string; alias?: string }) => {
    try {
      leaveAllCircles();

      let roomId = typeof data?.roomId === 'string' ? data.roomId.trim() : '';
      if (!roomId || !audioCircles.has(roomId)) {
        if (!data?.title || typeof data.title !== 'string') {
          socket.emit('circle:error', { message: 'Room not found.' });
          return;
        }
        roomId = `room-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        audioCircles.set(roomId, {
          id: roomId,
          title: data.title.trim().slice(0, 60),
          topic: (data.topic?.trim() || 'Open Chat').slice(0, 32),
          isStanding: false,
          maxParticipants: 6,
          hostUserId: user.id,
          participants: new Map(),
        });
      }

      const room = audioCircles.get(roomId)!;
      if (room.participants.size >= room.maxParticipants) {
        socket.emit('circle:error', { message: 'This Audio Circle is currently full (max 6).' });
        return;
      }

      const existingPeers = Array.from(room.participants.values());
      if (existingPeers.length > 0) {
        const peerIds = existingPeers.map((p) => p.userId);
        const blockCount = await prisma.blockedUser.count({
          where: {
            OR: [
              { blockerId: user.id, blockedId: { in: peerIds } },
              { blockerId: { in: peerIds }, blockedId: user.id },
            ],
          },
        });
        if (blockCount > 0) {
          socket.emit('circle:error', { message: 'Cannot join this circle because a participant is on your block list.' });
          return;
        }
      }

      const profile = await prisma.userProfile.findUnique({
        where: { userId: user.id },
        select: { anonymousName: true },
      });
      const alias =
        (typeof data?.alias === 'string' && data.alias.trim().slice(0, 24)) ||
        profile?.anonymousName ||
        `Peer_${user.id.slice(0, 4)}`;

      const me: CircleParticipant = {
        socketId: socket.id,
        userId: user.id,
        alias,
        isMuted: false,
        handRaised: false,
      };
      room.participants.set(socket.id, me);
      socket.join(`circle:${roomId}`);

      socket.emit('circle:joined', {
        room: {
          id: room.id,
          title: room.title,
          topic: room.topic,
          maxParticipants: room.maxParticipants,
          hostUserId: room.hostUserId,
        },
        selfSocketId: socket.id,
        peers: existingPeers,
      });

      socket.to(`circle:${roomId}`).emit('circle:peer-joined', { roomId, peer: me });
      io?.emit('circles:updated', listAudioCircles());
    } catch {
      socket.emit('circle:error', { message: 'Could not join Audio Circle.' });
    }
  });

  socket.on('circle:leave', () => {
    leaveAllCircles();
  });

  socket.on('circle:signal', (data: { toSocketId: string; roomId: string; description?: unknown; candidate?: unknown }) => {
    if (!data?.toSocketId || !data?.roomId) return;
    const room = audioCircles.get(data.roomId);
    if (!room || !room.participants.has(socket.id) || !room.participants.has(data.toSocketId)) return;
    io?.to(data.toSocketId).emit('circle:signal', {
      fromSocketId: socket.id,
      roomId: data.roomId,
      description: data.description,
      candidate: data.candidate,
    });
  });

  socket.on('circle:mute-state', (data: { roomId: string; isMuted: boolean }) => {
    const room = audioCircles.get(data?.roomId);
    const p = room?.participants.get(socket.id);
    if (!room || !p) return;
    p.isMuted = !!data.isMuted;
    socket.to(`circle:${room.id}`).emit('circle:peer-state', {
      socketId: socket.id,
      isMuted: p.isMuted,
      handRaised: p.handRaised,
    });
  });

  socket.on('circle:hand-raise', (data: { roomId: string; handRaised: boolean }) => {
    const room = audioCircles.get(data?.roomId);
    const p = room?.participants.get(socket.id);
    if (!room || !p) return;
    p.handRaised = !!data.handRaised;
    socket.to(`circle:${room.id}`).emit('circle:peer-state', {
      socketId: socket.id,
      isMuted: p.isMuted,
      handRaised: p.handRaised,
    });
  });

  socket.on('circle:chat', (data: { roomId: string; text: string }) => {
    const room = audioCircles.get(data?.roomId);
    const p = room?.participants.get(socket.id);
    if (!room || !p || typeof data?.text !== 'string') return;
    const text = data.text.trim().slice(0, 400);
    if (!text) return;
    io?.to(`circle:${room.id}`).emit('circle:chat', {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roomId: room.id,
      senderSocketId: socket.id,
      alias: p.alias,
      text,
      at: Date.now(),
    });
  });

  // Host moderation: mute a peer or remove them from custom room
  socket.on('circle:mute-peer', (data: { roomId: string; targetSocketId: string }) => {
    const room = audioCircles.get(data?.roomId);
    if (!room || room.hostUserId !== user.id) return;
    const target = room.participants.get(data.targetSocketId);
    if (!target) return;
    target.isMuted = true;
    io?.to(data.targetSocketId).emit('circle:force-mute', { roomId: room.id });
    io?.to(`circle:${room.id}`).emit('circle:peer-state', {
      socketId: data.targetSocketId,
      isMuted: true,
      handRaised: target.handRaised,
    });
  });

  socket.on('circle:kick', (data: { roomId: string; targetSocketId: string }) => {
    const room = audioCircles.get(data?.roomId);
    if (!room || room.hostUserId !== user.id) return;
    if (data.targetSocketId === socket.id) return;
    const target = room.participants.get(data.targetSocketId);
    if (!target) return;

    room.participants.delete(data.targetSocketId);
    const targetSocket = io?.sockets.sockets.get(data.targetSocketId);
    targetSocket?.leave(`circle:${room.id}`);
    io?.to(data.targetSocketId).emit('circle:kicked', {
      roomId: room.id,
      message: 'The room host removed you from this Audio Circle.',
    });
    io?.to(`circle:${room.id}`).emit('circle:peer-left', { socketId: data.targetSocketId, roomId: room.id });
    io?.emit('circles:updated', listAudioCircles());
  });
}

function registerChatHandlers(socket: Socket) {
  const user = socket.data.user as SocketUserData;

  socket.on('chat:typing', async (data: { connectionId: string; isTyping: boolean }) => {
    try {
      if (!data?.connectionId || typeof data.connectionId !== 'string') return;
      const conn = await prisma.userConnection.findUnique({
        where: { id: data.connectionId },
        select: { status: true, requesterId: true, recipientId: true },
      });
      if (!conn || conn.status !== 'ACCEPTED') return;
      if (conn.requesterId !== user.id && conn.recipientId !== user.id) return;
      const otherId = conn.requesterId === user.id ? conn.recipientId : conn.requesterId;
      emitToUser(otherId, 'chat:typing', {
        connectionId: data.connectionId,
        senderId: user.id,
        isTyping: !!data.isTyping,
      });
    } catch {
      /* ignore */
    }
  });
}
