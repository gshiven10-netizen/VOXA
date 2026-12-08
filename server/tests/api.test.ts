import request from 'supertest';
import { app } from '../src/index.js';

let memberToken: string;
let member2Token: string;
let listenerToken: string;
let proToken: string;
let adminToken: string;

async function login(email: string): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password@123' });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data.token as string;
}

beforeAll(async () => {
  memberToken = await login('member@voxa.life');
  member2Token = await login('riya@voxa.life');
  listenerToken = await login('listener.tanvi@voxa.life');
  proToken = await login('therapist.ananya@voxa.life');
  adminToken = await login('admin@voxa.life');
});

describe('Authentication', () => {
  it('registers a valid member account', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: `test.member.${Date.now()}@example.com`,
      password: 'TestPass@123',
      displayName: 'Test Member',
      role: 'MEMBER',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.role).toBe('MEMBER');
  });

  it('rejects registration with a short password', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: `short.${Date.now()}@example.com`,
      password: 'short',
      displayName: 'Shorty',
    });
    expect(res.status).toBe(400);
  });

  it('rejects duplicate email registration', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'member@voxa.life',
      password: 'Password@123',
      displayName: 'Duplicate',
    });
    expect(res.status).toBe(409);
  });

  it('never allows self-assigning the ADMIN role', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: `evil.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Evil',
      role: 'ADMIN',
    });
    expect(res.status).toBe(400);
  });

  it('logs in with valid credentials and rejects invalid ones', async () => {
    const ok = await request(app).post('/api/v1/auth/login').send({ email: 'member@voxa.life', password: 'Password@123' });
    expect(ok.status).toBe(200);
    const bad = await request(app).post('/api/v1/auth/login').send({ email: 'member@voxa.life', password: 'wrong-password' });
    expect(bad.status).toBe(401);
  });

  it('blocks unauthenticated API access', async () => {
    const res = await request(app).get('/api/v1/users/me');
    expect(res.status).toBe(401);
  });

  it('rejects tampered tokens', async () => {
    const res = await request(app).get('/api/v1/users/me').set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });
});

describe('Authorization (role-based access)', () => {
  it('members cannot access admin endpoints', async () => {
    const res = await request(app).get('/api/v1/admin/overview').set('Authorization', `Bearer ${memberToken}`);
    expect(res.status).toBe(403);
  });

  it('listeners cannot access admin endpoints', async () => {
    const res = await request(app).get('/api/v1/admin/users').set('Authorization', `Bearer ${listenerToken}`);
    expect(res.status).toBe(403);
  });

  it('professionals cannot resolve reports', async () => {
    const res = await request(app).get('/api/v1/admin/reports').set('Authorization', `Bearer ${proToken}`);
    expect(res.status).toBe(403);
  });

  it('admins can access admin endpoints', async () => {
    const res = await request(app).get('/api/v1/admin/overview').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.users.total).toBeGreaterThan(0);
  });

  it('members cannot read other members\' bookings by id', async () => {
    // member2 creates a booking we can reference
    const pros = await request(app).get('/api/v1/professionals').set('Authorization', `Bearer ${member2Token}`);
    const pro = pros.body.data.items[0];
    const future = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    const created = await request(app).post('/api/v1/bookings')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ professionalProfileId: pro.id, scheduledAt: future });

    expect([201, 409]).toContain(created.status); // 409 if a conflicting seed booking exists
    if (created.status !== 201) return;

    const peek = await request(app).get(`/api/v1/bookings/${created.body.data.id}`).set('Authorization', `Bearer ${memberToken}`);
    expect(peek.status).toBe(403);
  });

  it('members cannot tamper with booking price or status via request payloads', async () => {
    const pros = await request(app).get('/api/v1/professionals').set('Authorization', `Bearer ${memberToken}`);
    const pro = pros.body.data.items[0];
    const future = new Date(Date.now() + 8 * 24 * 3600 * 1000).toISOString();
    const created = await request(app).post('/api/v1/bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ professionalProfileId: pro.id, scheduledAt: future, price: 1 });

    if (created.status === 201) {
      // server-side price must equal the professional's fee, not the client-supplied value
      const detail = await request(app).get(`/api/v1/bookings/${created.body.data.id}`).set('Authorization', `Bearer ${memberToken}`);
      expect(detail.body.data.price).toBe(pro.price);
    }
  });
});

describe('Matching and sessions', () => {
  it('requests a match and returns MATCHED or WAITING with a valid structure', async () => {
    const cats = await request(app).get('/api/v1/categories');
    const category = cats.body.data.find((c: { slug: string }) => c.slug === 'someone-to-listen');

    const res = await request(app).post('/api/v1/matching/request')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ categoryId: category.id, preferredLanguage: 'English' });

    expect(res.status).toBeLessThan(300);
    expect(['MATCHED', 'WAITING']).toContain(res.body.data.status);
  });

  it('prevents duplicate open call requests to the same host', async () => {
    const listeners = await request(app).get('/api/v1/listeners?isOnline=true');
    const listener = listeners.body.data.items[0];
    if (!listener) return;

    const first = await request(app).post('/api/v1/calls/initiate')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ hostId: listener.userId, sessionType: 'PEER_SUPPORT' });

    if (first.status === 201) {
      const second = await request(app).post('/api/v1/calls/initiate')
        .set('Authorization', `Bearer ${member2Token}`)
        .send({ hostId: listener.userId, sessionType: 'PEER_SUPPORT' });
      expect(second.status).toBe(409);
      // cleanup: end the first call
      await request(app).post(`/api/v1/calls/${first.body.data.id}/end`)
        .set('Authorization', `Bearer ${listenerToken}`)
        .send();
    }
  });

  it('unauthorized users cannot join a session they are not part of', async () => {
    const history = await request(app).get('/api/v1/calls/user/history').set('Authorization', `Bearer ${member2Token}`);
    const session = history.body.data.items?.[0];
    if (!session) return;

    const outsider = await request(app).post('/api/v1/auth/register').send({
      email: `outsider.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Outsider',
    });

    const res = await request(app).put(`/api/v1/calls/${session.id}/status`)
      .set('Authorization', `Bearer ${outsider.body.data.token}`)
      .send({ status: 'ACTIVE' });
    expect([403, 404]).toContain(res.status);
  });

  it('handles no-availability matching gracefully', async () => {
    const cats = await request(app).get('/api/v1/categories');
    const category = cats.body.data[0];

    const res = await request(app).post('/api/v1/matching/request')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ categoryId: category.id, preferredLanguage: 'Klingon' }); // no listener speaks it
    expect(res.status).toBeLessThan(300);
    // Either queued (WAITING) or matched with an available listener
    expect(['MATCHED', 'WAITING']).toContain(res.body.data.status);
    if (res.body.data.status === 'WAITING' && res.body.data.matchRequest?.id) {
      await request(app)
        .post(`/api/v1/matching/cancel/${res.body.data.matchRequest.id}`)
        .set('Authorization', `Bearer ${memberToken}`);
    }
  });
});

describe('Payments', () => {
  it('rejects invalid webhook signatures', async () => {
    const res = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('x-razorpay-signature', 'invalid-signature')
      .send({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_x', order_id: 'order_x' } } } });
    expect(res.status).toBe(401);
  });

  it('demo-confirm requires ownership of the payment', async () => {
    // create a booking + payment as member2, try to confirm as member
    const pros = await request(app).get('/api/v1/professionals').set('Authorization', `Bearer ${member2Token}`);
    const pro = pros.body.data.items[0];
    const future = new Date(Date.now() + 9 * 24 * 3600 * 1000).toISOString();
    const booking = await request(app).post('/api/v1/bookings')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ professionalProfileId: pro.id, scheduledAt: future });
    if (booking.status !== 201) return;

    const intent = await request(app).post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ bookingId: booking.body.data.id });

    const foreign = await request(app).post('/api/v1/payments/demo-confirm')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ paymentId: intent.body.data.paymentId });
    expect(foreign.status).toBe(403);
  });

  it('marks paid bookings confirmed only after provider confirmation (demo path)', async () => {
    const pros = await request(app).get('/api/v1/professionals').set('Authorization', `Bearer ${member2Token}`);
    const pro = pros.body.data.items[0];
    const future = new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString();
    const booking = await request(app).post('/api/v1/bookings')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ professionalProfileId: pro.id, scheduledAt: future });
    if (booking.status !== 201) return;

    expect(booking.body.data.status).toBe('PENDING');

    const intent = await request(app).post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ bookingId: booking.body.data.id });
    expect(intent.status).toBe(201);
    expect(intent.body.data.isDemo).toBe(true);

    const confirm = await request(app).post('/api/v1/payments/demo-confirm')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ paymentId: intent.body.data.paymentId });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.isDemo).toBe(true);

    const detail = await request(app).get(`/api/v1/bookings/${booking.body.data.id}`).set('Authorization', `Bearer ${member2Token}`);
    expect(detail.body.data.status).toBe('CONFIRMED');
  });

  it('idempotently handles duplicate demo confirmations', async () => {
    const pros = await request(app).get('/api/v1/professionals').set('Authorization', `Bearer ${member2Token}`);
    const pro = pros.body.data.items[0];
    const future = new Date(Date.now() + 11 * 24 * 3600 * 1000).toISOString();
    const booking = await request(app).post('/api/v1/bookings')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ professionalProfileId: pro.id, scheduledAt: future });
    if (booking.status !== 201) return;

    const intent = await request(app).post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ bookingId: booking.body.data.id });

    const first = await request(app).post('/api/v1/payments/demo-confirm')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ paymentId: intent.body.data.paymentId });
    const second = await request(app).post('/api/v1/payments/demo-confirm')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ paymentId: intent.body.data.paymentId });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200); // idempotent success, not an error
  });
});

describe('Safety: reporting and blocking', () => {
  it('files a report and blocks a user', async () => {
    const listeners = await request(app).get('/api/v1/listeners');
    const target = listeners.body.data.items[0];

    const report = await request(app).post('/api/v1/reports')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        reportedUserId: target.userId,
        category: 'INAPPROPRIATE_BEHAVIOR',
        description: 'Test report: the conversation felt inappropriate and I want it reviewed.',
      });
    expect(report.status).toBe(201);

    const block = await request(app).post('/api/v1/reports/blocks')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ userId: target.userId });
    expect(block.status).toBe(201);

    // blocked users cannot call each other
    const callAttempt = await request(app).post('/api/v1/calls/initiate')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ hostId: target.userId, sessionType: 'PEER_SUPPORT' });
    expect(callAttempt.status).toBe(403);

    // unblock restores the ability
    await request(app).delete(`/api/v1/reports/blocks/${target.userId}`).set('Authorization', `Bearer ${memberToken}`);
    const callAgain = await request(app).post('/api/v1/calls/initiate')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ hostId: target.userId, sessionType: 'PEER_SUPPORT' });
    if (callAgain.status === 201) {
      await request(app).post(`/api/v1/calls/${callAgain.body.data.id}/end`).set('Authorization', `Bearer ${listenerToken}`).send();
    }
  });

  it('safety-concern reports escalate into a tracked safety case', async () => {
    const listeners = await request(app).get('/api/v1/listeners');
    const target = listeners.body.data.items[0];

    const report = await request(app).post('/api/v1/reports')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        reportedUserId: target.userId,
        category: 'SAFETY_CONCERN',
        description: 'Test escalation: someone may be at risk and needs urgent review.',
      });
    expect(report.status).toBe(201);

    const adminCases = await request(app).get('/api/v1/admin/safety-cases').set('Authorization', `Bearer ${adminToken}`);
    expect(adminCases.body.data.items.length).toBeGreaterThan(0);
  });

  it('prevents filing reports against yourself', async () => {
    const me = await request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${memberToken}`);
    const res = await request(app).post('/api/v1/reports')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        reportedUserId: me.body.data.user.id,
        category: 'OTHER',
        description: 'Self report that should be rejected by the server.',
      });
    expect(res.status).toBe(400);
  });
});

describe('Admin operations are audited', () => {
  it('records audit entries for privileged actions', async () => {
    const users = await request(app).get('/api/v1/admin/users').set('Authorization', `Bearer ${adminToken}`);
    const someUser = users.body.data.items.find((u: { role: string }) => u.role === 'MEMBER');

    await request(app).put(`/api/v1/admin/users/${someUser.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true });

    const logs = await request(app).get('/api/v1/admin/audit-logs').set('Authorization', `Bearer ${adminToken}`);
    expect(logs.status).toBe(200);
    const actions = logs.body.data.items.map((l: { action: string }) => l.action);
    expect(actions).toContain('USER_ACTIVATE');
  });
});

describe('Unique VOXA IDs and direct contact calling', () => {
  it('assigns unique voxaId, allows lookup, mutual connection, and direct calling between two members', async () => {
    const me1 = await request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${memberToken}`);
    const me2 = await request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${member2Token}`);

    expect(me1.status).toBe(200);
    expect(me2.status).toBe(200);
    const id1 = me1.body.data.user.voxaId as string;
    const id2 = me2.body.data.user.voxaId as string;
    expect(id1).toMatch(/^VOX-[A-Z0-9]{6}$/);
    expect(id2).toMatch(/^VOX-[A-Z0-9]{6}$/);
    expect(id1).not.toBe(id2);

    // Lookup by VOXA ID (supports lowercase / without prefix too)
    const found = await request(app)
      .get(`/api/v1/users/lookup?voxaId=${id2.replace('VOX-', '').toLowerCase()}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(found.status).toBe(200);
    expect(found.body.data.user.id).toBe(me2.body.data.user.id);
    expect(found.body.data.user.connectionStatus).toBe('NONE');

    // Member 1 sends a contact request to Member 2
    const sent = await request(app)
      .post('/api/v1/users/connections')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ voxaId: id2 });
    expect(sent.status).toBe(201);
    const connectionId = sent.body.data.connection.id as string;

    // Member 2 accepts the contact request
    const accepted = await request(app)
      .put(`/api/v1/users/connections/${connectionId}`)
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ action: 'ACCEPT' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.connection.status).toBe('ACCEPTED');

    // Both appear in each other's contacts
    const list1 = await request(app).get('/api/v1/users/connections').set('Authorization', `Bearer ${memberToken}`);
    expect(list1.body.data.contacts.some((c: { user: { id: string } }) => c.user.id === me2.body.data.user.id)).toBe(true);

    // Member 1 initiates a direct voice call to Member 2
    const callRes = await request(app)
      .post('/api/v1/calls/initiate')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ hostId: me2.body.data.user.id, sessionType: 'COMMUNITY_VOICE' });
    expect(callRes.status).toBe(201);

    // Cleanup call session
    await request(app)
      .post(`/api/v1/calls/${callRes.body.data.id}/end`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send();
  });
});

describe('Random anonymous peer matching', () => {
  it('pairs two waiting members anonymously with peerSummary and redacts real identity', async () => {
    const u1 = await request(app).post('/api/v1/auth/register').send({
      email: `rnd1.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Real Name One',
      role: 'MEMBER',
    });
    const u2 = await request(app).post('/api/v1/auth/register').send({
      email: `rnd2.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Real Name Two',
      role: 'MEMBER',
    });
    const tok1 = u1.body.data.token as string;
    const tok2 = u2.body.data.token as string;

    // User 1 updates interests ("what they like") and enters random queue
    await request(app)
      .put('/api/v1/users/me')
      .set('Authorization', `Bearer ${tok1}`)
      .send({ preferredTopics: ['Music', 'Late-night Thoughts'], anonymousName: 'QuietRiver11' });

    const req1 = await request(app)
      .post('/api/v1/matching/request')
      .set('Authorization', `Bearer ${tok1}`)
      .send({ mode: 'RANDOM_PEER', preferredLanguage: 'English' });
    expect(req1.status).toBe(200);
    expect(req1.body.data.status).toBe('WAITING');

    // User 2 enters random queue and pairs immediately with User 1
    const req2 = await request(app)
      .post('/api/v1/matching/request')
      .set('Authorization', `Bearer ${tok2}`)
      .send({ mode: 'RANDOM_PEER', preferredLanguage: 'English' });
    expect(req2.status).toBe(201);
    expect(req2.body.data.status).toBe('MATCHED');
    expect(req2.body.data.isRandomMatch).toBe(true);

    const summary = req2.body.data.peerSummary;
    expect(summary.alias).toBe('QuietRiver11');
    expect(summary.likes).toContain('Music');
    expect(typeof summary.experienceLabel).toBe('string');
    expect(Array.isArray(summary.topTags)).toBe(true);
    // Must never leak email or real displayName
    expect(JSON.stringify(req2.body.data)).not.toContain('Real Name One');
    expect(JSON.stringify(req2.body.data)).not.toContain('rnd1.');

    const sessionId = req2.body.data.callSession.id as string;

    // Rate User 1 as "Good listener" and end the session
    await request(app)
      .post(`/api/v1/calls/${sessionId}/end`)
      .set('Authorization', `Bearer ${tok2}`)
      .send();

    const fb = await request(app)
      .post('/api/v1/feedback')
      .set('Authorization', `Bearer ${tok2}`)
      .send({
        callSessionId: sessionId,
        targetUserId: u1.body.data.user.id,
        rating: 5,
        tags: ['Good listener', 'Felt heard'],
      });
    expect(fb.status).toBe(201);

    // Next random match shows updated rating and "Good listener" tag
    await request(app)
      .post('/api/v1/matching/request')
      .set('Authorization', `Bearer ${tok1}`)
      .send({ mode: 'RANDOM_PEER', preferredLanguage: 'English' });

    const req3 = await request(app)
      .post('/api/v1/matching/request')
      .set('Authorization', `Bearer ${tok2}`)
      .send({ mode: 'RANDOM_PEER', preferredLanguage: 'English' });
    expect(req3.status).toBe(201);
    expect(req3.body.data.peerSummary.topTags).toContain('Good listener');
    expect(req3.body.data.peerSummary.averageRating).toBeGreaterThan(0);

    await request(app)
      .post(`/api/v1/calls/${req3.body.data.callSession.id}/end`)
      .set('Authorization', `Bearer ${tok2}`)
      .send();
  });

  it('supports pool stats, shared-interest icebreakers, and mutual stay-connected reveal', async () => {
    const stats = await request(app).get('/api/v1/matching/pool-stats').set('Authorization', `Bearer ${memberToken}`);
    expect(stats.status).toBe(200);
    expect(typeof stats.body.data.onlineUsers).toBe('number');
    expect(typeof stats.body.data.waitingInQueue).toBe('number');

    const a = await request(app).post('/api/v1/auth/register').send({
      email: `stayA.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Stay A',
      role: 'MEMBER',
    });
    const b = await request(app).post('/api/v1/auth/register').send({
      email: `stayB.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Stay B',
      role: 'MEMBER',
    });
    const tA = a.body.data.token as string;
    const tB = b.body.data.token as string;

    await request(app).put('/api/v1/users/me').set('Authorization', `Bearer ${tA}`).send({ preferredTopics: ['Poetry'] });
    await request(app).put('/api/v1/users/me').set('Authorization', `Bearer ${tB}`).send({ preferredTopics: ['Poetry'] });

    await request(app).post('/api/v1/matching/request').set('Authorization', `Bearer ${tA}`).send({ mode: 'RANDOM_PEER' });
    const match = await request(app).post('/api/v1/matching/request').set('Authorization', `Bearer ${tB}`).send({ mode: 'RANDOM_PEER' });
    expect(match.status).toBe(201);
    expect(match.body.data.peerSummary.sharedLikes).toContain('Poetry');
    expect(match.body.data.peerSummary.icebreaker).toContain('Poetry');
    expect(match.body.data.peerSummary.badges).toContain('First-Timer');

    const callId = match.body.data.callSession.id as string;
    await request(app).post(`/api/v1/calls/${callId}/end`).set('Authorization', `Bearer ${tB}`).send();

    // First user opts in -> stays private (WAITING_FOR_PEER)
    const stay1 = await request(app).post(`/api/v1/calls/${callId}/stay-connected`).set('Authorization', `Bearer ${tA}`);
    expect(stay1.status).toBe(200);
    expect(stay1.body.data.status).toBe('WAITING_FOR_PEER');
    expect(stay1.body.data.peer).toBeUndefined();

    // Second user opts in -> mutual reveal creates contact connection
    const stay2 = await request(app).post(`/api/v1/calls/${callId}/stay-connected`).set('Authorization', `Bearer ${tB}`);
    expect(stay2.status).toBe(200);
    expect(stay2.body.data.status).toBe('CONNECTED');
    expect(stay2.body.data.peer.displayName).toBe('Stay A');
  });
});

describe('Readiness, telemetry, and repeated-report escalation', () => {
  it('returns readiness status from /ready', async () => {
    const res = await request(app).get('/ready');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.db).toBe('ok');
  });

  it('persists WebRTC call quality telemetry for participants only', async () => {
    const u = await request(app).post('/api/v1/auth/register').send({
      email: `tel.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Telemetry User',
      role: 'MEMBER',
    });
    const tok = u.body.data.token as string;
    const listeners = await request(app).get('/api/v1/listeners');
    const target = listeners.body.data.items[0];

    const c = await request(app)
      .post('/api/v1/calls/initiate')
      .set('Authorization', `Bearer ${tok}`)
      .send({ hostId: target.userId, sessionType: 'PEER_SUPPORT' });
    const callId = c.body.data.id as string;

    const ok = await request(app)
      .post(`/api/v1/calls/${callId}/telemetry`)
      .set('Authorization', `Bearer ${tok}`)
      .send({ rttMs: 32, jitterMs: 4, packetLossPct: 0.2, candidateType: 'host', rating: 'good' });
    expect(ok.status).toBe(200);

    const forbidden = await request(app)
      .post(`/api/v1/calls/${callId}/telemetry`)
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ rttMs: 32, rating: 'good' });
    expect(forbidden.status).toBe(403);

    await request(app).post(`/api/v1/calls/${callId}/end`).set('Authorization', `Bearer ${tok}`).send();
  });

  it('auto-escalates a user into an open SafetyCase after 3 reports in 24 hours', async () => {
    const target = await request(app).post('/api/v1/auth/register').send({
      email: `flagged.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Flagged User',
      role: 'MEMBER',
    });
    const targetId = target.body.data.user.id as string;

    for (let i = 0; i < 3; i++) {
      const reporter = await request(app).post('/api/v1/auth/register').send({
        email: `rep${i}.${Date.now()}@example.com`,
        password: 'Password@123',
        displayName: `Reporter ${i}`,
        role: 'MEMBER',
      });
      const r = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${reporter.body.data.token}`)
        .send({
          reportedUserId: targetId,
          category: 'HARASSMENT',
          description: `Repeated harassment report #${i + 1} for safety escalation verification.`,
        });
      expect(r.status).toBe(201);
    }

    const cases = await request(app)
      .get('/api/v1/admin/safety-cases')
      .set('Authorization', `Bearer ${adminToken}`);
    const match = cases.body.data.items.find(
      (sc: { reportedUserId?: string; severity?: string }) => sc.reportedUserId === targetId
    );
    expect(match).toBeTruthy();
    expect(match.severity).toBe('HIGH');
  });
});

describe('ICE servers, Audio Circles, Contact Chat, Moods & WebRTC Analytics', () => {
  it('returns ICE servers and standing Audio Circles', async () => {
    const ice = await request(app)
      .get('/api/v1/calls/ice-servers')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(ice.status).toBe(200);
    expect(Array.isArray(ice.body.data.iceServers)).toBe(true);
    expect(ice.body.data.iceServers.length).toBeGreaterThanOrEqual(1);

    const circles = await request(app)
      .get('/api/v1/calls/circles')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(circles.status).toBe(200);
    expect(Array.isArray(circles.body.data.items)).toBe(true);
    expect(circles.body.data.items.length).toBeGreaterThanOrEqual(4);
  });

  it('persists direct chat messages between accepted contacts and blocks outsiders', async () => {
    const alice = await request(app).post('/api/v1/auth/register').send({
      email: `alice.chat.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Alice Chat',
      role: 'MEMBER',
    });
    const bob = await request(app).post('/api/v1/auth/register').send({
      email: `bob.chat.${Date.now()}@example.com`,
      password: 'Password@123',
      displayName: 'Bob Chat',
      role: 'MEMBER',
    });
    const aliceToken = alice.body.data.token as string;
    const bobToken = bob.body.data.token as string;
    const bobVoxaId = bob.body.data.user.voxaId as string;

    const reqConn = await request(app)
      .post('/api/v1/users/connections')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ voxaId: bobVoxaId });
    expect(reqConn.status).toBe(201);
    const connectionId = reqConn.body.data.connection.id as string;

    const accept = await request(app)
      .put(`/api/v1/users/connections/${connectionId}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ action: 'ACCEPT' });
    expect(accept.status).toBe(200);

    const sent = await request(app)
      .post(`/api/v1/users/connections/${connectionId}/messages`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ text: 'Hey Bob, free for a quiet voice chat?' });
    expect(sent.status).toBe(201);
    expect(sent.body.data.message.text).toBe('Hey Bob, free for a quiet voice chat?');

    // Bob sees unreadCount === 1 before reading
    const beforeReadConns = await request(app)
      .get('/api/v1/users/connections')
      .set('Authorization', `Bearer ${bobToken}`);
    expect(beforeReadConns.status).toBe(200);
    expect(beforeReadConns.body.data.totalUnreadMessages).toBe(1);
    expect(beforeReadConns.body.data.contacts[0].unreadCount).toBe(1);

    const history = await request(app)
      .get(`/api/v1/users/connections/${connectionId}/messages`)
      .set('Authorization', `Bearer ${bobToken}`);
    expect(history.status).toBe(200);
    expect(history.body.data.items).toHaveLength(1);
    expect(history.body.data.items[0].text).toBe('Hey Bob, free for a quiet voice chat?');

    // Unread drops to 0 after Bob opens messages
    const afterReadConns = await request(app)
      .get('/api/v1/users/connections')
      .set('Authorization', `Bearer ${bobToken}`);
    expect(afterReadConns.body.data.totalUnreadMessages).toBe(0);

    const forbidden = await request(app)
      .get(`/api/v1/users/connections/${connectionId}/messages`)
      .set('Authorization', `Bearer ${member2Token}`);
    expect(forbidden.status).toBe(403);
  });

  it('records before/after mood check-ins with notes, GET /moods, booking messages & webrtc analytics', async () => {
    const before = await request(app)
      .post('/api/v1/users/mood')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ phase: 'BEFORE', mood: 'Anxious', score: 2 });
    expect(before.status).toBe(201);

    const after = await request(app)
      .post('/api/v1/users/mood')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ phase: 'AFTER', mood: 'Much lighter', score: 5, note: 'Felt truly heard today' });
    expect(after.status).toBe(201);

    const moodsList = await request(app)
      .get('/api/v1/users/moods')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(moodsList.status).toBe(200);
    expect(moodsList.body.data.items.some((m: { note?: string }) => m.note === 'Felt truly heard today')).toBe(true);

    const dash = await request(app)
      .get('/api/v1/users/me/dashboard')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.data.moodSummary.totalCheckins).toBeGreaterThanOrEqual(2);
    expect(dash.body.data.moodSummary.feltLighterCount).toBeGreaterThanOrEqual(1);
    expect(dash.body.data.moodSummary.latestMood).toBe('Much lighter');

    // Pre-booking chat on confirmed booking
    const pros = await request(app).get('/api/v1/professionals').set('Authorization', `Bearer ${memberToken}`);
    const pro = pros.body.data.items[0];
    const future = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();
    const booking = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ professionalProfileId: pro.id, scheduledAt: future });
    if (booking.status === 201) {
      const bookingId = booking.body.data.id as string;
      const intent = await request(app)
        .post('/api/v1/payments/create-intent')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ bookingId });
      await request(app)
        .post('/api/v1/payments/demo-confirm')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ paymentId: intent.body.data.paymentId });

      const postMsg = await request(app)
        .post(`/api/v1/bookings/${bookingId}/messages`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ text: 'Looking forward to discussing work-life boundaries.' });
      expect(postMsg.status).toBe(201);

      const readMsg = await request(app)
        .get(`/api/v1/bookings/${bookingId}/messages`)
        .set('Authorization', `Bearer ${proToken}`);
      expect(readMsg.status).toBe(200);
      expect(readMsg.body.data.items).toHaveLength(1);

      const outsiderRead = await request(app)
        .get(`/api/v1/bookings/${bookingId}/messages`)
        .set('Authorization', `Bearer ${member2Token}`);
      expect(outsiderRead.status).toBe(403);
    }

    const overview = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.data.webrtc).toBeTruthy();
    expect(overview.body.data.webrtc.measuredCalls).toBeGreaterThanOrEqual(1);
    expect(overview.body.data.webrtc.ratingBreakdown.good).toBeGreaterThanOrEqual(1);
  });

  it('supports password reset token issuance & redemption plus Web Push subscriptions', async () => {
    const email = `reset.user.${Date.now()}@example.com`;
    const reg = await request(app).post('/api/v1/auth/register').send({
      email,
      password: 'OldPassword@123',
      displayName: 'Reset Tester',
      role: 'MEMBER',
    });
    expect(reg.status).toBe(201);
    const token = reg.body.data.token as string;

    const forgot = await request(app).post('/api/v1/auth/forgot-password').send({ email });
    expect(forgot.status).toBe(200);
    const resetTok = forgot.body.data.demoResetToken as string;
    expect(resetTok).toBeTruthy();

    const reset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetTok, password: 'NewPassword@456' });
    expect(reset.status).toBe(200);

    // Old password rejected, new password works, reused token rejected
    const oldLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'OldPassword@123' });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'NewPassword@456' });
    expect(newLogin.status).toBe(200);

    const reuse = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetTok, password: 'AnotherPassword@789' });
    expect(reuse.status).toBe(400);

    // Web Push subscription endpoints
    const vapid = await request(app)
      .get('/api/v1/notifications/push/vapid-key')
      .set('Authorization', `Bearer ${token}`);
    expect(vapid.status).toBe(200);

    const endpoint = `https://push.example.com/sub/${Date.now()}`;
    const sub = await request(app)
      .post('/api/v1/notifications/push/subscribe')
      .set('Authorization', `Bearer ${token}`)
      .send({ endpoint, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } });
    expect(sub.status).toBe(201);

    const testPush = await request(app)
      .post('/api/v1/notifications/push/test')
      .set('Authorization', `Bearer ${token}`);
    expect(testPush.status).toBe(200);
    expect(typeof testPush.body.data.vapidEnabled).toBe('boolean');

    const unsub = await request(app)
      .delete('/api/v1/notifications/push/subscribe')
      .set('Authorization', `Bearer ${token}`)
      .send({ endpoint });
    expect(unsub.status).toBe(200);
  });

  it('prevents calling a busy user and supports TURN_URL fallback', async () => {
    const prevTurn = process.env.TURN_URL;
    process.env.TURN_URL = 'turn:turn.example.com:3478';
    process.env.TURN_USERNAME = 'u';
    process.env.TURN_CREDENTIAL = 'p';
    try {
      const iceRes = await request(app)
        .get('/api/v1/calls/ice-servers')
        .set('Authorization', `Bearer ${memberToken}`);
      expect(iceRes.status).toBe(200);
      expect(iceRes.body.data.iceServers.some((s: { urls: string | string[] }) => String(s.urls).includes('turn.example.com'))).toBe(true);
    } finally {
      if (prevTurn === undefined) delete process.env.TURN_URL;
      else process.env.TURN_URL = prevTurn;
      delete process.env.TURN_USERNAME;
      delete process.env.TURN_CREDENTIAL;
    }

    // Create 3 users: caller1 puts host in CONNECTING, caller2 gets 409 busy
    const [u1, u2, host] = await Promise.all([
      request(app).post('/api/v1/auth/register').send({ email: `busy1.${Date.now()}@example.com`, password: 'Password@123', displayName: 'Busy 1', role: 'MEMBER' }),
      request(app).post('/api/v1/auth/register').send({ email: `busy2.${Date.now()}@example.com`, password: 'Password@123', displayName: 'Busy 2', role: 'MEMBER' }),
      request(app).post('/api/v1/auth/register').send({ email: `busyh.${Date.now()}@example.com`, password: 'Password@123', displayName: 'Busy Host', role: 'MEMBER' }),
    ]);

    // Connect u1 <-> host and u2 <-> host
    const req1 = await request(app).post('/api/v1/users/connections').set('Authorization', `Bearer ${u1.body.data.token}`).send({ voxaId: host.body.data.user.voxaId });
    await request(app).put(`/api/v1/users/connections/${req1.body.data.connection.id}`).set('Authorization', `Bearer ${host.body.data.token}`).send({ action: 'ACCEPT' });
    const req2 = await request(app).post('/api/v1/users/connections').set('Authorization', `Bearer ${u2.body.data.token}`).send({ voxaId: host.body.data.user.voxaId });
    await request(app).put(`/api/v1/users/connections/${req2.body.data.connection.id}`).set('Authorization', `Bearer ${host.body.data.token}`).send({ action: 'ACCEPT' });

    const call1 = await request(app)
      .post('/api/v1/calls/initiate')
      .set('Authorization', `Bearer ${u1.body.data.token}`)
      .send({ hostId: host.body.data.user.id, sessionType: 'COMMUNITY_VOICE' });
    expect(call1.status).toBe(201);

    // Move call1 to ACTIVE via status endpoint
    const activeRes = await request(app)
      .put(`/api/v1/calls/${call1.body.data.id}/status`)
      .set('Authorization', `Bearer ${host.body.data.token}`)
      .send({ status: 'ACTIVE' });
    expect(activeRes.status).toBe(200);

    const busyAttempt = await request(app)
      .post('/api/v1/calls/initiate')
      .set('Authorization', `Bearer ${u2.body.data.token}`)
      .send({ hostId: host.body.data.user.id, sessionType: 'COMMUNITY_VOICE' });
    expect(busyAttempt.status).toBe(409);
    expect(String(busyAttempt.body.error).toLowerCase()).toContain('another call');

    // Outsider cannot end someone else's call (403), and ending twice does not fail
    const outsiderEnd = await request(app)
      .post(`/api/v1/calls/${call1.body.data.id}/end`)
      .set('Authorization', `Bearer ${u2.body.data.token}`)
      .send();
    expect(outsiderEnd.status).toBe(403);

    const end1 = await request(app)
      .post(`/api/v1/calls/${call1.body.data.id}/end`)
      .set('Authorization', `Bearer ${u1.body.data.token}`)
      .send();
    expect(end1.status).toBe(200);
    const end2 = await request(app)
      .post(`/api/v1/calls/${call1.body.data.id}/end`)
      .set('Authorization', `Bearer ${host.body.data.token}`)
      .send();
    expect(end2.status).toBe(200);

    // Simultaneous call glare check (u2 rings u1, u1 tries to ring u2)
    const reqGlare = await request(app).post('/api/v1/users/connections').set('Authorization', `Bearer ${u1.body.data.token}`).send({ voxaId: u2.body.data.user.voxaId });
    const connGlareId = reqGlare.body.data.connection.id as string;
    await request(app).put(`/api/v1/users/connections/${connGlareId}`).set('Authorization', `Bearer ${u2.body.data.token}`).send({ action: 'ACCEPT' });

    const ringA = await request(app)
      .post('/api/v1/calls/initiate')
      .set('Authorization', `Bearer ${u1.body.data.token}`)
      .send({ hostId: u2.body.data.user.id, sessionType: 'COMMUNITY_VOICE' });
    expect(ringA.status).toBe(201);

    const ringReverse = await request(app)
      .post('/api/v1/calls/initiate')
      .set('Authorization', `Bearer ${u2.body.data.token}`)
      .send({ hostId: u1.body.data.user.id, sessionType: 'COMMUNITY_VOICE' });
    expect(ringReverse.status).toBe(409);
    expect(String(ringReverse.body.error).toLowerCase()).toContain('calling you');

    // Blocking a mutual contact removes connection and prevents direct messaging
    const blockRes = await request(app)
      .post('/api/v1/reports/blocks')
      .set('Authorization', `Bearer ${u1.body.data.token}`)
      .send({ userId: u2.body.data.user.id });
    expect(blockRes.status).toBe(201);

    const connsAfterBlock = await request(app)
      .get('/api/v1/users/connections')
      .set('Authorization', `Bearer ${u1.body.data.token}`);
    expect(
      connsAfterBlock.body.data.contacts.some((c: { user: { id: string } }) => c.user.id === u2.body.data.user.id)
    ).toBe(false);

    const msgAfterBlock = await request(app)
      .post(`/api/v1/users/connections/${connGlareId}/messages`)
      .set('Authorization', `Bearer ${u2.body.data.token}`)
      .send({ text: 'Hello after block' });
    expect([403, 404]).toContain(msgAfterBlock.status);
  });
});

describe('AI Companion, Wellbeing Insights & Safety Triage', () => {
  it('requires authentication for AI companion endpoints', async () => {
    const res = await request(app).get('/api/v1/ai/companion');
    expect(res.status).toBe(401);
  });

  it('runs agentic tools (mood log, breathing, audio circles) and persists companion chat history', async () => {
    const clearBefore = await request(app)
      .delete('/api/v1/ai/companion')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(clearBefore.status).toBe(200);

    const post1 = await request(app)
      .post('/api/v1/ai/companion')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ message: 'I feel anxious today and want to find an open audio circle' });

    expect(post1.status).toBe(201);
    expect(post1.body.data.reply).toBeTruthy();
    const actionTypes = post1.body.data.actions.map((a: { type: string }) => a.type);
    expect(actionTypes).toContain('MOOD_LOGGED');
    expect(actionTypes).toContain('BREATHING');
    expect(actionTypes).toContain('NAVIGATE');

    const historyRes = await request(app)
      .get('/api/v1/ai/companion')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.messages.length).toBeGreaterThanOrEqual(2);

    // Log another mood via companion to ensure >=2 entries for insights
    const post2 = await request(app)
      .post('/api/v1/ai/companion')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ message: 'Now I feel calm after breathing' });
    expect(post2.status).toBe(201);

    const insightsRes = await request(app)
      .get('/api/v1/ai/mood-insights')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(insightsRes.status).toBe(200);
    expect(insightsRes.body.data.summary).toBeTruthy();
    expect(insightsRes.body.data.stats.totalEntries).toBeGreaterThanOrEqual(2);

    // Crisis signal triggers helplines tool
    const crisisRes = await request(app)
      .post('/api/v1/ai/companion')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ message: 'I feel hopeless and want to hurt myself' });
    expect(crisisRes.status).toBe(201);
    expect(crisisRes.body.data.crisisDetected).toBe(true);
    expect(crisisRes.body.data.actions.some((a: { type: string }) => a.type === 'HELPLINES')).toBe(true);

    // Clearing removes persisted companion messages
    const delRes = await request(app)
      .delete('/api/v1/ai/companion')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(delRes.status).toBe(200);

    const afterClear = await request(app)
      .get('/api/v1/ai/companion')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(afterClear.status).toBe(200);
    expect(afterClear.body.data.messages).toHaveLength(0);
  });

  it('allows ADMIN to run advisory AI triage on a report and blocks non-admin access', async () => {
    const me2 = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${member2Token}`);
    expect(me2.status).toBe(200);
    const targetUserId = me2.body.data.user.id as string;

    const createReport = await request(app)
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        reportedUserId: targetUserId,
        category: 'HARASSMENT',
        description: 'Repeated verbal hostility and intimidating remarks during audio circle.',
      });
    expect(createReport.status).toBe(201);
    const reportId = createReport.body.data.id as string;

    const memberTriage = await request(app)
      .post(`/api/v1/ai/triage-report/${reportId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memberTriage.status).toBe(403);

    const adminTriage = await request(app)
      .post(`/api/v1/ai/triage-report/${reportId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminTriage.status).toBe(200);
    expect(adminTriage.body.data.advisorySeverity).toBe('HIGH');
    expect(adminTriage.body.data.advisoryNotice).toContain('Advisory AI triage');
    expect(adminTriage.body.data.recommendedAction).toBeTruthy();
  });
});
