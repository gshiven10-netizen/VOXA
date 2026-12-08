
import { PrismaClient, Role, ApprovalStatus, VerificationStatus, CategoryType, SessionStatus, SessionType, BookingStatus, PaymentStatus, PaymentProvider, ReportCategory, ReportStatus, Severity, CaseStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting VOXA database seed...');

  // 1. Platform Settings
  await prisma.platformSetting.deleteMany();
  await prisma.platformSetting.createMany({
    data: [
      { key: 'PLATFORM_NAME', value: 'VOXA', description: 'Platform display name' },
      { key: 'COMMISSION_RATE', value: '0.15', description: 'Platform fee percentage for professional sessions' },
      { key: 'PEER_MAX_DURATION_MINS', value: '45', description: 'Default max call duration for peer sessions' },
      { key: 'EMERGENCY_NOTICE_ACTIVE', value: 'true', description: 'Banner for 24/7 crisis helplines' },
    ],
  });

  // 2. Verified Indian Crisis & Wellbeing Resources
  await prisma.supportResource.deleteMany();
  await prisma.supportResource.createMany({
    data: [
      {
        title: 'Tele-MANAS (Govt of India)',
        region: 'India',
        organization: 'Ministry of Health & Family Welfare',
        helplineNumber: '14416 / 1800-891-4416',
        websiteUrl: 'https://telemanas.mohfw.gov.in',
        description: 'Free, 24/7 national tele-mental health programme delivering comprehensive mental healthcare in 20+ languages.',
        isCrisisService: true,
        operatingHours: '24/7 Toll-Free',
        sortOrder: 1,
      },
      {
        title: 'KIRAN Mental Health Helpline',
        region: 'India',
        organization: 'Dept of Empowerment of Persons with Disabilities',
        helplineNumber: '1800-599-0019',
        websiteUrl: 'https://disabilityaffairs.gov.in',
        description: 'Dedicated 24/7 helpline providing early screening, first-aid, psychological support, distress management.',
        isCrisisService: true,
        operatingHours: '24/7 Toll-Free',
        sortOrder: 2,
      },
      {
        title: 'Vandrevala Foundation Helpline',
        region: 'India',
        organization: 'Vandrevala Foundation',
        helplineNumber: '+91 9999 666 555',
        websiteUrl: 'https://vandrevalafoundation.com',
        description: 'Experienced counselors providing confidential emotional and suicide crisis intervention across India.',
        isCrisisService: true,
        operatingHours: '24/7',
        sortOrder: 3,
      },
      {
        title: 'NIMHANS Center for Well-Being',
        region: 'India',
        organization: 'National Institute of Mental Health and Neuro Sciences',
        helplineNumber: '080-46110007',
        websiteUrl: 'https://nimhans.ac.in',
        description: 'National helpline for mental health emergencies, psychosocial support, and clinical guidance.',
        isCrisisService: true,
        operatingHours: '24/7',
        sortOrder: 4,
      },
      {
        title: 'AASRA Suicide Prevention',
        region: 'India',
        organization: 'AASRA Trust',
        helplineNumber: '+91 98204 66726',
        websiteUrl: 'http://www.aasra.info',
        description: 'Voluntary, non-judgmental crisis line dedicated to helping distressed and suicidal individuals.',
        isCrisisService: true,
        operatingHours: '24/7',
        sortOrder: 5,
      },
    ],
  });

  // 3. Clear dependent records & re-seed Support Categories idempotently
  await prisma.directMessage.deleteMany();
  await prisma.userConnection.deleteMany();
  await prisma.blockedUser.deleteMany();
  await prisma.moodCheckIn.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.pushSubscription.deleteMany();
  await prisma.refund.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.safetyCase.deleteMany();
  await prisma.userReport.deleteMany();
  await prisma.sessionFeedback.deleteMany();
  await prisma.sessionParticipant.deleteMany();
  await prisma.matchRequest.deleteMany();
  await prisma.callSession.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.supportCategory.deleteMany();
  const catPeer = await prisma.supportCategory.create({
    data: {
      slug: 'someone-to-listen',
      name: 'Someone Who Listens',
      description: 'An open, empathetic listener to hear what you are holding inside, completely non-judgmental.',
      iconName: 'Ear',
      categoryType: CategoryType.PEER,
      sortOrder: 1,
    },
  });

  const catAcademic = await prisma.supportCategory.create({
    data: {
      slug: 'academic-career-stress',
      name: 'Academic & Career Stress',
      description: 'Exam anxiety, placement pressure, workplace burnout, and navigating uncertainty with understanding peers.',
      iconName: 'GraduationCap',
      categoryType: CategoryType.PEER,
      sortOrder: 2,
    },
  });

  const catRelationships = await prisma.supportCategory.create({
    data: {
      slug: 'relationships-loneliness',
      name: 'Relationships & Loneliness',
      description: 'Heartbreak, friendship transitions, family dynamics, or feeling disconnected in a noisy world.',
      iconName: 'HeartHandshake',
      categoryType: CategoryType.PEER,
      sortOrder: 3,
    },
  });

  const catCommunity = await prisma.supportCategory.create({
    data: {
      slug: 'shared-experiences',
      name: 'Shared Experiences & Companionship',
      description: 'Casual, consent-based peer exchanges centered around daily life, creative pursuits, and shared realities.',
      iconName: 'Users',
      categoryType: CategoryType.COMMUNITY,
      sortOrder: 4,
    },
  });

  const catClinical = await prisma.supportCategory.create({
    data: {
      slug: 'professional-therapy',
      name: 'Professional Therapy & Counseling',
      description: 'Structured clinical sessions with RCI-verified clinical psychologists and certified counsellors.',
      iconName: 'ShieldCheck',
      categoryType: CategoryType.CLINICAL,
      sortOrder: 5,
    },
  });

  // 4. Users & Profiles
  const defaultPassword = await bcrypt.hash('Password@123', 10);

  // Admin User
  const admin = await prisma.user.upsert({
    where: { email: 'admin@voxa.life' },
    update: {},
    create: {
      email: 'admin@voxa.life',
      passwordHash: defaultPassword,
      role: Role.ADMIN,
      isEmailVerified: true,
      profile: {
        create: {
          displayName: 'VOXA Safety & Ops Team',
          city: 'Bengaluru',
          country: 'India',
          preferredLanguage: 'English',
        },
      },
    },
  });

  // Demo Member 1
  const member1 = await prisma.user.upsert({
    where: { email: 'member@voxa.life' },
    update: {},
    create: {
      email: 'member@voxa.life',
      passwordHash: defaultPassword,
      role: Role.MEMBER,
      isEmailVerified: true,
      profile: {
        create: {
          displayName: 'Aarav Mehta',
          anonymousName: 'QuietTraveller',
          bio: 'Final year engineering student navigating career transitions and late-night thoughts.',
          city: 'Pune',
          country: 'India',
          preferredLanguage: 'English',
          preferredTopics: ['Career Stress', 'Relationships', 'Late-night Thoughts'],
          allowAnonymousMatching: true,
        },
      },
    },
  });

  // Demo Member 2
  const member2 = await prisma.user.upsert({
    where: { email: 'riya@voxa.life' },
    update: {},
    create: {
      email: 'riya@voxa.life',
      passwordHash: defaultPassword,
      role: Role.MEMBER,
      isEmailVerified: true,
      profile: {
        create: {
          displayName: 'Riya Sen',
          anonymousName: 'BlueSky22',
          bio: 'Looking for a kind listener while shifting cities for work.',
          city: 'Mumbai',
          country: 'India',
          preferredLanguage: 'Hindi',
          preferredTopics: ['Loneliness', 'City Relocation'],
          allowAnonymousMatching: true,
        },
      },
    },
  });

  // Peer Listener 1 (Online & Approved)
  const listenerUser1 = await prisma.user.upsert({
    where: { email: 'listener.tanvi@voxa.life' },
    update: {},
    create: {
      email: 'listener.tanvi@voxa.life',
      passwordHash: defaultPassword,
      role: Role.LISTENER,
      isEmailVerified: true,
      profile: {
        create: {
          displayName: 'Tanvi Deshmukh',
          anonymousName: 'Tanvi D.',
          bio: 'Psychology graduate & certified peer listener. Here with a warm heart and zero judgment.',
          city: 'Mumbai',
          country: 'India',
          preferredLanguage: 'English',
        },
      },
      listenerProfile: {
        create: {
          isApproved: true,
          approvalStatus: ApprovalStatus.APPROVED,
          bio: 'I specialize in helping university students unpack stress, relationship hurdles, and impostor syndrome. Completed 120+ peer hours.',
          topics: ['Academic Stress', 'Relationships', 'Impostor Syndrome', 'Loneliness'],
          languages: ['English', 'Hindi', 'Marathi'],
          isOnline: true,
          isAcceptingCalls: true,
          maxCallDurationMins: 30,
          totalSessions: 142,
          ratingSum: 694.0,
          ratingCount: 142, // ~4.89
          guidelinesAcceptedAt: new Date(),
        },
      },
    },
  });

  // Peer Listener 2 (Online & Approved)
  const listenerUser2 = await prisma.user.upsert({
    where: { email: 'listener.kabir@voxa.life' },
    update: {},
    create: {
      email: 'listener.kabir@voxa.life',
      passwordHash: defaultPassword,
      role: Role.LISTENER,
      isEmailVerified: true,
      profile: {
        create: {
          displayName: 'Kabir Sengupta',
          anonymousName: 'Kabir S.',
          bio: 'Trained active listener passionate about helping folks navigate quiet moments and burnout.',
          city: 'Kolkata',
          country: 'India',
          preferredLanguage: 'English',
        },
      },
      listenerProfile: {
        create: {
          isApproved: true,
          approvalStatus: ApprovalStatus.APPROVED,
          bio: 'Warm, patient listener. I believe being truly heard without receiving unsolicited advice is deeply healing.',
          topics: ['Work Burnout', 'Loneliness', 'Family Pressure', 'Life Transitions'],
          languages: ['English', 'Hindi', 'Bengali'],
          isOnline: true,
          isAcceptingCalls: true,
          maxCallDurationMins: 30,
          totalSessions: 89,
          ratingSum: 436.0,
          ratingCount: 89, // ~4.90
          guidelinesAcceptedAt: new Date(),
        },
      },
    },
  });

  // Peer Listener 3 (Offline / Pending Review)
  const listenerUser3 = await prisma.user.upsert({
    where: { email: 'listener.priya@voxa.life' },
    update: {},
    create: {
      email: 'listener.priya@voxa.life',
      passwordHash: defaultPassword,
      role: Role.LISTENER,
      isEmailVerified: true,
      profile: {
        create: {
          displayName: 'Priya Nambiar',
          bio: 'Master of Social Work candidate at TISS. Peer support enthusiast.',
          city: 'Kochi',
          country: 'India',
          preferredLanguage: 'English',
        },
      },
      listenerProfile: {
        create: {
          isApproved: false,
          approvalStatus: ApprovalStatus.PENDING,
          bio: 'Applying to join the VOXA peer community. Background in campus mental health circles.',
          topics: ['Student Life', 'Peer Pressure', 'Homesickness'],
          languages: ['English', 'Malayalam', 'Hindi'],
          isOnline: false,
          isAcceptingCalls: false,
          maxCallDurationMins: 30,
        },
      },
    },
  });

  // Professional 1 (Verified Clinical Psychologist)
  const proUser1 = await prisma.user.upsert({
    where: { email: 'therapist.ananya@voxa.life' },
    update: {},
    create: {
      email: 'therapist.ananya@voxa.life',
      passwordHash: defaultPassword,
      role: Role.THERAPIST,
      isEmailVerified: true,
      profile: {
        create: {
          displayName: 'Dr. Ananya Sharma',
          bio: 'M.Phil Clinical Psychology (NIMHANS), RCI Registered. 8+ years experience in CBT and trauma-informed care.',
          city: 'New Delhi',
          country: 'India',
          preferredLanguage: 'English',
        },
      },
      professionalProfile: {
        create: {
          isVerified: true,
          verificationStatus: VerificationStatus.VERIFIED,
          title: 'Consultant Clinical Psychologist',
          professionalBio: 'Specializing in Anxiety Disorders, Cognitive Behavioral Therapy (CBT), Relationship Counseling, and Depression. Compassionate, evidence-based care tailored to young adults and working professionals.',
          specializations: ['CBT', 'Anxiety & Panic', 'Depression', 'Trauma-Informed Care', 'Adult ADHD'],
          languages: ['English', 'Hindi'],
          licenseNumber: 'RCI-CRR-A78291',
          councilName: 'Rehabilitation Council of India (RCI)',
          experienceYears: 8,
          consultationFee: 1500.0,
          currency: 'INR',
          sessionDurationMins: 45,
          ratingSum: 485.0,
          ratingCount: 100, // ~4.85
          totalConsultations: 164,
          isAcceptingBookings: true,
          credentials: {
            create: [
              {
                documentType: 'LICENSE',
                documentName: 'RCI Clinical License Certificate',
                fileUrl: 'https://voxa.life/docs/credentials/ananya_rci.pdf',
                status: VerificationStatus.VERIFIED,
                verifiedAt: new Date(),
              },
              {
                documentType: 'DEGREE',
                documentName: 'M.Phil in Clinical Psychology - NIMHANS',
                fileUrl: 'https://voxa.life/docs/credentials/ananya_nimhans.pdf',
                status: VerificationStatus.VERIFIED,
                verifiedAt: new Date(),
              },
            ],
          },
        },
      },
    },
  });

  // Professional 2 (Verified Counseling Psychologist)
  const proUser2 = await prisma.user.upsert({
    where: { email: 'therapist.rohan@voxa.life' },
    update: {},
    create: {
      email: 'therapist.rohan@voxa.life',
      passwordHash: defaultPassword,
      role: Role.THERAPIST,
      isEmailVerified: true,
      profile: {
        create: {
          displayName: 'Rohan K. Varma',
          bio: 'M.Sc Counseling Psychology. Certified in Acceptance & Commitment Therapy (ACT) and Mindfulness.',
          city: 'Bengaluru',
          country: 'India',
          preferredLanguage: 'English',
        },
      },
      professionalProfile: {
        create: {
          isVerified: true,
          verificationStatus: VerificationStatus.VERIFIED,
          title: 'Licensed Counselling Psychologist',
          professionalBio: 'Focuses on identity exploration, burnout recovery, corporate wellness, and relational self-worth. Non-pathologizing, humanistic perspective.',
          specializations: ['Burnout & Career Fatigue', 'Mindfulness & ACT', 'Relationship Dynamics', 'Self-Esteem'],
          languages: ['English', 'Hindi', 'Kannada'],
          licenseNumber: 'APA-INT-62910',
          councilName: 'Counseling Association of India',
          experienceYears: 5,
          consultationFee: 1200.0,
          currency: 'INR',
          sessionDurationMins: 45,
          ratingSum: 388.0,
          ratingCount: 80, // ~4.85
          totalConsultations: 112,
          isAcceptingBookings: true,
          credentials: {
            create: [
              {
                documentType: 'LICENSE',
                documentName: 'State Psychology Board Credential',
                fileUrl: 'https://voxa.life/docs/credentials/rohan_counseling.pdf',
                status: VerificationStatus.VERIFIED,
                verifiedAt: new Date(),
              },
            ],
          },
        },
      },
    },
  });

  // Professional 3 (Pending Verification)
  const proUser3 = await prisma.user.upsert({
    where: { email: 'therapist.devika@voxa.life' },
    update: {},
    create: {
      email: 'therapist.devika@voxa.life',
      passwordHash: defaultPassword,
      role: Role.THERAPIST,
      isEmailVerified: true,
      profile: {
        create: {
          displayName: 'Devika Menon',
          bio: 'M.A. Applied Psychology. Specializing in family therapy.',
          city: 'Hyderabad',
          country: 'India',
          preferredLanguage: 'English',
        },
      },
      professionalProfile: {
        create: {
          isVerified: false,
          verificationStatus: VerificationStatus.UNDER_REVIEW,
          title: 'Family & Adolescent Counselor',
          professionalBio: 'Helping young adults navigate family friction and transitions.',
          specializations: ['Family Counseling', 'Adolescent Stress'],
          languages: ['English', 'Hindi', 'Telugu'],
          licenseNumber: 'RCI-PENDING-991',
          councilName: 'Rehabilitation Council of India',
          experienceYears: 3,
          consultationFee: 1100.0,
          currency: 'INR',
          sessionDurationMins: 45,
          isAcceptingBookings: false,
          credentials: {
            create: [
              {
                documentType: 'LICENSE',
                documentName: 'Provisional Clinical License Application',
                fileUrl: 'https://voxa.life/docs/credentials/devika_prov.pdf',
                status: VerificationStatus.UNDER_REVIEW,
              },
            ],
          },
        },
      },
    },
  });

  // Get listener and pro profiles
  const proProfile1 = await prisma.professionalProfile.findUnique({ where: { userId: proUser1.id } });
  const proProfile2 = await prisma.professionalProfile.findUnique({ where: { userId: proUser2.id } });
  const listenerProfile1 = await prisma.listenerProfile.findUnique({ where: { userId: listenerUser1.id } });

  // Add Availability Slots for Professionals
  if (proProfile1) {
    await prisma.availabilitySlot.createMany({
      data: [
        { professionalProfileId: proProfile1.id, dayOfWeek: 1, startTime: '10:00', endTime: '11:00', isRecurring: true },
        { professionalProfileId: proProfile1.id, dayOfWeek: 1, startTime: '14:00', endTime: '15:00', isRecurring: true },
        { professionalProfileId: proProfile1.id, dayOfWeek: 2, startTime: '15:00', endTime: '16:00', isRecurring: true },
        { professionalProfileId: proProfile1.id, dayOfWeek: 3, startTime: '11:00', endTime: '12:00', isRecurring: true },
        { professionalProfileId: proProfile1.id, dayOfWeek: 4, startTime: '16:00', endTime: '17:00', isRecurring: true },
        { professionalProfileId: proProfile1.id, dayOfWeek: 5, startTime: '14:00', endTime: '15:00', isRecurring: true },
      ],
    });
  }

  if (proProfile2) {
    await prisma.availabilitySlot.createMany({
      data: [
        { professionalProfileId: proProfile2.id, dayOfWeek: 1, startTime: '16:00', endTime: '17:00', isRecurring: true },
        { professionalProfileId: proProfile2.id, dayOfWeek: 2, startTime: '11:00', endTime: '12:00', isRecurring: true },
        { professionalProfileId: proProfile2.id, dayOfWeek: 3, startTime: '17:00', endTime: '18:00', isRecurring: true },
        { professionalProfileId: proProfile2.id, dayOfWeek: 5, startTime: '11:00', endTime: '12:00', isRecurring: true },
      ],
    });
  }

  // 5. Sample Bookings & Sessions
  if (proProfile1) {
    const booking1 = await prisma.booking.create({
      data: {
        bookingNumber: 'BK-VOX-8821',
        memberId: member1.id,
        professionalProfileId: proProfile1.id,
        categoryId: catClinical.id,
        scheduledAt: new Date(Date.now() + 86400000 * 2), // 2 days from now
        durationMins: 45,
        price: 1500.0,
        currency: 'INR',
        status: BookingStatus.CONFIRMED,
        notes: 'Discussing recurring exam panic attacks and sleep disruptions.',
      },
    });

    // Payment for booking1
    await prisma.payment.create({
      data: {
        paymentNumber: 'PAY-VOX-9901',
        userId: member1.id,
        bookingId: booking1.id,
        amount: 1500.0,
        currency: 'INR',
        status: PaymentStatus.CAPTURED,
        provider: PaymentProvider.RAZORPAY,
        providerOrderId: 'order_vox_991823',
        providerPaymentId: 'pay_vox_771829',
        receiptUrl: 'https://voxa.life/receipts/PAY-VOX-9901.pdf',
      },
    });
  }

  // Completed Peer Session for Member 1 & Listener 1
  const completedCall = await prisma.callSession.create({
    data: {
      sessionNumber: 'SES-PEER-1042',
      sessionType: SessionType.PEER_SUPPORT,
      status: SessionStatus.COMPLETED,
      memberId: member1.id,
      hostId: listenerUser1.id,
      categoryId: catPeer.id,
      startedAt: new Date(Date.now() - 3600000 * 5),
      endedAt: new Date(Date.now() - 3600000 * 5 + 1800000), // 30 mins
      durationSeconds: 1800,
      notes: 'Calm and supportive conversation regarding first-job placement anxiety.',
    },
  });

  // Participant records
  await prisma.sessionParticipant.createMany({
    data: [
      { callSessionId: completedCall.id, userId: member1.id, role: Role.MEMBER },
      { callSessionId: completedCall.id, userId: listenerUser1.id, role: Role.LISTENER },
    ],
  });

  // Feedback for the session
  await prisma.sessionFeedback.create({
    data: {
      callSessionId: completedCall.id,
      authorId: member1.id,
      targetUserId: listenerUser1.id,
      rating: 5,
      tags: ['Empathetic', 'Felt Heard', 'Calming Presence'],
      reviewText: 'Tanvi was an incredible listener. I was drowning in placement interview anxiety and she gave me the calm space I desperately needed.',
      isPrivateFeedback: false,
    },
  });

  // 6. Safety Case & Moderation Sample
  const report1 = await prisma.userReport.create({
    data: {
      reporterId: member2.id,
      reportedUserId: listenerUser3.id,
      category: ReportCategory.INAPPROPRIATE_BEHAVIOR,
      description: 'Account profile bio originally contained unsolicited medical claims before submission.',
      status: ReportStatus.OPEN,
    },
  });

  await prisma.safetyCase.create({
    data: {
      caseNumber: 'CASE-2026-001',
      userReportId: report1.id,
      affectedUserId: member2.id,
      reportedUserId: listenerUser3.id,
      severity: Severity.MEDIUM,
      status: CaseStatus.IN_REVIEW,
      internalNotes: 'Profile held in PENDING approval status pending guidelines re-affirmation.',
    },
  });

  // 7. System Audit Log
  await prisma.auditLog.create({
    data: {
      adminId: admin.id,
      action: 'SYSTEM_BOOTSTRAP_SEED',
      targetType: 'PLATFORM_CONFIGURATION',
      details: JSON.stringify({ message: 'Seeded initial categories, verified helplines, test accounts' }),
    },
  });

  // 8. Notifications
  await prisma.notification.createMany({
    data: [
      {
        userId: member1.id,
        title: 'Session Scheduled',
        message: 'Your consultation with Dr. Ananya Sharma is confirmed for 2 days from now at 10:00 AM IST.',
        type: 'BOOKING_CONFIRMED',
      },
      {
        userId: listenerUser1.id,
        title: 'New 5-Star Feedback',
        message: 'A member left you a 5-star rating for your recent empathetic peer conversation.',
        type: 'SYSTEM',
      },
      {
        userId: admin.id,
        title: 'New Therapist Verification Pending',
        message: 'Devika Menon submitted credentials for review.',
        type: 'VERIFICATION_UPDATE',
      },
    ],
  });

  console.log('✅ VOXA database seed completed successfully!');
  console.log(`
  Credentials for testing:
  - Admin:        admin@voxa.life           / Password@123
  - Member 1:     member@voxa.life          / Password@123
  - Member 2:     riya@voxa.life            / Password@123
  - Peer Listener:listener.tanvi@voxa.life  / Password@123
  - Professional: therapist.ananya@voxa.life / Password@123
  `);
}

main()
  .catch((e) => {
    console.error('Error during seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
