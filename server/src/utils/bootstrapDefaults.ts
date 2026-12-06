import { CategoryType } from '@prisma/client';
import { prisma } from '../db.js';

const DEFAULT_CATEGORIES = [
  {
    slug: 'someone-to-listen',
    name: 'Someone Who Listens',
    description: 'An open, empathetic listener to hear what you are holding inside, completely non-judgmental.',
    iconName: 'Ear',
    categoryType: CategoryType.PEER,
    sortOrder: 1,
  },
  {
    slug: 'academic-career-stress',
    name: 'Academic & Career Stress',
    description: 'Exam anxiety, placement pressure, workplace burnout, and navigating uncertainty with understanding peers.',
    iconName: 'GraduationCap',
    categoryType: CategoryType.PEER,
    sortOrder: 2,
  },
  {
    slug: 'relationships-loneliness',
    name: 'Relationships & Loneliness',
    description: 'Heartbreak, friendship transitions, family dynamics, or feeling disconnected in a noisy world.',
    iconName: 'HeartHandshake',
    categoryType: CategoryType.PEER,
    sortOrder: 3,
  },
  {
    slug: 'shared-experiences',
    name: 'Shared Experiences & Companionship',
    description: 'Casual, consent-based peer exchanges centered around daily life, creative pursuits, and shared realities.',
    iconName: 'Users',
    categoryType: CategoryType.COMMUNITY,
    sortOrder: 4,
  },
  {
    slug: 'professional-therapy',
    name: 'Professional Therapy & Counseling',
    description: 'Structured clinical sessions with RCI-verified clinical psychologists and certified counsellors.',
    iconName: 'ShieldCheck',
    categoryType: CategoryType.CLINICAL,
    sortOrder: 5,
  },
];

const DEFAULT_RESOURCES = [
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
];

export async function ensureDefaultCategories() {
  const existing = await prisma.supportCategory.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
  if (existing.length > 0) return existing;

  for (const cat of DEFAULT_CATEGORIES) {
    await prisma.supportCategory.upsert({
      where: { slug: cat.slug },
      update: { isActive: true },
      create: cat,
    });
  }
  return prisma.supportCategory.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
}

export async function ensureDefaultSupportResources() {
  const count = await prisma.supportResource.count();
  if (count > 0) return;
  await prisma.supportResource.createMany({ data: DEFAULT_RESOURCES });
}

export async function ensureBootstrapDefaults() {
  await ensureDefaultCategories();
  await ensureDefaultSupportResources();
}
