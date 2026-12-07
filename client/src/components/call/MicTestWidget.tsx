import { useEffect, useRef, useState } from 'react';
import { Mic, Volume2, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui';
import { createStreamLevelMonitor, playCallCue } from '@/lib/soundCues';

export function MicTestWidget() {
  const [testingMic, setTestingMic] = useState(false);
  const [level, setLevel] = useState(0);
  const [micStatus, setMicStatus] = useState<'idle' | 'ok' | 'error'>('idle');
  const streamRef = useRef<MediaStream | null>(null);
  const monitorRef = useRef<{ sample: () => number; stop: () => void } | null>(null);
  const timerRef = useRef<number | null>(null);

  const stopMicTest = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    monitorRef.current?.stop();
    monitorRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setTestingMic(false);
    setLevel(0);
  };

  useEffect(() => stopMicTest, []);

  const toggleMicTest = async () => {
    if (testingMic) {
      stopMicTest();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      streamRef.current = stream;
      monitorRef.current = createStreamLevelMonitor(stream);
      setTestingMic(true);
      setMicStatus('ok');
      timerRef.current = window.setInterval(() => {
        setLevel(monitorRef.current?.sample() ?? 0);
      }, 75);
    } catch {
      setMicStatus('error');
      stopMicTest();
    }
  };

  return (
    <div className="rounded-xl border border-ink-900/10 bg-cream-50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-ink-700">
          {micStatus === 'ok' && <CheckCircle2 size={14} className="text-emerald-600" />}
          {micStatus === 'error' && <AlertCircle size={14} className="text-red-500" />}
          <span>
            {testingMic
              ? 'Speak to test your microphone…'
              : micStatus === 'error'
                ? 'Microphone blocked or unavailable'
                : 'Pre-call audio check'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" icon={<Mic size={13} />} onClick={() => void toggleMicTest()}>
            {testingMic ? 'Stop mic' : 'Test mic'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            icon={<Volume2 size={13} />}
            onClick={() => playCallCue('connected')}
          >
            Test speaker
          </Button>
        </div>
      </div>

      {testingMic && (
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-ink-900/10">
          <div
            className="h-full rounded-full bg-teal-600 transition-[width] duration-75"
            style={{ width: `${Math.max(6, Math.round(level * 100))}%` }}
          />
        </div>
      )}
    </div>
  );
}
