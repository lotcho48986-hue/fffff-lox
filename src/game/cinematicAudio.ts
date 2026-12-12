import {
  OPENING_VOICE_CUES,
  type CinematicLanguage,
  type CinematicVoiceCue,
  type OpeningSceneDef,
} from './openingCinematicData';

type MusicMood = OpeningSceneDef['musicMood'];

interface ActiveVoicesState {
  sources: Set<AudioBufferSourceNode>;
  htmlAudios: Set<HTMLAudioElement>;
  scheduledNodes: Set<AudioNode>;
}

const MOOD_SCALES: Record<MusicMood, { root: number; notes: number[]; tempoSec: number; tension: number }> = {
  ethereal_dawn: { root: 146.83, notes: [146.83, 220.0, 261.63, 293.66, 329.63, 440.0], tempoSec: 1.4, tension: 0.2 },
  four_forces: { root: 174.61, notes: [174.61, 220.0, 261.63, 349.23, 392.0, 523.25], tempoSec: 1.1, tension: 0.48 },
  malakor_omen: { root: 110.0, notes: [110.0, 130.81, 155.56, 164.81, 220.0], tempoSec: 1.25, tension: 0.72 },
  shattering: { root: 98.0, notes: [98.0, 116.54, 138.59, 146.83, 196.0], tempoSec: 0.72, tension: 0.96 },
  dark_age: { root: 130.81, notes: [130.81, 155.56, 196.0, 207.65, 261.63], tempoSec: 1.65, tension: 0.56 },
  ancient_hope: { root: 164.81, notes: [164.81, 196.0, 246.94, 293.66, 329.63], tempoSec: 1.5, tension: 0.34 },
  awakening: { root: 196.0, notes: [196.0, 246.94, 293.66, 392.0, 440.0, 587.33], tempoSec: 1.15, tension: 0.55 },
  title_climax: { root: 146.83, notes: [146.83, 220.0, 293.66, 369.99, 440.0, 587.33], tempoSec: 0.9, tension: 0.9 },
};

export class OpeningCinematicAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private reverbDelayL: DelayNode | null = null;
  private reverbDelayR: DelayNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private active = false;
  private language: CinematicLanguage = 'en';
  private currentMood: MusicMood | null = null;
  private musicAccum = 0;
  private chordStep = 0;
  private lastVoiceEndTime = 0;

  private readonly decodedBuffers = new Map<string, AudioBuffer>();
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
  private readonly firedCues = new Set<string>();
  private readonly firedSceneEvents = new Set<string>();

  private readonly runtime: ActiveVoicesState = {
    sources: new Set(),
    htmlAudios: new Set(),
    scheduledNodes: new Set(),
  };

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.92, this.ctx.currentTime, 0.04);
    }
    for (const el of this.runtime.htmlAudios) {
      el.muted = muted;
    }
  }

  setLanguage(lang: CinematicLanguage): void {
    if (this.language === lang) return;
    this.language = lang;
    this.preloadAllCues(lang);
  }

  start(language: CinematicLanguage, muted: boolean): void {
    this.stopAll();
    this.active = true;
    this.language = language;
    this.muted = muted;
    this.musicAccum = 0.7; // trigger opening chord immediately
    this.chordStep = 0;
    this.currentMood = null;
    this.lastVoiceEndTime = 0;
    this.firedCues.clear();
    this.firedSceneEvents.clear();

    this.ensureGraph();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 0.92, this.ctx.currentTime);
    }
    this.preloadAllCues(language);
  }

  private ensureGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 3.2;
      comp.connect(ctx.destination);

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.92;
      this.masterGain.connect(comp);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0.42;
      this.musicBus.connect(this.masterGain);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.56;
      this.sfxBus.connect(this.masterGain);

      this.voiceBus = ctx.createGain();
      this.voiceBus.gain.value = 1.0;
      this.voiceBus.connect(this.masterGain);

      // Subtle atmospheric cathedral echo send for Malakor & Mysterious Voice
      this.reverbDelayL = ctx.createDelay(1.0);
      this.reverbDelayR = ctx.createDelay(1.0);
      this.reverbDelayL.delayTime.value = 0.19;
      this.reverbDelayR.delayTime.value = 0.29;
      const fbL = ctx.createGain();
      const fbR = ctx.createGain();
      fbL.gain.value = 0.28;
      fbR.gain.value = 0.24;
      const echoFilter = ctx.createBiquadFilter();
      echoFilter.type = 'lowpass';
      echoFilter.frequency.value = 2200;
      this.reverbDelayL.connect(fbL).connect(this.reverbDelayR);
      this.reverbDelayR.connect(fbR).connect(this.reverbDelayL);
      this.reverbDelayL.connect(echoFilter);
      this.reverbDelayR.connect(echoFilter);
      echoFilter.connect(this.masterGain);

      // Build soft filtered noise buffer for wind, water, embers & rumble
      const len = Math.floor(ctx.sampleRate * 2.0);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getCueUrl(clipId: string, lang: CinematicLanguage): string {
    return lang === 'en'
      ? `/audio/intro/${clipId}.wav`
      : `/api/cinematic/voice?clipId=${encodeURIComponent(clipId)}&lang=${lang}`;
  }

  private preloadAllCues(lang: CinematicLanguage): void {
    // Prioritize early cues first so Scene 1 starts instantaneously
    for (const cue of OPENING_VOICE_CUES) {
      void this.loadCueBuffer(cue.id, lang);
    }
  }

  private async loadCueBuffer(clipId: string, lang: CinematicLanguage): Promise<AudioBuffer | null> {
    const key = `${clipId}:${lang}`;
    const cached = this.decodedBuffers.get(key);
    if (cached) return cached;

    const inflight = this.pendingLoads.get(key);
    if (inflight) return inflight;

    const task = (async () => {
      try {
        const res = await fetch(this.getCueUrl(clipId, lang));
        if (!res.ok) {
          // Graceful fallback to studio English WAV if localized synthesis is rate-limited/unavailable
          if (lang !== 'en') {
            return this.loadCueBuffer(clipId, 'en');
          }
          return null;
        }
        const arr = await res.arrayBuffer();
        const ctx = this.ensureGraph();
        if (!ctx) return null;
        const audioBuf = await ctx.decodeAudioData(arr.slice(0));
        this.decodedBuffers.set(key, audioBuf);
        return audioBuf;
      } catch {
        return null;
      } finally {
        this.pendingLoads.delete(key);
      }
    })();

    this.pendingLoads.set(key, task);
    return task;
  }

  update(dt: number, elapsed: number, scene: OpeningSceneDef): void {
    if (!this.active) return;
    const ctx = this.ensureGraph();

    if (scene.musicMood !== this.currentMood) {
      this.currentMood = scene.musicMood;
      this.musicAccum = MOOD_SCALES[scene.musicMood].tempoSec * 0.85;
      this.triggerSceneTransitionStinger(scene);
    }

    // Schedule orchestral harmonic swells & rhythmic percussion
    if (ctx && ctx.state === 'running' && !this.muted) {
      const cfg = MOOD_SCALES[scene.musicMood];
      this.musicAccum += dt;
      if (this.musicAccum >= cfg.tempoSec) {
        this.musicAccum -= cfg.tempoSec;
        this.scheduleOrchestralPhrase(ctx, scene.musicMood, this.chordStep++);
      }

      // Smooth music ducking while speech plays
      if (this.musicBus) {
        const isSpeaking = ctx.currentTime < this.lastVoiceEndTime;
        const targetMusicGain = isSpeaking ? 0.21 : scene.musicMood === 'title_climax' ? 0.56 : 0.42;
        this.musicBus.gain.setTargetAtTime(targetMusicGain, ctx.currentTime, 0.18);
      }

      // Fade out cleanly near the end of Scene 8
      if (elapsed > 155.8 && this.masterGain) {
        const tail = Math.max(0, 1 - (elapsed - 155.8) / 2.6);
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : tail * 0.92, ctx.currentTime, 0.08);
      }
    }

    // Trigger scene-specific dramatic foley cues
    this.checkSceneSfx(elapsed);

    // Trigger voice cues when their startTime is crossed
    for (const cue of OPENING_VOICE_CUES) {
      if (this.firedCues.has(cue.id)) continue;
      if (elapsed >= cue.startTime && elapsed < cue.endTime + 1.0) {
        this.firedCues.add(cue.id);
        void this.playVoiceCue(cue);
      }
    }
  }

  private async playVoiceCue(cue: CinematicVoiceCue): Promise<void> {
    if (!this.active) return;
    const lang = this.language;
    const buf = await this.loadCueBuffer(cue.id, lang);
    if (!this.active) return;

    const ctx = this.ensureGraph();
    if (buf && ctx && this.voiceBus) {
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      if (!this.active) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const gain = ctx.createGain();
      gain.gain.value =
        cue.speaker === 'Malakor the Eternal' ? 1.18 : cue.speaker === 'Mysterious Voice' ? 1.12 : 1.08;
      src.connect(gain);
      gain.connect(this.voiceBus);

      // Ethereal reverb send for Malakor & Mysterious Voice
      if (
        (cue.speaker === 'Malakor the Eternal' || cue.speaker === 'Mysterious Voice') &&
        this.reverbDelayL
      ) {
        const send = ctx.createGain();
        send.gain.value = cue.speaker === 'Mysterious Voice' ? 0.34 : 0.22;
        gain.connect(send).connect(this.reverbDelayL);
      }

      this.lastVoiceEndTime = Math.max(this.lastVoiceEndTime, ctx.currentTime + buf.duration);
      this.runtime.sources.add(src);
      src.onended = () => {
        this.runtime.sources.delete(src);
        try {
          gain.disconnect();
        } catch {
          // ignore
        }
      };
      src.start(ctx.currentTime);
      return;
    }

    // Fallback to HTMLAudioElement if WebAudio buffer wasn't decoded yet
    const el = new Audio(this.getCueUrl(cue.id, lang));
    el.muted = this.muted;
    el.volume = 0.96;
    this.runtime.htmlAudios.add(el);
    el.onended = () => this.runtime.htmlAudios.delete(el);
    el.onerror = () => this.runtime.htmlAudios.delete(el);
    el.play().catch(() => {
      this.runtime.htmlAudios.delete(el);
    });
  }

  private scheduleOrchestralPhrase(ctx: AudioContext, mood: MusicMood, step: number): void {
    if (!this.musicBus) return;
    const cfg = MOOD_SCALES[mood];
    const now = ctx.currentTime;
    const dur = cfg.tempoSec * 1.45;
    const chordDeg = step % cfg.notes.length;
    const rootFreq = cfg.root * (step % 4 === 2 ? 0.8909 : step % 4 === 3 ? 1.122 : 1.0);

    // 1. Warm / dark string ensemble pad
    const stringRatios = mood === 'malakor_omen' || mood === 'shattering' ? [1, 1.189, 1.498] : [1, 1.5, 2.0];
    for (const r of stringRatios) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(rootFreq * r * (1 + (Math.random() - 0.5) * 0.004), now);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(mood === 'title_climax' ? 2400 : 1250, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.055 * (0.65 + cfg.tension * 0.45), now + dur * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(filter).connect(g).connect(this.musicBus);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    }

    // 2. Sub contrabass foundation
    const bass = ctx.createOscillator();
    bass.type = 'triangle';
    bass.frequency.setValueAtTime(rootFreq * 0.5, now);
    const bassG = ctx.createGain();
    bassG.gain.setValueAtTime(0.0001, now);
    bassG.gain.linearRampToValueAtTime(0.11, now + 0.14);
    bassG.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    bass.connect(bassG).connect(this.musicBus);
    bass.start(now);
    bass.stop(now + dur + 0.05);

    // 3. Delicate harp / chime motif on ethereal, hope, awakening, and title climax
    if (mood === 'ethereal_dawn' || mood === 'ancient_hope' || mood === 'awakening' || mood === 'title_climax') {
      const note = cfg.notes[chordDeg];
      const harp = ctx.createOscillator();
      harp.type = 'sine';
      harp.frequency.setValueAtTime(note * 2, now + 0.12);
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.0001, now + 0.12);
      hg.gain.linearRampToValueAtTime(0.065, now + 0.16);
      hg.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
      harp.connect(hg).connect(this.musicBus);
      harp.start(now + 0.12);
      harp.stop(now + 1.2);
    }

    // 4. Cinematic horn & timpani weight during tension/climax scenes
    if (cfg.tension >= 0.48) {
      const brassFreq = cfg.notes[chordDeg] * (mood === 'title_climax' ? 1.0 : 0.75);
      const brass = ctx.createOscillator();
      brass.type = 'sawtooth';
      brass.frequency.setValueAtTime(brassFreq, now);
      const bf = ctx.createBiquadFilter();
      bf.type = 'lowpass';
      bf.frequency.setValueAtTime(340, now);
      bf.frequency.exponentialRampToValueAtTime(1450 * cfg.tension, now + 0.28);
      bf.frequency.exponentialRampToValueAtTime(420, now + dur * 0.9);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, now);
      bg.gain.linearRampToValueAtTime(0.075 * cfg.tension, now + 0.22);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      brass.connect(bf).connect(bg).connect(this.musicBus);
      brass.start(now);
      brass.stop(now + dur + 0.05);

      // Deep orchestral timpani pulse
      this.playImpactDrum(now, 0.14 * cfg.tension, mood === 'shattering' ? 46 : 58);
    }
  }

  private triggerSceneTransitionStinger(scene: OpeningSceneDef): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted || !this.sfxBus) return;
    const now = ctx.currentTime;
    if (scene.sceneNumber === 1) {
      this.playWindSweep(now, 4.2, 220, 480, 0.08);
    } else if (scene.sceneNumber === 3) {
      this.playImpactDrum(now, 0.22, 48);
    } else if (scene.sceneNumber === 4) {
      this.playCataclysmBoom(now);
    } else if (scene.sceneNumber === 6) {
      this.playWindSweep(now, 3.0, 140, 290, 0.06);
    } else if (scene.sceneNumber === 8) {
      this.playImpactDrum(now, 0.24, 52);
      this.playWindSweep(now, 2.8, 320, 960, 0.09);
    }
  }

  private checkSceneSfx(elapsed: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted || !this.sfxBus) return;

    const once = (key: string, time: number, fn: () => void) => {
      if (!this.firedSceneEvents.has(key) && elapsed >= time) {
        this.firedSceneEvents.add(key);
        fn();
      }
    };

    // Scene 2: Four elemental resonances (Fire, Air, Stone, Water)
    once('el_fire', 17.8, () => this.playWindSweep(ctx.currentTime, 1.8, 160, 520, 0.11));
    once('el_air', 23.4, () => this.playWindSweep(ctx.currentTime, 2.1, 680, 1650, 0.09));
    once('el_stone', 29.1, () => this.playImpactDrum(ctx.currentTime, 0.25, 42));
    once('el_water', 34.9, () => this.playWindSweep(ctx.currentTime, 2.2, 420, 920, 0.09));

    // Scene 4: Shattering explosions & lightning strikes
    once('boom_1', 72.4, () => this.playCataclysmBoom(ctx.currentTime));
    once('boom_2', 74.8, () => this.playImpactDrum(ctx.currentTime, 0.28, 38));
    once('boom_3', 80.2, () => this.playCataclysmBoom(ctx.currentTime));

    // Scene 7: Awakening chime when runes ignite Hero's hand & eyes open
    once('awaken_chime', 127.6, () => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.09, ctx.currentTime + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 2.4);
      osc.connect(g).connect(this.sfxBus!);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 2.45);
    });

    // Scene 8: Grand Title Reveal impact
    once('title_impact', 147.8, () => {
      this.playImpactDrum(ctx.currentTime, 0.3, 44);
    });
  }

  private playImpactDrum(when: number, peak: number, startFreq: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq * 1.9, when);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, startFreq * 0.6), when + 0.42);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.65);
    osc.connect(g).connect(this.sfxBus);
    osc.start(when);
    osc.stop(when + 0.7);
  }

  private playWindSweep(
    when: number,
    dur: number,
    freqA: number,
    freqB: number,
    peak: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.6;
    f.frequency.setValueAtTime(freqA, when);
    f.frequency.exponentialRampToValueAtTime(freqB, when + dur * 0.65);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(when);
    src.stop(when + dur + 0.05);
  }

  private playCataclysmBoom(when: number): void {
    this.playImpactDrum(when, 0.32, 40);
    this.playWindSweep(when, 2.4, 900, 120, 0.14);
  }

  stopAll(): void {
    this.active = false;
    this.currentMood = null;
    this.lastVoiceEndTime = 0;

    for (const src of this.runtime.sources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.runtime.sources.clear();

    for (const el of this.runtime.htmlAudios) {
      try {
        el.pause();
        el.src = '';
      } catch {
        // ignore
      }
    }
    this.runtime.htmlAudios.clear();

    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
    }
  }

  dispose(): void {
    this.stopAll();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.decodedBuffers.clear();
  }
}
