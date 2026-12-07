export type AmbientPreset = 'off' | 'rain' | 'brown' | 'warm';

/**
 * Local Web Audio ambient soundscape generator for calm/study Audio Circles.
 * Plays locally in the speaker only (never mixed into the outgoing microphone stream).
 */
export class AmbientSoundPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private stopSource: (() => void) | null = null;

  start(preset: AmbientPreset, volume = 0.14): void {
    this.stop();
    if (preset === 'off' || typeof window === 'undefined') return;

    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;

    const ctx = new Ctx();
    const gain = ctx.createGain();
    gain.gain.value = volume;
    gain.connect(ctx.destination);
    this.ctx = ctx;
    this.gainNode = gain;

    if (preset === 'warm') {
      const freqs = [174.61, 220, 261.63]; // gentle Fmaj7 ambient pad
      const oscs = freqs.map((f) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = 0.25;
        osc.connect(g);
        g.connect(gain);
        osc.start();
        return osc;
      });
      this.stopSource = () => oscs.forEach((o) => { try { o.stop(); o.disconnect(); } catch {} });
      return;
    }

    // Filtered noise buffer for Soft Rain / Brown Noise
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      if (preset === 'brown') {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
      } else {
        data[i] = white * 0.45;
      }
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = preset === 'rain' ? 'bandpass' : 'lowpass';
    filter.frequency.value = preset === 'rain' ? 1100 : 380;
    filter.Q.value = preset === 'rain' ? 0.7 : 0.9;

    noise.connect(filter);
    filter.connect(gain);
    noise.start();

    this.stopSource = () => {
      try { noise.stop(); noise.disconnect(); } catch {}
      try { filter.disconnect(); } catch {}
    };
  }

  setVolume(volume: number): void {
    if (this.gainNode) this.gainNode.gain.value = volume;
  }

  stop(): void {
    this.stopSource?.();
    this.stopSource = null;
    this.gainNode?.disconnect();
    this.gainNode = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
