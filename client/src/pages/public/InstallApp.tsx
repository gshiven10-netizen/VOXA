import { Link } from 'react-router-dom';
import { BellRing, CheckCircle2, Download, Headphones, Laptop, Share, ShieldCheck, Smartphone } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { useAuth } from '@/hooks/useAuth';

export default function InstallAppPage() {
  const { user } = useAuth();
  const { platform, isInstalled, canPromptNative, triggerNativeInstall } = usePwaInstall();

  return (
    <div className="container-voxa py-12 sm:py-16">
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="text-center">
          <span className="inline-block rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-teal-700">
            Mobile &amp; Desktop App
          </span>
          <h1 className="mt-3 font-display text-4xl text-ink-900">Get VOXA on your phone or laptop</h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-ink-500">
            Install VOXA directly on iPhone, Android, Mac, or Windows — zero App Store download needed, full-screen voice calls, and instant call/chat alerts.
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {isInstalled ? (
              <span className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-700">
                <CheckCircle2 size={18} /> VOXA App is already installed on this device
              </span>
            ) : canPromptNative ? (
              <Button size="lg" icon={<Download size={18} />} onClick={() => void triggerNativeInstall()}>
                Install VOXA App now
              </Button>
            ) : null}
            <Link to={user ? '/dashboard' : '/register'}>
              <Button size="lg" variant={canPromptNative && !isInstalled ? 'outline' : 'primary'}>
                {user ? 'Open VOXA Dashboard' : 'Create free account'}
              </Button>
            </Link>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card className={`p-5 ${platform === 'android' ? 'border-teal-600/40 bg-teal-50/30' : ''}`}>
            <Smartphone size={22} className="text-teal-600" />
            <h2 className="mt-3 font-display text-lg text-ink-900">Android</h2>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-ink-600">
              <li>Open this link in <strong>Chrome</strong>.</li>
              <li>Tap <strong>Install VOXA App</strong> above (or menu <code>⋮</code> -&gt; <strong>Add to Home screen</strong>).</li>
              <li>Allow notifications so calls &amp; texts pop up even when closed.</li>
            </ol>
          </Card>

          <Card className={`p-5 ${platform === 'ios' ? 'border-teal-600/40 bg-teal-50/30' : ''}`}>
            <Smartphone size={22} className="text-teal-600" />
            <h2 className="mt-3 font-display text-lg text-ink-900">iPhone &amp; iPad</h2>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-ink-600">
              <li>Open this link in <strong>Safari</strong>.</li>
              <li>Tap <Share size={12} className="inline" /> <strong>Share</strong> -&gt; <strong>Add to Home Screen</strong>.</li>
              <li>Launch VOXA from the Home Screen icon and enable alerts in Settings.</li>
            </ol>
          </Card>

          <Card className={`p-5 ${platform === 'mac' || platform === 'windows' ? 'border-teal-600/40 bg-teal-50/30' : ''}`}>
            <Laptop size={22} className="text-teal-600" />
            <h2 className="mt-3 font-display text-lg text-ink-900">Mac &amp; Windows</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-ink-600">
              <li><strong>Chrome / Edge:</strong> Click the install icon in the address bar (or <strong>Install VOXA App</strong> above).</li>
              <li><strong>Mac Safari:</strong> Click <strong>File -&gt; Add to Dock</strong> for native macOS push alerts even when closed.</li>
            </ul>
          </Card>
        </div>

        <Card className="grid gap-4 p-6 sm:grid-cols-3">
          <div className="flex items-start gap-3">
            <Headphones size={18} className="mt-0.5 shrink-0 text-teal-600" />
            <div>
              <p className="text-sm font-semibold text-ink-900">HD WebRTC Voice</p>
              <p className="text-xs text-ink-500">1-on-1 calls, Audio Circles, and voice masking right from the app.</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <BellRing size={18} className="mt-0.5 shrink-0 text-teal-600" />
            <div>
              <p className="text-sm font-semibold text-ink-900">Instant Call &amp; Chat Alerts</p>
              <p className="text-xs text-ink-500">Pop-up notifications for friend texts, incoming calls, and bookings.</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-teal-600" />
            <div>
              <p className="text-sm font-semibold text-ink-900">Stays Signed In</p>
              <p className="text-xs text-ink-500">Remembers your session until you explicitly log out.</p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
