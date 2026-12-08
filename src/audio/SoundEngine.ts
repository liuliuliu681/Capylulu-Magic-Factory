import { collectorThemeFor, type CollectorCardTheme } from '../ui/CollectorCardThemes';
import { dreamThemeFor, type DreamCardTheme } from '../ui/DreamCardThemes';
import type { CardCatalogItem } from '../cards/types';
import type { WorkshopThemeName } from '../scene/WorkshopTheme';
import type { AlbumSound } from '../ui/CollectionModal';
import type { WorkshopSurpriseId } from '../scene/WorkshopSurprises';
import { WorkshopScore } from './WorkshopScore';

/**
 * Procedural Web Audio API sound & cozy ambient music-box engine.
 * Synthesizes warm toy sound effects, card reveal chimes, and gentle optional BGM
 * with zero external copyrighted audio files and safe headless fallbacks.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private score: WorkshopScore | null = null;
  private foley: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.72;
  private bgmEnabled = true;
  private ambienceEnabled = true;
  private snowAmbience = false;
  private sfxEnabled = true;
  private hidden = false;
  private theme: WorkshopThemeName = 'day';
  private scoreEmphasis = 1;
  private lastRollTickTime = 0;

  get isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  isBgmEnabled(): boolean {
    return this.bgmEnabled;
  }

  setMuted(mute: boolean): void {
    this.muted = mute;
    this.syncMasterGain();
  }

  setVolume(vol01: number): void {
    this.volume = Math.max(0, Math.min(1, vol01));
    this.syncMasterGain();
  }

  setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    this.score?.configure(this.bgmEnabled, this.ambienceEnabled);
  }

  setAmbienceEnabled(enabled: boolean): void {
    this.ambienceEnabled = enabled;
    this.score?.configure(this.bgmEnabled, this.ambienceEnabled);
  }

  setSnowAmbience(enabled: boolean): void {
    this.snowAmbience = enabled;
    this.score?.setSnowAmbience(enabled);
  }

  setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    if (this.ctx) this.sfxGain?.gain.setTargetAtTime(enabled ? 1 : 0, this.ctx.currentTime, .03);
  }

  setTheme(theme: WorkshopThemeName, immediate: boolean): void {
    this.theme = theme;
    this.score?.setTheme(theme, immediate);
  }

  setScoreEmphasis(level: number): void {
    this.scoreEmphasis = level;
    this.score?.setEmphasis(level);
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    const change = hidden ? this.ctx.suspend() : this.ctx.resume();
    void change.catch(() => {});
  }

  private syncMasterGain(): void {
    if (this.masterGain && this.ctx) {
      const target = this.muted ? 0 : 0.45 * this.volume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Must be called on user gesture; fails safely in headless/restricted browsers. */
  unlock(withScore = true): void {
    if (this.hidden) return;
    try {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (withScore) this.score?.start();
    } catch {
      // Safe no-op
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.45 * this.volume;
    this.masterGain.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxEnabled ? 1 : 0;
    this.sfxGain.connect(this.masterGain);
    this.score = new WorkshopScore(this.ctx, this.masterGain);
    this.score.setTheme(this.theme, true);
    this.score.configure(this.bgmEnabled, this.ambienceEnabled);
    this.score.setSnowAmbience(this.snowAmbience);
    this.score.setEmphasis(this.scoreEmphasis);

    // Silky 1.3s music-box room impulse
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * 1.3);
    const impulse = this.ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.8) * 0.28;
      }
    }
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = impulse;
    const wetGain = this.ctx.createGain();
    wetGain.gain.value = 0.28;
    this.reverbNode.connect(wetGain);
    wetGain.connect(this.sfxGain);

    return this.ctx;
  }

  private playTone(opts: {
    freq: number;
    endFreq?: number;
    type?: OscillatorType;
    duration: number;
    gain: number;
    delay?: number;
    wet?: boolean;
  }): void {
    if (this.muted || !this.sfxEnabled || this.hidden || this.volume <= 0.001) return;
    try {
      const ctx = this.ctx;
      if (!ctx || !this.sfxGain || ctx.state === 'closed') return;
      const start = ctx.currentTime + (opts.delay ?? 0);
      const osc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = opts.type ?? 'sine';
      osc.frequency.setValueAtTime(opts.freq, start);
      if (opts.endFreq) {
        osc.frequency.exponentialRampToValueAtTime(opts.endFreq, start + opts.duration);
      }

      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(opts.gain, start + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);

      osc.connect(env);
      env.connect(this.sfxGain);
      if (opts.wet !== false && this.reverbNode) {
        env.connect(this.reverbNode);
      }

      osc.start(start);
      osc.stop(start + opts.duration + 0.03);
      osc.onended = () => { osc.disconnect(); env.disconnect(); };
    } catch {
      // Safe no-op
    }
  }

  playUiClick(): void {
    this.playTone({ freq: 880, endFreq: 1180, type: 'sine', duration: 0.075, gain: 0.08, wet: false });
  }

  playCoinInsert(): void {
    this.playTone({ freq: 1568, endFreq: 2093, type: 'triangle', duration: 0.14, gain: 0.25 });
    this.playTone({ freq: 2349, type: 'sine', duration: 0.36, gain: 0.16, delay: 0.04 });
    this.playTone({ freq: 1046.5, type: 'sine', duration: 0.42, gain: 0.12, delay: 0.12 });
  }

  playRollTick(speed01: number): void {
    if (this.muted) return;
    const now = performance.now();
    const minInterval = 135 - speed01 * 45;
    if (now - this.lastRollTickTime < minInterval) return;
    this.lastRollTickTime = now;

    const pitch = 680 + speed01 * 280 + (Math.random() - 0.5) * 40;
    this.playTone({ freq: pitch, endFreq: pitch * 0.85, type: 'triangle', duration: 0.048, gain: 0.052, wet: false });
  }

  playContraption(index: 0 | 1 | 2 | 3): void {
    switch (index) {
      case 0:
        this.playTone({ freq: 1046.5, type: 'sine', duration: 0.28, gain: 0.16 });
        this.playTone({ freq: 1318.5, type: 'sine', duration: 0.3, gain: 0.14, delay: 0.06 });
        this.playTone({ freq: 1568.0, type: 'sine', duration: 0.34, gain: 0.14, delay: 0.12 });
        break;
      case 1:
        this.playTone({ freq: 784, endFreq: 1175, type: 'sine', duration: 0.18, gain: 0.18 });
        this.playTone({ freq: 988, endFreq: 1480, type: 'sine', duration: 0.2, gain: 0.15, delay: 0.09 });
        break;
      case 2:
        this.playTone({ freq: 1174.66, type: 'sine', duration: 0.78, gain: 0.2 });
        this.playTone({ freq: 2349.32, type: 'sine', duration: 0.52, gain: 0.09 });
        this.playTone({ freq: 3520, type: 'sine', duration: 0.3, gain: 0.04 });
        break;
      case 3:
        this.playTone({ freq: 523.25, endFreq: 783.99, type: 'triangle', duration: 0.26, gain: 0.14 });
        this.playTone({ freq: 1760, type: 'sine', duration: 0.55, gain: 0.15, delay: 0.08 });
        break;
    }
  }

  playCoinDropBounce(bounceIndex: 0 | 1 | 2): void {
    const freqs = [1396.9, 1661.2, 1975.5];
    const gains = [0.2, 0.13, 0.07];
    this.playTone({ freq: freqs[bounceIndex], type: 'triangle', duration: 0.22 - bounceIndex * 0.04, gain: gains[bounceIndex] });
  }

  playMagicCharge(durationSec: number): void {
    const notes = [523.25, 587.33, 659.25, 783.99, 987.77, 1046.5, 1318.5, 1568.0];
    const step = (durationSec * 0.82) / notes.length;
    notes.forEach((f, i) => {
      this.playTone({
        freq: f,
        type: 'sine',
        duration: 0.55,
        gain: 0.095 + i * 0.012,
        delay: i * step
      });
    });
  }

  playMagicBurst(tier: 1 | 2 | 3): void {
    if (tier === 1) {
      this.playTone({ freq: 783.99, type: 'sine', duration: 0.5, gain: 0.18 });
      this.playTone({ freq: 1174.66, type: 'triangle', duration: 0.45, gain: 0.12, delay: 0.03 });
    } else if (tier === 2) {
      this.playTone({ freq: 880.0, type: 'sine', duration: 0.65, gain: 0.2 });
      this.playTone({ freq: 1318.5, type: 'sine', duration: 0.6, gain: 0.16, delay: 0.04 });
      this.playTone({ freq: 1760.0, type: 'triangle', duration: 0.5, gain: 0.1, delay: 0.07 });
    } else {
      const chord = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98, 2093.0, 2637.02, 3135.96];
      chord.forEach((freq, idx) => {
        this.playTone({
          freq,
          type: idx < 2 ? 'triangle' : 'sine',
          duration: 1.35 - idx * 0.07,
          gain: 0.15 - idx * 0.011,
          delay: idx * 0.032
        });
      });
    }
  }

  playRewardLatch(): void {
    this.playTone({ freq: 820, endFreq: 425, type: 'triangle', duration: 0.085, gain: 0.205, wet: false });
    this.playTone({ freq: 455, endFreq: 690, type: 'sine', duration: 0.19, gain: 0.12, delay: 0.08 });
    this.playTone({ freq: 1348, type: 'sine', duration: 0.30, gain: 0.065, delay: 0.22 });
  }

  playCardFlip(): void {
    this.playTone({ freq: 620, endFreq: 1240, type: 'sine', duration: 0.16, gain: 0.148 });
    this.playTone({ freq: 1568, type: 'sine', duration: 0.25, gain: 0.1, delay: 0.08 });
  }

  playNewCardChime(): void {
    const notes = [1046.5, 1318.51, 1567.98, 2093.0];
    notes.forEach((f, i) => {
      this.playTone({ freq: f, type: 'sine', duration: 0.48, gain: 0.14, delay: i * 0.07 });
    });
  }

  playDuplicateChime(): void {
    this.playTone({ freq: 880, type: 'sine', duration: 0.32, gain: 0.11 });
    this.playTone({ freq: 1174.66, type: 'sine', duration: 0.42, gain: 0.12, delay: 0.09 });
  }

  playCompleteChime(): void {
    this.playTone({ freq: 1318.5, type: 'sine', duration: 0.55, gain: 0.12 });
    this.playTone({ freq: 1568.0, type: 'sine', duration: 0.75, gain: 0.14, delay: 0.14 });
  }

  playCardCollected(ordinal: number, isNew: boolean, tierOrCollector: boolean | 'basic' | 'collector' | 'dream', radiant = false): void {
    const pitch = 1174.66 * Math.pow(2, ordinal * 3 / 12);
    this.playTone({ freq: pitch, type: 'triangle', duration: 0.16, gain: 0.113, wet: false });
    this.playTone({ freq: pitch * (isNew ? 1.5 : 1.25), type: 'sine', duration: 0.28, delay: 0.05, gain: 0.085 });
    this.playTone({ freq: pitch * 2, type: 'sine', duration: 0.25, delay: 0.09, gain: 0.04 });
    if (tierOrCollector === 'dream') {
      this.playTone({ freq: pitch * 2.5, type: 'sine', duration: 0.34, delay: 0.12, gain: 0.045 });
      if (radiant) this.playTone({ freq: pitch * 3, type: 'sine', duration: 0.42, delay: 0.16, gain: 0.036 });
    } else if (tierOrCollector === 'collector' || tierOrCollector === true) {
      this.playCollectorStarlight('collect');
    }
  }

  playCollectorStarlight(phase: 'charge' | 'burst' | 'collect'): void {
    const roots = { charge: 523.25, burst: 659.25, collect: 1046.5 };
    const notes = phase === 'charge' ? [1, 1.5, 2, 2.5, 3] : [1, 1.25, 1.5, 1.875, 2.5, 3];
    notes.forEach((ratio, i) => {
      this.playTone({
        freq: roots[phase] * ratio, type: i === 0 ? 'triangle' : 'sine',
        duration: (phase === 'charge' ? 1.2 : 0.85) - i * 0.065,
        delay: i * (phase === 'charge' ? 0.185 : 0.051), gain: 0.076 - i * 0.007
      });
    });
  }

  playCollectorProcession(beat: 'omen' | 'routes' | 'clasp' | 'open'): void {
    if (beat === 'omen') {
      this.playTone({ freq: 392, endFreq: 523.25, type: 'sine', duration: .71, gain: .079 });
      this.playTone({ freq: 987.77, type: 'sine', duration: .63, gain: .063, delay: .12 });
      this.playTone({ freq: 1318.51, type: 'triangle', duration: .45, gain: .029, delay: .29 });
      return;
    }
    if (beat === 'routes') {
      [523.25, 783.99, 659.25, 1046.5, 987.77, 1318.51, 1567.98].forEach((freq, i) => {
        this.playTone({ freq, type: i % 2 ? 'triangle' : 'sine', duration: .71 - i*.039, gain: .077 - i*.005, delay: .09 + i*.165 });
      });
      return;
    }
    if (beat === 'clasp') {
      this.playTone({ freq: 659.25, endFreq: 329.63, type: 'sine', duration: .37, gain: .088 });
      this.playTone({ freq: 1567.98, type: 'sine', duration: .45, gain: .049, delay: .12 });
      return;
    }
    [659.25, 987.77, 1318.51].forEach((root, i) => {
      const delay = i * .12;
      this.playTone({ freq: root, type: 'triangle', duration: .86, gain: .118-i*.019, delay });
      this.playTone({ freq: root * 2, type: 'sine', duration: .66, gain: .075-i*.016, delay: delay + .036 });
      this.playTone({ freq: root * 3, type: 'sine', duration: .41, gain: .024, delay: delay + .068 });
    });
  }

  playCollectorRevealJewel(): void {
    this.playTone({ freq: 987.77, endFreq: 1318.51, type: 'triangle', duration: .35, gain: .10 });
    [1567.98, 2093, 2637.02, 3135.96].forEach((freq, i) => {
      this.playTone({ freq, type: 'sine', duration: .75-i*.08, gain: .10-i*.017, delay: .055 + i*.059 });
    });
  }

  playCollectorMotif(theme: CollectorCardTheme | undefined, collecting = false): void {
    if (!theme) {
      if (!collecting) this.playCollectorRevealJewel();
      return;
    }
    const { notes, interval, tone, decay } = theme.soundMotif;
    const wave = tone;
    (collecting ? notes.slice(-2) : notes).forEach((midi, i) => {
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      this.playTone({ freq, type: wave, duration: decay, delay: i * interval, gain: collecting ? .065 : .13 - i * .013 });
      if (tone === 'sine') this.playTone({ freq: freq * 2.003, duration: decay * .66, delay: i * interval + .017, gain: .029 });
    });
  }

  playRewardOmen(rarity: 'XR' | 'UR'): void {
    if (rarity === 'UR') {
      this.playDreamOmen(true);
      return;
    }
    [659.25, 987.77, 1318.51].forEach((freq, i) => {
      this.playTone({ freq, type: 'sine', duration: .45, gain: .085 - i * .012, delay: i * .105 });
    });
  }

  playPremiumReveal(card: CardCatalogItem): void {
    if (card.rarity === 'XR') {
      this.playTone({ freq: 783.99, type: 'triangle', duration: .56, gain: .075 });
      this.playCollectorMotif(collectorThemeFor(card.id));
    }
    if (card.rarity === 'UR') {
      const shift = this.theme === 'night' ? 1.059463 : 1;
      [523.25, 659.25, 783.99, 1174.66].forEach((freq, i) => {
        this.playTone({ freq: freq * shift, type: i === 0 ? 'triangle' : 'sine',
          duration: .47, gain: .078 - i * .012, delay: i * .054 });
      });
      [523.25, 659.25, 880].forEach((freq) => {
        this.playTone({ freq: freq * shift, duration: .77, gain: .048, delay: .44 });
      });
      this.playDreamMotif(dreamThemeFor(card.id), true);
    }
  }

  playDreamOmen(radiant = false): void {
    const shift = this.theme === 'night' ? 1.059463 : 1;
    const notes = radiant ? [440, 554.37, 659.25, 880, 1174.66] : [392, 493.88, 587.33, 783.99];
    notes.forEach((freq, i) => {
      this.playTone({ freq: freq * shift, type: i === 0 ? 'triangle' : 'sine', duration: 0.78, gain: 0.072 - i * 0.006, delay: i * 0.095 });
    });
  }

  playDreamProcession(beat: 'routes' | 'clasp' | 'open', radiant = false): void {
    const shift = this.theme === 'night' ? 1.059463 : 1;
    if (beat === 'routes') {
      const seq = radiant
        ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98, 1975.53]
        : [523.25, 659.25, 783.99, 987.77, 1318.51, 1567.98];
      seq.forEach((freq, i) => {
        this.playTone({ freq: freq * shift, type: i % 2 ? 'triangle' : 'sine', duration: 0.74 - i * 0.04, gain: 0.078 - i * 0.005, delay: 0.06 + i * 0.145 });
      });
      return;
    }
    if (beat === 'clasp') {
      this.playTone({ freq: 783.99 * shift, endFreq: 392 * shift, type: 'sine', duration: 0.42, gain: 0.092 });
      this.playTone({ freq: (radiant ? 1975.53 : 1567.98) * shift, type: 'sine', duration: 0.52, gain: 0.058, delay: 0.10 });
      return;
    }
    const roots = radiant ? [659.25, 987.77, 1318.51, 1760] : [659.25, 987.77, 1318.51];
    roots.forEach((root, i) => {
      const delay = i * 0.105;
      this.playTone({ freq: root * shift, type: 'triangle', duration: 0.92, gain: 0.115 - i * 0.016, delay });
      this.playTone({ freq: root * 2 * shift, type: 'sine', duration: 0.72, gain: 0.072 - i * 0.012, delay: delay + 0.032 });
      this.playTone({ freq: root * 3 * shift, type: 'sine', duration: 0.48, gain: 0.026, delay: delay + 0.062 });
    });
  }

  playDreamMotif(theme: DreamCardTheme | undefined, radiant: boolean, collecting = false): void {
    if (!theme) {
      if (!collecting) this.playCollectorRevealJewel();
      return;
    }
    const { notes, interval, tone, decay } = theme.soundMotif;
    const shift = this.theme === 'night' ? 1.059463 : 1;
    (collecting ? notes.slice(-3) : notes).forEach((midi, i) => {
      const freq = 440 * Math.pow(2, (midi - 69) / 12) * shift;
      this.playTone({ freq, type: tone, duration: decay, delay: i * interval, gain: collecting ? 0.068 : 0.132 - i * 0.011 });
      this.playTone({ freq: freq * 2.002, type: 'sine', duration: decay * 0.68, delay: i * interval + 0.016, gain: 0.034 });
      if (radiant && i >= 2) {
        this.playTone({ freq: freq * 2.996, type: 'sine', duration: decay * 0.52, delay: i * interval + 0.03, gain: 0.022 });
      }
    });
  }

  playAlbum(kind: AlbumSound, level?: string): void {
    if (kind === 'complete') {
      const notes = level === 'all'
        ? [523.25, 659.25, 783.99, 987.77, 1046.50, 1318.51, 1567.98]
        : level === 'dream'
          ? [587.33, 739.99, 880.0, 1174.66, 1479.98, 1760.0]
          : [523.25, 659.25, 783.99, 987.77, 1046.50];
      for (const [index, freq] of notes.entries()) {
        this.playTone({ freq, duration: 0.82, gain: 0.075, delay: index * 0.088 });
      }
      return;
    }
    const foley = { open: [.23, 420, 1300], page: [.18, 1250, 650], pluck: [.15, 2150, 930], insert: [.13, 900, 340], close: [.21, 480, 210] }[kind];
    this.playFoley(...foley as [number, number, number]);
    if (kind === 'open' || kind === 'insert') this.playTone({ freq: kind === 'open' ? 659.25 : 1046.5, duration: .32, gain: .045, delay: .09 });
  }

  playSpreadLanding(index: number): void {
    const freq = [698.46, 880, 1046.50][index];
    this.playTone({ freq, duration: .30, gain: .079 });
    this.playTone({ freq: freq * 2, duration: .22, gain: .019, delay: .034 });
  }

  playCardFlight(rarity: CardCatalogItem['rarity']): void {
    const root = rarity === 'UR' ? 784 : rarity === 'XR' ? 698.46 : 587.33;
    this.playTone({ freq: root, endFreq: root * 1.5, duration: .25, gain: .042, wet: false });
    if (rarity === 'UR') {
      this.playTone({ freq: root * 2, endFreq: root * 2.5, duration: .38, gain: .027, delay: .09 });
    }
  }

  playSurprise(id: WorkshopSurpriseId): void {
    const lines: Record<WorkshopSurpriseId, readonly number[]> = {
      lulu: [72, 76, 79], core: [67, 74, 81, 84], fruit: [82, 75], bell: [84, 91],
      sorter: [57, 57, 69, 72], icecream: [77, 81, 89], shop: [65, 72, 77],
      garland: [79, 83, 86, 91], moon: [72, 79, 83, 86]
    };
    const hard = id === 'sorter' || id === 'fruit';
    lines[id].forEach((midi, i) => {
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      this.playTone({ freq, type: hard ? 'triangle' : 'sine', duration: id === 'moon' ? .67 : hard ? .15 : .32, delay: i * .083, gain: .055 });
    });
  }

  private playFoley(duration: number, start: number, end: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || this.muted || !this.sfxEnabled || this.hidden) return;
    const at = ctx.currentTime;
    if (!this.foley) {
      this.foley = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .42), ctx.sampleRate);
      const samples = this.foley.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = this.foley;
    const color = ctx.createBiquadFilter();
    color.type = 'bandpass';
    color.Q.value = .86;
    color.frequency.setValueAtTime(start, at);
    color.frequency.exponentialRampToValueAtTime(end, at + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(.001, at);
    envelope.gain.exponentialRampToValueAtTime(.18, at + duration * .28);
    envelope.gain.exponentialRampToValueAtTime(.001, at + duration);
    source.connect(color).connect(envelope).connect(this.sfxGain);
    source.start(at);
    source.stop(at + duration);
    source.onended = () => { source.disconnect(); color.disconnect(); envelope.disconnect(); };
  }

  playCardPreview(tierOrCollector: boolean | 'basic' | 'collector' | 'dream', radiant = false): void {
    const isDream = tierOrCollector === 'dream';
    const isCollector = tierOrCollector === 'collector' || tierOrCollector === true;
    const base = isDream ? (radiant ? 1567.98 : 1480) : isCollector ? 1380 : 930;
    this.playTone({ freq: base, type: 'sine', duration: isDream ? 0.18 : 0.14, gain: 0.028, wet: false });
    if (isCollector || isDream) {
      this.playTone({ freq: isDream ? 2349.32 : 1975.53, type: 'sine', duration: 0.24, gain: 0.02, delay: 0.024 });
    }
    if (radiant) {
      this.playTone({ freq: 3135.96, type: 'sine', duration: 0.28, gain: 0.015, delay: 0.048 });
    }
  }

  playReset(): void {
    this.playTone({ freq: 987.77, endFreq: 659.25, type: 'sine', duration: 0.25, gain: 0.09 });
  }

  dispose(): void {
    this.score?.dispose();
    this.score = null;
    this.foley = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
