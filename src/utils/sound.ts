import type { NotificationSoundStyle } from '../../shared/types';

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (!sharedCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      sharedCtx = new Ctx();
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

interface MasterBus {
  input: GainNode;
  cleanupAt: (endTime: number) => void;
}

/**
 * Builds a warm master bus with a soft dynamics compressor and subtle two-tap room shimmer
 * so notification chimes sound crisp, noticeable, and naturally musical without ever clipping.
 */
function createMasterBus(ctx: AudioContext, now: number, volumePercent: number): MasterBus {
  const clampedVol = Math.max(5, Math.min(100, volumePercent));
  // Perceptual loudness curve: clearly audible at default 85%, gentle at low settings
  const gainValue = 0.14 + Math.pow(clampedVol / 100, 1.15) * 0.72;

  const input = ctx.createGain();
  input.gain.setValueAtTime(1.0, now);

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-14, now);
  compressor.knee.setValueAtTime(14, now);
  compressor.ratio.setValueAtTime(4, now);
  compressor.attack.setValueAtTime(0.003, now);
  compressor.release.setValueAtTime(0.16, now);

  const master = ctx.createGain();
  master.gain.setValueAtTime(gainValue, now);

  // Subtle acoustic shimmer (2 soft filtered echo taps)
  const delay1 = ctx.createDelay(0.5);
  delay1.delayTime.setValueAtTime(0.088, now);
  const lp1 = ctx.createBiquadFilter();
  lp1.type = 'lowpass';
  lp1.frequency.setValueAtTime(2600, now);
  const wet1 = ctx.createGain();
  wet1.gain.setValueAtTime(0.2, now);

  const delay2 = ctx.createDelay(0.5);
  delay2.delayTime.setValueAtTime(0.182, now);
  const lp2 = ctx.createBiquadFilter();
  lp2.type = 'lowpass';
  lp2.frequency.setValueAtTime(1850, now);
  const wet2 = ctx.createGain();
  wet2.gain.setValueAtTime(0.09, now);

  // Dry path
  input.connect(compressor);
  // Wet shimmer paths
  input.connect(delay1);
  delay1.connect(lp1);
  lp1.connect(wet1);
  wet1.connect(compressor);

  input.connect(delay2);
  delay2.connect(lp2);
  lp2.connect(wet2);
  wet2.connect(compressor);

  compressor.connect(master);
  master.connect(ctx.destination);

  return {
    input,
    cleanupAt: (endTime: number) => {
      const delayMs = Math.max(100, Math.round((endTime - ctx.currentTime + 0.45) * 1000));
      window.setTimeout(() => {
        try {
          input.disconnect();
          delay1.disconnect();
          lp1.disconnect();
          wet1.disconnect();
          delay2.disconnect();
          lp2.disconnect();
          wet2.disconnect();
          compressor.disconnect();
          master.disconnect();
        } catch {
          // ignore
        }
      }, delayMs);
    },
  };
}

/**
 * Synthesizes a single rich acoustic bell/marimba note with soft fundamental,
 * warm 2nd harmonic, and a subtle woody/glassy attack transient for instant clarity.
 */
function playAcousticNote(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startTime: number,
  duration: number,
  level: number,
  options?: {
    brightness?: number;
    shimmer?: boolean;
    attackMs?: number;
    glideFromHz?: number;
    glideMs?: number;
  },
): void {
  const brightness = options?.brightness ?? 1.0;
  const attackSec = (options?.attackMs ?? 7) / 1000;
  const noteEnd = startTime + duration;

  // Fundamental body
  const osc1 = ctx.createOscillator();
  const gain1 = ctx.createGain();
  osc1.type = 'sine';
  if (options?.glideFromHz && options?.glideMs) {
    osc1.frequency.setValueAtTime(options.glideFromHz, startTime);
    osc1.frequency.exponentialRampToValueAtTime(freq, startTime + options.glideMs / 1000);
  } else {
    osc1.frequency.setValueAtTime(freq, startTime);
  }

  gain1.gain.setValueAtTime(0.0008, startTime);
  gain1.gain.linearRampToValueAtTime(level, startTime + attackSec);
  gain1.gain.exponentialRampToValueAtTime(0.0008, noteEnd);

  osc1.connect(gain1);
  gain1.connect(dest);
  osc1.start(startTime);
  osc1.stop(noteEnd + 0.02);

  // Warm 2nd harmonic (gives crisp presence without piercing harshness)
  const osc2 = ctx.createOscillator();
  const gain2 = ctx.createGain();
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(freq * 2, startTime);

  const h2End = startTime + duration * 0.58;
  gain2.gain.setValueAtTime(0.0008, startTime);
  gain2.gain.linearRampToValueAtTime(level * 0.28 * brightness, startTime + attackSec * 0.9);
  gain2.gain.exponentialRampToValueAtTime(0.0008, h2End);

  osc2.connect(gain2);
  gain2.connect(dest);
  osc2.start(startTime);
  osc2.stop(h2End + 0.02);

  // Brief woody/glassy transient (3rd harmonic, ~32ms) so the ear catches it immediately
  const osc3 = ctx.createOscillator();
  const gain3 = ctx.createGain();
  osc3.type = 'triangle';
  osc3.frequency.setValueAtTime(freq * 3, startTime);

  const h3End = startTime + Math.min(0.065, duration * 0.22);
  gain3.gain.setValueAtTime(0.0008, startTime);
  gain3.gain.linearRampToValueAtTime(level * 0.1 * brightness, startTime + 0.004);
  gain3.gain.exponentialRampToValueAtTime(0.0008, h3End);

  osc3.connect(gain3);
  gain3.connect(dest);
  osc3.start(startTime);
  osc3.stop(h3End + 0.02);

  // Optional gentle detuned shimmer voice for lush sustain on hero notes
  if (options?.shimmer) {
    const oscS = ctx.createOscillator();
    const gainS = ctx.createGain();
    oscS.type = 'sine';
    oscS.frequency.setValueAtTime(freq, startTime);
    oscS.detune.setValueAtTime(4.5, startTime);

    gainS.gain.setValueAtTime(0.0008, startTime);
    gainS.gain.linearRampToValueAtTime(level * 0.24, startTime + attackSec * 1.4);
    gainS.gain.exponentialRampToValueAtTime(0.0008, noteEnd);

    oscS.connect(gainS);
    gainS.connect(dest);
    oscS.start(startTime);
    oscS.stop(noteEnd + 0.02);
  }
}

function renderSound(ctx: AudioContext, style: NotificationSoundStyle, volumePercent: number): void {
  const now = ctx.currentTime + 0.015;
  const bus = createMasterBus(ctx, now, volumePercent);

  if (style === 'crystal-chime') {
    // Warm, unmistakable two-step rising 5th + subtle major bloom (G5 -> B5 + D6)
    // Clearly noticeable in an office, velvety and pleasant on the ear.
    playAcousticNote(ctx, bus.input, 783.99, now, 0.38, 0.64, { brightness: 0.95 }); // G5
    playAcousticNote(ctx, bus.input, 987.77, now + 0.105, 0.52, 0.24, { brightness: 0.7 }); // B5 warmth
    playAcousticNote(ctx, bus.input, 1174.66, now + 0.105, 0.62, 0.76, { brightness: 1.05, shimmer: true }); // D6
    bus.cleanupAt(now + 0.85);
    return;
  }

  if (style === 'warm-marimba') {
    // Uplifting 4-note wooden marimba cadence (C5 -> E5 -> G5 -> C6)
    playAcousticNote(ctx, bus.input, 523.25, now, 0.24, 0.58, { brightness: 0.85, attackMs: 5 }); // C5
    playAcousticNote(ctx, bus.input, 659.25, now + 0.078, 0.28, 0.62, { brightness: 0.9, attackMs: 5 }); // E5
    playAcousticNote(ctx, bus.input, 783.99, now + 0.156, 0.44, 0.68, { brightness: 0.95, attackMs: 5 }); // G5
    playAcousticNote(ctx, bus.input, 1046.5, now + 0.232, 0.56, 0.58, {
      brightness: 1.0,
      shimmer: true,
      attackMs: 6,
    }); // C6
    bus.cleanupAt(now + 0.95);
    return;
  }

  if (style === 'facebook-classic') {
    // Upgraded, cleanly tuned two-tone woody/glassy pop-ding (D5->F5 pop, then resonant C6)
    playAcousticNote(ctx, bus.input, 698.46, now, 0.22, 0.7, {
      brightness: 0.9,
      attackMs: 6,
      glideFromHz: 587.33,
      glideMs: 40,
    });
    playAcousticNote(ctx, bus.input, 1046.5, now + 0.1, 0.5, 0.78, {
      brightness: 1.05,
      shimmer: true,
      attackMs: 6,
    });
    bus.cleanupAt(now + 0.75);
    return;
  }

  if (style === 'bubble-pop') {
    // Crisp double water-drop pop (clearly audible, playful and clean)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, now);
    lp.Q.setValueAtTime(1.5, now);
    lp.connect(bus.input);

    // Drop 1
    const o1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(493.88, now);
    o1.frequency.exponentialRampToValueAtTime(880, now + 0.068);
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(0.62, now + 0.01);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    o1.connect(g1);
    g1.connect(lp);
    o1.start(now);
    o1.stop(now + 0.17);

    // Drop 2 (melodic resonant bloom)
    const t2 = now + 0.105;
    playAcousticNote(ctx, lp, 1318.51, t2, 0.34, 0.72, {
      brightness: 0.85,
      attackMs: 8,
      glideFromHz: 783.99,
      glideMs: 58,
    });

    bus.cleanupAt(now + 0.65);
    return;
  }

  // soft-chime: Lush warm E-major-9 celesta arpeggio (E5 -> G#5 -> B5 -> F#6)
  const notes = [
    { freq: 659.25, offset: 0, dur: 0.42, level: 0.48 },
    { freq: 830.61, offset: 0.068, dur: 0.46, level: 0.5 },
    { freq: 987.77, offset: 0.136, dur: 0.52, level: 0.54 },
    { freq: 1479.98, offset: 0.21, dur: 0.62, level: 0.42 },
  ];
  notes.forEach((n, idx) => {
    playAcousticNote(ctx, bus.input, n.freq, now + n.offset, n.dur, n.level, {
      brightness: 0.85,
      shimmer: idx === notes.length - 1,
      attackMs: 9,
    });
  });
  bus.cleanupAt(now + 0.95);
}

/**
 * Plays a pleasant, clearly noticeable synthesized notification chime.
 * Awaits AudioContext resume cleanly so the opening transient is never clipped.
 */
export function playNotificationSound(
  style: NotificationSoundStyle = 'crystal-chime',
  volumePercent = 85,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(() => renderSound(ctx, style, volumePercent))
      .catch(() => {});
  } else {
    renderSound(ctx, style, volumePercent);
  }
}
