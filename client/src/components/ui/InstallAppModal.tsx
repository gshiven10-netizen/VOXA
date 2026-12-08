import { Download, Monitor, Share, Smartphone } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { usePwaInstall } from '@/hooks/usePwaInstall';

export function InstallAppModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { platform, isInstalled, canPromptNative, triggerNativeInstall } = usePwaInstall();

  const handleInstall = async () => {
    const res = await triggerNativeInstall();
    if (res === 'accepted') onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Install VOXA App">
      <div className="space-y-4">
        {isInstalled ? (
          <p className="rounded-xl bg-teal-50 p-3 text-sm text-teal-800">
            You are already using the installed VOXA app!
          </p>
        ) : canPromptNative ? (
          <div className="space-y-3">
            <p className="text-sm text-ink-600">
              Install VOXA onto your home screen or desktop for instant launch, full-screen voice calls, and popup notifications.
            </p>
            <Button className="w-full" icon={<Download size={16} />} onClick={() => void handleInstall()}>
              Install VOXA now
            </Button>
          </div>
        ) : (
          <div className="space-y-3 text-sm text-ink-700">
            {platform === 'ios' ? (
              <div className="rounded-xl border border-ink-900/10 bg-cream-50 p-4 space-y-2">
                <p className="flex items-center gap-2 font-semibold text-ink-900">
                  <Smartphone size={16} className="text-teal-600" /> iPhone &amp; iPad (Safari)
                </p>
                <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-ink-600">
                  <li>Open VOXA in <strong>Safari</strong> (not Chrome/Instagram in-app browser).</li>
                  <li>Tap the <Share size={12} className="inline" /> <strong>Share</strong> button at the bottom.</li>
                  <li>Tap <strong>Add to Home Screen</strong> -&gt; <strong>Add</strong>.</li>
                  <li>Open VOXA from your Home Screen icon and enable notifications in Settings.</li>
                </ol>
              </div>
            ) : platform === 'android' ? (
              <div className="rounded-xl border border-ink-900/10 bg-cream-50 p-4 space-y-2">
                <p className="flex items-center gap-2 font-semibold text-ink-900">
                  <Smartphone size={16} className="text-teal-600" /> Android (Chrome / Edge)
                </p>
                <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-ink-600">
                  <li>Tap the <strong>⋮</strong> menu in the top-right corner of Chrome.</li>
                  <li>Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>).</li>
                  <li>Confirm <strong>Install</strong> to place VOXA in your app drawer.</li>
                </ol>
              </div>
            ) : (
              <div className="rounded-xl border border-ink-900/10 bg-cream-50 p-4 space-y-2">
                <p className="flex items-center gap-2 font-semibold text-ink-900">
                  <Monitor size={16} className="text-teal-600" /> Laptop (Mac &amp; Windows)
                </p>
                <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-ink-600">
                  <li><strong>Chrome / Edge:</strong> Click the install icon in the right side of the address bar, or open menu (<code>⋮</code>) -&gt; <strong>Cast, save, and share</strong> -&gt; <strong>Install page as app…</strong>.</li>
                  <li><strong>Safari on Mac:</strong> Click <strong>File -&gt; Add to Dock</strong> in the top menu bar.</li>
                </ul>
              </div>
            )}
          </div>
        )}
        <div className="flex justify-end">
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Modal>
  );
}
