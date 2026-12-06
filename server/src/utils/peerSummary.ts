import { SessionStatus } from '@prisma/client';
import { prisma } from '../db.js';

export interface AnonymousPeerSummary {
  alias: string;
  completedCalls: number;
  experienceLabel: string;
  averageRating: number | null;
  ratingCount: number;
  topTags: string[];
  badges: string[];
  likes: string[];
  sharedLikes: string[];
  icebreaker: string;
  language: string;
}

const ADJECTIVES = ['Calm', 'Quiet', 'Warm', 'Gentle', 'Kind', 'Bright', 'Soft', 'Steady', 'Hopeful', 'Open'];
const NOUNS = ['River', 'Breeze', 'Star', 'Meadow', 'Lantern', 'Horizon', 'Cloud', 'Cedar', 'Echo', 'Harbor'];

const GENERAL_ICEBREAKERS = [
  'What is one small thing that made today a little lighter for you?',
  'If you could switch off from responsibilities for a weekend, where would you go?',
  'What is something on your mind right now that feels good to say out loud?',
  'What kind of music, book, or show has been keeping you company lately?',
  'Are you looking for someone to just listen today, or talk through ideas together?',
];

export function generateAnonymousAlias(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(10 + Math.random() * 90);
  return `${adj}${noun}${num}`;
}

export async function ensureAnonymousAlias(userId: string): Promise<string> {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { id: true, anonymousName: true },
  });
  if (profile?.anonymousName) return profile.anonymousName;

  const alias = generateAnonymousAlias();
  if (profile) {
    await prisma.userProfile.update({
      where: { userId },
      data: { anonymousName: alias },
    });
  }
  return alias;
}

function buildIcebreaker(sharedLikes: string[], peerLikes: string[]): string {
  if (sharedLikes.length > 0) {
    const topic = sharedLikes[0];
    return `You both like ${topic} — ask what drew them to it or what they've enjoyed lately.`;
  }
  if (peerLikes.length > 0) {
    const topic = peerLikes[0];
    return `They enjoy ${topic} — ask them to tell you a bit about it.`;
  }
  return GENERAL_ICEBREAKERS[Math.floor(Math.random() * GENERAL_ICEBREAKERS.length)];
}

export async function getAnonymousPeerSummary(
  targetUserId: string,
  viewerUserId?: string
): Promise<AnonymousPeerSummary> {
  const [profile, viewerProfile, completedCalls, feedbacks] = await Promise.all([
    prisma.userProfile.findUnique({
      where: { userId: targetUserId },
      select: {
        anonymousName: true,
        preferredTopics: true,
        preferredLanguage: true,
      },
    }),
    viewerUserId
      ? prisma.userProfile.findUnique({
          where: { userId: viewerUserId },
          select: { preferredTopics: true },
        })
      : Promise.resolve(null),
    prisma.callSession.count({
      where: {
        OR: [{ memberId: targetUserId }, { hostId: targetUserId }],
        status: SessionStatus.COMPLETED,
      },
    }),
    prisma.sessionFeedback.findMany({
      where: {
        targetUserId,
        isPrivateFeedback: false,
      },
      select: { rating: true, tags: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ]);

  const alias = profile?.anonymousName || (await ensureAnonymousAlias(targetUserId));

  const ratingCount = feedbacks.length;
  const averageRating =
    ratingCount > 0
      ? Number((feedbacks.reduce((sum, f) => sum + f.rating, 0) / ratingCount).toFixed(1))
      : null;

  const tagCounts = new Map<string, number>();
  for (const f of feedbacks) {
    for (const tag of f.tags) {
      const clean = tag.trim();
      if (!clean) continue;
      tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1);
    }
  }
  const topTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([tag]) => tag);

  const badges: string[] = [];
  if ((tagCounts.get('Good listener') ?? 0) >= 3 || (tagCounts.get('Felt heard') ?? 0) >= 3) {
    badges.push('Top Listener');
  }
  if ((tagCounts.get('Warm') ?? 0) + (tagCounts.get('Kind') ?? 0) + (tagCounts.get('Calm presence') ?? 0) >= 3) {
    badges.push('Warm Presence');
  }
  if (completedCalls >= 5) {
    badges.push('Community Regular');
  } else if (completedCalls === 0) {
    badges.push('First-Timer');
  }

  const likes = (profile?.preferredTopics ?? []).slice(0, 6);
  const viewerLikesLower = new Set((viewerProfile?.preferredTopics ?? []).map((t) => t.trim().toLowerCase()));
  const sharedLikes = likes.filter((t) => viewerLikesLower.has(t.trim().toLowerCase()));

  const experienceLabel =
    completedCalls === 0
      ? 'New here (0 chats yet)'
      : completedCalls === 1
        ? 'Talked with 1 person'
        : completedCalls < 5
          ? `Talked with ${completedCalls} people`
          : `${completedCalls} conversations`;

  return {
    alias,
    completedCalls,
    experienceLabel,
    averageRating,
    ratingCount,
    topTags,
    badges,
    likes,
    sharedLikes,
    icebreaker: buildIcebreaker(sharedLikes, likes),
    language: profile?.preferredLanguage ?? 'English',
  };
}
