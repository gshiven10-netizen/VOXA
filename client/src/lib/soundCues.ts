/**
 * Subtle synthesized audio cues using Web Audio API (no external audio assets required).
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => undefined);
  }
  return sharedCtx;
}

function playNote(ctx: AudioContext, freq: number, startOffset: number, duration: number, gainPeak = 0.06) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);

  const t0 = ctx.currentTime + startOffset;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export function playCallCue(kind: 'incoming' | 'connected' | 'ended') {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (kind === 'incoming') {
      playNote(ctx, 523.25, 0, 0.18, 0.05); // C5
      playNote(ctx, 659.25, 0.16, 0.24, 0.05); // E5
    } else if (kind === 'connected') {
      playNote(ctx, 440, 0, 0.14, 0.045); // A4
      playNote(ctx, 554.37, 0.11, 0.18, 0.045); // C#5
      playNote(ctx, 659.25, 0.22, 0.24, 0.05); // E5
    } else {
      playNote(ctx, 493.88, 0, 0.14, 0.04); // B4
      playNote(ctx, 392.0, 0.12, 0.24, 0.04); // G4
    }
  } catch {
    // Autoplay or AudioContext blocked — ignore safely.
  }
}

/**
 * Attaches an AnalyserNode to a MediaStream and returns a sampler function (0..1) + cleanup.
 */
export function createStreamLevelMonitor(stream: MediaStream): { sample: () => number; stop: () => void } {
  try {
    const ctx = getAudioContext();
    if (!ctx || stream.getAudioTracks().length === 0) {
      return { sample: () => 0, stop: () => undefined };
    }
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    return {
      sample: () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length / 255;
        return Math.min(1, avg * 2.6);
      },
      stop: () => {
        try {
          source.disconnect();
          analyser.disconnect();
        } catch {
          /* ignore */
        }
      },
    };
  } catch {
    return { sample: () => 0, stop: () => undefined };
  }
}
