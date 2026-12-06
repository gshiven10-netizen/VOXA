import { prisma } from '../db.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateVoxaIdCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return `VOX-${code}`;
}

export function normalizeVoxaId(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('VOX-')) return cleaned;
  if (/^[A-Z0-9]{6}$/.test(cleaned)) return `VOX-${cleaned}`;
  return cleaned;
}

export async function createUniqueVoxaId(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generateVoxaIdCode();
    const exists = await prisma.user.findUnique({
      where: { voxaId: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
  }
  return `VOX-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export async function ensureUserVoxaId(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { voxaId: true },
  });
  if (user?.voxaId) return user.voxaId;

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = await createUniqueVoxaId();
    try {
      const updated = await prisma.user.update({
        where: { id: userId },
        data: { voxaId: candidate },
        select: { voxaId: true },
      });
      if (updated.voxaId) return updated.voxaId;
    } catch {
      // Retry on rare unique collision
    }
  }
  throw new Error('Could not assign unique VOXA ID');
}

export async function backfillMissingVoxaIds(): Promise<void> {
  const missing = await prisma.user.findMany({
    where: { voxaId: null },
    select: { id: true },
  });
  for (const u of missing) {
    await ensureUserVoxaId(u.id);
  }
}
