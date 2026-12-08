import { releaseAsset } from '../config/releaseAssets';
import type { WorkshopThemeName } from '../scene/WorkshopTheme';

const STEMS = ['sunshine', 'starlight', 'sunshine-ambience', 'starlight-ambience'];

/** Four looping stems share a clock. Only the mixer gains move when the world changes. */
export class WorkshopScore {
  private readonly voices: { source: AudioBufferSourceNode; gain: GainNode }[] = [];
  private readonly abort = new AbortController();
  private unlocked = false;
  private starting = false;
  private theme: WorkshopThemeName = 'day';
  private music = true;
  private ambience = true;
  private emphasis = 1;
  private snow = false;
  private snowVoice?: { source: AudioBufferSourceNode; gain: GainNode };

  constructor(private readonly context: AudioContext, private readonly output: AudioNode) {}

  start(): void {
    if (this.abort.signal.aborted) return;
    if (!this.unlocked) {
      this.unlocked = true;
      this.mix(.35);
    }
    if (this.starting) return;
    this.starting = true;
    const decoder = new OfflineAudioContext(2, 1, 24000);
    void Promise.all(STEMS.map(async (name) => {
      const response = await fetch(releaseAsset(`./assets/audio/${name}.mp3`), { signal: this.abort.signal });
      if (!response.ok) throw new Error(`Missing score stem ${name}`);
      return decoder.decodeAudioData(await response.arrayBuffer());
    })).then((buffers) => {
      if (this.abort.signal.aborted) return;
      const start = this.context.currentTime + .035;
      for (const buffer of buffers) {
        const source = this.context.createBufferSource();
        const gain = this.context.createGain();
        gain.gain.value = 0;
        source.buffer = buffer;
        source.loop = true;
        source.connect(gain).connect(this.output);
        this.voices.push({ source, gain });
        source.start(start);
      }
      this.mix(.35);
    }).catch((error: unknown) => {
      if (this.abort.signal.aborted) return;
      this.starting = false;
      console.warn('The workshop score could not start', error);
    });
  }

  configure(music: boolean, ambience: boolean): void {
    this.music = music;
    this.ambience = ambience;
    this.mix(.09);
  }

  setTheme(theme: WorkshopThemeName, immediate: boolean): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.mix(immediate ? .07 : .78);
  }

  setEmphasis(level: number): void {
    if (this.emphasis === level) return;
    this.emphasis = level;
    this.mix(.24);
  }

  setSnowAmbience(enabled: boolean): void {
    if (this.snow === enabled) return;
    this.snow = enabled;
    this.mix(.24);
  }

  private startSnowVoice(): void {
    const context = this.context;
    const buffer = context.createBuffer(1, context.sampleRate * 7, context.sampleRate);
    const samples = buffer.getChannelData(0);
    let seed = 7499;
    let slow = 0;
    let soft = 0;
    for (let i = 0; i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2 ** 31 - 1;
      slow += (noise - slow) * .019;
      soft += (noise - soft) * .095;
      const t = i / samples.length;
      const envelope = Math.min(1, t * 20, (1 - t) * 20);
      samples[i] = (soft - slow) * envelope * (.76 + .15 * Math.sin(t * 2 * Math.PI));
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = 0;
    source.connect(gain).connect(this.output);
    source.start();
    this.snowVoice = { source, gain };
  }

  private mix(timeConstant: number): void {
    const night = this.theme === 'night';
    const now = this.context.currentTime;
    this.voices.forEach(({ gain }, index) => {
      const score = index < 2;
      const selected = (index % 2 === 1) === night;
      const level = score ? (this.music ? 1.58 * this.emphasis : 0) : (this.ambience ? 1.53 * (.52 + .48 * this.emphasis) : 0);
      gain.gain.setTargetAtTime(selected ? level : 0, now, timeConstant);
    });
    const snowAudible = this.snow && this.ambience && this.unlocked;
    if (snowAudible && !this.snowVoice) this.startSnowVoice();
    this.snowVoice?.gain.gain.setTargetAtTime(snowAudible ? .18 * this.emphasis ** 2 : 0, now, timeConstant);
  }

  dispose(): void {
    this.abort.abort();
    for (const { source, gain } of this.voices) {
      source.stop();
      source.disconnect();
      gain.disconnect();
    }
    if (this.snowVoice) {
      this.snowVoice.source.stop();
      this.snowVoice.source.disconnect();
      this.snowVoice.gain.disconnect();
    }
    this.voices.length = 0;
  }
}
