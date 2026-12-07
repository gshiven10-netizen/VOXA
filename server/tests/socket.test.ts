import { io as ioc, Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { AddressInfo } from 'net';
import { app, httpServer } from '../src/index.js';
import { prisma } from '../src/db.js';

let baseUrl: string;
let callerToken: string;
let hostToken: string;
let outsiderToken: string;
let hostUserId: string;

function connectClient(token?: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const client = ioc(baseUrl, {
      auth: token ? { token } : {},
      transports: ['websocket'],
      reconnection: false,
    });
    client.on('connect', () => resolve(client));
    client.on('connect_error', (err) => {
      client.disconnect();
      reject(err);
    });
  });
}

function waitForEvent<T = unknown>(socket: ClientSocket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = httpServer.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;

  const [callerLogin, hostLogin, outsiderReg] = await Promise.all([
    request(app).post('/api/v1/auth/login').send({ email: 'member@voxa.life', password: 'Password@123' }),
    request(app).post('/api/v1/auth/login').send({ email: 'listener.kabir@voxa.life', password: 'Password@123' }),
    request(app).post('/api/v1/auth/register').send({
      email: `sock.outsider.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Socket Outsider',
      role: 'MEMBER',
    }),
  ]);

  callerToken = callerLogin.body.data.token;
  hostToken = hostLogin.body.data.token;
  hostUserId = hostLogin.body.data.user.id;
  outsiderToken = outsiderReg.body.data.token;
});

afterAll(async () => {
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
});

describe('Socket.IO WebRTC call signaling', () => {
  it('rejects unauthenticated socket connections', async () => {
    await expect(connectClient()).rejects.toThrow(/Authentication required/);
  });

  it('relays accept, offer, answer, ICE candidates, active, and end between participants while blocking outsiders', async () => {
    const callerSocket = await connectClient(callerToken);
    const hostSocket = await connectClient(hostToken);
    const outsiderSocket = await connectClient(outsiderToken);

    try {
      const incomingPromise = waitForEvent<{ session: { id: string } }>(hostSocket, 'call:incoming');
      const initRes = await request(app)
        .post('/api/v1/calls/initiate')
        .set('Authorization', `Bearer ${callerToken}`)
        .send({ hostId: hostUserId, sessionType: 'PEER_SUPPORT' });
      expect(initRes.status).toBe(201);
      const sessionId = initRes.body.data.id as string;

      const incoming = await incomingPromise;
      expect(incoming.session.id).toBe(sessionId);

      // 1. Host accepts -> Caller receives call:accepted
      const acceptedPromise = waitForEvent<{ callSessionId: string }>(callerSocket, 'call:accepted');
      hostSocket.emit('call:accept', { callSessionId: sessionId });
      const accepted = await acceptedPromise;
      expect(accepted.callSessionId).toBe(sessionId);

      // 2. Outsider cannot inject an offer into the session
      let outsiderRelayed = false;
      hostSocket.once('call:offer', () => {
        outsiderRelayed = true;
      });
      outsiderSocket.emit('call:offer', { callSessionId: sessionId, sdp: 'v=0\r\nfake-outsider' });
      await new Promise((r) => setTimeout(r, 120));
      expect(outsiderRelayed).toBe(false);

      // 3. Caller sends offer -> Host receives it
      const offerPromise = waitForEvent<{ callSessionId: string; sdp: string }>(hostSocket, 'call:offer');
      callerSocket.emit('call:offer', { callSessionId: sessionId, sdp: 'v=0\r\nmock-offer-sdp' });
      const offer = await offerPromise;
      expect(offer.sdp).toBe('v=0\r\nmock-offer-sdp');

      // 4. Host sends answer -> Caller receives it
      const answerPromise = waitForEvent<{ callSessionId: string; sdp: string }>(callerSocket, 'call:answer');
      hostSocket.emit('call:answer', { callSessionId: sessionId, sdp: 'v=0\r\nmock-answer-sdp' });
      const answer = await answerPromise;
      expect(answer.sdp).toBe('v=0\r\nmock-answer-sdp');

      // 5. ICE candidate exchange
      const icePromise = waitForEvent<{ callSessionId: string; candidate: { candidate: string } }>(
        hostSocket,
        'call:ice-candidate'
      );
      callerSocket.emit('call:ice-candidate', {
        callSessionId: sessionId,
        candidate: { candidate: 'candidate:1 1 UDP 2122252543 127.0.0.1 54321 typ host' },
      });
      const ice = await icePromise;
      expect(ice.candidate.candidate).toContain('typ host');

      // 6. Active state + DB status update
      const activePromise = waitForEvent<{ callSessionId: string }>(hostSocket, 'call:peer-active');
      callerSocket.emit('call:active', { callSessionId: sessionId });
      await activePromise;

      const activeRow = await prisma.callSession.findUnique({ where: { id: sessionId } });
      expect(activeRow?.status).toBe('ACTIVE');
      expect(activeRow?.startedAt).toBeTruthy();

      // 7. End call -> DB COMPLETED + peer notified
      const endedPromise = waitForEvent<{ callSessionId: string }>(hostSocket, 'call:ended');
      callerSocket.emit('call:end', { callSessionId: sessionId });
      const ended = await endedPromise;
      expect(ended.callSessionId).toBe(sessionId);

      const completedRow = await prisma.callSession.findUnique({ where: { id: sessionId } });
      expect(completedRow?.status).toBe('COMPLETED');
    } finally {
      callerSocket.disconnect();
      hostSocket.disconnect();
      outsiderSocket.disconnect();
    }
  });

  it('handles call:skip and call:timeout signaling cleanly', async () => {
    const callerSocket = await connectClient(callerToken);
    const hostSocket = await connectClient(hostToken);

    try {
      // Skip flow
      const init1 = await request(app)
        .post('/api/v1/calls/initiate')
        .set('Authorization', `Bearer ${callerToken}`)
        .send({ hostId: hostUserId, sessionType: 'PEER_SUPPORT' });
      const s1 = init1.body.data.id as string;

      const skippedPromise = waitForEvent<{ callSessionId: string; skipped: boolean }>(callerSocket, 'call:declined');
      hostSocket.emit('call:skip', { callSessionId: s1 });
      const skipped = await skippedPromise;
      expect(skipped.callSessionId).toBe(s1);
      expect(skipped.skipped).toBe(true);

      // Timeout flow
      const init2 = await request(app)
        .post('/api/v1/calls/initiate')
        .set('Authorization', `Bearer ${callerToken}`)
        .send({ hostId: hostUserId, sessionType: 'PEER_SUPPORT' });
      const s2 = init2.body.data.id as string;

      const timeoutPromise = waitForEvent<{ callSessionId: string; reason: string }>(hostSocket, 'call:ended');
      callerSocket.emit('call:timeout', { callSessionId: s2 });
      const timedOut = await timeoutPromise;
      expect(timedOut.callSessionId).toBe(s2);
      expect(timedOut.reason).toBe('timeout');

      const row2 = await prisma.callSession.findUnique({ where: { id: s2 } });
      expect(row2?.status).toBe('NO_SHOW');
    } finally {
      callerSocket.disconnect();
      hostSocket.disconnect();
    }
  });

  it('relays ephemeral call chat & reactions to call peer only', async () => {
    const callerSocket = await connectClient(callerToken);
    const hostSocket = await connectClient(hostToken);

    try {
      const init = await request(app)
        .post('/api/v1/calls/initiate')
        .set('Authorization', `Bearer ${callerToken}`)
        .send({ hostId: hostUserId, sessionType: 'PEER_SUPPORT' });
      const callSessionId = init.body.data.id as string;

      const chatPromise = waitForEvent<{ callSessionId: string; id: string; text: string }>(
        hostSocket,
        'call:chat'
      );
      callerSocket.emit('call:chat', {
        callSessionId,
        id: 'msg-1',
        text: 'Can you hear me okay?',
        at: Date.now(),
      });
      const chat = await chatPromise;
      expect(chat.callSessionId).toBe(callSessionId);
      expect(chat.text).toBe('Can you hear me okay?');

      const reactPromise = waitForEvent<{ callSessionId: string; emoji: string }>(
        callerSocket,
        'call:reaction'
      );
      hostSocket.emit('call:reaction', { callSessionId, emoji: '❤️' });
      const reaction = await reactPromise;
      expect(reaction.emoji).toBe('❤️');
    } finally {
      callerSocket.disconnect();
      hostSocket.disconnect();
    }
  });

  it('supports joining, chatting, and leaving Audio Circles', async () => {
    const peerA = await connectClient(callerToken);
    const peerB = await connectClient(hostToken);

    try {
      const joinedAPromise = waitForEvent<{ room: { id: string }; selfSocketId: string }>(
        peerA,
        'circle:joined'
      );
      peerA.emit('circle:join', { roomId: 'late-night-study', alias: 'Quiet Owl' });
      const joinedA = await joinedAPromise;
      expect(joinedA.room.id).toBe('late-night-study');

      const peerJoinedPromise = waitForEvent<{ roomId: string; peer: { socketId: string; alias: string } }>(
        peerA,
        'circle:peer-joined'
      );
      const joinedBPromise = waitForEvent<{ room: { id: string }; peers: { socketId: string }[] }>(
        peerB,
        'circle:joined'
      );
      peerB.emit('circle:join', { roomId: 'late-night-study', alias: 'Night Spark' });
      const [peerJoined, joinedB] = await Promise.all([peerJoinedPromise, joinedBPromise]);
      expect(peerJoined.peer.alias).toBe('Night Spark');
      expect(joinedB.peers).toHaveLength(1);

      const chatPromise = waitForEvent<{ roomId: string; alias: string; text: string }>(
        peerB,
        'circle:chat'
      );
      peerA.emit('circle:chat', { roomId: 'late-night-study', text: 'Good luck studying tonight!' });
      const roomChat = await chatPromise;
      expect(roomChat.alias).toBe('Quiet Owl');
      expect(roomChat.text).toBe('Good luck studying tonight!');

      const leftPromise = waitForEvent<{ socketId: string; roomId: string }>(
        peerA,
        'circle:peer-left'
      );
      peerB.emit('circle:leave');
      const left = await leftPromise;
      expect(left.roomId).toBe('late-night-study');
    } finally {
      peerA.disconnect();
      peerB.disconnect();
    }
  });

  it('supports Audio Circle host mute/kick, blocked-user exclusion, and contact chat:typing', async () => {
    const hostSock = await connectClient(callerToken);
    const guestSock = await connectClient(hostToken);

    try {
      // Custom room created by caller -> caller is host
      const createdPromise = waitForEvent<{ room: { id: string; hostUserId?: string | null } }>(
        hostSock,
        'circle:joined'
      );
      hostSock.emit('circle:join', { title: 'Hosted Calm Space', topic: 'Study', alias: 'HostOwl' });
      const created = await createdPromise;
      expect(created.room.hostUserId).toBeTruthy();
      const customRoomId = created.room.id;

      const joinedGuestPromise = waitForEvent<{ room: { id: string } }>(guestSock, 'circle:joined');
      const peerNoticePromise = waitForEvent<{ peer: { socketId: string } }>(hostSock, 'circle:peer-joined');
      guestSock.emit('circle:join', { roomId: customRoomId, alias: 'GuestSpark' });
      const [, peerNotice] = await Promise.all([joinedGuestPromise, peerNoticePromise]);

      // Host force-mutes guest
      const forceMutePromise = waitForEvent<{ roomId: string }>(guestSock, 'circle:force-mute');
      hostSock.emit('circle:mute-peer', { roomId: customRoomId, targetSocketId: peerNotice.peer.socketId });
      const muted = await forceMutePromise;
      expect(muted.roomId).toBe(customRoomId);

      // Host kicks guest
      const kickedPromise = waitForEvent<{ roomId: string; message: string }>(guestSock, 'circle:kicked');
      hostSock.emit('circle:kick', { roomId: customRoomId, targetSocketId: peerNotice.peer.socketId });
      const kicked = await kickedPromise;
      expect(kicked.roomId).toBe(customRoomId);

      // Block check prevents joining a room with a blocked participant
      const u1 = await request(app).post('/api/v1/auth/register').send({
        email: `cblock1.${Date.now()}@example.com`,
        password: 'Password@123',
        displayName: 'Block One',
        role: 'MEMBER',
      });
      const u2 = await request(app).post('/api/v1/auth/register').send({
        email: `cblock2.${Date.now()}@example.com`,
        password: 'Password@123',
        displayName: 'Block Two',
        role: 'MEMBER',
      });
      await request(app)
        .post('/api/v1/reports/blocks')
        .set('Authorization', `Bearer ${u1.body.data.token}`)
        .send({ userId: u2.body.data.user.id });

      const blockedGuest = await connectClient(u2.body.data.token);
      const blockerHost = await connectClient(u1.body.data.token);
      try {
        const blockerJoined = waitForEvent<{ room: { id: string } }>(blockerHost, 'circle:joined');
        blockerHost.emit('circle:join', { roomId: 'calm-hangout' });
        await blockerJoined;

        const errPromise = waitForEvent<{ message: string }>(blockedGuest, 'circle:error');
        blockedGuest.emit('circle:join', { roomId: 'calm-hangout' });
        const errEvt = await errPromise;
        expect(errEvt.message.toLowerCase()).toContain('block');
      } finally {
        blockedGuest.disconnect();
        blockerHost.disconnect();
      }

      // Direct contact chat:typing relay
      const c1 = await request(app).post('/api/v1/auth/register').send({
        email: `type1.${Date.now()}@example.com`,
        password: 'Password@123',
        displayName: 'Typer 1',
        role: 'MEMBER',
      });
      const c2 = await request(app).post('/api/v1/auth/register').send({
        email: `type2.${Date.now()}@example.com`,
        password: 'Password@123',
        displayName: 'Typer 2',
        role: 'MEMBER',
      });
      const reqConn = await request(app)
        .post('/api/v1/users/connections')
        .set('Authorization', `Bearer ${c1.body.data.token}`)
        .send({ voxaId: c2.body.data.user.voxaId });
      const connId = reqConn.body.data.connection.id as string;
      await request(app)
        .put(`/api/v1/users/connections/${connId}`)
        .set('Authorization', `Bearer ${c2.body.data.token}`)
        .send({ action: 'ACCEPT' });

      const s1 = await connectClient(c1.body.data.token);
      const s2 = await connectClient(c2.body.data.token);
      try {
        const typingPromise = waitForEvent<{ connectionId: string; isTyping: boolean }>(s2, 'chat:typing');
        s1.emit('chat:typing', { connectionId: connId, isTyping: true });
        const typingEvt = await typingPromise;
        expect(typingEvt.connectionId).toBe(connId);
        expect(typingEvt.isTyping).toBe(true);
      } finally {
        s1.disconnect();
        s2.disconnect();
      }
    } finally {
      hostSock.disconnect();
      guestSock.disconnect();
    }
  });
});
