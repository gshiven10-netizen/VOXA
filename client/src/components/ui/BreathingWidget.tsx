import { useEffect, useState } from 'react';
import { Wind, Play, Square } from 'lucide-react';
import { Button } from '@/components/ui';

type BreathingMode = 'box' | '478';

const MODES: Record<BreathingMode, { label: string; phases: { name: string; secs: number }[] }> = {
  box: {
    label: 'Box (4-4-4-4)',
    phases: [
      { name: 'Inhale gently', secs: 4 },
      { name: 'Hold softly', secs: 4 },
      { name: 'Exhale slowly', secs: 4 },
      { name: 'Rest', secs: 4 },
    ],
  },
  '478': {
    label: 'Calm (4-7-8)',
    phases: [
      { name: 'Inhale', secs: 4 },
      { name: 'Hold', secs: 7 },
      { name: 'Long exhale', secs: 8 },
    ],
  },
};

export function BreathingWidget({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useState<BreathingMode>('box');
  const [running, setRunning] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secsLeft, setSecsLeft] = useState(MODES.box.phases[0].secs);

  useEffect(() => {
    if (!running) return;
    const phases = MODES[mode].phases;
    const timer = window.setInterval(() => {
      setSecsLeft((prev) => {
        if (prev > 1) return prev - 1;
        setPhaseIdx((p) => {
          const next = (p + 1) % phases.length;
          setSecsLeft(phases[next].secs);
          return next;
        });
        return 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, mode]);

  const startOrStop = () => {
    if (running) {
      setRunning(false);
      setPhaseIdx(0);
      setSecsLeft(MODES[mode].phases[0].secs);
      return;
    }
    setPhaseIdx(0);
    setSecsLeft(MODES[mode].phases[0].secs);
    setRunning(true);
  };

  const selectMode = (m: BreathingMode) => {
    setMode(m);
    setRunning(false);
    setPhaseIdx(0);
    setSecsLeft(MODES[m].phases[0].secs);
  };

  const currentPhase = MODES[mode].phases[phaseIdx] ?? MODES[mode].phases[0];
  const isExpanded = running && (currentPhase.name.startsWith('Inhale') || currentPhase.name.startsWith('Hold'));

  return (
    <div className="rounded-2xl border border-teal-600/20 bg-teal-50/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wind size={16} className="text-teal-600" />
          <span className="text-sm font-semibold text-ink-900">Guided Breathing</span>
        </div>
        <div className="flex items-center gap-1.5">
          {(['box', '478'] as BreathingMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => selectMode(m)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                mode === m ? 'bg-teal-600 text-white' : 'bg-white text-ink-600 hover:bg-cream-100'
              }`}
            >
              {MODES[m].label}
            </button>
          ))}
        </div>
      </div>

      <div className={`mt-3 flex items-center justify-between gap-4 ${compact ? '' : 'py-1'}`}>
        <div className="flex items-center gap-3">
          <div
            className={`grid h-12 w-12 place-items-center rounded-full bg-teal-600/15 font-mono text-base font-bold text-teal-700 transition-transform duration-1000 ${
              isExpanded ? 'scale-115 bg-teal-600/25' : 'scale-95'
            }`}
          >
            {running ? secsLeft : '•'}
          </div>
          <div>
            <p className="text-sm font-medium text-ink-900">
              {running ? currentPhase.name : 'Take 60 seconds to steady your breath'}
            </p>
            <p className="text-xs text-ink-500">
              {running ? `Step ${phaseIdx + 1} of ${MODES[mode].phases.length}` : 'Helpful while waiting or before a call'}
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant={running ? 'outline' : 'primary'}
          icon={running ? <Square size={12} /> : <Play size={12} />}
          onClick={startOrStop}
        >
          {running ? 'Stop' : 'Start'}
        </Button>
      </div>
    </div>
  );
}
