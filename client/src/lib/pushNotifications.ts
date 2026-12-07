import { api } from '@/lib/api';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

/**
 * Show an OS / browser popup notification when permitted (typically when tab is backgrounded).
 */
export function showDesktopPopup(title: string, body: string, url = '/dashboard', tag?: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      void navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(title, {
            body,
            icon: '/icon-192.png',
            badge: '/icon-192.png',
            tag,
            renotify: !!tag,
            data: { url },
          } as NotificationOptions),
        )
        .catch(() => undefined);
      return;
    }
    const n = new Notification(title, { body, icon: '/icon-192.png', tag });
    n.onclick = () => {
      window.focus();
      if (window.location.pathname !== url) window.location.assign(url);
      n.close();
    };
  } catch {
    /* ignore blocked notifications */
  }
}

export async function getPushSubscriptionState(): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return false;
    const sub = await reg.pushManager.getSubscription();
    return !!sub;
  } catch {
    return false;
  }
}

export async function subscribeToWebPush(): Promise<{ permission: NotificationPermission; pushSubscribed: boolean; reason?: string }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'denied', pushSubscribed: false, reason: 'Notifications unsupported in this browser.' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, pushSubscribed: false, reason: 'Notification permission was not granted.' };
  }

  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { permission, pushSubscribed: false, reason: 'In-tab alerts enabled; background push unsupported here.' };
  }

  try {
    const vapid = await api<{ enabled: boolean; publicKey: string | null }>('/api/v1/notifications/push/vapid-key');
    if (!vapid.enabled || !vapid.publicKey) {
      return { permission, pushSubscribed: false, reason: 'Desktop alerts enabled; server VAPID keys not set.' };
    }

    const initialReg =
      (await navigator.serviceWorker.getRegistration('/')) ||
      (await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }));
    await initialReg.update().catch(() => undefined);
    const activeReg = await navigator.serviceWorker.ready;

    const existing = await activeReg.pushManager.getSubscription();
    const sub =
      existing ||
      (await activeReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.publicKey).buffer as ArrayBuffer,
      }));

    const json = sub.toJSON();
    await api('/api/v1/notifications/push/subscribe', {
      method: 'POST',
      body: { endpoint: json.endpoint, keys: json.keys },
    });

    return { permission, pushSubscribed: true };
  } catch (err) {
    const raw = err instanceof Error ? err.message : '';
    const lower = raw.toLowerCase();
    let friendly = raw || 'Background push registration failed.';
    if (lower.includes('push service') || lower.includes('registration failed')) {
      friendly =
        'Browser push registration failed. Avoid Incognito/Private mode; if using Brave, enable "Use Google services for push messaging" in Privacy settings; on iPhone, add VOXA to Home Screen first.';
    }
    return {
      permission,
      pushSubscribed: false,
      reason: friendly,
    };
  }
}

export async function unsubscribeFromWebPush(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return;
  const existing = await reg.pushManager.getSubscription();
  if (!existing) return;
  await api('/api/v1/notifications/push/subscribe', {
    method: 'DELETE',
    body: { endpoint: existing.endpoint },
  }).catch(() => undefined);
  await existing.unsubscribe();
}
