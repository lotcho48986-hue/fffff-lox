import type { ElementType, ReactionType } from './types';

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.buildNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private jitter(): number {
    return 0.92 + Math.random() * 0.16;
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private playNoise(
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    gainPeak: number,
    delay = 0,
  ): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.03, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  private playTone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainPeak: number,
    delay = 0,
  ): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), t0 + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.02, duration * 0.18));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  playElementSwitch(element: ElementType): void {
    const j = this.jitter();
    if (element === 'fire') {
      this.playTone('triangle', 260 * j, 415 * j, 0.18, 0.08);
      this.playNoise(0.16, 'bandpass', 700, 1800, 2.2, 0.06);
    } else if (element === 'air') {
      this.playTone('sine', 520 * j, 880 * j, 0.2, 0.07);
      this.playNoise(0.18, 'bandpass', 1400, 3200, 3.2, 0.05);
    } else if (element === 'stone') {
      this.playTone('triangle', 150 * j, 82 * j, 0.2, 0.11);
      this.playNoise(0.12, 'lowpass', 620, 180, 1.0, 0.07);
    } else {
      this.playTone('sine', 392 * j, 587 * j, 0.22, 0.08);
      this.playTone('sine', 587 * j, 784 * j, 0.16, 0.05, 0.04);
    }
  }

  playCast(element: ElementType, power: 'primary' | 'burst' | 'ultimate'): void {
    const j = this.jitter();
    const scale = power === 'ultimate' ? 1.5 : power === 'burst' ? 1.2 : 0.9;
    const dur = power === 'ultimate' ? 0.56 : power === 'burst' ? 0.36 : 0.21;

    if (element === 'fire') {
      this.playNoise(dur, 'bandpass', 920 * j, 260, 1.3, 0.12 * scale);
      this.playNoise(dur * 0.65, 'highpass', 2400 * j, 1400, 2.1, 0.055 * scale, 0.02);
      this.playTone('sawtooth', 175 * j, 58, dur * 0.85, 0.07 * scale);
      if (power !== 'primary') {
        this.playNoise(dur * 1.15, 'lowpass', 520, 120, 0.8, 0.11 * scale, 0.05);
      }
    } else if (element === 'air') {
      this.playNoise(dur, 'bandpass', 1100 * j, 3400 * j, 3.6, 0.1 * scale);
      this.playTone('sine', 640 * j, 290 * j, dur * 0.7, 0.06 * scale);
      this.playTone('sine', 1280 * j, 820 * j, dur * 0.5, 0.032 * scale, 0.02);
      if (power !== 'primary') {
        this.playNoise(dur * 1.25, 'highpass', 1600, 650, 2.0, 0.08 * scale, 0.06);
      }
    } else if (element === 'stone') {
      this.playTone('triangle', 135 * j, 42, dur * 0.95, 0.14 * scale);
      this.playNoise(dur * 0.9, 'lowpass', 760 * j, 160, 1.1, 0.12 * scale);
      this.playNoise(0.11, 'bandpass', 1450 * j, 520, 1.4, 0.065 * scale, 0.03);
      if (power === 'ultimate') {
        this.playTone('sawtooth', 90, 32, 0.65, 0.11, 0.04);
      }
    } else {
      this.playNoise(dur, 'bandpass', 620 * j, 2400 * j, 2.8, 0.11 * scale);
      this.playTone('sine', 310 * j, 620 * j, dur * 0.65, 0.07 * scale);
      this.playTone('sine', 520 * j, 260 * j, dur * 0.75, 0.05 * scale, 0.05);
      this.playTone('sine', 840 * j, 1180 * j, 0.11, 0.04 * scale, 0.04);
    }
  }

  playImpact(element: ElementType, heavy: boolean): void {
    const j = this.jitter();
    const g = heavy ? 0.14 : 0.085;
    if (element === 'fire') {
      this.playTone('triangle', 140 * j, 44, heavy ? 0.28 : 0.15, g);
      this.playNoise(heavy ? 0.34 : 0.18, 'lowpass', 1100, 180, 1.0, g);
      this.playNoise(0.12, 'highpass', 2600, 1100, 1.6, g * 0.45, 0.02);
    } else if (element === 'air') {
      this.playNoise(heavy ? 0.24 : 0.13, 'bandpass', 2200 * j, 750, 2.4, g);
      this.playTone('sine', 780 * j, 340, 0.12, g * 0.65);
    } else if (element === 'stone') {
      this.playTone('triangle', 112 * j, 34, heavy ? 0.32 : 0.18, g * 1.2);
      this.playNoise(heavy ? 0.28 : 0.14, 'lowpass', 920, 140, 0.9, g);
    } else {
      this.playNoise(heavy ? 0.32 : 0.18, 'bandpass', 1400 * j, 520, 1.7, g);
      this.playTone('sine', 420 * j, 190, 0.16, g * 0.7);
      this.playTone('sine', 690 * j, 960 * j, 0.11, g * 0.42, 0.02);
    }
  }

  playReaction(type: ReactionType): void {
    if (type === 'vaporize') {
      this.playNoise(0.45, 'highpass', 1800, 4200, 1.5, 0.13);
      this.playTone('triangle', 440, 660, 0.26, 0.09);
    } else if (type === 'firestorm') {
      this.playNoise(0.5, 'bandpass', 600, 2200, 1.8, 0.15);
      this.playTone('sawtooth', 220, 440, 0.3, 0.08);
    } else if (type === 'shatter') {
      this.playTone('triangle', 980, 1480, 0.18, 0.1);
      this.playTone('triangle', 1320, 620, 0.24, 0.08, 0.03);
      this.playNoise(0.22, 'highpass', 2400, 1200, 1.2, 0.12);
    } else {
      this.playTone('triangle', 160, 36, 0.44, 0.18);
      this.playNoise(0.36, 'lowpass', 950, 120, 0.9, 0.15);
    }
  }

  playDash(element: ElementType): void {
    const j = this.jitter();
    const f0 = element === 'air' ? 1400 : element === 'water' ? 880 : element === 'fire' ? 680 : 380;
    this.playNoise(0.2, 'bandpass', f0 * j, f0 * 2.1, 2.2, 0.09);
  }

  playFootstep(): void {
    const j = this.jitter();
    this.playNoise(0.045, 'lowpass', 340 * j, 120, 1.0, 0.035);
  }

  playJump(land: boolean): void {
    const j = this.jitter();
    if (land) {
      this.playTone('triangle', 110 * j, 52, 0.09, 0.07);
      this.playNoise(0.08, 'lowpass', 420, 140, 1.0, 0.05);
    } else {
      this.playTone('sine', 200 * j, 340 * j, 0.11, 0.055);
    }
  }

  playBotTelegraph(): void {
    this.playTone('triangle', 320, 620, 0.24, 0.06);
  }

  playBotKo(): void {
    this.playTone('triangle', 340, 92, 0.34, 0.11);
    this.playNoise(0.26, 'bandpass', 900, 260, 1.4, 0.09, 0.03);
  }

  playPlayerHurt(): void {
    this.playTone('sawtooth', 165, 68, 0.22, 0.12);
    this.playNoise(0.16, 'lowpass', 580, 160, 1.0, 0.1);
  }

  playLookToggle(): void {
    this.playTone('sine', 440, 660, 0.14, 0.06);
    this.playTone('sine', 660, 880, 0.16, 0.045, 0.04);
  }

  playBlock(): void {
    const j = this.jitter();
    this.playTone('triangle', 280 * j, 160 * j, 0.14, 0.11);
    this.playNoise(0.11, 'bandpass', 1200, 520, 2.0, 0.08);
  }

  playParry(): void {
    this.playTone('triangle', 740, 1480, 0.24, 0.14);
    this.playTone('sine', 1110, 1760, 0.28, 0.1, 0.03);
    this.playNoise(0.18, 'highpass', 2200, 4200, 1.8, 0.09);
  }

  playElixir(): void {
    this.playTone('sine', 360, 540, 0.22, 0.09);
    this.playTone('sine', 540, 720, 0.24, 0.09, 0.08);
    this.playTone('sine', 720, 960, 0.28, 0.08, 0.16);
  }

  playCheckpoint(): void {
    this.playTone('sine', 293.66, 440, 0.36, 0.09);
    this.playTone('sine', 440, 587.33, 0.42, 0.085, 0.12);
    this.playTone('triangle', 587.33, 880, 0.55, 0.08, 0.26);
  }

  playLevelUp(): void {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      this.playTone('triangle', n, n * 1.01, 0.32, 0.095, idx * 0.09);
    });
  }

  playQuestComplete(): void {
    const notes = [329.63, 440, 523.25, 659.25];
    notes.forEach((n, idx) => {
      this.playTone('sine', n, n * 1.005, 0.36, 0.09, idx * 0.1);
    });
  }

  playBossRoar(): void {
    this.playTone('sawtooth', 125, 42, 0.78, 0.16);
    this.playTone('triangle', 84, 34, 0.92, 0.18, 0.06);
    this.playNoise(0.85, 'lowpass', 720, 150, 1.4, 0.14);
  }

  playAwakeningFanfare(element: 'water' | 'air' | 'stone'): void {
    if (element === 'water') {
      // Cascading celesta & ocean choir pad (Dorian ninth resolution)
      const arp = [293.66, 349.23, 440, 523.25, 659.25, 880];
      arp.forEach((n, idx) => {
        this.playTone('sine', n, n * 1.004, 0.85, 0.085, idx * 0.11);
      });
      this.playTone('triangle', 146.83, 146.83, 2.4, 0.1, 0.05);
      this.playTone('sine', 220, 220, 2.3, 0.08, 0.25);
      this.playNoise(1.6, 'bandpass', 480, 1600, 2.4, 0.075, 0.1);
    } else if (element === 'air') {
      // Soaring open-fifth wind & flute hymn
      const notes = [329.63, 493.88, 659.25, 987.77, 1318.51];
      notes.forEach((n, idx) => {
        this.playTone('sine', n * 0.99, n, 0.95, 0.08, idx * 0.13);
      });
      this.playTone('triangle', 164.81, 246.94, 2.2, 0.085, 0.08);
      this.playNoise(1.9, 'bandpass', 900, 3200, 3.0, 0.075, 0.05);
    } else {
      // Deep tectonic horn & monolith chime resolution
      const notes = [110, 164.81, 220, 329.63, 440, 659.25];
      notes.forEach((n, idx) => {
        this.playTone(idx < 2 ? 'sawtooth' : 'triangle', n, n * 1.003, 1.1, idx < 2 ? 0.11 : 0.085, idx * 0.14);
      });
      this.playNoise(0.95, 'lowpass', 580, 120, 1.1, 0.14, 0.04);
      this.playNoise(0.55, 'highpass', 1800, 900, 1.4, 0.07, 0.65);
    }
  }

  playCrystalShatter(element: ElementType, remaining: number): void {
    const pitchBoost = (3 - remaining) * 140;
    this.playImpact(element, true);
    this.playTone('sine', 660 + pitchBoost, 1320 + pitchBoost, 0.32, 0.1);
    this.playTone('triangle', 880 + pitchBoost, 1760 + pitchBoost, 0.36, 0.08, 0.04);
  }

  playDialogueBlip(): void {
    const j = this.jitter();
    this.playTone('sine', 380 * j, 460 * j, 0.06, 0.035);
  }

  playPlayerDeath(): void {
    this.playTone('sawtooth', 180, 48, 0.95, 0.15);
    this.playTone('triangle', 146.83, 55, 1.15, 0.14, 0.12);
    this.playNoise(0.75, 'lowpass', 520, 110, 1.0, 0.11);
  }

  dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
