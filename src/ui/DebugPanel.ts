import { CARD_COUNT, publishedCardId } from '../cards/cardCatalog';
import GUI from 'lil-gui';
import * as THREE from 'three';
import {
  CameraPresetName,
  cloneDefaultConfig,
  MagicFactoryConfig,
  ToneMappingMode
} from '../config/defaultConfig';
import { PreviewStageName } from '../integration/IntegrationBridge';

export interface DebugPanelCallbacks {
  onConfigChanged: () => void;
  onSelectPreset: (preset: CameraPresetName) => void;
  onApplyCameraDirect: (pos: [number, number, number], target: [number, number, number]) => void;
  onPreviewStage: (stage: PreviewStageName) => void;
  onLoadLuluFile: (file: File) => void;
  onUnloadLulu: () => void;
  onResetDefaults: (freshConfig: MagicFactoryConfig) => void;
  onInspectCard?: (cardId: string) => void;
  onUnlockAllCards?: () => void;
  onResetCollection?: () => void;
}

/**
 * Real-time collapsible lil-gui debugging panel (hidden by default).
 * Provides live control over camera, studio lights, PBR materials, glass & bloom,
 * animation timings, magic FX, reserved anchors, stage previews, and JSON export.
 */
export class DebugPanel {
  private gui: GUI;
  private visible = false;
  private fileInput: HTMLInputElement;
  private stateObj = {
    camPosX: 0,
    camPosY: 0,
    camPosZ: 0,
    camTgtX: 0,
    camTgtY: 0,
    camTgtZ: 0,
    preset: 'default' as CameraPresetName
  };

  constructor(
    private config: MagicFactoryConfig,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly targetVec: THREE.Vector3,
    private readonly callbacks: DebugPanelCallbacks
  ) {
    this.gui = new GUI({ title: '魔法工坊实时调试面板', width: 315 });
    this.gui.hide();

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.glb,.gltf';
    this.fileInput.style.display = 'none';
    this.fileInput.addEventListener('change', () => {
      const f = this.fileInput.files?.[0];
      if (f) this.callbacks.onLoadLuluFile(f);
      this.fileInput.value = '';
    });
    document.body.appendChild(this.fileInput);

    this.syncCameraFields();
    this.buildFolders();
  }

  get isVisible(): boolean {
    return this.visible;
  }

  setVisible(show: boolean): void {
    this.visible = show;
    if (show) {
      this.syncCameraFields();
      this.gui.show();
    } else {
      this.gui.hide();
    }
  }

  toggle(): boolean {
    this.setVisible(!this.visible);
    return this.visible;
  }

  syncCameraFields(): void {
    this.stateObj.camPosX = Number(this.camera.position.x.toFixed(2));
    this.stateObj.camPosY = Number(this.camera.position.y.toFixed(2));
    this.stateObj.camPosZ = Number(this.camera.position.z.toFixed(2));
    this.stateObj.camTgtX = Number(this.targetVec.x.toFixed(2));
    this.stateObj.camTgtY = Number(this.targetVec.y.toFixed(2));
    this.stateObj.camTgtZ = Number(this.targetVec.z.toFixed(2));
  }

  replaceConfig(nextConfig: MagicFactoryConfig): void {
    this.config = nextConfig;
    this.gui.destroy();
    this.gui = new GUI({ title: '魔法工坊实时调试面板', width: 315 });
    if (!this.visible) this.gui.hide();
    this.syncCameraFields();
    this.buildFolders();
  }

  private buildFolders(): void {
    const notify = () => this.callbacks.onConfigChanged();

    // 1. 场景与灯光 (Scene, Camera & Lights)
    const fScene = this.gui.addFolder('1. 场景与灯光');
    fScene
      .add(this.stateObj, 'preset', ['default', 'front', 'altar', 'crown'])
      .name('预设视角')
      .onChange((p: CameraPresetName) => this.callbacks.onSelectPreset(p));
    fScene.add(this.config.camera, 'fov', 24, 55, 1).name('视场角 FOV').onChange(notify);

    const applyCam = () =>
      this.callbacks.onApplyCameraDirect(
        [this.stateObj.camPosX, this.stateObj.camPosY, this.stateObj.camPosZ],
        [this.stateObj.camTgtX, this.stateObj.camTgtY, this.stateObj.camTgtZ]
      );
    fScene.add(this.stateObj, 'camPosX', -10, 10, 0.05).name('相机 X').listen().onChange(applyCam);
    fScene.add(this.stateObj, 'camPosY', 0.5, 10, 0.05).name('相机 Y').listen().onChange(applyCam);
    fScene.add(this.stateObj, 'camPosZ', -10, 12, 0.05).name('相机 Z').listen().onChange(applyCam);
    fScene.add(this.stateObj, 'camTgtY', 0.5, 5.5, 0.05).name('目标高度 Y').listen().onChange(applyCam);

    fScene.addColor(this.config.lights, 'keyColor').name('主光颜色').onChange(notify);
    fScene.add(this.config.lights, 'keyIntensity', 0, 4, 0.05).name('主光强度').onChange(notify);
    fScene.add(this.config.lights, 'fillIntensity', 0, 3, 0.05).name('补光强度').onChange(notify);
    fScene.add(this.config.lights, 'rimIntensity', 0, 3, 0.05).name('轮廓光强度').onChange(notify);
    fScene.add(this.config.lights, 'envMapIntensity', 0, 2.5, 0.05).name('环境反射强度').onChange(notify);
    fScene.add(this.config.lights, 'exposure', 0.6, 1.8, 0.02).name('曝光 Exposure').onChange(notify);
    fScene
      .add(this.config.lights, 'toneMapping', ['ACESFilmic', 'AgX', 'Neutral'] as ToneMappingMode[])
      .name('色调映射')
      .onChange(notify);
    fScene.add(this.config.lights, 'shadowsEnabled').name('启用阴影').onChange(notify);
    fScene.add(this.config.lights, 'shadowRadius', 0, 10, 0.5).name('阴影柔和度').onChange(notify);
    fScene.add(this.config.lights, 'twilightDimming', 0, 0.85, 0.05).name('魔法压暗强度').onChange(notify);
    fScene.add(this.config.animation, 'reducedMotion').name('减弱动效').onChange(notify);
    fScene.close();

    // 2. 材质与后处理 (Materials & Bloom)
    const fMat = this.gui.addFolder('2. 材质与辉光');
    fMat.add(this.config.materials, 'goldMetalness', 0.4, 1.0, 0.02).name('香槟金金属度').onChange(notify);
    fMat.add(this.config.materials, 'goldRoughness', 0.05, 0.6, 0.01).name('香槟金粗糙度').onChange(notify);
    fMat.addColor(this.config.materials, 'enamelColor').name('奶油珐琅色').onChange(notify);
    fMat.addColor(this.config.materials, 'accentColor').name('橘子主题色').onChange(notify);
    fMat.add(this.config.materials, 'enamelRoughness', 0.05, 0.7, 0.01).name('珐琅粗糙度').onChange(notify);
    fMat.add(this.config.materials, 'glassMode', ['crystal', 'transmission']).name('玻璃模式').onChange(notify);
    fMat.add(this.config.materials, 'glassOpacity', 0.04, 0.45, 0.01).name('玻璃透明度').onChange(notify);
    fMat.add(this.config.materials, 'glassTransmission', 0.5, 1.0, 0.01).name('透射率(透射式)').onChange(notify);
    fMat.add(this.config.materials, 'glassIor', 1.1, 1.8, 0.01).name('折射率 IOR').onChange(notify);
    fMat.add(this.config.materials, 'glassThickness', 0.02, 0.5, 0.01).name('玻璃厚度').onChange(notify);
    fMat.add(this.config.bloom, 'enabled').name('启用 Bloom').onChange(notify);
    fMat.add(this.config.bloom, 'strength', 0, 1.2, 0.02).name('Bloom 强度').onChange(notify);
    fMat.add(this.config.bloom, 'threshold', 0.5, 1.2, 0.02).name('Bloom 阈值').onChange(notify);
    fMat.add(this.config.bloom, 'radius', 0, 1.0, 0.02).name('Bloom 半径').onChange(notify);
    fMat.close();

    // 3. 动画与魔法特效 (Animation & Magic FX)
    const fAnim = this.gui.addFolder('3. 动画与魔法特效');
    fAnim.add(this.config.animation, 'coinSpeed', 0.4, 2.2, 0.05).name('金币滚动速度').onChange(notify);
    fAnim.add(this.config.animation, 'trackGlowIntensity', 0.5, 3.5, 0.1).name('轨道灯带亮度').onChange(notify);
    fAnim.add(this.config.animation, 'contraptionTempo', 0.5, 2.0, 0.05).name('机关动作节奏').onChange(notify);
    fAnim.add(this.config.animation, 'coreIdleSpeed', 0.1, 2.0, 0.05).name('核心待机转速').onChange(notify);
    fAnim.add(this.config.animation, 'coreChargeSpeed', 1.0, 8.0, 0.1).name('核心蓄能转速').onChange(notify);
    fAnim.add(this.config.animation, 'chargeDuration', 0.8, 3.5, 0.1).name('蓄能时长(秒)').onChange(notify);
    fAnim.add(this.config.animation, 'burst1Intensity', 0.3, 2.0, 0.05).name('爆闪1 强度').onChange(notify);
    fAnim.add(this.config.animation, 'burst2Intensity', 0.4, 2.4, 0.05).name('爆闪2 强度').onChange(notify);
    fAnim.add(this.config.animation, 'burst3Intensity', 0.5, 3.0, 0.05).name('爆闪3 强度').onChange(notify);
    fAnim.add(this.config.animation, 'shockwaveSpeed', 0.5, 2.0, 0.05).name('光波扩散速度').onChange(notify);
    fAnim.add(this.config.animation, 'particleCountScale', 0.3, 1.8, 0.05).name('粒子数量倍率').onChange(notify);
    fAnim.add(this.config.animation, 'particleSize', 0.4, 2.0, 0.05).name('粒子大小倍率').onChange(notify);
    fAnim.addColor(this.config.animation, 'magicPrimaryColor').name('魔法主光色').onChange(notify);
    fAnim.addColor(this.config.animation, 'magicSecondaryColor').name('魔法高光色').onChange(notify);
    fAnim.add(this.config.camera, 'pushInSpeed', 0.4, 2.0, 0.05).name('镜头推进速度').onChange(notify);
    fAnim.close();

    // 4. 预留资产锚点 (Reserved Anchors)
    const fAnchor = this.gui.addFolder('4. 噜噜与闪卡预留锚点');
    fAnchor.add(this.config.anchors, 'showDebugGuides').name('显示锚点包围盒').onChange(notify);

    const luluPos = this.config.anchors.luluStatue.position;
    const luluRot = this.config.anchors.luluStatue.rotation;
    const luluState = {
      x: luluPos[0],
      y: luluPos[1],
      z: luluPos[2],
      rotY: luluRot[1],
      scale: this.config.anchors.luluStatue.scale,
      importGLB: () => this.fileInput.click(),
      unloadGLB: () => this.callbacks.onUnloadLulu()
    };
    const updateLulu = () => {
      this.config.anchors.luluStatue.position = [luluState.x, luluState.y, luluState.z];
      this.config.anchors.luluStatue.rotation = [0, luluState.rotY, 0];
      this.config.anchors.luluStatue.scale = luluState.scale;
      notify();
    };
    fAnchor.add(luluState, 'x', -3.5, 0.0, 0.02).name('噜噜 X').onChange(updateLulu);
    fAnchor.add(luluState, 'y', 0.0, 1.5, 0.02).name('噜噜 Y').onChange(updateLulu);
    fAnchor.add(luluState, 'z', -1.0, 2.8, 0.02).name('噜噜 Z').onChange(updateLulu);
    fAnchor.add(luluState, 'rotY', -Math.PI, Math.PI, 0.05).name('噜噜 Y 旋转').onChange(updateLulu);
    fAnchor.add(luluState, 'scale', 0.3, 2.5, 0.05).name('噜噜 缩放').onChange(updateLulu);
    fAnchor.add(this.config.anchors.luluStatue, 'idleHop').name('噜噜待机互动跳跃').onChange(notify);
    fAnchor.add(luluState, 'importGLB').name('测试导入本地 GLB...');
    fAnchor.add(luluState, 'unloadGLB').name('卸载测试 GLB');

    const cardPos = this.config.anchors.cardSpawn.position;
    const cardState = {
      x: cardPos[0],
      y: cardPos[1],
      z: cardPos[2],
      width: this.config.anchors.cardSpawn.width,
      height: this.config.anchors.cardSpawn.height
    };
    const updateCard = () => {
      this.config.anchors.cardSpawn.position = [cardState.x, cardState.y, cardState.z];
      this.config.anchors.cardSpawn.width = cardState.width;
      this.config.anchors.cardSpawn.height = cardState.height;
      notify();
    };
    fAnchor.add(cardState, 'x', -1.0, 1.0, 0.02).name('闪卡 X').onChange(updateCard);
    fAnchor.add(cardState, 'y', 0.8, 2.8, 0.02).name('闪卡 Y').onChange(updateCard);
    fAnchor.add(cardState, 'z', 1.2, 3.4, 0.02).name('闪卡 Z').onChange(updateCard);
    fAnchor.add(cardState, 'width', 0.4, 1.4, 0.02).name('闪卡宽').onChange(updateCard);
    fAnchor.add(cardState, 'height', 0.6, 1.8, 0.02).name('闪卡高').onChange(updateCard);

    // 5. 阶段单独预览 (Stage Preview)
    const fPreview = this.gui.addFolder('5. 演出阶段单独预览');
    const previewActions = {
      full: () => this.callbacks.onPreviewStage('full'),
      insert: () => this.callbacks.onPreviewStage('insert'),
      roll: () => this.callbacks.onPreviewStage('roll'),
      contraptions: () => this.callbacks.onPreviewStage('contraptions'),
      charge: () => this.callbacks.onPreviewStage('charge'),
      burst: () => this.callbacks.onPreviewStage('burst'),
      idle: () => this.callbacks.onPreviewStage('idle')
    };
    fPreview.add(previewActions, 'full').name('▶ 完整演出');
    fPreview.add(previewActions, 'insert').name('预览: 投币进槽');
    fPreview.add(previewActions, 'roll').name('预览: 轨道滚动');
    fPreview.add(previewActions, 'contraptions').name('预览: 机关联动');
    fPreview.add(previewActions, 'charge').name('预览: 魔法蓄能');
    fPreview.add(previewActions, 'burst').name('预览: 三次爆闪');
    fPreview.add(previewActions, 'idle').name('↺ 恢复待机');

    // 6. 配置管理 (Config Actions)
    const fCfg = this.gui.addFolder('6. 参数管理');
    const cfgActions = {
      resetDefaults: () => {
        const fresh = cloneDefaultConfig();
        this.callbacks.onResetDefaults(fresh);
      },
      exportJSON: () => {
        const payload = JSON.stringify(this.config, null, 2);
        const blob = new Blob([payload], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'capylulu-magic-factory-config.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    };
    fCfg.add(cfgActions, 'resetDefaults').name('恢复默认参数');
    fCfg.add(cfgActions, 'exportJSON').name('导出 JSON 配置');

    // 7. 闪卡与收藏调试 (Holo Cards & Collection Debug)
    const fCards = this.gui.addFolder('7. 闪卡与收藏调试');
    const cardDebugState = {
      cardId: 'card_01',
      inspectCard: () => this.callbacks.onInspectCard?.(cardDebugState.cardId),
      unlockAll: () => this.callbacks.onUnlockAllCards?.(),
      resetCollection: () => this.callbacks.onResetCollection?.(),
      openWorkbench: () => {
        window.open('./tools/holo-workbench.html', '_blank', 'noopener');
      },
      openUrStudio: () => {
        window.open('./tools/holo-card-ur-studio-v2.html', '_blank', 'noopener');
      }
    };
    const cardOptions = Array.from({ length: CARD_COUNT }, (_, i) => publishedCardId(i + 1));
    fCards.add(cardDebugState, 'cardId', cardOptions).name('选择闪卡');
    fCards.add(cardDebugState, 'inspectCard').name('✦ 立即鉴赏该闪卡');
    fCards.add(cardDebugState, 'unlockAll').name('一键解锁全部闪卡');
    fCards.add(cardDebugState, 'resetCollection').name('清空收藏存档');
    fCards.add(cardDebugState, 'openWorkbench').name('打开原版调参工作台 ↗');
    fCards.add(cardDebugState, 'openUrStudio').name('打开 UR/XR 调参工作台 ↗');
    fCards.close();
  }

  dispose(): void {
    this.gui.destroy();
    this.fileInput.remove();
  }
}
