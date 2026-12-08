import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CameraPresetName, MagicFactoryConfig } from '../config/defaultConfig';
import { EventBus, MagicFactoryEventName, MagicFactoryEvents, MachineState } from '../core/EventBus';

export type PreviewStageName = 'full' | 'insert' | 'roll' | 'contraptions' | 'charge' | 'burst' | 'idle';

export interface AppIntegrationController {
  triggerDraw: () => boolean;
  skipPerformance: () => void;
  resetMachine: () => void;
  getState: () => MachineState;
  setCameraPreset: (preset: CameraPresetName, animate?: boolean) => void;
  setCameraDirect?: (pos: [number, number, number], target: [number, number, number]) => void;
  getCameraPose?: () => { position: [number, number, number]; target: [number, number, number] };
  pauseRender: () => void;
  resumeRender: () => void;
  isRenderPaused: () => boolean;
  setDebugGuidesVisible: (visible: boolean) => void;
  exportConfigJSON: () => string;
  previewStage?: (stage: PreviewStageName) => void;
  getCoinProgress: () => number;
  getPerfMetrics: () => {
    fps: number;
    avgFrameMs: number;
    p95FrameMs: number;
    tier: string;
    drawCalls: number;
    triangles: number;
    geometries: number;
    textures: number;
  };
  openCardAppraisal?: (cardId: string | number) => Promise<boolean>;
  isRevealVisible?: () => boolean;
  triggerTripleDraw?: () => boolean;
  openCollection?: () => void;
  closeCollection?: () => void;
  openSettings?: () => void;
  closeSettings?: () => void;
  getCollectionState?: () => unknown;
  unlockAllCardsForPreview?: () => Promise<number>;
  resetCollectionData?: () => void;
  setReducedMotion?: (reduced: boolean) => void;
}

export interface CardScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

/**
 * Decoupled Integration Bridge reserving exact 3D spatial anchors & lifecycle events
 * for future Capylulu GLB statue & native WebGL Flash Card integration.
 * Strict Phase-1 rule: debug guides are hidden by default and NO stand-in models exist.
 */
export class IntegrationBridge {
  readonly luluStatueAnchor = new THREE.Group();
  readonly cardSpawnAnchor = new THREE.Group();

  private luluDebugGroup = new THREE.Group();
  private cardDebugGroup = new THREE.Group();
  private cardWireframeMesh: THREE.LineSegments;
  private cardRiseMesh: THREE.LineSegments;
  private loadedLuluModel: THREE.Object3D | null = null;
  private gltfLoader = new GLTFLoader();
  private debugTextures: THREE.Texture[] = [];

  constructor(
    machineRoot: THREE.Group,
    private readonly bus: EventBus,
    private config: MagicFactoryConfig,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly controller: AppIntegrationController
  ) {
    // 1. luluStatueAnchor on front-left terrace (-1.76, 0.42, 1.05)
    this.luluStatueAnchor.name = 'luluStatueAnchor';
    this.luluStatueAnchor.position.set(...config.anchors.luluStatue.position);
    this.luluStatueAnchor.rotation.set(...config.anchors.luluStatue.rotation);
    this.luluStatueAnchor.scale.setScalar(config.anchors.luluStatue.scale);
    machineRoot.add(this.luluStatueAnchor);

    // Debug-only guide (hidden in formal showcase mode)
    this.luluDebugGroup.name = 'luluStatueDebugGuide';
    const luluBoxGeo = new THREE.BoxGeometry(0.78, 1.05, 0.78);
    luluBoxGeo.translate(0, 0.525, 0);
    const luluWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(luluBoxGeo),
      new THREE.LineBasicMaterial({ color: '#7FA35C', transparent: true, opacity: 0.88 })
    );
    const luluFill = new THREE.Mesh(
      luluBoxGeo,
      new THREE.MeshBasicMaterial({ color: '#99AF77', transparent: true, opacity: 0.14, depthWrite: false })
    );
    const luluAxes = new THREE.AxesHelper(0.55);
    const luluLabel = this.createGuideLabel('luluStatueAnchor (GLB Slot)', '#58723E', '#EEF7E3');
    luluLabel.position.set(0, 1.24, 0);
    this.luluDebugGroup.add(luluWire, luluFill, luluAxes, luluLabel);
    this.luluDebugGroup.visible = config.anchors.showDebugGuides;
    this.luluStatueAnchor.add(this.luluDebugGroup);

    // 2. cardSpawnAnchor above front Crafting Altar (0, 1.52, 2.08)
    this.cardSpawnAnchor.name = 'cardSpawnAnchor';
    this.cardSpawnAnchor.position.set(...config.anchors.cardSpawn.position);
    this.cardSpawnAnchor.rotation.set(...config.anchors.cardSpawn.rotation);
    machineRoot.add(this.cardSpawnAnchor);

    this.cardDebugGroup.name = 'cardSpawnDebugGuide';
    const cw = config.anchors.cardSpawn.width;
    const ch = config.anchors.cardSpawn.height;
    const rise = config.anchors.cardSpawn.riseHeight;

    const cardBoxGeo = new THREE.BoxGeometry(cw, ch, 0.04);
    this.cardWireframeMesh = new THREE.LineSegments(
      new THREE.EdgesGeometry(cardBoxGeo),
      new THREE.LineBasicMaterial({ color: '#E08A28', transparent: true, opacity: 0.92 })
    );
    const cardFill = new THREE.Mesh(
      cardBoxGeo,
      new THREE.MeshBasicMaterial({ color: '#FFDA70', transparent: true, opacity: 0.16, depthWrite: false })
    );
    cardFill.name = 'cardFillBox';

    const riseGeo = new THREE.BoxGeometry(cw * 1.06, ch + rise, 0.08);
    riseGeo.translate(0, rise * 0.5, 0);
    this.cardRiseMesh = new THREE.LineSegments(
      new THREE.EdgesGeometry(riseGeo),
      new THREE.LineBasicMaterial({ color: '#C89B54', transparent: true, opacity: 0.48 })
    );

    const cardAxes = new THREE.AxesHelper(0.45);
    const cardLabel = this.createGuideLabel('cardSpawnAnchor (Flash Card)', '#8C4D14', '#FFF3D8');
    cardLabel.position.set(0, ch * 0.5 + rise + 0.22, 0);
    this.cardDebugGroup.add(this.cardWireframeMesh, cardFill, this.cardRiseMesh, cardAxes, cardLabel);
    this.cardDebugGroup.visible = config.anchors.showDebugGuides;
    this.cardSpawnAnchor.add(this.cardDebugGroup);
  }

  private createGuideLabel(text: string, textColor: string, bgColor: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 420;
    canvas.height = 72;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(6, 8, canvas.width - 12, canvas.height - 16, 18);
    ctx.fill();
    ctx.strokeStyle = textColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.font = 'bold 24px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.debugTextures.push(tex);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.25, 0.21, 1);
    return sprite;
  }

  applyConfig(config: MagicFactoryConfig): void {
    this.config = config;
    const L = config.anchors.luluStatue;
    this.luluStatueAnchor.position.set(...L.position);
    this.luluStatueAnchor.rotation.set(...L.rotation);
    this.luluStatueAnchor.scale.setScalar(L.scale);

    const C = config.anchors.cardSpawn;
    this.cardSpawnAnchor.position.set(...C.position);
    this.cardSpawnAnchor.rotation.set(...C.rotation);

    const fill = this.cardDebugGroup.getObjectByName('cardFillBox') as THREE.Mesh | undefined;
    if (fill) {
      fill.scale.set(C.width / 0.78, C.height / 1.1, 1);
      this.cardWireframeMesh.scale.set(C.width / 0.78, C.height / 1.1, 1);
    }

    this.setDebugGuidesVisible(config.anchors.showDebugGuides);
  }

  setDebugGuidesVisible(visible: boolean): void {
    this.luluDebugGroup.visible = visible;
    this.cardDebugGroup.visible = visible;
  }

  async loadLuluStatue(url: string, decoded?: GLTF): Promise<THREE.Object3D> {
    this.unloadLuluStatue();
    const gltf = decoded ?? await this.gltfLoader.loadAsync(url);
    const model = gltf.scene;

    // Normalize bottom pivot cleanly onto (0, 0, 0) so feet rest firmly on the garden pad
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    if (isFinite(box.min.y)) {
      const cx = (box.min.x + box.max.x) * 0.5;
      const cz = (box.min.z + box.max.z) * 0.5;
      model.position.set(-cx, -box.min.y, -cz);
    }

    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.envMapIntensity = this.config.lights.envMapIntensity;
          }
        }
      }
    });

    this.loadedLuluModel = model;
    this.luluStatueAnchor.add(model);
    return model;
  }

  isLuluLoaded(): boolean {
    return this.loadedLuluModel !== null;
  }

  unloadLuluStatue(): void {
    if (!this.loadedLuluModel) return;
    this.luluStatueAnchor.remove(this.loadedLuluModel);
    this.loadedLuluModel.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    this.loadedLuluModel = null;
  }

  /**
   * Projects the card's world anchor into CSS pixels. The overlay can start above
   * the pod lip while external callers still receive bounds for the original anchor.
   */
  getCardRevealAnchorScreenRect(localRise = 0): CardScreenRect {
    const hw = this.config.anchors.cardSpawn.width * 0.5;
    const hh = this.config.anchors.cardSpawn.height * 0.5;
    const corners = [
      new THREE.Vector3(-hw, localRise - hh, 0),
      new THREE.Vector3(hw, localRise - hh, 0),
      new THREE.Vector3(-hw, localRise + hh, 0),
      new THREE.Vector3(hw, localRise + hh, 0)
    ];

    this.cardSpawnAnchor.updateWorldMatrix(true, false);
    this.camera.updateMatrixWorld();

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const c of corners) {
      c.applyMatrix4(this.cardSpawnAnchor.matrixWorld).project(this.camera);
      const sx = (c.x * 0.5 + 0.5) * vw;
      const sy = (-c.y * 0.5 + 0.5) * vh;
      minX = Math.min(minX, sx);
      minY = Math.min(minY, sy);
      maxX = Math.max(maxX, sx);
      maxY = Math.max(maxY, sy);
    }

    return {
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.round(maxX - minX),
      height: Math.round(maxY - minY),
      centerX: Math.round((minX + maxX) * 0.5),
      centerY: Math.round((minY + maxY) * 0.5)
    };
  }

  exposeGlobalAPI(): void {
    const api = {
      luluStatueAnchor: this.luluStatueAnchor,
      cardSpawnAnchor: this.cardSpawnAnchor,
      on: <K extends MagicFactoryEventName>(event: K, fn: (payload: MagicFactoryEvents[K]) => void) =>
        this.bus.on(event, fn),
      off: <K extends MagicFactoryEventName>(event: K, fn: (payload: MagicFactoryEvents[K]) => void) =>
        this.bus.off(event, fn),
      loadLuluStatue: (url: string) => this.loadLuluStatue(url),
      unloadLuluStatue: () => this.unloadLuluStatue(),
      isLuluLoaded: () => this.isLuluLoaded(),
      setCameraDirect: (pos: [number, number, number], target: [number, number, number]) =>
        this.controller.setCameraDirect?.(pos, target),
      setLuluStatueTransform: (pos?: [number, number, number], rot?: [number, number, number], scale?: number) => {
        if (pos) this.luluStatueAnchor.position.set(...pos);
        if (rot) this.luluStatueAnchor.rotation.set(...rot);
        if (scale !== undefined) this.luluStatueAnchor.scale.setScalar(scale);
      },
      getCardRevealAnchorScreenRect: () => this.getCardRevealAnchorScreenRect(),
      ...this.controller
    };
    (window as unknown as { CapyluluMagicFactory: typeof api }).CapyluluMagicFactory = api;
  }

  dispose(): void {
    this.unloadLuluStatue();
    for (const t of this.debugTextures) t.dispose();
  }
}
