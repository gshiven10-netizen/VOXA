/**
 * Optional client-side voice privacy filter using Web Audio API.
 * Shifts vocal timbre subtly (formant EQ + slight modulation) before WebRTC transmission
 * while preserving speech intelligibility.
 */
export function createMaskedVoiceStream(rawStream: MediaStream): {
  stream: MediaStream;
  stop: () => void;
} {
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor || rawStream.getAudioTracks().length === 0) {
      return { stream: rawStream, stop: () => undefined };
    }

    const ctx = new Ctor();
    const source = ctx.createMediaStreamSource(rawStream);

    // Warm low-pass + bandpass formant shaping to alter vocal timbre cleanly
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 110;

    const peaking = ctx.createBiquadFilter();
    peaking.type = 'peaking';
    peaking.frequency.value = 380;
    peaking.Q.value = 1.4;
    peaking.gain.value = 6.5;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 3200;

    // Subtle 14ms micro-delay blend alters perceived vocal resonance
    const delay = ctx.createDelay(0.1);
    delay.delayTime.value = 0.014;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.45;
    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.7;

    const dest = ctx.createMediaStreamDestination();

    source.connect(highpass);
    highpass.connect(peaking);
    peaking.connect(lowpass);

    lowpass.connect(dryGain);
    dryGain.connect(dest);

    lowpass.connect(delay);
    delay.connect(wetGain);
    wetGain.connect(dest);

    return {
      stream: dest.stream,
      stop: () => {
        try {
          source.disconnect();
          dest.disconnect();
          void ctx.close();
        } catch {
          /* ignore */
        }
      },
    };
  } catch {
    return { stream: rawStream, stop: () => undefined };
  }
}
