import { Router, Response } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { PaymentProvider, PaymentStatus, BookingStatus } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { emitToUser } from '../realtime/io.js';
import { AuthenticatedRequest } from '../types/index.js';

const router = Router();

/**
 * Payment provider abstraction.
 *
 * - RAZORPAY: activated when real credentials are present. Order creation and
 *   signature verification happen server-side; the client only ever receives
 *   the public key id and order id.
 * - DEMO_PAY: labelled sandbox used when no provider credentials exist. It
 *   simulates provider confirmation WITHOUT claiming to move real money, and
 *   every response and receipt is explicitly marked as a demo transaction.
 */
function activeProvider(): PaymentProvider {
  const keyId = process.env.RAZORPAY_KEY_ID ?? '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET ?? '';
  if (keyId.startsWith('rzp_') && keySecret.length > 20 && !keySecret.includes('VOXADemo')) {
    return PaymentProvider.RAZORPAY;
  }
  return PaymentProvider.DEMO_PAY;
}

function paymentNumber(): string {
  return `PAY-${Date.now().toString().slice(-8)}-${Math.floor(100 + Math.random() * 900)}`;
}

const createIntentSchema = z.object({ bookingId: z.string().uuid() });

// POST /api/v1/payments/create-intent  (body: { bookingId })
router.post('/create-intent', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { bookingId } = createIntentSchema.parse(req.body);
    const userId = req.user!.id;

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        payment: true,
        professionalProfile: { include: { user: { select: { profile: { select: { displayName: true } } } } } },
      },
    });

    if (!booking) throw new AppError('Booking not found.', 404);
    if (booking.memberId !== userId) {
      throw new AppError('You can only pay for your own bookings.', 403);
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new AppError('This booking was cancelled.', 400);
    }
    if (booking.payment && booking.payment.status === PaymentStatus.CAPTURED) {
      throw new AppError('This booking has already been paid.', 409);
    }

    const provider = activeProvider();
    const idempotencyKey = `bk_${booking.id}_${booking.price}`;
    let providerOrderId = `demo_order_${crypto.randomBytes(6).toString('hex')}`;

    if (provider === PaymentProvider.RAZORPAY) {
      const auth = Buffer.from(
        `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`,
      ).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(booking.price * 100),
          currency: booking.currency || 'INR',
          receipt: booking.bookingNumber,
          notes: { bookingId: booking.id },
        }),
      });
      if (!rzpRes.ok) {
        throw new AppError('Could not initialize payment order with Razorpay.', 502);
      }
      const order = (await rzpRes.json()) as { id: string };
      providerOrderId = order.id;
    }

    const payment = await prisma.payment.upsert({
      where: { idempotencyKey },
      update: { providerOrderId, status: PaymentStatus.PENDING },
      create: {
        paymentNumber: paymentNumber(),
        userId,
        bookingId: booking.id,
        amount: booking.price,
        currency: booking.currency,
        status: PaymentStatus.PENDING,
        provider,
        providerOrderId,
        idempotencyKey,
        metadata: JSON.stringify({ demo: provider === PaymentProvider.DEMO_PAY }),
      },
    });

    res.status(201).json({
      success: true,
      data: {
        paymentId: payment.id,
        provider,
        amount: payment.amount,
        currency: payment.currency,
        providerOrderId,
        keyId: provider === PaymentProvider.RAZORPAY ? process.env.RAZORPAY_KEY_ID : null,
        isDemo: provider === PaymentProvider.DEMO_PAY,
      },
    });
  } catch (err) {
    next(err);
  }
});

const demoConfirmSchema = z.object({ paymentId: z.string().uuid() });

// POST /api/v1/payments/demo-confirm
// Demo-mode stand-in for the provider callback. Only available when the
// active provider is DEMO_PAY; it marks the payment captured and confirms
// the booking, clearly flagged as a simulated transaction.
router.post('/demo-confirm', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { paymentId } = demoConfirmSchema.parse(req.body);
    if (activeProvider() !== PaymentProvider.DEMO_PAY) {
      throw new AppError('Demo payments are disabled when a real payment provider is configured.', 400);
    }

    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new AppError('Payment not found.', 404);
    if (payment.userId !== req.user!.id) {
      throw new AppError('Not authorized for this payment.', 403);
    }
    if (payment.status === PaymentStatus.CAPTURED) {
      res.json({ success: true, message: 'Payment already confirmed.', data: { payment } });
      return;
    }

    const [updated] = await prisma.$transaction([
      prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.CAPTURED,
          providerPaymentId: `demo_pay_${crypto.randomBytes(8).toString('hex')}`,
          metadata: JSON.stringify({ demo: true, simulatedAt: new Date().toISOString() }),
        },
      }),
      payment.bookingId
        ? prisma.booking.update({
            where: { id: payment.bookingId },
            data: { status: BookingStatus.CONFIRMED },
          })
        : prisma.payment.updateMany({ where: { id: payment.id }, data: {} }),
    ]);

    if (payment.bookingId) {
      await prisma.notification.create({
        data: {
          userId: payment.userId,
          title: 'Payment confirmed',
          message: `Demo payment of ₹${payment.amount} confirmed for your session.`,
          type: 'SYSTEM',
        },
      });
      emitToUser(payment.userId, 'notification:new', { title: 'Payment confirmed' });
    }

    res.json({
      success: true,
      message: 'Demo payment confirmed (simulated — no real money moved).',
      data: { payment: updated, isDemo: true },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/payments/razorpay/verify - verify Checkout HMAC-SHA256 signature server-side
router.post('/razorpay/verify', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const body = z
      .object({
        paymentId: z.string().uuid(),
        razorpayOrderId: z.string().min(1),
        razorpayPaymentId: z.string().min(1),
        razorpaySignature: z.string().min(1),
      })
      .parse(req.body);

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret || activeProvider() !== PaymentProvider.RAZORPAY) {
      throw new AppError('Live Razorpay payments are not configured on this server.', 400);
    }

    const payment = await prisma.payment.findUnique({ where: { id: body.paymentId } });
    if (!payment || payment.userId !== req.user!.id) {
      throw new AppError('Payment not found.', 404);
    }

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${body.razorpayOrderId}|${body.razorpayPaymentId}`)
      .digest('hex');
    const a = Buffer.from(body.razorpaySignature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new AppError('Invalid Razorpay payment signature.', 400);
    }

    const [updated] = await prisma.$transaction([
      prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.CAPTURED,
          providerPaymentId: body.razorpayPaymentId,
          providerSignature: body.razorpaySignature,
        },
      }),
      payment.bookingId
        ? prisma.booking.update({ where: { id: payment.bookingId }, data: { status: BookingStatus.CONFIRMED } })
        : prisma.payment.updateMany({ where: { id: payment.id }, data: {} }),
    ]);

    if (payment.bookingId) {
      emitToUser(payment.userId, 'notification:new', { title: 'Payment confirmed' });
    }

    res.json({ success: true, data: { payment: updated } });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/payments/webhook/razorpay
// Verifies HMAC-SHA256 signature server-side; idempotent per event.
router.post('/webhook/razorpay', (req, res: Response) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    res.status(503).json({ success: false, error: 'Webhook not configured.' });
    return;
  }

  const signature = req.header('x-razorpay-signature');
  if (!signature) {
    res.status(400).json({ success: false, error: 'Missing signature.' });
    return;
  }

  const rawBody = (req as unknown as { rawBody?: Buffer }).rawBody;
  const payload = rawBody ? rawBody.toString('utf8') : JSON.stringify(req.body ?? {});
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ success: false, error: 'Invalid webhook signature.' });
    return;
  }

  const event = req.body as {
    event?: string;
    payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number } } };
  };

  if (event?.event !== 'payment.captured') {
    res.json({ success: true, ignored: true });
    return;
  }

  const entity = event.payload?.payment?.entity;
  if (!entity?.order_id || !entity.id) {
    res.status(400).json({ success: false, error: 'Malformed webhook payload.' });
    return;
  }

  // Idempotency: providerPaymentId is unique per real provider payment.
  prisma.payment
    .updateMany({
      where: { providerOrderId: entity.order_id, status: { not: PaymentStatus.CAPTURED } },
      data: {
        status: PaymentStatus.CAPTURED,
        providerPaymentId: entity.id,
        providerSignature: signature,
      },
    })
    .then(async (result) => {
      if (result.count > 0) {
        const payment = await prisma.payment.findFirst({
          where: { providerOrderId: entity.order_id },
          select: { userId: true, bookingId: true, amount: true },
        });
        if (payment?.bookingId) {
          await prisma.booking.update({
            where: { id: payment.bookingId },
            data: { status: BookingStatus.CONFIRMED },
          });
          emitToUser(payment.userId, 'notification:new', { title: 'Payment confirmed' });
        }
      }
      res.json({ success: true });
    })
    .catch(() => {
      res.status(500).json({ success: false, error: 'Webhook processing failed.' });
    });
});

// GET /api/v1/payments/my - receipts for current user
router.get('/my', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const payments = await prisma.payment.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        booking: {
          select: {
            id: true,
            bookingNumber: true,
            scheduledAt: true,
            professionalProfile: { select: { title: true, user: { select: { profile: { select: { displayName: true } } } } } },
          },
        },
        refunds: true,
      },
    });
    res.json({
      success: true,
      data: {
        items: payments.map((p) => ({ ...p, isDemo: p.provider === PaymentProvider.DEMO_PAY })),
      },
    });
  } catch (err) {
    next(err);
  }
});

const refundSchema = z.object({
  paymentId: z.string().uuid(),
  reason: z.string().min(5).max(500),
});

// POST /api/v1/payments/refund-request
router.post('/refund-request', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { paymentId, reason } = refundSchema.parse(req.body);
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { refunds: true },
    });
    if (!payment) throw new AppError('Payment not found.', 404);
    if (payment.userId !== req.user!.id) throw new AppError('Not authorized.', 403);
    if (payment.status !== PaymentStatus.CAPTURED) {
      throw new AppError('Only captured payments can be refunded.', 400);
    }
    if (payment.refunds.some((r) => r.status !== 'REJECTED')) {
      throw new AppError('A refund request already exists for this payment.', 409);
    }

    const refund = await prisma.refund.create({
      data: {
        paymentId: payment.id,
        amount: payment.amount,
        currency: payment.currency,
        reason,
        status: 'REQUESTED',
      },
    });

    res.status(201).json({ success: true, data: { refund } });
  } catch (err) {
    next(err);
  }
});

export default router;
