import { Router, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { prisma } from '../db.js';
import { generateToken, requireAuth } from '../middlewares/auth.js';
import { AppError } from '../middlewares/errorHandler.js';
import { AuthenticatedRequest } from '../types/index.js';
import { createUniqueVoxaId, ensureUserVoxaId } from '../utils/voxaId.js';
import { sendEmail } from '../utils/mailer.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  displayName: z.string().min(2, 'Name must be at least 2 characters'),
  // Self-registration may only create MEMBER / LISTENER / THERAPIST accounts.
  // ADMIN can never be self-assigned; admins are provisioned internally.
  role: z
    .nativeEnum(Role)
    .refine((r) => r !== Role.ADMIN, {
      message: 'Administrator accounts cannot be created via self-registration.',
    })
    .default(Role.MEMBER),
  preferredLanguage: z.string().default('English'),
  city: z.string().optional(),
  country: z.string().default('India'),
  bio: z.string().optional(),
  // For listeners:
  listenerTopics: z.array(z.string()).optional(),
  // For professionals:
  professionalTitle: z.string().optional(),
  licenseNumber: z.string().optional(),
  consultationFee: z.number().optional(),
  specializations: z.array(z.string()).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, 'Password is required'),
});

// POST /api/v1/auth/register
router.post('/register', async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase().trim() },
    });

    if (existing) {
      throw new AppError('An account with this email address already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const voxaId = await createUniqueVoxaId();

    const user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          voxaId,
          email: data.email.toLowerCase().trim(),
          passwordHash,
          role: data.role,
          isEmailVerified: true, // Auto-verified for local/demo flow
          profile: {
            create: {
              displayName: data.displayName,
              city: data.city || 'Bengaluru',
              country: data.country,
              preferredLanguage: data.preferredLanguage,
              bio: data.bio || '',
              // Anonymous names are a member-side matching feature; listeners
              // and professionals present under their chosen display name.
              ...(data.role === Role.MEMBER
                ? { anonymousName: `User_${Math.floor(1000 + Math.random() * 9000)}` }
                : {}),
            },
          },
        },
        include: {
          profile: true,
        },
      });

      if (data.role === Role.LISTENER) {
        // In development / demo builds listener applications are approved
        // automatically so new listeners appear in member discovery right
        // away. In production set LISTENER_AUTO_APPROVE=false (or leave
        // NODE_ENV=production) so every application goes through admin review.
        const autoApprove =
          process.env.LISTENER_AUTO_APPROVE === 'true' ||
          (process.env.NODE_ENV === 'development' && process.env.LISTENER_AUTO_APPROVE !== 'false');

        await tx.listenerProfile.create({
          data: {
            userId: newUser.id,
            bio: data.bio || 'New peer listener eager to provide empathetic support.',
            topics: data.listenerTopics || ['College Stress', 'General Empathy'],
            languages: [data.preferredLanguage, 'Hindi'],
            isOnline: true,
            isAcceptingCalls: true,
            isApproved: autoApprove,
            approvalStatus: autoApprove ? 'APPROVED' : 'PENDING',
            guidelinesAcceptedAt: autoApprove ? new Date() : null,
          },
        });
      }

      if (data.role === Role.THERAPIST) {
        await tx.professionalProfile.create({
          data: {
            userId: newUser.id,
            title: data.professionalTitle || 'Licensed Psychologist',
            professionalBio: data.bio || 'Professional counselling and therapeutic support.',
            specializations: data.specializations || ['CBT', 'Stress & Anxiety'],
            languages: [data.preferredLanguage, 'Hindi'],
            licenseNumber: data.licenseNumber || 'RCI-PENDING',
            consultationFee: data.consultationFee || 1200,
            isAcceptingBookings: true,
          },
        });
      }

      // Record Terms & Consent
      await tx.consentRecord.create({
        data: {
          userId: newUser.id,
          consentType: 'TERMS_AND_PRIVACY_V1',
          version: '1.0',
          ipAddress: req.ip || '127.0.0.1',
          userAgent: req.headers['user-agent'] || 'browser',
        },
      });

      return newUser;
    });

    const token = generateToken(user);

    res.status(201).json({
      success: true,
      message: 'Account registered successfully.',
      data: {
        token,
        user: {
          id: user.id,
          voxaId: user.voxaId,
          email: user.email,
          role: user.role,
          profile: user.profile,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        profile: true,
        listenerProfile: true,
        professionalProfile: true,
      },
    });

    if (!user) {
      throw new AppError('Invalid email or password.', 401);
    }

    if (!user.isActive) {
      throw new AppError('This account has been deactivated or suspended.', 403);
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      throw new AppError('Invalid email or password.', 401);
    }

    const voxaId = user.voxaId ?? (await ensureUserVoxaId(user.id));
    const token = generateToken(user);

    res.json({
      success: true,
      message: 'Logged in successfully.',
      data: {
        token,
        user: {
          id: user.id,
          voxaId,
          email: user.email,
          role: user.role,
          profile: user.profile,
          listenerProfile: user.listenerProfile,
          professionalProfile: user.professionalProfile,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/auth/me
router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      include: {
        profile: true,
        listenerProfile: true,
        professionalProfile: {
          include: {
            credentials: true,
          },
        },
        _count: {
          select: {
            notifications: { where: { isRead: false } },
          },
        },
      },
    });

    if (!user) {
      throw new AppError('User not found.', 404);
    }

    const voxaId = user.voxaId ?? (await ensureUserVoxaId(user.id));
    const refreshedToken = generateToken(user);

    res.json({
      success: true,
      data: {
        token: refreshedToken,
        user: {
          id: user.id,
          voxaId,
          email: user.email,
          role: user.role,
          profile: user.profile,
          listenerProfile: user.listenerProfile,
          professionalProfile: user.professionalProfile,
          unreadNotifications: user._count.notifications,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/forgot-password
router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const normalized = email.toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email: normalized } });

    let demoResetToken: string | undefined;
    let deliveryMode: 'resend' | 'demo' = 'demo';

    if (user && user.isActive) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 30 * 60_000);

      await prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      });

      const baseUrl =
        process.env.RENDER_EXTERNAL_URL ||
        process.env.CLIENT_URL?.split(',')[0]?.trim() ||
        'http://localhost:5173';
      const resetLink = `${baseUrl}/reset-password?token=${rawToken}`;

      const mailRes = await sendEmail({
        to: user.email,
        subject: 'Reset your VOXA password',
        text: `Reset your VOXA password using this link (expires in 30 minutes): ${resetLink}`,
        html: `<p>You requested a password reset for your VOXA account.</p><p><a href="${resetLink}">Click here to set a new password</a> (expires in 30 minutes).</p><p>If you didn't request this, you can safely ignore this email.</p>`,
      });
      deliveryMode = mailRes.mode;
      if (!mailRes.delivered && process.env.NODE_ENV !== 'production') {
        demoResetToken = rawToken;
      }
    }

    res.json({
      success: true,
      message: 'If an account exists with this email, a password reset link has been dispatched.',
      data: {
        emailMode: deliveryMode,
        ...(demoResetToken ? { demoResetToken } : {}),
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/reset-password
router.post('/reset-password', async (req, res, next) => {
  try {
    const { token, password } = z
      .object({
        token: z.string().min(16),
        password: z.string().min(8, 'Password must be at least 8 characters').max(72),
      })
      .parse(req.body);

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw new AppError('This password reset link is invalid or has expired.', 400);
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.$transaction([
      prisma.user.update({ where: { id: row.userId }, data: { passwordHash } }),
      prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    ]);

    res.json({ success: true, message: 'Password updated. You can now sign in with your new password.' });
  } catch (err) {
    next(err);
  }
});

export default router;
