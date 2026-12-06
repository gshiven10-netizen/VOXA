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
});
