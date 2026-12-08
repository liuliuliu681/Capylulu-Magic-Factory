import { releaseAsset } from '../config/releaseAssets';
import * as THREE from 'three';
import { SoundEngine } from '../audio/SoundEngine';
import { collectorThemeFor } from '../ui/CollectorCardThemes';
import { dreamThemeFor } from '../ui/DreamCardThemes';
import {
  CameraPresetName,
  cloneDefaultConfig,
  MagicFactoryConfig,
  ToneMappingMode
} from '../config/defaultConfig';
import {
  IntegrationBridge,
  PreviewStageName
} from '../integration/IntegrationBridge';
import { MachineBuilder } from '../machine/MachineBuilder';
import { CameraDirector } from '../scene/CameraDirector';
import { LightingRig } from '../scene/LightingRig';
import { MaterialLibrary } from '../scene/MaterialLibrary';
import { PostProcessing } from '../scene/PostProcessing';
import { StudioEnvironment } from '../scene/StudioEnvironment';
import { StarlightMoon } from '../scene/StarlightMoon';
import { WorkshopTheme, type WorkshopThemeName } from '../scene/WorkshopTheme';
import { WorkshopWeather } from '../scene/WorkshopWeather';
import { WorkshopSurprises, type WorkshopSurpriseId } from '../scene/WorkshopSurprises';
import { loadCardCatalog } from '../cards/cardCatalog';
import { CardCatalog, CardCatalogItem } from '../cards/types';
import { GachaService } from '../collection/GachaService';
import { PendingReward, UserSettings } from '../collection/StorageService';
import { CollectionModal } from '../ui/CollectionModal';
import { DebugPanel } from '../ui/DebugPanel';
import { RewardNotice } from '../ui/RewardNotice';
import { CardRevealOverlay, RevealEntry } from '../ui/CardRevealOverlay';
import { SettingsModal } from '../ui/SettingsModal';
import { ShowcaseUI } from '../ui/ShowcaseUI';
import { MagicEffects } from '../vfx/MagicEffects';
import { EventBus } from './EventBus';
import { MachineStateMachine } from './MachineStateMachine';
import { QualityManager, QualityOverride } from './QualityManager';
import type { StartupProgress } from './StartupProgress';
import { fetchWorkshopModel, loadStartupModel } from './WorkshopModels';

const TONE_MAP: Record<ToneMappingMode, THREE.ToneMapping> = {
  ACESFilmic: THREE.ACESFilmicToneMapping,
  AgX: THREE.AgXToneMapping,
  Neutral: THREE.NeutralToneMapping
};

/**
 * Top-level orchestrator binding Three.js rendering, studio environment,
 * procedural machine, magic VFX, Web Audio, state machine, UI, and debug tools.
 */
export class MagicFactoryApp {
  private config: MagicFactoryConfig;
  private bus = new EventBus();
  private stateMachine = new MachineStateMachine(this.bus);
  private qualityManager = new QualityManager();

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private readonly theme = new WorkshopTheme();
  private readonly weather = new WorkshopWeather(this.scene);
  private nightAmount = 0;
  private readonly surprises = new WorkshopSurprises();
  private idleCoreCue = 0;
  private camera: THREE.PerspectiveCamera;
  private studio: StudioEnvironment;
  private lighting: LightingRig;
  private materials: MaterialLibrary;
  private post: PostProcessing;
  private cameraDirector: CameraDirector;
  private machine: MachineBuilder;
  private magicEffects: MagicEffects;
  private sound = new SoundEngine();
  private gacha = new GachaService();
  private bridge: IntegrationBridge;
  private ui: ShowcaseUI;
  private debugPanel?: DebugPanel;
  private cardRevealOverlay: CardRevealOverlay;
  private collectionModal: CollectionModal;
  private settingsModal: SettingsModal;
  private uiRoot: HTMLElement;
  private readonly rewardOmen: RewardNotice;
  private rewardOmenPlayed = false;
  private cardCatalog: CardCatalog | null = null;
  private readonly cardCatalogReady: Promise<CardCatalog>;
  private readonly startupModels: Promise<unknown>;
  private moonLoad?: Promise<void>;
  private firstFrameReady = false;
  private startupShaderError?: string;
  private pendingDrawCount: 1 | 3 = 1;
  private currentDrawRunId = 0;
  private rewardTicket: PendingReward | undefined;
  private preparingDraw = false;
  private skipPreparedDraw = false;
  private collectorCount = 0;
  private dreamGrade: 0 | 2 = 0;
  private reducedFlash = false;
  private recoveringReward = false;
  private pendingRevealEntries: RevealEntry[] = [];
  private pauseReasons = new Set<'reveal' | 'collection' | 'settings'>();
  private returnToCollectionAfterAppraisal = false;

  // Loop & performance tracking
  private rafId = 0;
  private renderPaused = false;
  private manuallyPaused = false;
  private hiddenPaused = false;
  private viewportPixelHeight = 1;
  private lastTimeMs = performance.now();
  private elapsedSec = 0;
  private frameSamples: number[] = [];

  // Performance timeline state
  private stageClock = 0;
  private rollTrackU = 0;
  private dropPhase = -1;
  private dropBounceSoundMask = 0;
  private burstFiredMask = 0;
  private revealEmittedForRun = false;
  private dynamicCoreBoost = 0;
  private dynamicAltarLight = 0.25;
  private dynamicAccentLight = 0;
  private dynamicAccentHex = '#FFA5BC';
  private dynamicBloomBoost = 0;
  private previewStopAtStage: PreviewStageName | null = null;
  private luluHopPhase = 0;
  private luluHopActive = false;

  // Pointer interaction (crown raycast)
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private crownPress: { id: number; x: number; y: number; at: number } | null = null;
  private isHoveringCrown = false;

  constructor(private readonly container: HTMLElement, startup: StartupProgress) {
    this.config = cloneDefaultConfig();
    const q = this.qualityManager.current;

    // 1. WebGL Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      this.startupShaderError = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)]
        .filter(Boolean).join('\n') || 'Unknown shader link error';
    };
    this.renderer.setPixelRatio(q.maxPixelRatio);
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = TONE_MAP[this.config.lights.toneMapping];
    this.renderer.toneMappingExposure = this.config.lights.exposure;
    this.renderer.shadowMap.enabled = this.config.lights.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);

    // 2. Camera
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.config.camera.fov, aspect, 0.1, 100);
    this.cameraDirector = new CameraDirector(this.camera, this.renderer.domElement, this.config);

    // 3. Studio, Lights, Materials, Post-Processing
    this.studio = new StudioEnvironment(this.renderer, this.scene, startup);
    this.scene.add(this.surprises.root);
    this.scene.add(this.studio.group);

    this.lighting = new LightingRig(this.config, q.shadowMapSize);
    this.scene.add(this.lighting.group);

    this.materials = new MaterialLibrary(this.config);
    this.post = new PostProcessing(this.renderer, this.scene, this.camera, this.config, q.msaaSamples);

    // 4. Procedural Machine & Magic VFX
    this.machine = new MachineBuilder(this.materials, this.config, q.crystalGlassSegments, startup);
    this.scene.add(this.machine.root);

    this.magicEffects = new MagicEffects(this.config, q.particleScale);
    this.scene.add(this.magicEffects.group);

    // 5. Integration Bridge (Reserved Anchors + Public Event API)
    this.bridge = new IntegrationBridge(this.machine.root, this.bus, this.config, this.camera, {
      triggerDraw: () => this.triggerDraw(),
      skipPerformance: () => this.skipPerformance(),
      resetMachine: () => this.resetMachine(),
      getState: () => this.stateMachine.state,
      setCameraPreset: (p, anim = true) => {
        this.cameraDirector.applyPreset(p, anim);
        this.ui.setCameraPresetLabel(p);
      },
      setCameraDirect: (pos, target) => {
        this.cameraDirector.setDirect(pos, target);
      },
      getCameraPose: () => this.cameraDirector.getPose(),
      pauseRender: () => {
        this.manuallyPaused = true;
        this.syncRenderLoop();
      },
      resumeRender: () => {
        this.manuallyPaused = false;
        this.syncRenderLoop();
      },
      isRenderPaused: () => this.renderPaused,
      setDebugGuidesVisible: (v) => {
        this.config.anchors.showDebugGuides = v;
        this.bridge.setDebugGuidesVisible(v);
      },
      exportConfigJSON: () => JSON.stringify(this.config, null, 2),
      ...(!__WORKSHOP_RELEASE__ && { previewStage: (stage: PreviewStageName) => this.previewStage(stage) }),
      getCoinProgress: () => this.rollTrackU,
      getPerfMetrics: () => this.getPerfMetrics(),
      ...(!__WORKSHOP_RELEASE__ && { openCardAppraisal: (id: string | number) => this.openCardAppraisal(id) }),
      isRevealVisible: () => this.cardRevealOverlay.isVisible,
      triggerTripleDraw: () => this.triggerTripleDraw(),
      openCollection: () => this.openCollection(),
      closeCollection: () => this.closeCollection(),
      openSettings: () => this.openSettings(),
      closeSettings: () => this.closeSettings(),
      getCollectionState: () => this.gacha.getSnapshot(this.cardCatalog),
      ...(!__WORKSHOP_RELEASE__ && { unlockAllCardsForPreview: () => this.unlockAllCardsForPreview() }),
      resetCollectionData: () => this.resetCollectionData(),
      setReducedMotion: (reduced) => this.applyUserSettings({ reducedMotion: reduced })
    });

    const modelUrl = this.config.anchors.luluStatue.modelUrl;
    const luluUrl = modelUrl && releaseAsset(modelUrl);
    const lulu = luluUrl ? loadStartupModel(startup, 'lulu', luluUrl, (gltf) => {
      // GLTFLoader can fall back to a material without its image after a decode error.
      const paintedMesh = gltf.scene.getObjectByProperty('isMesh', true) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
      if (!paintedMesh?.material.map?.image) throw new Error('Missing Lulu geometry or decoded color texture');
      return this.bridge.loadLuluStatue(luluUrl, gltf);
    }) : Promise.resolve(startup.done('lulu'));

    if (this.gacha.getSettings().theme === 'night') {
      this.moonLoad = loadStartupModel(startup, 'moon', StarlightMoon.modelUrl, (gltf) => this.studio.moon.attach(gltf));
    } else {
      startup.done('moon');
    }
    this.startupModels = Promise.all([lulu, this.studio.ready, this.machine.ready, this.moonLoad]);
    void this.startupModels.catch(() => {});

    this.uiRoot = document.getElementById('app') || this.container.parentElement || document.body;
    this.rewardOmen = new RewardNotice(this.uiRoot);
    this.cardRevealOverlay = new CardRevealOverlay(this.uiRoot, {
      onCloseToWorkshop: () => {
        if (this.returnToCollectionAfterAppraisal) {
          this.returnToCollectionAfterAppraisal = false;
          this.collectionModal.resumeFromAppraisal();
        } else {
          this.resetMachine();
        }
      },
      onReturnCollected: () => this.returnAfterCollection(),
      onFlipAudio: () => this.sound.playCardFlip(),
      onRevealResultAudio: (isNew, collector, card) => {
        if (collector) this.sound.playPremiumReveal(card);
        else if (isNew) this.sound.playNewCardChime();
        else this.sound.playDuplicateChime();
      },
      onUiClick: () => this.sound.playUiClick(),
      onCardPreviewAudio: (_collector, card) => {
        if (card) this.sound.playCardPreview(card.tier, card.rarity === 'UR');
        else this.sound.playCardPreview(_collector);
      },
      onCollect: async (ticketId, ordinal) => {
        if (!this.cardCatalog) return null;
        const stored = await this.gacha.collectReward(ticketId, ordinal, this.cardCatalog);
        this.refreshCollectionDisplays();
        return stored;
      },
      onCollected: (ordinal, isNew, collector, card) => {
        this.sound.playCardCollected(ordinal, isNew, card.tier, card.rarity === 'UR');
        if (card.tier === 'dream') this.sound.playDreamMotif(dreamThemeFor(card.id), card.rarity === 'UR', true);
        else if (collector) this.sound.playCollectorMotif(collectorThemeFor(card.id), true);
      },
      onCardArrival: (index) => this.sound.playSpreadLanding(index),
      onCardFlight: (card) => this.sound.playCardFlight(card.rarity),
      getAppraisalOrigin: () => this.collectionModal.getAppraisalOrigin(),
      onPauseBackground3D: () => this.setRenderPausedReason('reveal', true),
      onResumeBackground3D: () => this.setRenderPausedReason('reveal', false)
    });

    this.collectionModal = new CollectionModal(this.uiRoot, {
      onSelectCard: (card, rec, origin) => {
        this.returnToCollectionAfterAppraisal = true;
        this.collectionModal.suspendForAppraisal();
        void this.cardRevealOverlay.openDirectAppraisal({
          card,
          isNew: false,
          ownedCount: rec.count,
          flavorText: card.subtitle,
          returnToCollection: true
        }, origin).catch(() => {
          this.returnToCollectionAfterAppraisal = false;
          this.cardRevealOverlay.hide();
          this.collectionModal.resumeFromAppraisal();
        });
      },
      onExportSave: () => this.gacha.exportSaveJSON(),
      onImportSave: (raw) => {
        const ok = this.gacha.importSaveJSON(raw);
        if (ok) {
          this.syncPersistedSettingsUI();
          this.refreshCollectionDisplays();
        }
        return ok;
      },
      onConfirmReset: () => this.resetCollectionData(),
      onAlbumSound: (kind, level) => this.sound.playAlbum(kind, level),
      onUiClick: () => this.sound.playUiClick(),
      onClose: () => this.setRenderPausedReason('collection', false)
    });

    this.settingsModal = new SettingsModal(this.uiRoot, {
      onChange: (partial) => this.applyUserSettings(partial),
      onUiClick: () => this.sound.playUiClick(),
      onClose: () => this.setRenderPausedReason('settings', false)
    });

    this.cardCatalogReady = startup.run('catalog', '卡牌目录', async () => {
      const catalog = await loadCardCatalog('./assets/cards', startup.signal);
      startup.signal.throwIfAborted();
      this.cardCatalog = catalog;
      this.cardRevealOverlay.setCatalog(catalog);
      this.refreshCollectionDisplays();
      return catalog;
    });
    void this.cardCatalogReady.catch(() => {});

    // 6. Showcase UI & Hidden Debug Panel
    this.ui = new ShowcaseUI({
      onThemeToggle: () => {
        if (!this.stateMachine.isIdle() || this.renderPaused || this.preparingDraw || this.recoveringReward) return;
        this.sound.unlock();
        this.sound.playUiClick();
        const next = this.theme.name === 'night' ? 'day' : 'night';
        this.applyWorkshopTheme(this.gacha.updateSettings({ theme: next }).theme, this.config.animation.reducedMotion);
      },
      onPrimaryClick: () => {
        this.sound.unlock();
        if (this.stateMachine.state === 'COMPLETE') {
          this.resetAndStartDraw(1);
        } else {
          this.triggerDraw(1);
        }
      },
      onTripleClick: () => {
        this.sound.unlock();
        this.triggerTripleDraw();
      },
      onSkipClick: () => {
        this.sound.unlock();
        this.skipPerformance();
      },
      onResetClick: () => {
        this.sound.unlock();
        this.resetMachine();
      },
      onCollectionClick: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.openCollection();
      },
      onSettingsClick: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.openSettings();
      },
      onSoundToggle: () => {
        this.sound.unlock();
        const muted = this.sound.toggleMute();
        this.gacha.updateSettings({ soundMuted: muted });
        return muted;
      },
      onCameraCycle: () => {
        return this.cameraDirector.cycleShowcasePreset();
      },
      onCameraReset: () => {
        this.cameraDirector.applyPreset('default', !this.config.animation.reducedMotion);
        this.ui.setCameraPresetLabel('default');
      },
      onFullscreenToggle: () => {
        if (!document.fullscreenElement) {
          void document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
          void document.exitFullscreen?.().catch(() => {});
        }
      },
      onDebugToggle: () => {
        if (this.debugPanel) this.ui.setDebugExpanded(this.debugPanel.toggle());
      }
    });

    if (!__WORKSHOP_RELEASE__) {
      this.debugPanel = new DebugPanel(this.config, this.camera, this.cameraDirector.controls.target, {
        onConfigChanged: () => this.applyCurrentConfig(),
        onSelectPreset: (preset: CameraPresetName) => {
          this.cameraDirector.applyPreset(preset, true);
          this.ui.setCameraPresetLabel(preset);
        },
        onApplyCameraDirect: (pos, target) => this.cameraDirector.setDirect(pos, target),
        onPreviewStage: (stage) => this.previewStage(stage),
        onLoadLuluFile: (file) => {
          const url = URL.createObjectURL(file);
          void this.bridge.loadLuluStatue(url).finally(() => URL.revokeObjectURL(url));
        },
        onUnloadLulu: () => this.bridge.unloadLuluStatue(),
        onResetDefaults: (freshConfig) => {
          this.config = freshConfig;
          this.debugPanel?.replaceConfig(this.config);
          this.applyCurrentConfig();
          this.cameraDirector.applyPreset('default', true);
        },
        onInspectCard: (cardId) => {
          void this.openCardAppraisal(cardId);
        },
        onUnlockAllCards: () => {
          void this.unlockAllCardsForPreview();
        },
        onResetCollection: () => {
          this.resetCollectionData();
        }
      });

      // Respect ?debug=1 URL query if explicitly requested by developer
      if (new URLSearchParams(window.location.search).get('debug') === '1') {
        this.debugPanel.setVisible(true);
        this.ui.setDebugExpanded(true);
      }
    }

    this.bus.on('stateChange', ({ to }) => {
      this.ui.setState(to);
      this.updateCameraInput();
      this.sound.setScoreEmphasis(to === 'IDLE' ? 1 : to === 'MAGIC_CHARGING' ? .45 : to === 'MAGIC_BURST' ? .30 : to === 'COMPLETE' ? .78 : .66);
    });

    this.bindEvents();
    this.bindSurprises();
    this.applyCurrentConfig();
    this.syncPersistedSettingsUI();
    this.refreshCollectionDisplays();
    this.ui.setState('IDLE');
    this.viewportPixelHeight = this.renderer.domElement.height;
    startup.done('runtime');
  }

  async prepareFirstFrame(startup: StartupProgress): Promise<void> {
    const cardBacks = this.cardCatalogReady.then((catalog) => startup.run('cardBacks', '共享卡背', () =>
      this.cardRevealOverlay.getRenderer().preloadSharedBacks(catalog.cards)));
    await Promise.all([this.startupModels, cardBacks]);
    startup.signal.throwIfAborted();

    const gl = this.renderer.getContext();
    if (gl.isContextLost()) throw new Error('WebGL context lost during startup');
    // Warm the actual scene, shadows and post-processing at the restored quality and camera.
    this.renderFrame(0);
    this.renderer.debug.onShaderError = null;
    if (this.startupShaderError) throw new Error(`Workshop shader failed: ${this.startupShaderError}`);

    // Read from the composed frame while its drawing buffer is still current. This
    // waits for GPU texture uploads and catches a cleared or incomplete framebuffer.
    const pixel = (x: number, y: number) => {
      const rgba = new Uint8Array(4);
      gl.readPixels(Math.floor(gl.drawingBufferWidth * x), Math.floor(gl.drawingBufferHeight * y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return rgba.join(',');
    };
    const sampledColors = new Set([pixel(.5, .5), pixel(.5, .22), pixel(.25, .72)]);
    const error = gl.getError();
    if (error !== gl.NO_ERROR || gl.isContextLost() || !this.renderer.info.render.triangles || sampledColors.size < 2) {
      throw new Error(`WebGL did not render a valid first frame (error 0x${error.toString(16)})`);
    }
    this.firstFrameReady = true;
    this.syncRenderLoop();
    startup.done('firstFrame');
  }

  activate(): void {
    if (!__WORKSHOP_RELEASE__) this.bridge.exposeGlobalAPI();
    this.reopenPendingReward();
    this.loadBackgroundAssets();
  }

  private loadBackgroundAssets(): void {
    const catalog = this.cardCatalog!;
    const urls = [catalog.cardBackThumbUrl, ...catalog.cards.slice(0, 8)
      .filter((card) => this.gacha.getOwnedRecord(card.id)).map((card) => card.thumbUrl)];
    for (const url of urls) {
      const image = new Image();
      image.fetchPriority = 'low';
      image.src = url;
    }
    this.moonLoad ??= fetchWorkshopModel(StarlightMoon.modelUrl).then((gltf) => this.studio.moon.attach(gltf)).catch((error: unknown) => {
      console.warn(`[工坊后台] ${StarlightMoon.modelUrl}`, error);
    });
    const settings = this.gacha.getSettings();
    if (!settings.soundMuted && settings.ambienceEnabled) {
      const prefetch = document.createElement('link');
      prefetch.rel = 'prefetch';
      const stem = this.theme.name === 'night' ? 'starlight' : 'sunshine';
      prefetch.href = releaseAsset(`./assets/audio/${stem}-ambience.mp3`);
      document.head.appendChild(prefetch);
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerCancel);
    dom.addEventListener('pointerleave', this.onPointerLeave);
    dom.addEventListener('webglcontextrestored', this.onSceneContextRestored);

    this.qualityManager.onVisibilityChange((hidden) => {
      this.hiddenPaused = hidden;
      this.sound.setHidden(hidden);
      if (!hidden) {
        if (this.renderPaused) this.post.render();
      }
      this.syncRenderLoop();
    });
  }

  private onSceneContextRestored = (): void => {
    this.studio.restoreEnvironment(this.renderer, this.scene);
    this.lastTimeMs = performance.now();
    if (this.renderPaused && !this.hiddenPaused) this.post.render();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.uiRoot.inert) return;
    if (!__WORKSHOP_RELEASE__ && this.debugPanel && (e.key === 'd' || e.key === 'D')) {
      const shown = this.debugPanel.toggle();
      this.ui.setDebugExpanded(shown);
    } else if (e.key === 'Escape') {
      if (this.settingsModal.isVisible) {
        this.closeSettings();
      } else if (this.collectionModal.isVisible) {
        this.closeCollection();
      } else if (this.cardRevealOverlay.isVisible) {
        this.cardRevealOverlay.requestClose();
      }
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.crownPress && Math.hypot(e.clientX - this.crownPress.x, e.clientY - this.crownPress.y) > 6) {
      this.crownPress = null;
    }
    if (e.pointerType !== 'mouse' || e.buttons !== 0) return;
    if (!this.stateMachine.isIdle()) {
      if (this.isHoveringCrown) {
        this.isHoveringCrown = false;
        this.renderer.domElement.style.cursor = 'grab';
        this.ui.setCrownHoverHint(false);
      }
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const crown = this.raycaster.intersectObject(this.machine.crown.interactiveHitbox, false).length > 0;
    const egg = crown ? undefined : this.surprises.pick(this.raycaster.ray, this.nightAmount);
    if (crown || egg) {
      this.isHoveringCrown = true;
      this.renderer.domElement.style.cursor = 'pointer';
      this.ui.setCrownHoverHint(true, e.clientX, e.clientY, egg?.label);
    } else if (this.isHoveringCrown) {
      this.isHoveringCrown = false;
      this.renderer.domElement.style.cursor = 'grab';
      this.ui.setCrownHoverHint(false);
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.sound.unlock();
    this.crownPress = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp } : null;
  };

  private onPointerCancel = (): void => { this.crownPress = null; };
  private onPointerLeave = (): void => {
    this.onPointerCancel();
    this.isHoveringCrown = false;
    this.renderer.domElement.style.cursor = 'grab';
    this.ui.setCrownHoverHint(false);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const press = this.crownPress;
    this.crownPress = null;
    if (!press || press.id !== e.pointerId || e.timeStamp - press.at > 580 || !this.stateMachine.isIdle() ||
        this.renderPaused || this.preparingDraw || this.recoveringReward) return;
    const dist = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (dist > 6) return; // User was orbiting camera

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.machine.crown.interactiveHitbox, false);
    if (hits.length > 0) {
      this.ui.setCrownHoverHint(false);
      this.triggerDraw();
      return;
    }
    const surprise = this.surprises.pick(this.raycaster.ray, this.nightAmount);
    if (surprise) this.surprises.play(surprise.id, this.config.animation.reducedMotion, this.reducedFlash);
  };

  private bindSurprises(): void {
    const click = (id: WorkshopSurpriseId, action: () => void) => () => {
      action();
      this.sound.playSurprise(id);
      this.uiRoot.dataset.lastSurprise = id;
    };
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const moving = (action: () => void) => {
      if (!this.config.animation.reducedMotion) action();
    };
    const register = this.surprises.register.bind(this.surprises);
    register('lulu', '和噜噜打招呼', this.bridge.luluStatueAnchor, v(0, .55, .18), .69, {
      appears: () => this.bridge.isLuluLoaded(),
      onPlay: click('lulu', () => {
        this.triggerLuluHop();
        this.ui.showNotice('噜噜说：慢慢来，快乐不会跑掉。');
      })
    });
    register('core', '摸摸星光核心', this.machine.core.crystalGroup, v(0, 0, .08), .35, {
      onPlay: click('core', () => { this.idleCoreCue = 1; this.machine.core.pulseBasinCollect(); })
    });
    register('bell', '敲响蝴蝶结铃铛', this.machine.contraptions.getInteractionAnchor(2), v(0, -.38, .025), .20, {
      onPlay: click('bell', () => moving(() => this.machine.contraptions.playIdleInteraction(2)))
    });
    register('icecream', '转动草莓甜筒', this.machine.contraptions.getInteractionAnchor(1), v(0, .10, .035), .20, {
      onPlay: click('icecream', () => moving(() => this.machine.contraptions.playIdleInteraction(1)))
    });
    register('sorter', '让传送带快一点', this.studio.packingAnchor, v(0, .49, .12), .32, {
      onPlay: click('sorter', () => this.studio.playSurprise('sorter'))
    });
    register('fruit', '轻碰橘子', this.studio.packingAnchor, v(.86, .44, .14), .16, {
      onPlay: click('fruit', () => this.studio.playSurprise('fruit'))
    });
    register('shop', '看看小店里的礼物', this.studio.group, v(-4.2, 1.38, -.01), .37, {
      onPlay: click('shop', () => this.studio.playSurprise('shop'))
    });
    register('garland', '点亮星灯', this.studio.garlandSurpriseAnchor, v(0, 0, 0), .24, {
      appears: () => this.studio.garlandSurpriseAnchor.visible,
      onPlay: click('garland', () => this.studio.playSurprise('garland'))
    });
    register('moon', '向月亮许个愿', this.studio.moon.root, v(0, 0, 0), 1.22, {
      nightOnly: true,
      appears: () => this.studio.moon.root.visible,
      onPlay: click('moon', () => this.studio.playSurprise('moon'))
    });
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const q = this.qualityManager.refresh();

    this.renderer.setPixelRatio(q.maxPixelRatio);
    this.renderer.setSize(w, h);
    this.viewportPixelHeight = this.renderer.domElement.height;
    this.cameraDirector.onResize(w / h);
    this.post.resize(w, h, this.renderer.getPixelRatio(), q.msaaSamples);
    this.magicEffects.applyConfig(this.config, q.particleScale);
    this.lighting.setShadowMapSize(q.shadowMapSize);
    // Resizing clears the drawing buffer, even while the appraisal holds the scene still.
    if (this.renderPaused && !this.hiddenPaused) this.post.render();
  };

  private applyCurrentConfig(): void {
    const C = this.config;
    this.renderer.toneMapping = TONE_MAP[C.lights.toneMapping];
    this.renderer.toneMappingExposure = C.lights.exposure;
    this.renderer.shadowMap.enabled = C.lights.shadowsEnabled;

    this.lighting.applyConfig(C);
    this.materials.applyConfig(C);
    this.post.applyConfig(C);
    this.cameraDirector.updateConfig(C);
    this.machine.track.setTrackGlowIntensity(C.animation.trackGlowIntensity);
    this.machine.contraptions.setTempo(C.animation.contraptionTempo);
    this.machine.core.setSpeeds(C.animation.coreIdleSpeed, C.animation.coreChargeSpeed);
    this.machine.setMagicColors(C.animation.magicPrimaryColor, C.animation.magicSecondaryColor);
    this.magicEffects.applyConfig(C, this.qualityManager.current.particleScale);
    this.bridge.applyConfig(C);
  }

  /**
   * Starts the full 7-stage performance from IDLE for 1x or 3x gacha.
   */
  triggerDraw(count: 1 | 3 = 1): boolean {
    if (this.stateMachine.state !== 'IDLE' || this.pauseReasons.size || this.cardRevealOverlay.isVisible ||
        this.recoveringReward || this.preparingDraw) return false;
    if (this.reopenPendingReward()) return true;
    this.previewStopAtStage = null;
    this.pendingDrawCount = count;
    void this.startFromInsert();
    return true;
  }

  triggerTripleDraw(): boolean {
    if (this.cardRevealOverlay.isVisible || this.recoveringReward) return false;
    if (this.stateMachine.state === 'COMPLETE') {
      this.resetAndStartDraw(3);
      return true;
    }
    return this.triggerDraw(3);
  }

  private resetAndStartDraw(count: 1 | 3 = 1): void {
    this.immediateResetToIdle(false);
    this.triggerDraw(count);
  }

  private async startFromInsert(): Promise<void> {
    if (this.preparingDraw) return;
    this.preparingDraw = true;
    const runId = this.stateMachine.beginNewRun();
    this.currentDrawRunId = runId;
    const count = this.pendingDrawCount;
    let ticket: PendingReward | undefined;
    try {
      const catalog = await this.cardCatalogReady;
      if (catalog && this.currentDrawRunId === runId) ticket = await this.gacha.reserveReward(count, catalog);
    } catch {
      ticket = undefined;
    } finally {
      this.preparingDraw = false;
    }
    const skip = this.skipPreparedDraw;
    this.skipPreparedDraw = false;
    if (this.currentDrawRunId !== runId || !this.stateMachine.isIdle()) return;
    if (!ticket || !this.cardCatalog) {
      this.ui.showNotice('暂时无法保存新礼物，请检查浏览器的站点存储。');
      return;
    }
    this.rewardTicket = ticket;
    this.pendingDrawCount = ticket.cardIds.length === 3 ? 3 : 1;
    this.pendingRevealEntries = this.gacha.previewReward(ticket, this.cardCatalog);
    this.surprises.clear();
    this.studio.clearSurprises();
    this.idleCoreCue = 0;
    this.machine.contraptions.reset();
    this.collectorCount = this.pendingRevealEntries.filter(({ card }) => card.tier === 'collector').length;
    this.dreamGrade = this.pendingRevealEntries.some(({ card }) => card.rarity === 'UR') ? 2 : 0;
    this.stageClock = 0;
    this.rollTrackU = 0;
    this.dropPhase = -1;
    this.dropBounceSoundMask = 0;
    this.burstFiredMask = 0;
    this.revealEmittedForRun = false;
    this.returnToCollectionAfterAppraisal = false;
    for (const { card } of this.pendingRevealEntries) void this.cardRevealOverlay.preload(card).catch(() => {});

    this.machine.reset();
    this.magicEffects.reset();
    this.magicEffects.setDrawCount(this.pendingDrawCount);
    this.magicEffects.setCollectorCount(this.collectorCount);
    this.rewardOmenPlayed = false;
    this.magicEffects.setDreamGrade(this.dreamGrade);
    this.studio.setDreamOmen(0, false);
    this.studio.setTwilightMix(0);
    this.lighting.setTheaterDimming(0);
    this.cameraDirector.beginDraw();
    this.stateMachine.transition('COIN_INSERT');
    this.bus.emit('onDrawStart', { runId, timestamp: performance.now() });

    this.machine.crown.playInsertWobble();
    this.triggerLuluHop();
    this.sound.playCoinInsert();
    this.cameraDirector.animateToInsertCrown();
    this.ui.setCameraPresetLabel('crown');
    if (skip) this.skipPerformance();
  }

  /**
   * Skips straight to the final Magic Complete Showcase with zero stray animations.
   */
  skipPerformance(): void {
    this.rewardOmen.clear();
    if (this.preparingDraw) {
      this.skipPreparedDraw = true;
      return;
    }
    if (!this.stateMachine.isRunning()) return;
    this.previewStopAtStage = null;
    const runId = this.stateMachine.invalidateRun();

    this.machine.coin.resetHidden();
    this.machine.track.setLitProgress(1.0);
    this.machine.core.setEnergyLevel(0.24);
    this.machine.setRewardOpen(1);
    this.machine.setAltarState({
      charge01: 0.45,
      burstFlash: 0,
      petalOpen01: 1.0,
      plinthLift01: 1.0,
      meter01: 0.95,
      spinSpeed: 0.65
    });

    this.cameraDirector.applyPreset('altar', false);
    if (!this.revealEmittedForRun) {
      this.revealEmittedForRun = true;
      this.bus.emit('onCardReveal', {
        runId,
        timestamp: performance.now(),
        anchorWorldPos: [...this.config.anchors.cardSpawn.position],
        cardBounds: {
          width: this.config.anchors.cardSpawn.width,
          height: this.config.anchors.cardSpawn.height,
          riseHeight: this.config.anchors.cardSpawn.riseHeight
        }
      });
      this.launchCardReveal();
    }

    this.magicEffects.triggerBurst(3, 1.0);
    this.magicEffects.enterCompleteShowcase();
    this.studio.setTwilightMix(0.32);
    this.lighting.setTheaterDimming(0.28);
    this.dynamicCoreBoost = 0.25;
    this.dynamicAltarLight = 0.85;
    this.dynamicAccentLight = 0.45;
    this.dynamicBloomBoost = 0.04;

    this.stateMachine.transition('COMPLETE');
    this.ui.setCameraPresetLabel('altar');
    this.sound.playCompleteChime();
    this.bus.emit('onDrawAnimationComplete', { runId, timestamp: performance.now() });
  }

  /**
   * Smoothly resets the machine back to IDLE display posture.
   */
  resetMachine(): void {
    if (this.stateMachine.state === 'IDLE') return;
    this.previewStopAtStage = null;
    const runId = this.stateMachine.invalidateRun();
    this.stateMachine.transition('RESETTING');
    this.sound.playReset();
    this.immediateResetToIdle(true, runId);
  }

  private returnAfterCollection(): void {
    if (this.stateMachine.isIdle()) {
      this.cameraDirector.applyPreset('default', !this.config.animation.reducedMotion, 0.78);
      this.ui.setCameraPresetLabel('default');
      document.getElementById('btn-primary')?.focus({ preventScroll: true });
      return;
    }
    this.previewStopAtStage = null;
    this.stateMachine.invalidateRun();
    this.stateMachine.transition('RESETTING');
    this.stageClock = 0;
    this.studio.setDreamOmen(0, false);
    this.machine.setPodSeamAccent(0, false);
    this.studio.setTwilightMix(0);
    this.lighting.setTheaterDimming(0);
    const preset = this.cameraDirector.restoreWorkshopView(!this.config.animation.reducedMotion, 0.78);
    this.ui.setCameraPresetLabel(preset);
  }

  private immediateResetToIdle(animateCamera: boolean, runId = this.stateMachine.activeRunId): void {
    this.rewardOmen.clear();
    this.stageClock = 0;
    this.rollTrackU = 0;
    this.dropPhase = -1;
    this.burstFiredMask = 0;
    this.dynamicCoreBoost = 0;
    this.dynamicAltarLight = 0.25;
    this.dynamicAccentLight = 0;
    this.dynamicBloomBoost = 0;
    this.currentDrawRunId = 0;
    this.rewardTicket = undefined;
    this.collectorCount = 0;
    this.dreamGrade = 0;
    this.pendingRevealEntries = [];

    this.cardRevealOverlay.hide();
    this.studio.setDreamOmen(0, false);
    this.studio.setTwilightMix(0);
    this.lighting.setTheaterDimming(0);
    this.machine.reset();
    this.magicEffects.reset();
    this.post.setBurstBloomBoost(0);
    this.stateMachine.forceIdle();
    this.ui.setState('IDLE');

    if (animateCamera) {
      this.cameraDirector.returnToHero(1.0);
      this.ui.setCameraPresetLabel(this.cameraDirector.currentPreset);
    }
    this.bus.emit('onMachineReset', { runId, timestamp: performance.now() });
  }

  private reopenPendingReward(): boolean {
    const catalog = this.cardCatalog;
    const ticket = this.gacha.getPendingReward();
    if (!catalog || !ticket || this.recoveringReward || !this.stateMachine.isIdle() || this.cardRevealOverlay.isVisible) return false;
    this.recoveringReward = true;
    this.pendingDrawCount = ticket.cardIds.length === 3 ? 3 : 1;
    const rect = this.bridge.getCardRevealAnchorScreenRect(this.config.anchors.cardSpawn.riseHeight);
    void this.cardRevealOverlay.startRevealSequence(this.gacha.previewReward(ticket, catalog), rect, ticket)
      .catch(() => this.ui.showNotice('礼物已保留，请重新打开。'))
      .finally(() => { this.recoveringReward = false; });
    return true;
  }

  private prepareRunRevealEntries(): void {
    this.magicEffects.setDrawCount(1);
    if (!this.cardCatalog || this.cardCatalog.cards.length === 0) {
      this.pendingRevealEntries = [];
      return;
    }
    const idx = Math.floor(Math.random() * this.cardCatalog.cards.length);
    const chosen = this.cardCatalog.cards[idx];
    const rec = this.gacha.getOwnedRecord(chosen.id);
    this.pendingRevealEntries = [
      {
        card: chosen,
        isNew: !rec,
        ownedCount: Math.max(1, rec?.count ?? 1),
        flavorText: chosen.subtitle
      }
    ];
    void this.cardRevealOverlay.preload(chosen);
  }

  private async launchCardReveal(): Promise<void> {
    const runId = this.currentDrawRunId;
    const rect = this.bridge.getCardRevealAnchorScreenRect(this.config.anchors.cardSpawn.riseHeight);
    try {
      const catalog = await this.cardCatalogReady;
      if (!catalog || runId !== this.currentDrawRunId ||
          (this.stateMachine.state !== 'MAGIC_BURST' && this.stateMachine.state !== 'COMPLETE')) return;
      await this.cardRevealOverlay.startRevealSequence(this.pendingRevealEntries, rect, this.rewardTicket);
    } catch {
      this.ui.showNotice('礼物暂时无法打开，请回到工坊重试。');
    }
  }

  private pickCardEntry(card: CardCatalogItem): RevealEntry {
    const rec = this.gacha.getOwnedRecord(card.id);
    return {
      card,
      isNew: false,
      ownedCount: Math.max(1, rec?.count ?? 1),
      flavorText: card.subtitle
    };
  }

  async openCardAppraisal(cardIdOrIndex: string | number): Promise<boolean> {
    if (this.cardRevealOverlay.isDepositing) return false;
    const catalog = this.cardCatalog ?? (await this.cardCatalogReady);
    if (!catalog) return false;
    const found =
      typeof cardIdOrIndex === 'number'
        ? catalog.cards.find((c) => c.index === cardIdOrIndex)
        : catalog.cards.find((c) => c.id === cardIdOrIndex || String(c.index) === cardIdOrIndex);
    if (!found) return false;
    this.returnToCollectionAfterAppraisal = false;
    await this.cardRevealOverlay.openDirectAppraisal(this.pickCardEntry(found));
    return true;
  }

  private setRenderPausedReason(reason: 'reveal' | 'collection' | 'settings', paused: boolean): void {
    if (paused && reason !== 'settings' && !this.renderPaused && !this.hiddenPaused &&
        this.firstFrameReady && this.weather.hideFlakes()) {
      // Freeze a clean background before the existing modal pause takes effect.
      this.post.render();
    }
    if (paused) this.pauseReasons.add(reason);
    else this.pauseReasons.delete(reason);

    this.syncRenderLoop();
    const modalOpen =
      this.pauseReasons.size > 0 ||
      this.cardRevealOverlay.isVisible ||
      this.collectionModal.isVisible ||
      this.settingsModal.isVisible;
    this.uiRoot.classList.toggle('modal-open', modalOpen);
  }

  private updateCameraInput(): void {
    const enabled = this.stateMachine.isIdle() && !this.renderPaused;
    this.cameraDirector.setInputEnabled(enabled);
    this.ui.setCameraInteractionEnabled(enabled);
  }

  private refreshCollectionDisplays(): void {
    const snap = this.gacha.getSnapshot(this.cardCatalog);
    this.ui.setCollectionBadge(snap.ownedCount, snap.totalCards);
    if (this.collectionModal.isVisible) {
      this.collectionModal.refresh(this.cardCatalog, snap);
    }
  }

  openCollection(): void {
    if (!this.stateMachine.isIdle() || this.preparingDraw || this.recoveringReward || this.pauseReasons.size) return;
    this.setRenderPausedReason('collection', true);
    this.sound.setScoreEmphasis(.77);
    this.collectionModal.open(this.cardCatalog, this.gacha.getSnapshot(this.cardCatalog));
    void this.cardCatalogReady.then(async (catalog) => {
      if (!catalog || !this.collectionModal.isVisible) return;
      this.collectionModal.celebrate(await this.gacha.claimAlbumAchievements(catalog));
    }).catch((error: unknown) => console.warn('Could not check the album milestones', error));
  }

  closeCollection(): void {
    this.collectionModal.close();
  }

  openSettings(): void {
    this.setRenderPausedReason('settings', true);
    this.settingsModal.open(this.gacha.getSettings());
  }

  closeSettings(): void {
    this.settingsModal.close();
  }

  async unlockAllCardsForPreview(): Promise<number> {
    if (__WORKSHOP_RELEASE__) return 0;
    const catalog = this.cardCatalog ?? (await this.cardCatalogReady);
    if (!catalog) return 0;
    this.gacha.unlockAllForPreview(catalog);
    this.refreshCollectionDisplays();
    return catalog.cards.length;
  }

  resetCollectionData(): void {
    this.gacha.resetCollection();
    this.refreshCollectionDisplays();
  }

  private applyQualityOverride(mode: QualityOverride): void {
    this.qualityManager.setOverride(mode);
    this.onResize();
  }

  private applyUserSettings(partial: Partial<UserSettings>): void {
    const next = this.gacha.updateSettings(partial);
    this.syncPersistedSettingsUI(next);
  }

  private syncPersistedSettingsUI(settings: UserSettings = this.gacha.getSettings()): void {
    if (settings.theme !== this.theme.name || !this.uiRoot.dataset.theme) this.applyWorkshopTheme(settings.theme, true);
    this.sound.setMuted(settings.soundMuted);
    this.sound.setVolume(settings.volume);
    this.sound.setBgmEnabled(settings.bgmEnabled);
    this.sound.setAmbienceEnabled(settings.ambienceEnabled);
    this.sound.setSnowAmbience(settings.weather === 'snow' && settings.snowAmbienceEnabled);
    this.sound.setSfxEnabled(settings.sfxEnabled);
    this.ui.setSoundMuted(settings.soundMuted);
    this.weather.select(settings.weather, !this.firstFrameReady || settings.reducedMotion);
    this.uiRoot.dataset.weather = settings.weather;

    this.config.animation.reducedMotion = settings.reducedMotion;
    this.cardRevealOverlay.setReducedMotion(settings.reducedMotion);
    this.reducedFlash = settings.reducedFlash;
    this.cardRevealOverlay.setReducedFlash(settings.reducedFlash);
    this.magicEffects.setReducedFlash(settings.reducedFlash);
    this.uiRoot.classList.toggle('reduced-flash', settings.reducedFlash);
    this.uiRoot.classList.toggle('reduced-motion', settings.reducedMotion);
    this.applyQualityOverride(settings.quality);

    if (this.settingsModal.isVisible) {
      this.settingsModal.sync(settings);
    }
  }

  private applyWorkshopTheme(name: WorkshopThemeName, immediate: boolean): void {
    this.theme.select(name, immediate);
    this.ui.setTheme(name);
    this.cardRevealOverlay.setLighting(name);
    this.sound.setTheme(name, immediate);
    this.uiRoot.dataset.theme = name;
  }

  /**
   * Allows DebugPanel & automated verification to jump directly to any performance stage.
   */
  previewStage(stage: PreviewStageName): void {
    if (__WORKSHOP_RELEASE__) return;
    this.immediateResetToIdle(false);
    this.previewStopAtStage = stage === 'full' ? null : stage;

    if (stage === 'idle') return;
    if (stage === 'full' || stage === 'insert') {
      this.startFromInsert();
      return;
    }

    const runId = this.stateMachine.beginNewRun();
    if (stage === 'roll' || stage === 'contraptions') {
      this.stateMachine.transition('COIN_ROLLING');
      this.stageClock = 0;
      this.rollTrackU = stage === 'contraptions' ? 0.30 : 0.0;
      this.dropPhase = -1;
      if (stage === 'contraptions') {
        this.cameraDirector.setDirect([1.8, 2.65, 4.8], [0.0, 2.25, 0.4]);
        this.machine.contraptions.triggerAllPreview((ev) => {
          this.magicEffects.emitContraptionBurst(ev.worldPosition, 34);
          if (ev.spawnBubbles) this.machine.decorations.spawnContraptionBubbles(ev.worldPosition, 10);
          this.sound.playContraption(ev.index);
        });
      }
      this.cameraDirector.clearUserTakeover();
      return;
    }

    if (stage === 'charge') {
      this.prepareRunRevealEntries();
      this.stateMachine.transition('MAGIC_CHARGING');
      this.stageClock = 0;
      this.machine.track.setLitProgress(1);
      this.studio.setTwilightMix(0.88);
      this.lighting.setTheaterDimming(0.88);
      this.bus.emit('onMagicChargeStart', { runId, timestamp: performance.now() });
      this.sound.playMagicCharge(this.config.animation.chargeDuration);
      this.cameraDirector.clearUserTakeover();
      this.cameraDirector.animateToChargingAltar(this.config.camera.pushInSpeed);
      return;
    }

    if (stage === 'burst') {
      this.prepareRunRevealEntries();
      this.stateMachine.transition('MAGIC_BURST');
      this.stageClock = 0;
      this.burstFiredMask = 0;
      this.revealEmittedForRun = false;
      this.machine.track.setLitProgress(1);
      this.studio.setTwilightMix(1.0);
      this.lighting.setTheaterDimming(1.0);
      this.machine.setAltarState({
        charge01: 1,
        burstFlash: 0.5,
        petalOpen01: 1,
        plinthLift01: 1,
        meter01: 1,
        spinSpeed: 3.2
      });
      this.cameraDirector.clearUserTakeover();
      this.cameraDirector.animateToBurstCloseup(this.config.camera.pushInSpeed);
    }
  }

  private syncRenderLoop(): void {
    this.renderPaused = this.manuallyPaused || this.pauseReasons.size > 0;
    this.updateCameraInput();
    if (!this.firstFrameReady || this.renderPaused || this.hiddenPaused) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    } else if (!this.rafId) {
      this.lastTimeMs = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.tick);

    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const dt = Math.min(0.12, Math.max(0.001, rawDt));

    // Track lightweight rolling FPS average
    if (rawDt > 0 && rawDt < 0.5) {
      this.frameSamples.push(rawDt * 1000);
      if (this.frameSamples.length > 180) this.frameSamples.shift();
    }
    this.renderFrame(dt);
  };

  private renderFrame(dt: number): void {
    this.elapsedSec += dt;
    this.nightAmount = this.theme.advance(dt);
    this.stepSimulation(dt);
    if (this.stateMachine.isIdle() && this.idleCoreCue > 0) {
      this.idleCoreCue = Math.max(0, this.idleCoreCue - dt * .77);
      this.machine.core.setEnergyLevel(.22 + .38 * this.idleCoreCue);
    }
    this.updateLuluCompanion(dt);
    this.surprises.update(dt, this.elapsedSec, this.viewportPixelHeight);
    this.magicEffects.setNightAmount(this.nightAmount);
    this.magicEffects.update(dt, this.elapsedSec, this.viewportPixelHeight);
    const stageLight = this.magicEffects.stageLight;
    const workshopMagic = THREE.MathUtils.clamp(Math.max(this.dynamicAccentLight / 1.1, stageLight.sides * 0.85, stageLight.horizon * 0.62), 0, 1);
    const pixelRatio = this.renderer.getPixelRatio();
    const snow = this.weather.update(dt, this.nightAmount, !this.stateMachine.isIdle(),
      this.config.animation.reducedMotion, this.qualityManager.current.particleScale, this.viewportPixelHeight,
      pixelRatio, this.bridge.luluStatueAnchor);
    this.studio.update(dt, this.elapsedSec, workshopMagic, this.config.animation.reducedMotion, pixelRatio, this.nightAmount, snow);
    this.machine.update(dt, this.elapsedSec, this.stateMachine.isIdle());
    const flashLimit = this.reducedFlash ? 0.50 : 1;
    this.lighting.setMagicDynamics(
      dt,
      this.dynamicCoreBoost * flashLimit,
      0.25 + (this.dynamicAltarLight - 0.25 + stageLight.well * 1.35) * flashLimit,
      (this.dynamicAccentLight + stageLight.horizon * 0.16) * flashLimit,
      this.dynamicAccentHex,
      this.config.animation.reducedMotion ? 0 : this.elapsedSec,
      workshopMagic,
      stageLight.sides + this.studio.cafeSurpriseLight * .85,
      this.magicEffects.collectorLighting,
      this.nightAmount,
      snow
    );
    this.post.setBurstBloomBoost(this.reducedFlash ? 0 : this.dynamicBloomBoost * 0.55, this.reducedFlash ? 0 : this.nightAmount);
    this.cameraDirector.update(dt);
    this.renderer.info.reset();
    this.post.render();
  }

  private stepSimulation(dt: number): void {
    const state = this.stateMachine.state;
    const A = this.config.animation;

    if (state === 'RESETTING') {
      this.stageClock += dt;
      const duration = this.config.animation.reducedMotion ? 0.16 : 0.80;
      const remain = 1 - THREE.MathUtils.smoothstep(this.stageClock, 0, duration);
      this.machine.setRewardOpen(remain);
      this.dynamicAltarLight = THREE.MathUtils.lerp(this.dynamicAltarLight, 0.25, dt * 5);
      this.dynamicCoreBoost *= Math.exp(-dt * 5);
      this.dynamicAccentLight *= Math.exp(-dt * 5);
      this.dynamicBloomBoost *= Math.exp(-dt * 6);
      if (this.stageClock >= duration) {
        this.immediateResetToIdle(false);
        document.getElementById('btn-primary')?.focus({ preventScroll: true });
      }
      return;
    }

    if (state === 'IDLE') {
      this.dynamicCoreBoost = THREE.MathUtils.lerp(this.dynamicCoreBoost, 0, dt * 3);
      this.dynamicAltarLight = THREE.MathUtils.lerp(this.dynamicAltarLight, 0.25, dt * 3);
      this.dynamicAccentLight = THREE.MathUtils.lerp(this.dynamicAccentLight, 0, dt * 3);
      this.dynamicBloomBoost = THREE.MathUtils.lerp(this.dynamicBloomBoost, 0, dt * 4);
      return;
    }

    if (state === 'COIN_INSERT') {
      this.stageClock += dt;
      const dur = 0.72;
      const t = Math.min(1, this.stageClock / dur);
      this.machine.coin.showAtInsertProgress(t, this.machine.track.getFrameAt(0).position);
      this.machine.setAltarState({
        charge01: 0.08 * t,
        petalOpen01: 0.1 + 0.12 * t,
        plinthLift01: 0,
        meter01: 0.12 + 0.1 * t,
        spinSpeed: 0.35
      });

      if (t >= 1) {
        if (this.previewStopAtStage === 'insert') {
          this.previewStopAtStage = null;
          this.machine.coin.updateAlongTrack(this.machine.track, 0.02);
          return;
        }
        this.stageClock = 0;
        this.rollTrackU = 0;
        this.dropPhase = -1;
        this.stateMachine.transition('COIN_ROLLING');
      }
      return;
    }

    if (state === 'COIN_ROLLING') {
      if (this.dropPhase < 0) {
        const frame = this.machine.track.getFrameAt(this.rollTrackU);
        const baseRate = (1 / 3.25) * A.coinSpeed * frame.speedFactor;
        this.rollTrackU = Math.min(1, this.rollTrackU + dt * baseRate);

        this.machine.coin.updateAlongTrack(this.machine.track, this.rollTrackU);
        const coinPos = this.machine.coin.getWorldPosition();
        this.magicEffects.setCoinTrailActive(true, coinPos);
        if (this.previewStopAtStage !== 'contraptions') {
          this.cameraDirector.updateCoinFollow(coinPos, this.rollTrackU, dt);
        }
        this.machine.track.setLitProgress(this.rollTrackU);
        this.sound.playRollTick(frame.speedFactor * 0.7);

        this.machine.contraptions.checkTriggers(
          this.rollTrackU,
          (ev) => {
            this.magicEffects.emitContraptionBurst(ev.worldPosition, 26);
            if (ev.spawnBubbles) {
              this.machine.decorations.spawnContraptionBubbles(ev.worldPosition, 7);
            }
            this.sound.playContraption(ev.index);
          },
          () => {
            this.dynamicCoreBoost = Math.min(0.65, this.dynamicCoreBoost + 0.08);
          }
        );

        const e = this.rollTrackU * 0.45;
        this.machine.core.setEnergyLevel(e);
        this.dynamicCoreBoost = e * 0.85;
        this.machine.setAltarState({
          charge01: this.rollTrackU * 0.25,
          petalOpen01: 0.22 + this.rollTrackU * 0.35,
          plinthLift01: this.rollTrackU * 0.25,
          meter01: 0.22 + this.rollTrackU * 0.4,
          spinSpeed: 0.45 + this.rollTrackU * 0.9
        });

        if (this.rollTrackU >= 1) {
          this.dropPhase = 0;
          this.dropBounceSoundMask = 0;
          this.magicEffects.setCoinTrailActive(false);
        }
      } else {
        this.dropPhase += dt * 1.45 * A.coinSpeed;
        this.machine.coin.updateDropAndBounce(this.machine.track, this.dropPhase);
        if (this.dreamGrade > 0) {
          const radiant = this.dreamGrade === 2;
          const omen = THREE.MathUtils.smoothstep(this.dropPhase, 0.14, 1);
          this.magicEffects.setCollectorOverture(this.dropPhase);
          this.studio.setDreamOmen(omen, radiant);
          this.machine.setPodSeamAccent(omen, radiant);
          this.studio.setTwilightMix(omen * (radiant ? 0.58 : 0.50));
          this.lighting.setTheaterDimming(omen * (radiant ? 0.50 : 0.42));
        } else if (this.magicEffects.isCollectorTriple) {
          const omen = THREE.MathUtils.smoothstep(this.dropPhase,.18,1);
          this.magicEffects.setCollectorOverture(this.dropPhase);
          this.studio.setTwilightMix(omen*.47);
          this.lighting.setTheaterDimming(omen*.39);
        }

        if (this.dropPhase >= 0.5 && !(this.dropBounceSoundMask & 1)) {
          this.dropBounceSoundMask |= 1;
          this.sound.playCoinDropBounce(0);
          this.machine.core.pulseBasinCollect();
          this.magicEffects.emitContraptionBurst(new THREE.Vector3(0, 1.2, 0.1), 20);
        }
        if (this.dropPhase >= 0.78 && !(this.dropBounceSoundMask & 2)) {
          this.dropBounceSoundMask |= 2;
          this.sound.playCoinDropBounce(1);
        }

        if (this.dropPhase >= 1) {
          this.machine.coin.resetHidden();
          if (this.previewStopAtStage === 'roll' || this.previewStopAtStage === 'contraptions') {
            this.previewStopAtStage = null;
            this.immediateResetToIdle(true);
            return;
          }
          this.stageClock = 0;
          this.stateMachine.transition('MAGIC_CHARGING');
          const dreamActive = this.dreamGrade > 0;
          const radiant = this.dreamGrade === 2;
          const ceremony = this.magicEffects.isCollectorTriple;
          if (dreamActive) {
            this.studio.setDreamOmen(1, radiant);
            this.machine.setPodSeamAccent(1, radiant);
          }
          this.studio.setTwilightMix(dreamActive || ceremony ? 0.98 : 0.88);
          this.lighting.setTheaterDimming(dreamActive || ceremony ? 1.0 : 0.88);
          this.bus.emit('onMagicChargeStart', {
            runId: this.stateMachine.activeRunId,
            timestamp: performance.now()
          });
          if (dreamActive) this.sound.playDreamProcession('routes', radiant);
          else if (ceremony) this.sound.playCollectorProcession('routes');
          else {
            this.sound.playMagicCharge(A.chargeDuration);
            if (this.collectorCount) this.sound.playCollectorStarlight('charge');
          }
          this.cameraDirector.animateToChargingAltar(this.config.camera.pushInSpeed, this.pendingDrawCount === 3, ceremony || dreamActive);
          this.ui.setCameraPresetLabel('altar');
        }
      }
      return;
    }

    if (state === 'MAGIC_CHARGING') {
      this.stageClock += dt;
      const t = Math.min(1, this.stageClock / Math.max(0.4, A.chargeDuration));
      const ease = t * t * (3 - 2 * t);
      if (t >= 0.65 && !this.rewardOmenPlayed && (this.dreamGrade || this.collectorCount)) {
        this.rewardOmenPlayed = true;
        const rarity = this.dreamGrade ? 'UR' : 'XR';
        this.rewardOmen.show(rarity, 'omen', this.config.animation.reducedMotion);
        this.sound.playRewardOmen(rarity);
      }

      this.machine.core.setEnergyLevel(0.45 + ease * (this.magicEffects.isCollectorTriple ? .98 : .75));
      this.magicEffects.setChargingProgress(ease);
      this.machine.setAltarState({
        charge01: 0.25 + ease * 0.75,
        petalOpen01: 0.57 + ease * 0.43,
        plinthLift01: 0.25 + ease * 0.75,
        meter01: 0.62 + ease * 0.38,
        spinSpeed: 1.3 + ease * 3.0
      });
      this.dynamicCoreBoost = 0.48 + ease * 0.72;
      this.dynamicAltarLight = 0.4 + ease * 0.72;
      this.dynamicAccentLight = ease * 0.42;
      this.dynamicAccentHex = '#FFA5BC';
      this.dynamicBloomBoost = ease * 0.04;

      if (t >= 1) {
        if (this.previewStopAtStage === 'charge') {
          this.previewStopAtStage = null;
          return;
        }
        this.stageClock = 0;
        this.burstFiredMask = 0;
        this.studio.setTwilightMix(1.0);
        this.lighting.setTheaterDimming(1.0);
        this.stateMachine.transition('MAGIC_BURST');
        if (this.dreamGrade > 0) {
          this.cameraDirector.animateToDreamBurst(this.config.camera.pushInSpeed, this.dreamGrade === 2, this.pendingDrawCount === 3);
        } else {
          this.cameraDirector.animateToBurstCloseup(this.config.camera.pushInSpeed, this.pendingDrawCount === 3, this.magicEffects.isCollectorTriple);
        }
      }
      return;
    }

    if (state === 'MAGIC_BURST') {
      this.stageClock += dt;
      this.machine.setRewardOpen(
        THREE.MathUtils.smoothstep(this.stageClock, A.burst2Time, Math.max(A.burst2Time + 0.12, A.burst3Time - 0.08))
      );

      // Burst 1: Golden Rune Lock + Quarks Spark Punch
      if (this.stageClock >= A.burst1Time && !(this.burstFiredMask & 1)) {
        this.burstFiredMask |= 1;
        this.magicEffects.triggerBurst(1, A.burst1Intensity);
        if (this.dreamGrade > 0) this.sound.playDreamProcession('clasp', this.dreamGrade === 2);
        else if (this.magicEffects.isCollectorTriple) this.sound.playCollectorProcession('clasp');
        else this.sound.playMagicBurst(1);
        this.dynamicAltarLight = 0.85 * A.burst1Intensity;
        this.dynamicAccentLight = 0.45;
        this.dynamicAccentHex = this.dreamGrade === 2 ? '#FF94DA' : '#FFB838';
        this.dynamicBloomBoost = this.dreamGrade > 0 ? 0.055 : 0.04;
      }

      // Burst 2: Peach-Pink & Gold Dual Wave + 3D Crystal Shards
      if (this.stageClock >= A.burst2Time && !(this.burstFiredMask & 2)) {
        this.burstFiredMask |= 2;
        this.sound.playRewardLatch();
        this.magicEffects.triggerBurst(2, A.burst2Intensity);
        if (!this.magicEffects.isCollectorTriple && this.dreamGrade === 0) this.sound.playMagicBurst(2);
        this.dynamicAltarLight = 1.05 * A.burst2Intensity;
        this.dynamicAccentLight = 0.58;
        this.dynamicAccentHex = this.dreamGrade === 2 ? '#FFD67A' : '#FFA5BC';
        this.dynamicCoreBoost = 0.82;
        this.dynamicBloomBoost = this.dreamGrade > 0 ? 0.065 : 0.05;
      }

      // Burst 3: Grand Multi-Color Fairy-Tale Climax + 3D Shards + Micro-Recoil + Card Reveal!
      if (this.stageClock >= A.burst3Time && !(this.burstFiredMask & 4)) {
        this.burstFiredMask |= 4;
        this.magicEffects.triggerBurst(3, A.burst3Intensity);
        this.triggerLuluHop();
        if (this.dreamGrade > 0) this.sound.playDreamProcession('open', this.dreamGrade === 2);
        else if (this.magicEffects.isCollectorTriple) this.sound.playCollectorProcession('open');
        else {
          this.sound.playMagicBurst(3);
          if (this.collectorCount) this.sound.playCollectorStarlight('burst');
        }
        this.cameraDirector.triggerMicroRecoil(this.dreamGrade === 2 ? 0.065 : 0.055);
        this.dynamicAltarLight = 1.25 * Math.min(1.2, A.burst3Intensity);
        this.dynamicAccentLight = this.dreamGrade > 0 ? 0.82 : 0.72;
        this.dynamicAccentHex = this.dreamGrade === 2 ? '#FF8FD6' : '#86C8F7';
        this.dynamicCoreBoost = this.dreamGrade > 0 ? 1.02 : 0.95;
        this.dynamicBloomBoost = this.dreamGrade === 2 ? 0.08 : 0.06;

        if (!this.revealEmittedForRun) {
          this.revealEmittedForRun = true;
          this.bus.emit('onCardReveal', {
            runId: this.stateMachine.activeRunId,
            timestamp: performance.now(),
            anchorWorldPos: [...this.config.anchors.cardSpawn.position],
            cardBounds: {
              width: this.config.anchors.cardSpawn.width,
              height: this.config.anchors.cardSpawn.height,
              riseHeight: this.config.anchors.cardSpawn.riseHeight
            }
          });
          this.launchCardReveal();
        }
      }

      const burstDecay = Math.max(0, 1 - Math.max(0, this.stageClock - A.burst3Time) / 0.9);
      this.dynamicAltarLight = THREE.MathUtils.lerp(this.dynamicAltarLight, 0.72 + burstDecay * 1.15, dt * 5);
      this.dynamicAccentLight = THREE.MathUtils.lerp(this.dynamicAccentLight, 0.4 + burstDecay * 0.85, dt * 4);
      this.dynamicCoreBoost = THREE.MathUtils.lerp(this.dynamicCoreBoost, 0.35 + burstDecay * 0.8, dt * 4);
      this.dynamicBloomBoost = THREE.MathUtils.lerp(this.dynamicBloomBoost, burstDecay * 0.14, dt * 4);

      this.machine.setAltarState({
        charge01: 0.65 + burstDecay * 0.45,
        burstFlash: burstDecay,
        petalOpen01: 1.0,
        plinthLift01: 1.0,
        meter01: 0.98,
        spinSpeed: 0.8 + burstDecay * 3.0
      });

      if (this.stageClock >= A.burst3Time) {
        this.magicEffects.enterCompleteShowcase();
        this.machine.core.setEnergyLevel(0.24);
        this.studio.setDreamOmen(this.dreamGrade > 0 ? 0.32 : 0, this.dreamGrade === 2);
        this.machine.setPodSeamAccent(this.dreamGrade > 0 ? 0.35 : 0, this.dreamGrade === 2);
        this.studio.setTwilightMix(0.76);
        this.lighting.setTheaterDimming(0.63);
        this.stateMachine.transition('COMPLETE');
        this.bus.emit('onDrawAnimationComplete', {
          runId: this.stateMachine.activeRunId,
          timestamp: performance.now()
        });
      }
      return;
    }

    if (state === 'COMPLETE') {
      this.dynamicCoreBoost = THREE.MathUtils.lerp(this.dynamicCoreBoost, 0.22, dt * 2.5);
      this.dynamicAltarLight = THREE.MathUtils.lerp(this.dynamicAltarLight, 0.72, dt * 2.5);
      this.dynamicAccentLight = THREE.MathUtils.lerp(this.dynamicAccentLight, 0.38, dt * 2.5);
      this.dynamicBloomBoost = THREE.MathUtils.lerp(this.dynamicBloomBoost, 0.04, dt * 3.0);
    }
  }

  private triggerLuluHop(): void {
    if (this.config.animation.reducedMotion || !this.config.anchors.luluStatue.idleHop) return;
    this.luluHopActive = true;
    this.luluHopPhase = 0;
  }

  private updateLuluCompanion(dt: number): void {
    const L = this.config.anchors.luluStatue;
    const baseY = L.position[1];
    const baseRotZ = L.rotation[2];
    if (this.config.animation.reducedMotion || !L.idleHop) {
      this.bridge.luluStatueAnchor.position.y = baseY;
      this.bridge.luluStatueAnchor.rotation.z = baseRotZ;
      this.luluHopActive = false;
      return;
    }

    const gentleBreath = Math.sin(this.elapsedSec * 2.1) * 0.014;
    const gentleSway = Math.sin(this.elapsedSec * 1.4) * 0.022;
    let hopOffset = 0;
    if (this.luluHopActive) {
      this.luluHopPhase += dt * 2.2;
      if (this.luluHopPhase >= 1) {
        this.luluHopActive = false;
      } else {
        hopOffset = Math.sin(this.luluHopPhase * Math.PI) * 0.14;
      }
    }
    this.bridge.luluStatueAnchor.position.y = baseY + gentleBreath + hopOffset;
    this.bridge.luluStatueAnchor.rotation.z = baseRotZ + gentleSway;
  }

  getPerfMetrics() {
    const samples = [...this.frameSamples].sort((a, b) => a - b);
    const average = samples.reduce((total, value) => total + value, 0) / Math.max(1, samples.length);
    const p95 = samples[Math.ceil(samples.length * 0.95) - 1] ?? 0;
    const { render, memory } = this.renderer.info;
    return {
      fps: average > 0 ? Math.round(1000 / average) : 0,
      avgFrameMs: Number(average.toFixed(2)),
      p95FrameMs: Number(p95.toFixed(2)),
      tier: this.qualityManager.current.tier,
      drawCalls: render.calls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures
    };
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointercancel', this.onPointerCancel);
    dom.removeEventListener('pointerleave', this.onPointerLeave);
    dom.removeEventListener('webglcontextrestored', this.onSceneContextRestored);

    this.cardRevealOverlay.dispose();
    this.ui.dispose();
    this.collectionModal.dispose();
    this.settingsModal.dispose();
    this.debugPanel?.dispose();
    this.bridge.dispose();
    this.magicEffects.dispose();
    this.machine.dispose();
    this.materials.dispose();
    this.lighting.dispose();
    this.weather.dispose();
    this.studio.dispose();
    this.surprises.dispose();
    this.post.dispose();
    this.cameraDirector.dispose();
    this.qualityManager.dispose();
    this.sound.dispose();
    this.bus.clear();
    this.renderer.dispose();
  }
}
