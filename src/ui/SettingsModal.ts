import { UserSettings } from '../collection/StorageService';
import { QualityOverride } from '../core/QualityManager';
import { DEFAULT_COLLECTION_ODDS } from '../config/collectionOdds';

export interface SettingsModalCallbacks {
  onChange: (partial: Partial<UserSettings>) => void;
  onUiClick: () => void;
  onClose: () => void;
}

const QUALITY_OPTIONS: Array<{ value: QualityOverride; label: string }> = [
  { value: 'auto', label: '自动' },
  { value: 'high', label: '高画质' },
  { value: 'medium', label: '均衡' },
  { value: 'low', label: '省电' }
];

/**
 * 工坊设置弹窗：控制音效、音量、治愈背景音、画质档位与减弱动效，并透明展示概率规则。
 */
export class SettingsModal {
  private root: HTMLDivElement;
  private backdrop: HTMLDivElement;
  private panel: HTMLDivElement;
  private soundCheckbox: HTMLInputElement;
  private sfxCheckbox: HTMLInputElement;
  private ambienceCheckbox: HTMLInputElement;
  private snowAmbienceCheckbox: HTMLInputElement;
  private volumeSlider: HTMLInputElement;
  private volumeValue: HTMLSpanElement;
  private bgmCheckbox: HTMLInputElement;
  private reducedCheckbox: HTMLInputElement;
  private reducedFlashCheckbox: HTMLInputElement;
  private qualityBtns: HTMLButtonElement[] = [];
  private weatherBtns: HTMLButtonElement[] = [];

  private visible = false;

  constructor(
    parent: HTMLElement,
    private readonly callbacks: SettingsModalCallbacks
  ) {
    this.root = document.createElement('div');
    this.root.id = 'settings-modal';
    this.root.className = 'modal-shell is-hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', '工坊设置');

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'modal-backdrop';

    this.panel = document.createElement('div');
    this.panel.className = 'modal-panel settings-panel';
    this.panel.innerHTML = `
      <div class="modal-header">
        <h2 class="modal-title">工坊设置</h2>
        <button type="button" class="modal-close-btn" id="set-btn-close" aria-label="关闭设置">✕</button>
      </div>

      <div class="settings-list">
        <div class="settings-row">
          <span class="settings-label" id="weather-label">天气</span>
          <div class="quality-pills" role="group" aria-labelledby="weather-label">
            <button type="button" class="pill-btn" data-weather="clear" aria-pressed="false">晴天</button>
            <button type="button" class="pill-btn" data-weather="snow" aria-pressed="false">下雪</button>
          </div>
        </div>
        <label class="settings-row" for="set-sound">
          <span class="settings-label">总声音</span>
          <input type="checkbox" id="set-sound" class="settings-toggle" />
        </label>

        <div class="settings-row">
          <label class="settings-label" for="set-volume">主音量</label>
          <div class="settings-range-wrap">
            <input type="range" id="set-volume" min="0" max="100" step="1" />
            <output id="set-volume-val" class="settings-range-val" for="set-volume">75%</output>
          </div>
        </div>

        <label class="settings-row" for="set-bgm">
          <span class="settings-label">背景音乐</span>
          <input type="checkbox" id="set-bgm" class="settings-toggle" />
        </label>

        <label class="settings-row" for="set-ambience">
          <span class="settings-label">环境声音</span>
          <input type="checkbox" id="set-ambience" class="settings-toggle" />
        </label>
        <label class="settings-row" for="set-snow-ambience">
          <div>
            <div class="settings-label">雪天风声</div>
            <div class="settings-desc">下雪时随环境声音播放</div>
          </div>
          <input type="checkbox" id="set-snow-ambience" class="settings-toggle" />
        </label>
        <label class="settings-row" for="set-sfx">
          <span class="settings-label">交互音效</span>
          <input type="checkbox" id="set-sfx" class="settings-toggle" />
        </label>

        <div class="settings-row settings-row-col">
          <span class="settings-label" id="quality-label">画质</span>
          <div class="quality-pills" id="set-quality-pills" role="group" aria-labelledby="quality-label">
            ${QUALITY_OPTIONS.map(
              (o) => `<button type="button" class="pill-btn" data-quality="${o.value}" aria-pressed="false">${o.label}</button>`
            ).join('')}
          </div>
        </div>

        <label class="settings-row" for="set-reduced-motion">
          <div>
            <div class="settings-label">减弱动效</div>
            <div class="settings-desc">减少相机推拉与闪卡自动轻晃</div>
          </div>
          <input type="checkbox" id="set-reduced-motion" class="settings-toggle" />
        </label>
        <label class="settings-row" for="set-reduced-flash">
          <div>
            <div class="settings-label">减弱闪光</div>
            <div class="settings-desc">调低魔法高光、星芒与闪卡反光</div>
          </div>
          <input type="checkbox" id="set-reduced-flash" class="settings-toggle" />
        </label>
      </div>

      <details class="settings-note">
        <summary>抽取概率</summary>
        <p>基础收藏 · R ${Math.round(DEFAULT_COLLECTION_ODDS.basic * 100)}%，星光典藏 · XR ${Math.round(DEFAULT_COLLECTION_ODDS.collector * 100)}%，幻梦秘藏 · UR ${Math.round(DEFAULT_COLLECTION_ODDS.dream * 100)}%。同档内等概率，每张独立抽取。收藏记录保存在当前浏览器。</p>
      </details>
    `;

    this.root.append(this.backdrop, this.panel);
    parent.appendChild(this.root);

    this.soundCheckbox = this.panel.querySelector('#set-sound') as HTMLInputElement;
    this.sfxCheckbox = this.panel.querySelector('#set-sfx') as HTMLInputElement;
    this.ambienceCheckbox = this.panel.querySelector('#set-ambience') as HTMLInputElement;
    this.snowAmbienceCheckbox = this.panel.querySelector('#set-snow-ambience') as HTMLInputElement;
    this.volumeSlider = this.panel.querySelector('#set-volume') as HTMLInputElement;
    this.volumeValue = this.panel.querySelector('#set-volume-val') as HTMLSpanElement;
    this.bgmCheckbox = this.panel.querySelector('#set-bgm') as HTMLInputElement;
    this.reducedCheckbox = this.panel.querySelector('#set-reduced-motion') as HTMLInputElement;
    this.reducedFlashCheckbox = this.panel.querySelector('#set-reduced-flash') as HTMLInputElement;
    this.qualityBtns = Array.from(this.panel.querySelectorAll('[data-quality]')) as HTMLButtonElement[];
    this.weatherBtns = Array.from(this.panel.querySelectorAll<HTMLButtonElement>('[data-weather]'));

    this.bindEvents();
  }

  private bindEvents(): void {
    this.backdrop.addEventListener('click', () => this.close());
    this.panel.querySelector('#set-btn-close')?.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.close();
    });

    this.soundCheckbox.addEventListener('change', () => {
      this.callbacks.onChange({ soundMuted: !this.soundCheckbox.checked });
    });
    this.sfxCheckbox.addEventListener('change', () => this.callbacks.onChange({ sfxEnabled: this.sfxCheckbox.checked }));
    this.ambienceCheckbox.addEventListener('change', () => this.callbacks.onChange({ ambienceEnabled: this.ambienceCheckbox.checked }));
    this.snowAmbienceCheckbox.addEventListener('change', () => this.callbacks.onChange({ snowAmbienceEnabled: this.snowAmbienceCheckbox.checked }));

    for (const btn of this.weatherBtns) {
      btn.addEventListener('click', () => {
        this.callbacks.onUiClick();
        this.callbacks.onChange({ weather: btn.dataset.weather === 'snow' ? 'snow' : 'clear' });
      });
    }

    this.volumeSlider.addEventListener('input', () => {
      const pct = Number(this.volumeSlider.value);
      this.volumeValue.textContent = `${pct}%`;
      this.callbacks.onChange({ volume: pct / 100 });
    });

    this.bgmCheckbox.addEventListener('change', () => {
      this.callbacks.onChange({ bgmEnabled: this.bgmCheckbox.checked });
    });

    this.reducedCheckbox.addEventListener('change', () => {
      this.callbacks.onChange({ reducedMotion: this.reducedCheckbox.checked });
    });
    this.reducedFlashCheckbox.addEventListener('change', () => {
      this.callbacks.onChange({ reducedFlash: this.reducedFlashCheckbox.checked });
    });

    for (const btn of this.qualityBtns) {
      btn.addEventListener('click', () => {
        this.callbacks.onUiClick();
        const quality = btn.dataset.quality as QualityOverride;
        this.setQualitySelection(quality);
        this.callbacks.onChange({ quality });
      });
    }
  }

  get isVisible(): boolean {
    return this.visible;
  }

  open(settings: UserSettings): void {
    this.sync(settings);
    this.visible = true;
    this.root.classList.remove('is-hidden');
    this.root.parentElement?.classList.add('modal-open');
    this.panel.querySelector<HTMLElement>('#set-btn-close')?.focus({ preventScroll: true });
  }

  sync(settings: UserSettings): void {
    this.soundCheckbox.checked = !settings.soundMuted;
    this.sfxCheckbox.checked = settings.sfxEnabled;
    this.ambienceCheckbox.checked = settings.ambienceEnabled;
    this.snowAmbienceCheckbox.checked = settings.snowAmbienceEnabled;
    const pct = Math.round(settings.volume * 100);
    this.volumeSlider.value = String(pct);
    this.volumeValue.textContent = `${pct}%`;
    this.bgmCheckbox.checked = settings.bgmEnabled;
    this.reducedCheckbox.checked = settings.reducedMotion;
    this.reducedFlashCheckbox.checked = settings.reducedFlash;
    this.setQualitySelection(settings.quality);
    for (const btn of this.weatherBtns) {
      const selected = btn.dataset.weather === settings.weather;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
  }

  private setQualitySelection(quality: QualityOverride): void {
    for (const btn of this.qualityBtns) {
      const selected = btn.dataset.quality === quality;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
  }

  close(): void {
    if (!this.visible) return;
    this.visible = false;
    this.root.classList.add('is-hidden');
    this.callbacks.onClose();
  }

  dispose(): void {
    this.root.remove();
  }
}
