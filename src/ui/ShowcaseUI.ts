import { CameraPresetName } from '../config/defaultConfig';
import { MachineState } from '../core/EventBus';
import type { WorkshopThemeName } from '../scene/WorkshopTheme';

export interface ShowcaseUIHandlers {
  onThemeToggle: () => void;
  onPrimaryClick: () => void;
  onTripleClick: () => void;
  onSkipClick: () => void;
  onResetClick: () => void;
  onCollectionClick: () => void;
  onSettingsClick: () => void;
  onSoundToggle: () => boolean;
  onCameraCycle: () => CameraPresetName;
  onCameraReset: () => void;
  onFullscreenToggle: () => void;
  onDebugToggle: () => void;
}

const PRESET_LABELS: Record<CameraPresetName, string> = {
  default: '工坊主视角',
  front: '工坊全景',
  altar: '造卡台',
  crown: '投币冠'
};

/**
 * Minimalist designer-toy showcase HUD:
 * Keeps 85%+ of the viewport clear for the 3D machine, uses gentle Capylulu copy,
 * and ensures responsive touch targets across desktop & mobile viewports.
 */
export class ShowcaseUI {
  private btnPrimary = document.getElementById('btn-primary') as HTMLButtonElement;
  private btnPrimaryLabel = document.getElementById('btn-primary-label') as HTMLSpanElement;
  private btnTriple = document.getElementById('btn-triple') as HTMLButtonElement;
  private btnSkip = document.getElementById('btn-skip') as HTMLButtonElement;
  private btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
  private btnCollection = document.getElementById('btn-collection') as HTMLButtonElement;
  private collectionBadge = document.getElementById('collection-badge') as HTMLSpanElement;
  private btnSettings = document.getElementById('btn-settings') as HTMLButtonElement;
  private btnSound = document.getElementById('btn-sound') as HTMLButtonElement;
  private btnCamera = document.getElementById('btn-camera') as HTMLButtonElement;
  private btnCameraReset = document.getElementById('btn-camera-reset') as HTMLButtonElement;
  private cameraLabel = document.getElementById('camera-label') as HTMLSpanElement;
  private btnFullscreen = document.getElementById('btn-fullscreen') as HTMLButtonElement;
  private btnDebug = document.getElementById('btn-debug') as HTMLButtonElement | null;
  private caption = document.getElementById('status-caption') as HTMLParagraphElement;
  private themeButton = document.getElementById('btn-theme') as HTMLButtonElement;
  private crownHint = document.getElementById('crown-hint') as HTMLDivElement;
  private noticeTimer = 0;

  constructor(private readonly handlers: ShowcaseUIHandlers) {
    this.themeButton.addEventListener('click', () => this.handlers.onThemeToggle());
    if (this.btnDebug) this.btnDebug.hidden = new URLSearchParams(window.location.search).get('debug') !== '1';
    this.btnPrimary.addEventListener('click', () => this.handlers.onPrimaryClick());
    this.btnTriple.addEventListener('click', () => this.handlers.onTripleClick());
    this.btnSkip.addEventListener('click', () => this.handlers.onSkipClick());
    this.btnReset.addEventListener('click', () => this.handlers.onResetClick());
    this.btnCollection.addEventListener('click', () => this.handlers.onCollectionClick());
    this.btnSettings.addEventListener('click', () => this.handlers.onSettingsClick());

    this.btnSound.addEventListener('click', () => {
      const muted = this.handlers.onSoundToggle();
      this.setSoundMuted(muted);
    });

    this.btnCamera.addEventListener('click', () => {
      const preset = this.handlers.onCameraCycle();
      this.setCameraPresetLabel(preset);
    });
    this.btnCameraReset.addEventListener('click', () => this.handlers.onCameraReset());

    this.btnFullscreen.addEventListener('click', () => this.handlers.onFullscreenToggle());
    this.btnDebug?.addEventListener('click', () => this.handlers.onDebugToggle());
  }

  setCollectionBadge(ownedCount: number, totalCount: number): void {
    this.collectionBadge.textContent = `${ownedCount}/${totalCount}`;
  }

  setState(state: MachineState): void {
    switch (state) {
      case 'IDLE':
        this.btnPrimary.classList.remove('is-hidden');
        this.btnPrimary.disabled = false;
        this.btnPrimaryLabel.textContent = '投币造卡';
        this.btnTriple.classList.remove('is-hidden');
        this.btnTriple.disabled = false;
        this.btnSkip.classList.add('is-hidden');
        this.btnReset.classList.add('is-hidden');
        break;

      case 'COIN_INSERT':
      case 'COIN_ROLLING':
        this.btnPrimary.classList.add('is-hidden');
        this.btnTriple.classList.add('is-hidden');
        this.btnSkip.classList.remove('is-hidden');
        this.btnReset.classList.add('is-hidden');
        break;

      case 'MAGIC_CHARGING':
      case 'MAGIC_BURST':
        this.btnPrimary.classList.add('is-hidden');
        this.btnTriple.classList.add('is-hidden');
        this.btnSkip.classList.remove('is-hidden');
        this.btnReset.classList.add('is-hidden');
        break;

      case 'COMPLETE':
        this.btnPrimary.classList.remove('is-hidden');
        this.btnPrimary.disabled = false;
        this.btnPrimaryLabel.textContent = '再造一张';
        this.btnTriple.classList.remove('is-hidden');
        this.btnTriple.disabled = false;
        this.btnSkip.classList.add('is-hidden');
        this.btnReset.classList.remove('is-hidden');
        break;

      case 'RESETTING':
        this.btnPrimary.disabled = true;
        this.btnTriple.disabled = true;
        this.btnSkip.classList.add('is-hidden');
        this.btnReset.classList.add('is-hidden');
        break;
    }
  }

  showNotice(text: string): void {
    window.clearTimeout(this.noticeTimer);
    this.caption.textContent = text;
    this.noticeTimer = window.setTimeout(() => { this.caption.textContent = ''; }, 5000);
  }

  setSoundMuted(muted: boolean): void {
    this.btnSound.classList.toggle('is-muted', muted);
    this.btnSound.setAttribute('aria-pressed', String(!muted));
  }

  setCameraPresetLabel(preset: CameraPresetName): void {
    this.cameraLabel.textContent = PRESET_LABELS[preset];
    this.btnCamera.title = `切换预设机位 · ${PRESET_LABELS[preset]}`;
  }

  setCameraInteractionEnabled(enabled: boolean): void {
    this.btnCamera.disabled = this.btnCameraReset.disabled = !enabled;
    this.themeButton.disabled = !enabled;
  }

  setTheme(theme: WorkshopThemeName): void {
    this.themeButton.setAttribute('aria-pressed', String(theme === 'night'));
    const label = theme === 'night' ? '切换到白昼' : '切换到星夜';
    this.themeButton.setAttribute('aria-label', label);
    this.themeButton.title = label;
  }

  setDebugExpanded(expanded: boolean): void {
    this.btnDebug?.classList.toggle('is-active', expanded);
    this.btnDebug?.setAttribute('aria-expanded', String(expanded));
  }

  setCrownHoverHint(visible: boolean, clientX?: number, clientY?: number, label = '点击投入快乐币'): void {
    this.crownHint.classList.toggle('is-visible', visible);
    if (visible && clientX !== undefined && clientY !== undefined) {
      this.crownHint.textContent = label;
      this.crownHint.style.left = `${clientX}px`;
      this.crownHint.style.top = `${Math.max(56, clientY - 36)}px`;
    }
  }

  dispose(): void {
    window.clearTimeout(this.noticeTimer);
  }
}
