import { Router, Response } from 'express';
import { z } from 'zod';
import { BookingStatus, Role, SessionType, SessionStatus, PaymentStatus, CategoryType } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { emitToUser } from '../realtime/io.js';
import { AuthenticatedRequest } from '../types/index.js';
import { sendPushToUser } from '../utils/push.js';

const router = Router();

// GET /api/v1/bookings - role-aware: members see their bookings, therapists see theirs
router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const userRole = req.user!.role;
    const { status } = req.query;

    const whereClause: {
      memberId?: string;
      professionalProfileId?: string;
      status?: BookingStatus;
    } = {};

    if (userRole === Role.THERAPIST) {
      const proProfile = await prisma.professionalProfile.findUnique({
        where: { userId },
        select: { id: true },
      });
      if (!proProfile) {
        res.json({ success: true, data: { items: [] } });
        return;
      }
      whereClause.professionalProfileId = proProfile.id;
    } else if (userRole === Role.ADMIN) {
      // admins use /admin/bookings
      res.json({ success: true, data: { items: [] } });
      return;
    } else {
      whereClause.memberId = userId;
    }

    if (status && typeof status === 'string') {
      whereClause.status = status as BookingStatus;
    }

    const bookings = await prisma.booking.findMany({
      where: whereClause,
      include: {
        category: true,
        professionalProfile: {
          include: {
            user: {
              select: {
                id: true,
                profile: { select: { displayName: true, anonymousName: true } },
              },
            },
          },
        },
        member: {
          select: {
            id: true,
            profile: { select: { displayName: true, anonymousName: true } },
          },
        },
        payment: true,
        callSession: {
          select: { id: true, status: true, callRoomToken: true },
        },
      },
      orderBy: { scheduledAt: 'desc' },
    });

    res.json({
      success: true,
      data: { items: bookings },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/bookings - create a booking request (stays PENDING until payment confirms)
router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const schema = z.object({
      professionalProfileId: z.string(),
      categoryId: z.string().optional(),
      slotId: z.string().optional(),
      scheduledAt: z.string(),
      notes: z.string().max(500).optional(),
    });

    const data = schema.parse(req.body);
    const scheduledDate = new Date(data.scheduledAt);

    if (Number.isNaN(scheduledDate.getTime())) {
      throw new AppError('Invalid scheduled date format.', 400);
    }
    if (scheduledDate.getTime() < Date.now()) {
      throw new AppError('Cannot book appointment slots in the past.', 400);
    }

    // Verify professional exists and is verified
    const pro = await prisma.professionalProfile.findUnique({
      where: { id: data.professionalProfileId },
      include: { user: { select: { id: true } } },
    });

    if (!pro || !pro.isVerified) {
      throw new AppError('Selected professional is not verified or currently unavailable.', 400);
    }
    if (!pro.isAcceptingBookings) {
      throw new AppError('This professional is not accepting new bookings right now.', 400);
    }
    if (pro.userId === req.user!.id) {
      throw new AppError('Cannot book an appointment with yourself.', 400);
    }

    // Category defaults to the clinical support category when not supplied.
    let categoryId = data.categoryId;
    if (!categoryId) {
      const clinicalCat = await prisma.supportCategory.findFirst({
        where: { categoryType: CategoryType.CLINICAL, isActive: true },
        orderBy: { sortOrder: 'asc' },
      });
      if (!clinicalCat) throw new AppError('No clinical category configured.', 500);
      categoryId = clinicalCat.id;
    }

    // Slot validation & booking-window checks (when a recurring slot is used).
    if (data.slotId) {
      const slot = await prisma.availabilitySlot.findUnique({ where: { id: data.slotId } });
      if (!slot || slot.professionalProfileId !== pro.id) {
        throw new AppError('Selected slot is not valid for this professional.', 400);
      }
      if (slot.isBooked) {
        throw new AppError('This slot has already been booked.', 409);
      }
    }

    // Duplicate & conflict prevention for this therapist's calendar.
    const conflictWindowStart = new Date(scheduledDate.getTime() - (pro.sessionDurationMins - 5) * 60000);
    const conflictWindowEnd = new Date(scheduledDate.getTime() + (pro.sessionDurationMins - 5) * 60000);
    const conflict = await prisma.booking.findFirst({
      where: {
        professionalProfileId: pro.id,
        scheduledAt: { gte: conflictWindowStart, lte: conflictWindowEnd },
        status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.RESCHEDULED] },
      },
    });
    if (conflict) {
      throw new AppError('This time overlaps another booking. Please choose a different time.', 409);
    }

    // Also prevent the member from double-booking themselves at the same time.
    const memberConflict = await prisma.booking.findFirst({
      where: {
        memberId: req.user!.id,
        scheduledAt: { gte: conflictWindowStart, lte: conflictWindowEnd },
        status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] },
      },
    });
    if (memberConflict) {
      throw new AppError('You already have a booking around that time.', 409);
    }

    const bookingNumber = `BK-VOX-${Math.floor(100000 + Math.random() * 900000)}`;

    const booking = await prisma.$transaction(async (tx) => {
      const newBooking = await tx.booking.create({
        data: {
          bookingNumber,
          memberId: req.user!.id,
          professionalProfileId: pro.id,
          categoryId,
          scheduledAt: scheduledDate,
          durationMins: pro.sessionDurationMins,
          price: pro.consultationFee, // server-side price only; client values are never trusted
          currency: pro.currency,
          status: BookingStatus.PENDING,
          notes: data.notes || '',
          slotId: data.slotId ?? null,
        },
      });

      // Atomically claim the slot if one was used (prevents concurrent double-booking).
      if (data.slotId) {
        const claimed = await tx.availabilitySlot.updateMany({
          where: { id: data.slotId, isBooked: false },
          data: { isBooked: true },
        });
        if (claimed.count === 0) {
          throw new AppError('This slot has already been booked.', 409);
        }
      }

      // Pre-create the linked call session; it activates at consultation time.
      await tx.callSession.create({
        data: {
          sessionNumber: `SES-CLIN-${Math.floor(100000 + Math.random() * 900000)}`,
          sessionType: SessionType.PROFESSIONAL_CONSULTATION,
          status: SessionStatus.ACCEPTED,
          memberId: req.user!.id,
          hostId: pro.userId,
          categoryId,
          bookingId: newBooking.id,
          callRoomToken: `room_${newBooking.bookingNumber}`,
          participants: {
            create: [
              { userId: req.user!.id, role: Role.MEMBER },
              { userId: pro.userId, role: Role.THERAPIST },
            ],
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: pro.userId,
          title: 'New booking request',
          message: 'A client requested a consultation. It confirms automatically once they complete payment.',
          type: 'BOOKING_CONFIRMED',
        },
      });

      return newBooking;
    });

    emitToUser(pro.userId, 'notification:new', { title: 'New booking request' });

    res.status(201).json({
      success: true,
      message: 'Booking requested. Complete payment to confirm your appointment.',
      data: booking,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/bookings/:id - participant access only
router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { id } = req.params;

    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        category: true,
        professionalProfile: {
          include: {
            user: {
              select: { id: true, profile: true },
            },
          },
        },
        member: {
          select: { id: true, profile: { select: { displayName: true, anonymousName: true } } },
        },
        callSession: true,
        payment: true,
      },
    });

    if (!booking) {
      throw new AppError('Booking not found.', 404);
    }

    const isMember = booking.memberId === req.user!.id;
    const isOwnerPro =
      booking.professionalProfile.user.id === req.user!.id;
    if (!isMember && !isOwnerPro && req.user!.role !== Role.ADMIN) {
      throw new AppError('You do not have access to this booking.', 403);
    }

    res.json({ success: true, data: booking });
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/bookings/:id/status - ownership + transition rules
router.put('/:id/status', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const { status } = z.object({ status: z.nativeEnum(BookingStatus) }).parse(req.body);

    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        professionalProfile: { select: { userId: true } },
        payment: { select: { status: true } },
      },
    });
    if (!booking) {
      throw new AppError('Booking not found.', 404);
    }

    const isMember = booking.memberId === req.user!.id;
    const isOwnerPro = booking.professionalProfile.userId === req.user!.id;
    if (!isMember && !isOwnerPro && req.user!.role !== Role.ADMIN) {
      throw new AppError('You do not have access to this booking.', 403);
    }

    // Permitted transitions (server-enforced):
    //  - CANCELLED: member or professional, from PENDING/CONFIRMED/RESCHEDULED
    //  - CONFIRMED: only when payment is CAPTURED (or by payment webhook path)
    //  - COMPLETED / NO_SHOW: professional only, from CONFIRMED
    //  - RESCHEDULED: not via this endpoint
    const cancellable: BookingStatus[] = [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.RESCHEDULED];

    if (status === BookingStatus.CANCELLED) {
      if (!cancellable.includes(booking.status)) {
        throw new AppError(`Cannot cancel a ${booking.status.toLowerCase()} booking.`, 409);
      }
      const [updated] = await prisma.$transaction([
        prisma.booking.update({ where: { id }, data: { status: BookingStatus.CANCELLED } }),
        booking.slotId
          ? prisma.availabilitySlot.updateMany({ where: { id: booking.slotId }, data: { isBooked: false } })
          : prisma.booking.updateMany({ where: { id }, data: {} }),
        prisma.callSession.updateMany({
          where: { bookingId: id, status: { not: SessionStatus.COMPLETED } },
          data: { status: SessionStatus.CANCELLED, endedAt: new Date() },
        }),
      ]);
      res.json({ success: true, message: 'Booking cancelled.', data: updated });
      return;
    }

    if (status === BookingStatus.CONFIRMED) {
      if (booking.payment?.status !== PaymentStatus.CAPTURED) {
        throw new AppError('This booking cannot be confirmed until payment is completed.', 409);
      }
      if (booking.status !== BookingStatus.PENDING) {
        throw new AppError(`Cannot confirm a ${booking.status.toLowerCase()} booking.`, 409);
      }
      const updated = await prisma.booking.update({ where: { id }, data: { status: BookingStatus.CONFIRMED } });
      res.json({ success: true, message: 'Booking confirmed.', data: updated });
      return;
    }

    if (status === BookingStatus.COMPLETED || status === BookingStatus.NO_SHOW) {
      if (!isOwnerPro && req.user!.role !== Role.ADMIN) {
        throw new AppError('Only the professional can mark the consultation outcome.', 403);
      }
      if (booking.status !== BookingStatus.CONFIRMED) {
        throw new AppError('Only confirmed bookings can be marked completed or no-show.', 409);
      }
      const updated = await prisma.booking.update({ where: { id }, data: { status } });
      res.json({ success: true, message: `Booking marked ${status.toLowerCase().replace('_', ' ')}.`, data: updated });
      return;
    }

    throw new AppError('This status change is not allowed through this endpoint.', 400);
  } catch (err) {
    next(err);
  }
});

async function loadAuthorizedBookingForChat(bookingId: string, userId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      memberId: true,
      status: true,
      professionalProfile: { select: { userId: true } },
    },
  });
  if (!booking) throw new AppError('Booking not found.', 404);
  const isMember = booking.memberId === userId;
  const isPro = booking.professionalProfile.userId === userId;
  if (!isMember && !isPro) {
    throw new AppError('You do not have access to messages for this booking.', 403);
  }
  return { booking, otherUserId: isMember ? booking.professionalProfile.userId : booking.memberId };
}

// GET /api/v1/bookings/:id/messages - pre-session & follow-up messages for confirmed/completed bookings
router.get('/:id/messages', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const { booking } = await loadAuthorizedBookingForChat(req.params.id, userId);
    const [items] = await Promise.all([
      prisma.directMessage.findMany({
        where: { bookingId: booking.id },
        orderBy: { createdAt: 'asc' },
        take: 100,
        select: { id: true, bookingId: true, senderId: true, text: true, readAt: true, createdAt: true },
      }),
      prisma.directMessage.updateMany({
        where: { bookingId: booking.id, senderId: { not: userId }, readAt: null },
        data: { readAt: new Date() },
      }),
    ]);
    res.json({ success: true, data: { items } });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/bookings/:id/messages - send message between booked member & professional
router.post('/:id/messages', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const { text } = z.object({ text: z.string().trim().min(1).max(1000) }).parse(req.body);
    const { booking, otherUserId } = await loadAuthorizedBookingForChat(req.params.id, userId);

    if (booking.status !== BookingStatus.CONFIRMED && booking.status !== BookingStatus.COMPLETED) {
      throw new AppError('Messaging is available once the appointment is confirmed.', 409);
    }

    const message = await prisma.directMessage.create({
      data: {
        bookingId: booking.id,
        senderId: userId,
        text,
      },
      select: { id: true, bookingId: true, senderId: true, text: true, readAt: true, createdAt: true },
    });

    emitToUser(otherUserId, 'booking:message', message);
    void sendPushToUser(otherUserId, {
      title: 'New appointment message',
      body: text.slice(0, 100),
      url: '/bookings',
    });
    res.status(201).json({ success: true, data: { message } });
  } catch (err) {
    next(err);
  }
});

export default router;
