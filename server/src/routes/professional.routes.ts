import { Router, Response } from 'express';
import { z } from 'zod';
import { VerificationStatus, Role, PaymentStatus } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { AuthenticatedRequest } from '../types/index.js';

const router = Router();

// GET /api/v1/professionals - Discovery
router.get('/', async (req, res, next) => {
  try {
    const { specialization, language, maxFee, search } = req.query;

    const whereClause: any = {
      isVerified: true,
      verificationStatus: VerificationStatus.VERIFIED,
      isAcceptingBookings: true,
    };

    if (specialization && typeof specialization === 'string') {
      whereClause.specializations = { has: specialization };
    }

    if (language && typeof language === 'string') {
      whereClause.languages = { has: language };
    }

    if (maxFee) {
      whereClause.consultationFee = { lte: Number(maxFee) };
    }

    if (search && typeof search === 'string') {
      whereClause.OR = [
        { professionalBio: { contains: search, mode: 'insensitive' } },
        { title: { contains: search, mode: 'insensitive' } },
        { user: { profile: { displayName: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.pageSize ?? '50'), 10) || 50));

    const therapists = await prisma.professionalProfile.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            profile: {
              select: {
                displayName: true,
                avatarUrl: true,
                city: true,
                country: true,
              },
            },
          },
        },
        credentials: {
          where: { status: VerificationStatus.VERIFIED },
          select: { documentType: true, documentName: true },
        },
      },
      orderBy: [
        { totalConsultations: 'desc' },
      ],
      take: pageSize,
    });

    const formatted = therapists.map((t) => ({
      id: t.id,
      userId: t.userId,
      displayName: t.user.profile?.displayName || 'Licensed Professional',
      avatarUrl: t.user.profile?.avatarUrl,
      role: 'THERAPIST' as const,
      title: t.title,
      bio: t.professionalBio,
      specializations: t.specializations,
      topics: t.specializations,
      languages: t.languages,
      experienceYears: t.experienceYears,
      price: t.consultationFee,
      currency: t.currency,
      sessionDurationMins: t.sessionDurationMins,
      isVerified: t.isVerified,
      isOnline: t.isAcceptingBookings,
      isAcceptingCalls: t.isAcceptingBookings,
      city: t.user.profile?.city,
      totalSessions: t.totalConsultations,
      rating: t.ratingCount > 0 ? Number((t.ratingSum / t.ratingCount).toFixed(1)) : null,
      ratingCount: t.ratingCount,
    }));

    res.json({
      success: true,
      data: { items: formatted },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/professionals/me - the signed-in professional's own profile
router.get('/me', requireAuth, requireRole(Role.THERAPIST), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const profile = await prisma.professionalProfile.findUnique({
      where: { userId: req.user!.id },
      include: { credentials: { orderBy: { createdAt: 'desc' } } },
    });
    if (!profile) throw new AppError('Professional profile not found. Complete onboarding first.', 404);
    // License documents are private to the professional and reviewers; strip file URLs.
    const { credentials, ...rest } = profile;
    res.json({
      success: true,
      data: {
        ...rest,
        credentials: credentials.map((c) => ({
          id: c.id,
          documentType: c.documentType,
          documentName: c.documentName,
          status: c.status,
          rejectionReason: c.rejectionReason,
          createdAt: c.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/professionals/slots - own slots (incl. booked) for calendar management
router.get('/slots', requireAuth, requireRole(Role.THERAPIST), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const profile = await prisma.professionalProfile.findUnique({
      where: { userId: req.user!.id },
      select: { id: true },
    });
    if (!profile) throw new AppError('Professional profile not found.', 404);
    const slots = await prisma.availabilitySlot.findMany({
      where: { professionalProfileId: profile.id },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
    res.json({ success: true, data: { items: slots } });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/professionals/slots/:id - remove own slot (booked ones protected)
router.delete('/slots/:id', requireAuth, requireRole(Role.THERAPIST), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const profile = await prisma.professionalProfile.findUnique({
      where: { userId: req.user!.id },
      select: { id: true },
    });
    if (!profile) throw new AppError('Professional profile not found.', 404);
    const slot = await prisma.availabilitySlot.findFirst({
      where: { id: req.params.id, professionalProfileId: profile.id },
    });
    if (!slot) throw new AppError('Slot not found.', 404);
    if (slot.isBooked) {
      throw new AppError('This slot holds a booking — cancel the booking first.', 409);
    }
    await prisma.availabilitySlot.delete({ where: { id: slot.id } });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/professionals/earnings - session revenue + payout records
router.get('/earnings', requireAuth, requireRole(Role.THERAPIST), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const profile = await prisma.professionalProfile.findUnique({
      where: { userId: req.user!.id },
      select: { id: true },
    });
    if (!profile) throw new AppError('Professional profile not found.', 404);

    const commissionRate = 0.15;

    const [paidBookings, payouts] = await Promise.all([
      prisma.booking.findMany({
        where: {
          professionalProfileId: profile.id,
          status: { in: ['COMPLETED', 'CONFIRMED', 'NO_SHOW'] },
          payment: { status: PaymentStatus.CAPTURED },
        },
        include: {
          payment: { select: { status: true, createdAt: true, provider: true } },
          member: { select: { profile: { select: { displayName: true, anonymousName: true } } } },
        },
        orderBy: { scheduledAt: 'desc' },
        take: 100,
      }),
      prisma.payoutRecord.findMany({
        where: { professionalProfileId: profile.id },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const gross = paidBookings
      .filter((b) => b.status === 'COMPLETED')
      .reduce((sum, b) => sum + b.price, 0);
    const platformFee = Math.round(gross * commissionRate * 100) / 100;
    const paidOut = payouts.filter((p) => p.status === 'PAID').reduce((sum, p) => sum + p.netAmount, 0);

    res.json({
      success: true,
      data: {
        summary: {
          grossCompleted: Math.round(gross * 100) / 100,
          platformFee,
          netEarnings: Math.round((gross - platformFee) * 100) / 100,
          paidOut,
          outstanding: Math.round((gross - platformFee - paidOut) * 100) / 100,
          commissionRate,
        },
        sessions: paidBookings.map((b) => ({
          id: b.id,
          bookingNumber: b.bookingNumber,
          scheduledAt: b.scheduledAt,
          status: b.status,
          amount: b.price,
          currency: b.currency,
          client: b.member?.profile?.anonymousName ?? b.member?.profile?.displayName ?? 'Client',
          paymentStatus: b.payment?.status ?? null,
        })),
        payouts,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/professionals/:id
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    const therapist = await prisma.professionalProfile.findFirst({
      where: {
        OR: [{ id }, { userId: id }],
      },
      include: {
        user: {
          select: {
            id: true,
            profile: true,
            receivedFeedbacks: {
              where: { isPrivateFeedback: false },
              select: {
                id: true,
                rating: true,
                tags: true,
                reviewText: true,
                createdAt: true,
                author: {
                  select: {
                    profile: {
                      select: {
                        anonymousName: true,
                        displayName: true,
                      },
                    },
                  },
                },
              },
              take: 10,
              orderBy: { createdAt: 'desc' },
            },
          },
        },
        credentials: true,
        availabilitySlots: {
          where: { isBooked: false },
          orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
        },
      },
    });

    if (!therapist) {
      throw new AppError('Professional not found.', 404);
    }

    res.json({
      success: true,
      data: {
        id: therapist.id,
        userId: therapist.userId,
        displayName: therapist.user.profile?.displayName,
        avatarUrl: therapist.user.profile?.avatarUrl,
        city: therapist.user.profile?.city,
        title: therapist.title,
        professionalBio: therapist.professionalBio,
        specializations: therapist.specializations,
        languages: therapist.languages,
        licenseNumber: therapist.licenseNumber,
        councilName: therapist.councilName,
        experienceYears: therapist.experienceYears,
        consultationFee: therapist.consultationFee,
        currency: therapist.currency,
        sessionDurationMins: therapist.sessionDurationMins,
        isVerified: therapist.isVerified,
        verificationStatus: therapist.verificationStatus,
        totalConsultations: therapist.totalConsultations,
        averageRating: therapist.ratingCount > 0 ? Number((therapist.ratingSum / therapist.ratingCount).toFixed(1)) : 5.0,
        ratingCount: therapist.ratingCount,
        credentials: therapist.credentials,
        availabilitySlots: therapist.availabilitySlots,
        feedbacks: therapist.user.receivedFeedbacks.map((f) => ({
          id: f.id,
          rating: f.rating,
          tags: f.tags,
          reviewText: f.reviewText,
          authorName: f.author.profile?.anonymousName || 'Client',
          createdAt: f.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/professionals/profile
router.put('/profile', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const schema = z.object({
      title: z.string().optional(),
      professionalBio: z.string().min(20).optional(),
      specializations: z.array(z.string()).optional(),
      languages: z.array(z.string()).optional(),
      consultationFee: z.number().min(300).max(10000).optional(),
      sessionDurationMins: z.number().min(30).max(90).optional(),
      isAcceptingBookings: z.boolean().optional(),
      licenseNumber: z.string().optional(),
      councilName: z.string().optional(),
      experienceYears: z.number().min(0).optional(),
    });

    const data = schema.parse(req.body);

    const updated = await prisma.professionalProfile.update({
      where: { userId: req.user!.id },
      data,
    });

    res.json({
      success: true,
      message: 'Professional profile updated successfully.',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/professionals/credentials - Submit document for verification
router.post('/credentials', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const schema = z.object({
      documentType: z.string().min(2),
      documentName: z.string().min(3),
      fileUrl: z.string().min(3),
    });

    const data = schema.parse(req.body);

    const profile = await prisma.professionalProfile.findUnique({
      where: { userId: req.user!.id },
    });

    if (!profile) {
      throw new AppError('Professional profile not found.', 404);
    }

    const credential = await prisma.professionalCredential.create({
      data: {
        professionalProfileId: profile.id,
        documentType: data.documentType,
        documentName: data.documentName,
        fileUrl: data.fileUrl,
        status: VerificationStatus.PENDING,
      },
    });

    // Update profile to UNDER_REVIEW
    await prisma.professionalProfile.update({
      where: { id: profile.id },
      data: { verificationStatus: VerificationStatus.UNDER_REVIEW },
    });

    res.status(201).json({
      success: true,
      message: 'Credential submitted for administrative verification.',
      data: credential,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/professionals/:id/slots
router.get('/:id/slots', async (req, res, next) => {
  try {
    const { id } = req.params;
    const profile = await prisma.professionalProfile.findFirst({
      where: { OR: [{ id }, { userId: id }] },
    });

    if (!profile) {
      throw new AppError('Professional profile not found.', 404);
    }

    const slots = await prisma.availabilitySlot.findMany({
      where: {
        professionalProfileId: profile.id,
        isBooked: false,
      },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });

    res.json({
      success: true,
      data: slots,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/professionals/slots - Add slot
router.post('/slots', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const schema = z.object({
      dayOfWeek: z.number().min(0).max(6).optional(),
      startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Format must be HH:mm'),
      endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Format must be HH:mm'),
      isRecurring: z.boolean().default(true),
      specificDate: z.string().optional(),
    });

    const data = schema.parse(req.body);

    const profile = await prisma.professionalProfile.findUnique({
      where: { userId: req.user!.id },
    });

    if (!profile) {
      throw new AppError('Professional profile required.', 403);
    }

    const slot = await prisma.availabilitySlot.create({
      data: {
        professionalProfileId: profile.id,
        dayOfWeek: data.dayOfWeek ?? 1,
        startTime: data.startTime,
        endTime: data.endTime,
        isRecurring: data.isRecurring,
        specificDate: data.specificDate ? new Date(data.specificDate) : null,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Availability slot added.',
      data: slot,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
