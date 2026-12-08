import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { User, Bell, Ban, Trash2, Download, ShieldAlert, Mic, Shield, Moon, BellRing, Smartphone } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useCall } from '@/hooks/useCall';
import { useToast } from '@/hooks/useToast';
import { MicTestWidget } from '@/components/call/MicTestWidget';
import { InstallAppModal } from '@/components/ui/InstallAppModal';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { getPushSubscriptionState, subscribeToWebPush, unsubscribeFromWebPush } from '@/lib/pushNotifications';
import { applyTheme, getSavedTheme, type VoxaTheme } from '@/lib/theme';
import { Avatar, Badge, Button, Card, Field, Input, PageLoader, Select, Modal } from '@/components/ui';
import { formatDate } from '@/lib/utils';
import type { UserProfile } from '@/types';

interface BlockedUser {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
}

export default function SettingsPage() {
  const { user, refresh, logout } = useAuth();
  const { voiceMaskEnabled, setVoiceMaskEnabled } = useCall();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [displayName, setDisplayName] = useState(user?.profile?.displayName ?? '');
  const [city, setCity] = useState(user?.profile?.city ?? '');
  const [language, setLanguage] = useState(user?.profile?.preferredLanguage ?? 'English');
  const [anonymousName, setAnonymousName] = useState(user?.profile?.anonymousName ?? '');
  const [allowAnonymous, setAllowAnonymous] = useState(user?.profile?.allowAnonymousMatching ?? true);
  const [saving, setSaving] = useState(false);
  const [theme, setTheme] = useState<VoxaTheme>(() => getSavedTheme());
  const [pushBusy, setPushBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const { isInstalled } = usePwaInstall();

  const { data: pushStatus, refetch: refetchPushStatus } = useQuery({
    queryKey: ['push', 'status'],
    queryFn: () => api<{ enabled: boolean; publicKey: string | null; subscriptionCount: number }>('/api/v1/notifications/push/vapid-key'),
  });

  useEffect(() => {
    void getPushSubscriptionState().then(setPushEnabled);
  }, []);

  const togglePush = async () => {
    setPushBusy(true);
    try {
      if (pushEnabled) {
        await unsubscribeFromWebPush();
        setPushEnabled(false);
        await refetchPushStatus();
        toast('Background push alerts turned off.', 'info');
      } else {
        const res = await subscribeToWebPush();
        setPushEnabled(res.pushSubscribed);
        await refetchPushStatus();
        if (res.pushSubscribed) {
          toast('Background push alerts enabled!', 'success');
        } else if (res.permission === 'granted') {
          toast(res.reason || 'In-tab & desktop alerts enabled.', 'info');
        } else {
          toast(res.reason || 'Notification permission not granted.', 'error');
        }
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update push notifications.', 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const sendTestPush = async () => {
    setTestingPush(true);
    try {
      const subRes = await subscribeToWebPush();
      setPushEnabled(subRes.pushSubscribed);
      const res = await api<{ vapidEnabled: boolean; subscriptionCount: number; sent: number; failed: number }>(
        '/api/v1/notifications/push/test',
        { method: 'POST' },
      );
      await refetchPushStatus();
      if (!res.vapidEnabled) {
        toast('Server VAPID keys are not set in Render Environment yet.', 'error');
      } else if (res.sent > 0) {
        toast(`Test push sent to ${res.sent} device(s)!`, 'success');
      } else {
        toast(`Push could not deliver (sent: ${res.sent}, failed: ${res.failed}). Check browser permission.`, 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send test push.', 'error');
    } finally {
      setTestingPush(false);
    }
  };

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  const { data: profile } = useQuery({
    queryKey: ['me', 'profile'],
    queryFn: () => api<{ user: { profile: UserProfile } }>('/api/v1/users/me'),
  });

  const { data: blocks } = useQuery({
    queryKey: ['blocks'],
    queryFn: () => api<{ items: BlockedUser[] }>('/api/v1/reports/blocks'),
  });

  const save = async () => {
    setSaving(true);
    try {
      await api('/api/v1/users/me', {
        method: 'PUT',
        body: {
          displayName,
          city: city || undefined,
          preferredLanguage: language,
          anonymousName: anonymousName || undefined,
          allowAnonymousMatching: allowAnonymous,
        },
      });
      await refresh();
      toast('Settings saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const togglePref = async (key: string, value: boolean) => {
    await api('/api/v1/notifications/preferences', { method: 'PATCH', body: { [key]: value } }).catch(() => undefined);
    void queryClient.invalidateQueries({ queryKey: ['me'] });
  };

  const unblock = async (userId: string) => {
    await api(`/api/v1/reports/blocks/${userId}`, { method: 'DELETE' });
    void queryClient.invalidateQueries({ queryKey: ['blocks'] });
    toast('User unblocked.', 'info');
  };

  const deactivate = async () => {
    try {
      await api('/api/v1/users/me', { method: 'DELETE' });
      toast('Account deactivated. You can contact support to restore or fully delete it.', 'info');
      logout();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not deactivate account.', 'error');
    }
  };

  if (!profile) return <PageLoader />;
  const p = profile.user.profile;

  const prefs = (p.notificationPrefs as Record<string, boolean> | null) ?? {};

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Account & privacy settings</h1>
        <p className="mt-1 text-ink-500">You are in control of your identity, notifications, and data.</p>
      </div>

      {/* Identity */}
      <Card className="p-6">
        <h2 className="flex items-center gap-2 font-display text-lg text-ink-900"><User size={18} className="text-teal-600" /> Identity</h2>
        <div className="mt-4 flex items-center gap-4">
          <Avatar name={p.displayName} size="lg" />
          <div className="text-sm text-ink-500">
            <p className="font-medium text-ink-900">{user?.email}</p>
            {user?.voxaId && (
              <p className="mt-0.5 text-xs text-ink-500">
                Unique VOXA ID: <span className="font-mono font-semibold text-teal-700">{user.voxaId}</span>
              </p>
            )}
            <p className="text-xs text-ink-300">Member since {formatDate(user ? `${user.id.slice(0, 0)}2026` : '')} · Role: {user?.role.toLowerCase()}</p>
          </div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Display name" htmlFor="set-name">
            <Input id="set-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </Field>
          <Field label="City (optional)" htmlFor="set-city">
            <Input id="set-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Bengaluru" />
          </Field>
          <Field label="Preferred language" htmlFor="set-lang">
            <Select id="set-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option>English</option>
              <option>Hindi</option>
            </Select>
          </Field>
          <Field label="Anonymous name (shown in matching)" htmlFor="set-anon">
            <Input id="set-anon" value={anonymousName} onChange={(e) => setAnonymousName(e.target.value)} placeholder="User_1234" />
          </Field>
        </div>
        <label className="mt-4 flex items-start gap-3 text-sm text-ink-700">
          <input
            type="checkbox"
            checked={allowAnonymous}
            onChange={(e) => setAllowAnonymous(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-ink-300 text-teal-600 focus:ring-teal-500"
          />
          <span>
            Show my anonymous name to listeners during matching <span className="text-ink-300">(recommended — your real name stays private)</span>
          </span>
        </label>
        <Button className="mt-5" onClick={() => void save()} loading={saving}>Save changes</Button>
      </Card>

      {/* Audio & Voice Privacy */}
      <Card className="space-y-4 p-6">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg text-ink-900">
            <Mic size={18} className="text-teal-600" /> Audio &amp; Voice Privacy
          </h2>
          <p className="mt-1 text-sm text-ink-500">
            Check your microphone and speakers before calls, or enable tone masking for extra privacy on anonymous calls.
          </p>
        </div>
        <MicTestWidget />
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl bg-cream-50 px-4 py-3">
          <span>
            <span className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
              <Shield size={14} className="text-teal-600" /> Mask my voice by default
            </span>
            <span className="block text-xs text-ink-500">
              Applies a subtle real-time tone filter in the browser so your raw voice print is obscured.
            </span>
          </span>
          <input
            type="checkbox"
            checked={voiceMaskEnabled}
            onChange={(e) => {
              setVoiceMaskEnabled(e.target.checked);
              toast(e.target.checked ? 'Voice privacy filter enabled' : 'Voice privacy filter disabled', 'info');
            }}
            className="h-5 w-5 rounded border-ink-300 text-teal-600 focus:ring-teal-500"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl bg-cream-50 px-4 py-3">
          <span>
            <span className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
              <Moon size={14} className="text-teal-600" /> Night Calm Theme
            </span>
            <span className="block text-xs text-ink-500">
              Low-glare dark mode designed for quiet late-night voice sessions.
            </span>
          </span>
          <input
            type="checkbox"
            checked={theme === 'night'}
            onChange={(e) => {
              const next: VoxaTheme = e.target.checked ? 'night' : 'light';
              setTheme(next);
              applyTheme(next);
            }}
            className="h-5 w-5 rounded border-ink-300 text-teal-600 focus:ring-teal-500"
          />
        </label>
        {!isInstalled && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-teal-50/60 px-4 py-3">
            <div>
              <span className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
                <Smartphone size={14} className="text-teal-600" /> Install VOXA App
              </span>
              <span className="block text-xs text-ink-500">
                Run VOXA in its own app window on iPhone, Android, Mac, or Windows.
              </span>
            </div>
            <Button size="sm" variant="outline" icon={<Download size={14} />} onClick={() => setInstallOpen(true)}>
              Install app
            </Button>
          </div>
        )}
      </Card>
      <InstallAppModal open={installOpen} onClose={() => setInstallOpen(false)} />

      {/* Notifications */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-lg text-ink-900"><Bell size={18} className="text-teal-600" /> Notifications</h2>
            <p className="mt-1 text-sm text-ink-500">Essential call and booking alerts are always on. Choose what else you receive.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              icon={<BellRing size={14} />}
              loading={pushBusy}
              onClick={() => void togglePush()}
            >
              {pushEnabled ? 'Disable background push' : 'Enable background push'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              loading={testingPush}
              onClick={() => void sendTestPush()}
            >
              Send test popup
            </Button>
          </div>
        </div>
        {pushStatus && (
          <div className="mt-3 rounded-xl border border-ink-900/10 bg-cream-50 px-4 py-2.5 text-xs text-ink-600">
            Server Web Push: <strong>{pushStatus.enabled ? 'Active' : 'Missing VAPID keys'}</strong> ·
            This browser: <strong>{pushEnabled ? 'Subscribed' : 'Not subscribed'}</strong> ·
            Saved devices: <strong>{pushStatus.subscriptionCount}</strong>
          </div>
        )}
        <div className="mt-4 space-y-3">
          {[
            { key: 'notifyBookingReminders', label: 'Appointment reminders', desc: 'A reminder before scheduled professional sessions' },
            { key: 'notifyCommunityUpdates', label: 'Community updates', desc: 'Occasional product and safety updates' },
            { key: 'notifyVerificationUpdates', label: 'Verification updates', desc: 'Status of listener / professional applications' },
          ].map((row) => (
            <label key={row.key} className="flex items-center justify-between gap-4 rounded-xl bg-cream-50 px-4 py-3">
              <span>
                <span className="block text-sm font-medium text-ink-900">{row.label}</span>
                <span className="block text-xs text-ink-500">{row.desc}</span>
              </span>
              <input
                type="checkbox"
                defaultChecked={prefs[row.key] !== false}
                onChange={(e) => void togglePref(row.key, e.target.checked)}
                className="h-5 w-5 rounded border-ink-300 text-teal-600 focus:ring-teal-500"
              />
            </label>
          ))}
        </div>
      </Card>

      {/* Blocked users */}
      <Card className="p-6">
        <h2 className="flex items-center gap-2 font-display text-lg text-ink-900"><Ban size={18} className="text-teal-600" /> Blocked users</h2>
        {(blocks?.items ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-ink-300">You have not blocked anyone.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {(blocks?.items ?? []).map((b) => (
              <li key={b.id} className="flex items-center justify-between rounded-xl bg-cream-50 px-4 py-2.5">
                <span className="text-sm text-ink-700">{b.name} <span className="text-xs text-ink-300">· blocked {formatDate(b.createdAt)}</span></span>
                <Button size="sm" variant="ghost" onClick={() => void unblock(b.userId)}>Unblock</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Data */}
      <Card className="p-6">
        <h2 className="flex items-center gap-2 font-display text-lg text-ink-900"><Download size={18} className="text-teal-600" /> Your data</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'voxa-data-export.json';
              a.click();
              URL.revokeObjectURL(url);
              toast('Data export downloaded.', 'success');
            }}
          >
            Export my data
          </Button>
        </div>
        <p className="mt-2 text-xs text-ink-300">
          Exports include profile and preference data. Session records and payment receipts can be included on request via support.
        </p>
      </Card>

      {/* Danger zone */}
      <Card className="border-red-200 p-6">
        <h2 className="flex items-center gap-2 font-display text-lg text-red-700"><ShieldAlert size={18} /> Danger zone</h2>
        <p className="mt-2 text-sm text-ink-500">
          Deactivating signs you out and hides your account. Contact support to restore it or request permanent deletion
          (some safety and payment records may be retained as described in the privacy policy).
        </p>
        <Button variant="danger" className="mt-4" icon={<Trash2 size={15} />} onClick={() => setDeleteOpen(true)}>
          Deactivate account
        </Button>
      </Card>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Deactivate your account?">
        <p className="text-sm text-ink-500">
          This hides your profile and signs you out. Type <strong>DEACTIVATE</strong> to confirm.
        </p>
        <Input className="mt-4" value={deleteConfirmText} onChange={(e) => setDeleteConfirmText(e.target.value)} placeholder="DEACTIVATE" />
        <div className="mt-5 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setDeleteOpen(false)}>Keep account</Button>
          <Button variant="danger" className="flex-1" disabled={deleteConfirmText !== 'DEACTIVATE'} onClick={() => void deactivate()}>
            Deactivate
          </Button>
        </div>
      </Modal>
    </div>
  );
}
