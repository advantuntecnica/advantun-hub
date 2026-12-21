/**
 * Synthesized PlayStation 4 (Dynamic Menu / Flow) inspired soundscape & UI SFX engine.
 * 100% Web Audio API — zero external asset dependencies, smooth envelopes, never clips.
 */

let ps4Ctx: AudioContext | null = null;

function getPs4AudioContext(): AudioContext | null {
  try {
    if (!ps4Ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      ps4Ctx = new Ctx();
    }
    return ps4Ctx;
  } catch {
    return null;
  }
}

function scaleVol(volumePercent: number, multiplier: number): number {
  const clamped = Math.max(0, Math.min(100, volumePercent));
  if (clamped <= 0) return 0;
  return (0.1 + Math.pow(clamped / 100, 1.15) * 0.9) * multiplier;
}

let lastTickAt = 0;

/**
 * Iconic PS4 Dynamic Menu soft glassy navigation tick (on hover/focus).
 */
export function playPs4NavTick(volumePercent = 85): void {
  const nowMs = performance.now();
  if (nowMs - lastTickAt < 72) return;
  lastTickAt = nowMs;

  const ctx = getPs4AudioContext();
  if (!ctx || ctx.state !== 'running') return;

  const gainAmt = scaleVol(volumePercent, 0.14);
  if (gainAmt <= 0.001) return;

  const now = ctx.currentTime + 0.004;

  // Crisp glassy resonant blip (high-Q bandpass tone + soft sine body)
  const osc = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(1180, now);
  osc.frequency.exponentialRampToValueAtTime(1520, now + 0.028);

  harmonic.type = 'triangle';
  harmonic.frequency.setValueAtTime(2360, now);
  harmonic.frequency.exponentialRampToValueAtTime(1900, now + 0.026);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(3400, now);

  const hGain = ctx.createGain();
  hGain.gain.setValueAtTime(0.22, now);

  env.gain.setValueAtTime(0.0005, now);
  env.gain.linearRampToValueAtTime(gainAmt, now + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0005, now + 0.055);

  osc.connect(filter);
  harmonic.connect(hGain);
  hGain.connect(filter);
  filter.connect(env);
  env.connect(ctx.destination);

  osc.start(now);
  harmonic.start(now);
  osc.stop(now + 0.065);
  harmonic.stop(now + 0.065);
}

/**
 * Iconic PS4 "X" confirm crystalline chime.
 */
export function playPs4Confirm(volumePercent = 85): void {
  const ctx = getPs4AudioContext();
  if (!ctx) return;

  const run = () => {
    const gainAmt = scaleVol(volumePercent, 0.2);
    if (gainAmt <= 0.001) return;
    const now = ctx.currentTime + 0.004;

    const notes = [
      { freq: 880, delay: 0, dur: 0.16, amp: 0.72 }, // A5
      { freq: 1318.51, delay: 0.024, dur: 0.24, amp: 0.85 }, // E6
      { freq: 1760, delay: 0.032, dur: 0.22, amp: 0.28 }, // A6 shimmer
    ];

    const master = ctx.createGain();
    master.gain.setValueAtTime(gainAmt, now);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(4200, now);
    lp.connect(master);
    master.connect(ctx.destination);

    for (const n of notes) {
      const t0 = now + n.delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, t0);
      g.gain.setValueAtTime(0.0005, t0);
      g.gain.linearRampToValueAtTime(n.amp, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + n.dur);
      osc.connect(g);
      g.connect(lp);
      osc.start(t0);
      osc.stop(t0 + n.dur + 0.02);
    }

    window.setTimeout(() => {
      try {
        lp.disconnect();
        master.disconnect();
      } catch {
        // ignore
      }
    }, 360);
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

/**
 * Iconic PS4 "O" back / close gentle descending chime.
 */
export function playPs4Back(volumePercent = 85): void {
  const ctx = getPs4AudioContext();
  if (!ctx) return;

  const run = () => {
    const gainAmt = scaleVol(volumePercent, 0.18);
    if (gainAmt <= 0.001) return;
    const now = ctx.currentTime + 0.004;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(987.77, now); // B5
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.09); // E5

    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(gainAmt, now + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.19);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

/**
 * Lush PS4-inspired startup / theme-activation atmospheric swell.
 */
export function playPs4Startup(volumePercent = 85): void {
  const ctx = getPs4AudioContext();
  if (!ctx) return;

  const run = () => {
    const gainAmt = scaleVol(volumePercent, 0.24);
    if (gainAmt <= 0.001) return;
    const now = ctx.currentTime + 0.015;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(3600, now + 0.55);
    lp.frequency.exponentialRampToValueAtTime(1200, now + 1.9);

    const master = ctx.createGain();
    master.gain.setValueAtTime(gainAmt, now);
    lp.connect(master);
    master.connect(ctx.destination);

    // Warm open major-9th PS4 bloom (C4, G4, D5, E5, B5)
    const chord = [
      { f: 261.63, delay: 0.0, amp: 0.45 },
      { f: 392.0, delay: 0.06, amp: 0.42 },
      { f: 587.33, delay: 0.13, amp: 0.36 },
      { f: 659.25, delay: 0.2, amp: 0.34 },
      { f: 987.77, delay: 0.29, amp: 0.22 },
    ];

    for (const voice of chord) {
      const t0 = now + voice.delay;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const g = ctx.createGain();
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(voice.f, t0);
      osc2.frequency.setValueAtTime(voice.f, t0);
      osc2.detune.setValueAtTime(5.5, t0);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.18, t0);

      g.gain.setValueAtTime(0.0005, t0);
      g.gain.linearRampToValueAtTime(voice.amp, t0 + 0.28);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + 1.85);

      osc1.connect(g);
      osc2.connect(g2);
      g2.connect(g);
      g.connect(lp);

      osc1.start(t0);
      osc2.start(t0);
      osc1.stop(t0 + 1.92);
      osc2.stop(t0 + 1.92);
    }

    window.setTimeout(() => {
      try {
        lp.disconnect();
        master.disconnect();
      } catch {
        // ignore
      }
    }, 2400);
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

/**
 * Dreamy, slow-breathing PS4 Home Menu ambient music generator.
 * Plays lush low-passed synth pads with gentle chord evolution in the background.
 */
class Ps4AmbientMusicEngine {
  private running = false;
  private volumePercent = 85;
  private chordIndex = 0;
  private chordTimer: number | null = null;
  private masterGain: GainNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayWet: GainNode | null = null;
  private activeOscs = new Set<OscillatorNode>();

  // Dreamy PS4-inspired atmospheric progression (C lydian / major 9th hues)
  private readonly chords: number[][] = [
    [130.81, 196.0, 293.66, 329.63, 493.88], // Cmaj9
    [110.0, 164.81, 246.94, 261.63, 392.0], // Am9
    [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
    [164.81, 246.94, 293.66, 392.0, 493.88], // Em9
    [146.83, 220.0, 261.63, 329.63, 440.0], // Dm9
    [196.0, 261.63, 293.66, 392.0, 440.0], // G9sus4
  ];

  public start(volumePercent = 85): void {
    this.volumePercent = volumePercent;
    if (this.running) {
      this.setVolume(volumePercent);
      return;
    }

    const ctx = getPs4AudioContext();
    if (!ctx) return;

    const begin = () => {
      if (this.running) return;
      this.running = true;
      const now = ctx.currentTime;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(920, now);
      filter.Q.setValueAtTime(0.6, now);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0005, now);
      master.gain.linearRampToValueAtTime(this.computeAmbientGain(), now + 2.0);

      // Gentle airy shimmer echo
      const delay = ctx.createDelay(1.0);
      delay.delayTime.setValueAtTime(0.42, now);
      const fb = ctx.createGain();
      fb.gain.setValueAtTime(0.32, now);
      const wet = ctx.createGain();
      wet.gain.setValueAtTime(0.28, now);

      filter.connect(master);
      filter.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(master);
      master.connect(ctx.destination);

      this.filterNode = filter;
      this.masterGain = master;
      this.delayNode = delay;
      this.delayFeedback = fb;
      this.delayWet = wet;

      this.triggerNextChord();
      this.chordTimer = window.setInterval(() => {
        if (this.running) this.triggerNextChord();
      }, 7200);
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(begin).catch(() => {});
    } else {
      begin();
    }
  }

  public setVolume(volumePercent: number): void {
    this.volumePercent = volumePercent;
    const ctx = getPs4AudioContext();
    if (!ctx || !this.masterGain || !this.running) return;
    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.computeAmbientGain(), now, 0.25);
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.chordTimer !== null) {
      window.clearInterval(this.chordTimer);
      this.chordTimer = null;
    }

    const ctx = getPs4AudioContext();
    const master = this.masterGain;
    const filter = this.filterNode;
    const delay = this.delayNode;
    const fb = this.delayFeedback;
    const wet = this.delayWet;
    const oscs = Array.from(this.activeOscs);

    this.masterGain = null;
    this.filterNode = null;
    this.delayNode = null;
    this.delayFeedback = null;
    this.delayWet = null;
    this.activeOscs.clear();

    if (ctx && master) {
      const now = ctx.currentTime;
      try {
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(Math.max(0.0005, master.gain.value), now);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
      } catch {
        // ignore
      }
      window.setTimeout(() => {
        for (const osc of oscs) {
          try {
            osc.stop();
            osc.disconnect();
          } catch {
            // ignore
          }
        }
        try {
          filter?.disconnect();
          delay?.disconnect();
          fb?.disconnect();
          wet?.disconnect();
          master.disconnect();
        } catch {
          // ignore
        }
      }, 720);
    }
  }

  private computeAmbientGain(): number {
    // Keep ambient pad gentle & relaxing so it enhances atmosphere without distracting from work
    return scaleVol(this.volumePercent, 0.085);
  }

  private triggerNextChord(): void {
    const ctx = getPs4AudioContext();
    if (!ctx || !this.filterNode || !this.running) return;

    const chord = this.chords[this.chordIndex % this.chords.length];
    this.chordIndex = (this.chordIndex + 1) % this.chords.length;

    const now = ctx.currentTime + 0.05;
    const duration = 9.4;

    chord.forEach((freq, idx) => {
      if (!this.filterNode) return;
      const osc = ctx.createOscillator();
      const detuneOsc = ctx.createOscillator();
      const voiceGain = ctx.createGain();

      osc.type = 'sine';
      detuneOsc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      detuneOsc.frequency.setValueAtTime(freq, now);
      detuneOsc.detune.setValueAtTime(idx % 2 === 0 ? 4.2 : -4.2, now);

      const subMix = ctx.createGain();
      subMix.gain.setValueAtTime(0.14, now);

      const peak = idx === 0 ? 0.34 : 0.22 / Math.sqrt(idx + 0.6);
      voiceGain.gain.setValueAtTime(0.0003, now);
      voiceGain.gain.linearRampToValueAtTime(peak, now + 3.2);
      voiceGain.gain.linearRampToValueAtTime(peak * 0.85, now + 6.4);
      voiceGain.gain.exponentialRampToValueAtTime(0.0003, now + duration);

      osc.connect(voiceGain);
      detuneOsc.connect(subMix);
      subMix.connect(voiceGain);
      voiceGain.connect(this.filterNode);

      this.activeOscs.add(osc);
      this.activeOscs.add(detuneOsc);

      osc.onended = () => {
        this.activeOscs.delete(osc);
        try {
          osc.disconnect();
          voiceGain.disconnect();
        } catch {
          // ignore
        }
      };
      detuneOsc.onended = () => {
        this.activeOscs.delete(detuneOsc);
        try {
          detuneOsc.disconnect();
          subMix.disconnect();
        } catch {
          // ignore
        }
      };

      osc.start(now);
      detuneOsc.start(now);
      osc.stop(now + duration + 0.1);
      detuneOsc.stop(now + duration + 0.1);
    });
  }
}

export const ps4AmbientMusic = new Ps4AmbientMusicEngine();
