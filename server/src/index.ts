import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { createServer } from 'http';
import { errorHandler, AppError } from './middlewares/errorHandler.js';
import { getOnlineUserCount, initSocketServer } from './realtime/io.js';
import { prisma } from './db.js';
import { backfillMissingVoxaIds } from './utils/voxaId.js';
import { ensureBootstrapDefaults } from './utils/bootstrapDefaults.js';

import authRoutes from './routes/auth.routes.js';
import categoryRoutes from './routes/category.routes.js';
import listenerRoutes from './routes/listener.routes.js';
import professionalRoutes from './routes/professional.routes.js';
import matchingRoutes from './routes/matching.routes.js';
import bookingRoutes from './routes/booking.routes.js';
import callRoutes from './routes/call.routes.js';
import feedbackRoutes from './routes/feedback.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import reportRoutes from './routes/report.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import supportRoutes from './routes/support.routes.js';
import userRoutes from './routes/user.routes.js';
import adminRoutes from './routes/admin.routes.js';
import aiRoutes from './routes/ai.routes.js';

const app = express();
const PORT = parseInt(process.env.PORT ?? '5001', 10);
const CLIENT_URLS = Array.from(
  new Set([
    ...(process.env.CLIENT_URL?.split(',').map((s) => s.trim()).filter(Boolean) ?? ['http://localhost:5173']),
    ...(process.env.RENDER_EXTERNAL_URL ? [process.env.RENDER_EXTERNAL_URL] : []),
    'capacitor://localhost',
    'ionic://localhost',
    'http://localhost',
    'https://localhost',
  ])
);

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'script-src': ["'self'", 'https://checkout.razorpay.com'],
        'frame-src': ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'connect-src': ["'self'", 'ws:', 'wss:', 'https:', 'http:'],
      },
    },
  })
);
app.use(
  cors({
    origin: CLIENT_URLS,
    credentials: true,
  })
);

// Capture raw body for webhook signature verification.
app.use(
  express.json({
    limit: '1mb',
    verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
      (req as Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);

if (process.env.NODE_ENV !== 'test') {
  // Redact query strings (could carry sensitive data) from access logs.
  morgan.token('url-safe', (req) =>
    ((req as unknown as { originalUrl?: string }).originalUrl || req.url || '').split('?')[0]
  );
  app.use(morgan(':method :url-safe :status :response-time ms'));
}

// Simple in-memory rate limiter for sensitive endpoints.
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(windowMs: number, max: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > max) {
      next(new AppError('Too many requests. Please slow down and try again shortly.', 429));
      return;
    }
    next();
  };
}
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) {
    if (bucket.resetAt < now) rateBuckets.delete(key);
  }
}, 60_000).unref();

// ---------- Routes ----------
app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'voxa-server', time: new Date().toISOString() });
});

app.get('/ready', async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'ready',
      db: 'ok',
      onlineUsers: getOnlineUserCount(),
      uptimeSec: Math.round(process.uptime()),
      time: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({ status: 'not_ready', db: 'unreachable' });
  }
});

app.use('/api/v1/auth', rateLimit(15 * 60_000, 30), authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/categories', categoryRoutes);
app.use('/api/v1/listeners', listenerRoutes);
app.use('/api/v1/professionals', professionalRoutes);
app.use('/api/v1/matching', matchingRoutes);
app.use('/api/v1/bookings', bookingRoutes);
app.use('/api/v1/calls', callRoutes);
app.use('/api/v1/feedback', feedbackRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/support-resources', supportRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/ai', aiRoutes);

// 404 for unknown API routes
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Endpoint not found.' });
});

// Serve the compiled React SPA when client/dist is present (e.g. unified Render deploy).
const clientDist =
  [path.resolve(__dirname, '../../client/dist'), path.resolve(process.cwd(), 'client/dist')].find((dir) =>
    fs.existsSync(path.join(dir, 'index.html'))
  ) ?? '';
const clientIndex = clientDist ? path.join(clientDist, 'index.html') : '';
if (clientDist && clientIndex) {
  app.use(express.static(clientDist));
  app.get('*', (_req: Request, res: Response) => {
    res.sendFile(clientIndex);
  });
} else {
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ success: false, error: 'Endpoint not found.' });
  });
}

app.use(errorHandler);

// ---------- Server + realtime ----------
const httpServer: http.Server = createServer(app);
const io = initSocketServer(httpServer);

if (process.env.NODE_ENV !== 'test') {
  void backfillMissingVoxaIds().catch(() => undefined);
  void ensureBootstrapDefaults().catch(() => undefined);
  httpServer.listen(PORT, () => {
    console.log(`🟢 VOXA server listening on http://localhost:${PORT}`);
    console.log(`   Allowed client origins: ${CLIENT_URLS.join(', ')}`);
  });
}

export { app, httpServer, io };
export default app;
