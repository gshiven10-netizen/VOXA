import webpush from 'web-push';
import { prisma } from '../db.js';

let configured = false;

function ensureConfigured(): boolean {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) return false;
  if (!configured) {
    const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@voxa.life';
    webpush.setVapidDetails(subject, pub, priv);
    configured = true;
  }
  return true;
}

export function getVapidPublicKey(): string | null {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  return pub && priv ? pub : null;
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string; tag?: string; requireInteraction?: boolean },
): Promise<{ vapidEnabled: boolean; subscriptionCount: number; sent: number; failed: number }> {
  if (!ensureConfigured()) {
    return { vapidEnabled: false, subscriptionCount: 0, sent: 0, failed: 0 };
  }
  try {
    const subs = await prisma.pushSubscription.findMany({ where: { userId } });
    if (subs.length === 0) {
      return { vapidEnabled: true, subscriptionCount: 0, sent: 0, failed: 0 };
    }

    const encoded = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || '/dashboard',
      tag: payload.tag,
      requireInteraction: payload.requireInteraction ?? false,
    });

    let sent = 0;
    let failed = 0;
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            encoded,
          );
          sent += 1;
        } catch (err: unknown) {
          failed += 1;
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
          } else if (process.env.NODE_ENV !== 'test') {
            console.warn('[push] delivery error:', status, err instanceof Error ? err.message : err);
          }
        }
      }),
    );
    return { vapidEnabled: true, subscriptionCount: subs.length, sent, failed };
  } catch {
    return { vapidEnabled: true, subscriptionCount: 0, sent: 0, failed: 0 };
  }
}
