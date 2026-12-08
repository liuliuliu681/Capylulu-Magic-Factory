import { releaseAsset } from '../config/releaseAssets';
import * as THREE from 'three';
import type { StartupProgress } from '../core/StartupProgress';
import { loadStartupModel } from '../core/WorkshopModels';
import { getRewardLidLift, REWARD_LID_OPEN_RAD, REWARD_POD_Z } from '../config/defaultConfig';
import { finishCitrusPeel } from '../scene/CitrusPeelFinish';

export class RewardPod {
  readonly group = new THREE.Group();
  private lid: THREE.Object3D | undefined;
  private closedHingeY = 0;
  private glow: THREE.MeshStandardMaterial | undefined;
  private readonly origSeamEmissive = new THREE.Color('#ff8c38');
  private readonly origSeamColor = new THREE.Color('#ff9d4a');
  private readonly accentColor = new THREE.Color();
  private progress = 0;
  private charge = 0;
  private seamAccent = 0;
  private seamXr = false;
  private disposed = false;
  readonly ready: Promise<void>;

  constructor(onReady: () => void, startup: StartupProgress) {
    this.group.name = 'OrangeRewardPod';
    this.group.position.z = REWARD_POD_Z;
    this.ready = loadStartupModel(startup, 'pod', releaseAsset('./assets/workshop/orange-reward-pod.glb'), ({ scene }) => {
      const lid = scene.getObjectByName('RewardLidPivot');
      const seam = scene.getObjectByName('SeamGlow');
      if (this.disposed || !lid || !(seam instanceof THREE.Mesh) || !(seam.material instanceof THREE.MeshStandardMaterial)) {
        this.freeModel(scene);
        if (!this.disposed) throw new Error('Missing reward pod lid or seam mesh');
        return;
      }
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.receiveShadow = true;
        if (object.material instanceof THREE.MeshStandardMaterial && object.material.name === 'Tangerine glaze') {
          finishCitrusPeel(object.material);
        }
      });
      this.group.add(scene);
      this.lid = lid;
      this.closedHingeY = lid.position.y;
      this.glow = seam.material;
      this.origSeamEmissive.copy(seam.material.emissive);
      this.origSeamColor.copy(seam.material.color);
      this.setOpen(this.progress);
      this.setCharge(this.charge);
      this.setSeamAccent(this.seamAccent, this.seamXr);
      onReady();
    });
  }

  setOpen(progress: number): void {
    this.progress = progress;
    if (this.lid) {
      this.lid.rotation.x = -REWARD_LID_OPEN_RAD * progress;
      this.lid.position.y = this.closedHingeY + getRewardLidLift(progress);
    }
  }

  setCharge(charge: number): void {
    this.charge = charge;
    if (this.glow) {
      this.glow.emissiveIntensity = 0.12 + 2.25 * charge + this.seamAccent * (this.seamXr ? 1.55 : 0.95);
    }
  }

  setSeamAccent(mix01: number, radiant = false): void {
    this.seamAccent = THREE.MathUtils.clamp(mix01, 0, 1);
    this.seamXr = radiant;
    if (!this.glow) return;
    if (this.seamAccent <= 0.001) {
      this.glow.emissive.copy(this.origSeamEmissive);
      this.glow.color.copy(this.origSeamColor);
      this.glow.emissiveIntensity = 0.12 + 2.25 * this.charge;
      return;
    }
    this.accentColor.set(radiant ? '#ff84d8' : '#ffd876');
    this.glow.emissive.copy(this.origSeamEmissive).lerp(this.accentColor, this.seamAccent * 0.85);
    this.glow.color.copy(this.origSeamColor).lerp(this.accentColor, this.seamAccent * 0.6);
    this.glow.emissiveIntensity = 0.12 + 2.25 * this.charge + this.seamAccent * (radiant ? 1.55 : 0.95);
  }

  private freeModel(root: THREE.Object3D): void {
    const materials = new Set<THREE.Material>();
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const items = Array.isArray(object.material) ? object.material : [object.material];
      items.forEach((item) => materials.add(item));
    });
    materials.forEach((material) => material.dispose());
  }

  dispose(): void {
    this.disposed = true;
    this.freeModel(this.group);
    this.group.clear();
  }
}
