import * as THREE from 'three';
import { MagicFactoryConfig } from '../config/defaultConfig';

import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import gsap from 'gsap';
import { CameraPresetName } from '../config/defaultConfig';

export class CameraDirector {
  readonly controls: OrbitControls;
  private activePreset: CameraPresetName = 'default';
  private activeTweens: gsap.core.Animation[] = [];
  private userInteracting = false;
  private isFree = false;
  private inputEnabled = true;
  private savedView?: { position: THREE.Vector3; target: THREE.Vector3; preset: CameraPresetName; free: boolean };
  private readonly orbitCenter = new THREE.Vector3(0, 1.85, 0);
  private readonly orbitOffset = new THREE.Vector3();

  private followActive = false;
  private desiredFollowPos = new THREE.Vector3();
  private desiredFollowTarget = new THREE.Vector3();
  private recoilOffset = new THREE.Vector3();
  private recoilVelocity = new THREE.Vector3();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly domElement: HTMLElement,
    private config: MagicFactoryConfig
  ) {
    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = true;
    this.controls.panSpeed = 0.64;
    this.controls.screenSpacePanning = false;
    this.controls.cursor.copy(this.orbitCenter);
    this.controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 30;
    this.controls.minPolarAngle = 0.24;
    this.controls.maxPolarAngle = Math.PI * 0.476;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.85;

    this.controls.addEventListener('start', () => {
      this.userInteracting = true;
      this.enterFreeOrbit();
    });
    domElement.addEventListener('wheel', this.onWheel, { passive: false, capture: true });
    this.controls.addEventListener('end', () => {
      this.userInteracting = false;
    });

    this.applyPreset('default', false);
  }

  get currentPreset(): CameraPresetName {
    return this.activePreset;
  }

  getPose() {
    return { position: this.camera.position.toArray(), target: this.controls.target.toArray() };
  }

  private wheelDistance = 0;

  private enterFreeOrbit(): void {
    this.followActive = false;
    this.cancelTransitions();
    this.isFree = true;
    this.controls.maxTargetRadius = 2.4;
  }

  private onWheel = (event: WheelEvent): void => {
    if (!this.inputEnabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.enterFreeOrbit();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.domElement.clientHeight : 1);
    this.wheelDistance = THREE.MathUtils.clamp(this.wheelDistance + pixels * 0.0016, -0.55, 0.55);
  };

  updateConfig(config: MagicFactoryConfig): void {
    this.config = config;
    this.camera.fov = config.camera.fov;
    this.camera.updateProjectionMatrix();
  }

  private getAspectAdaptedPosition(
    basePos: [number, number, number],
    target: [number, number, number]
  ): THREE.Vector3 {
    const pos = new THREE.Vector3(...basePos);
    const tgt = new THREE.Vector3(...target);
    const aspect = this.camera.aspect || 1.6;
    if (aspect < 1) {
      const narrow = 1 - THREE.MathUtils.smoothstep(aspect, 0.43, 1);
      const offset = pos.sub(tgt);
      const wideShot = THREE.MathUtils.smoothstep(offset.length(), 6, 10);
      offset.multiplyScalar(1 + narrow * (0.40 + wideShot * 0.39));
      offset.x *= 1 - narrow * 0.34;
      return this.getAspectAdaptedTarget(target).add(offset);
    }
    return pos;
  }

  private getAspectAdaptedTarget(target: [number, number, number]): THREE.Vector3 {
    const tgt = new THREE.Vector3(...target);
    if (target[0] < -0.3 && this.camera.aspect < 0.8) {
      const narrow = 1 - THREE.MathUtils.smoothstep(this.camera.aspect, 0.43, 0.8);
      tgt.x -= 0.22 * narrow;
      tgt.y -= 0.14 * narrow;
    }
    return tgt;
  }

  clearUserTakeover(): void {
    this.isFree = false;
    this.wheelDistance = 0;
    this.controls.maxTargetRadius = Infinity;
  }

  setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    this.controls.enabled = enabled;
    if (!enabled) this.userInteracting = false;
  }

  beginDraw(): void {
    this.savedView = { position: this.camera.position.clone(), target: this.controls.target.clone(),
      preset: this.activePreset, free: this.isFree };
    this.clearUserTakeover();
    this.setInputEnabled(false);
  }

  restoreWorkshopView(animate: boolean, duration = 0.8): CameraPresetName {
    const saved = this.savedView;
    this.savedView = undefined;
    if (!saved?.free) {
      const preset = saved?.preset ?? 'default';
      this.applyPreset(preset, animate, duration);
      return preset;
    }
    this.activePreset = saved.preset;
    this.followActive = false;
    if (animate) this.animateAroundWorkshop(saved.position, saved.target, duration);
    else this.setPose(saved.position, saved.target);
    return this.activePreset;
  }

  applyPreset(preset: CameraPresetName, animate = true, duration = 0.95): void {
    this.clearUserTakeover();
    this.activePreset = preset;
    this.followActive = false;
    const C = this.config.camera;
    let rawPos: [number, number, number] = C.defaultPosition;
    let rawTarget: [number, number, number] = C.defaultTarget;

    switch (preset) {
      case 'front':
        rawPos = C.frontPosition;
        rawTarget = C.frontTarget;
        break;
      case 'altar':
        rawPos = C.altarPosition;
        rawTarget = C.altarTarget;
        break;
      case 'crown':
        rawPos = C.crownPosition;
        rawTarget = C.crownTarget;
        break;
      case 'default':
      default:
        rawPos = C.defaultPosition;
        rawTarget = C.defaultTarget;
        break;
    }

    const destPos = this.getAspectAdaptedPosition(rawPos, rawTarget);
    const destTarget = this.getAspectAdaptedTarget(rawTarget);

    this.cancelTransitions();

    if (!animate) {
      this.setPose(destPos, destTarget);
      return;
    }

    if (this.camera.position.z < 3.1) this.animateAroundWorkshop(destPos, destTarget, duration);
    else this.animateTo(destPos, destTarget, duration);
  }

  cycleShowcasePreset(): CameraPresetName {
    const order: CameraPresetName[] = ['default', 'front', 'altar'];
    const idx = order.indexOf(this.activePreset);
    const next = order[(idx + 1) % order.length];
    this.applyPreset(next, true, 0.9);
    return next;
  }

  animateToInsertCrown(): void {
    this.followActive = false;
    const C = this.config.camera;
    const destPos = this.getAspectAdaptedPosition(C.crownPosition, C.crownTarget);
    const destTarget = new THREE.Vector3(...C.crownTarget);
    this.activePreset = 'crown';
    if (this.config.animation.reducedMotion) this.setPose(destPos, destTarget);
    else if (this.camera.position.z < 5 || Math.abs(this.camera.position.x) > 6.3) {
      this.animateAroundWorkshop(destPos, destTarget, 0.68);
    } else this.animateTo(destPos, destTarget, 0.68);
  }

  updateCoinFollow(coinWorldPos: THREE.Vector3, trackU: number, dt: number): void {
    if (!this.followActive) {
      this.cancelTransitions();
      this.followActive = true;
    }

    const focusY = THREE.MathUtils.clamp(coinWorldPos.y * 0.74 + 0.68, 1.85, 3.35);
    const focusX = THREE.MathUtils.clamp(coinWorldPos.x * 0.35, -0.45, 0.45);
    const focusZ = THREE.MathUtils.clamp(coinWorldPos.z * 0.25 + 0.22, -0.05, 0.55);
    this.desiredFollowTarget.set(focusX, focusY, focusZ);

    const azimuth = THREE.MathUtils.clamp(coinWorldPos.x * 0.4, -0.54, 0.54);
    const padding = 1 - THREE.MathUtils.smoothstep(this.camera.aspect, 0.44, 1);
    const dist = 6.7 + padding * 1.9 + 0.24 * Math.sin(trackU * Math.PI);
    const camY = focusY + 0.86;

    this.desiredFollowPos.set(
      focusX + Math.sin(azimuth) * dist,
      camY,
      focusZ + Math.cos(azimuth) * dist
    );

    const k = 1 - Math.exp(-dt * 4.8);
    this.controls.target.lerp(this.desiredFollowTarget, k);
    this.camera.position.lerp(this.desiredFollowPos, k);
  }

  animateToChargingAltar(speedMultiplier = 1.0, wideMagic = false, collector = false): void {
    this.followActive = false;
    const rawPos: [number, number, number] = collector ? [.67, 3.69, 10.6] : wideMagic ? [1.40, 3.12, 8.72] : [2.10, 2.80, 7.75];
    const rawTgt: [number, number, number] = collector ? [0, 1.67, 1.10] : [-0.12, 1.65, 1.55];
    const destPos = this.getAspectAdaptedPosition(rawPos, rawTgt);
    const destTarget = new THREE.Vector3(...rawTgt);
    const dur = THREE.MathUtils.clamp(1.2 / Math.max(0.25, speedMultiplier), 0.55, 2.2);
    this.activePreset = 'altar';
    this.animateTo(destPos, destTarget, dur);
  }

  animateToBurstCloseup(speedMultiplier = 1.0, wideMagic = false, collector = false): void {
    this.followActive = false;
    const [x, y, z] = this.config.camera.altarPosition;
    const rawPos: [number, number, number] = collector ? [x * .45, y + .56, z + 1.86] : wideMagic ? [x * 0.74, y + 0.25, z + 0.95] : [x, y, z];
    const rawTgt: [number, number, number] = collector ? [0, 1.46, 2.53] : this.config.camera.altarTarget;
    const destPos = this.getAspectAdaptedPosition(rawPos, rawTgt);
    const destTarget = new THREE.Vector3(...rawTgt);
    const dur = THREE.MathUtils.clamp(0.9 / Math.max(0.25, speedMultiplier), 0.45, 1.8);
    this.activePreset = 'altar';
    this.animateTo(destPos, destTarget, dur);
  }

  animateToDreamBurst(speedMultiplier = 1.0, radiant = false, wideMagic = false): void {
    this.followActive = false;
    const [x, y, z] = this.config.camera.altarPosition;
    const rawPos: [number, number, number] = wideMagic
      ? [x * 0.56, y + (radiant ? 0.34 : 0.46), z + (radiant ? 1.42 : 1.72)]
      : [x * (radiant ? 0.44 : 0.52), y + (radiant ? 0.20 : 0.30), z + (radiant ? 1.02 : 1.24)];
    const rawTgt: [number, number, number] = [0, radiant ? 1.56 : 1.50, 2.48];
    const destPos = this.getAspectAdaptedPosition(rawPos, rawTgt);
    const destTarget = new THREE.Vector3(...rawTgt);
    const dur = THREE.MathUtils.clamp(0.85 / Math.max(0.25, speedMultiplier), 0.42, 1.6);
    this.activePreset = 'altar';
    this.animateTo(destPos, destTarget, dur);
    if (radiant && !this.config.animation.reducedMotion) {
      const baseFov = this.config.camera.fov;
      const fovState = { fov: baseFov };
      const pulse = gsap.timeline();
      pulse.to(fovState, {
        fov: Math.max(24, baseFov - 2.6),
        duration: dur * 0.42,
        ease: 'power2.out',
        onUpdate: () => {
          this.camera.fov = fovState.fov;
          this.camera.updateProjectionMatrix();
        }
      });
      pulse.to(fovState, {
        fov: baseFov,
        duration: dur * 0.68,
        ease: 'power2.inOut',
        onUpdate: () => {
          this.camera.fov = fovState.fov;
          this.camera.updateProjectionMatrix();
        }
      });
      this.activeTweens.push(pulse);
    }
  }

  triggerMicroRecoil(strength = 0.04): void {
    if (this.userInteracting || this.config.animation.reducedMotion) return;
    this.recoilVelocity.set(0, strength * 0.65, strength);
  }

  animateToCardShowcase(speedMultiplier = 1.0): void {
    this.followActive = false;
    const C = this.config.camera;
    const destPos = this.getAspectAdaptedPosition(C.altarPosition, C.altarTarget);
    const destTarget = this.getAspectAdaptedTarget(C.altarTarget);
    const dur = THREE.MathUtils.clamp(1.1 / Math.max(0.25, speedMultiplier), 0.45, 2.2);
    this.activePreset = 'altar';
    this.animateTo(destPos, destTarget, dur);
  }

  returnToHero(duration = 1.05): void {
    if (this.userInteracting) return;
    this.restoreWorkshopView(!this.config.animation.reducedMotion, duration);
  }

  setDirect(position: [number, number, number], target: [number, number, number]): void {
    this.clearUserTakeover();
    this.followActive = false;
    this.cancelTransitions();
    this.camera.position.set(...position);
    this.controls.target.set(...target);
    this.camera.lookAt(this.controls.target);
  }

  private setPose(position: THREE.Vector3, target: THREE.Vector3): void {
    this.camera.position.copy(position);
    this.controls.target.copy(target);
    this.camera.lookAt(target);
  }

  private animateAroundWorkshop(destPos: THREE.Vector3, destTarget: THREE.Vector3, duration: number): void {
    this.cancelTransitions();
    const start = new THREE.Spherical().setFromVector3(this.camera.position);
    const end = new THREE.Spherical().setFromVector3(destPos);
    const theta = THREE.MathUtils.euclideanModulo(end.theta - start.theta + Math.PI, Math.PI * 2) - Math.PI;
    const arc = Math.max(start.radius, end.radius, 8);
    const orbit = new THREE.Spherical();
    const point = new THREE.Vector3();
    const target = this.controls.target.clone();
    const aim = new THREE.Vector3();
    const progress = { t: 0 };
    this.activeTweens.push(gsap.to(progress, {
      t: 1, duration, ease: 'power2.inOut',
      onUpdate: () => {
        const { t } = progress;
        const outside = THREE.MathUtils.smoothstep(t, 0, .30) * THREE.MathUtils.smoothstep(1 - t, 0, .30);
        orbit.set(
          THREE.MathUtils.lerp(THREE.MathUtils.lerp(start.radius, end.radius, t), arc, outside),
          THREE.MathUtils.lerp(start.phi, end.phi, t),
          start.theta + theta * t
        );
        point.setFromSpherical(orbit);
        aim.lerpVectors(target, destTarget, t);
        this.setPose(point, aim);
      }
    }));
  }

  private animateTo(destPos: THREE.Vector3, destTarget: THREE.Vector3, duration: number): void {
    this.cancelTransitions();
    const t1 = gsap.to(this.camera.position, {
      x: destPos.x,
      y: destPos.y,
      z: destPos.z,
      duration,
      ease: 'power2.inOut'
    });
    const t2 = gsap.to(this.controls.target, {
      x: destTarget.x,
      y: destTarget.y,
      z: destTarget.z,
      duration,
      ease: 'power2.inOut',
      onUpdate: () => this.camera.lookAt(this.controls.target)
    });
    this.activeTweens.push(t1, t2);
  }

  cancelTransitions(): void {
    for (const tw of this.activeTweens) tw.kill();
    this.activeTweens.length = 0;
    if (Math.abs(this.camera.fov - this.config.camera.fov) > 0.001) {
      this.camera.fov = this.config.camera.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  onResize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = aspect < 0.75 ? 31 : 25;
  }

  update(dt = 0.016): void {
    if (this.recoilOffset.lengthSq() > 1e-6 || this.recoilVelocity.lengthSq() > 1e-6) {
      this.recoilOffset.addScaledVector(this.recoilVelocity, dt * 8.0);
      this.recoilVelocity.multiplyScalar(Math.exp(-dt * 12.0));
      this.recoilOffset.multiplyScalar(Math.exp(-dt * 7.5));
      this.camera.position.addScaledVector(this.recoilOffset, dt * 2.0);
    }
    if (this.inputEnabled && this.isFree) {
      if (Math.abs(this.wheelDistance) > 0.0001) {
        const step = this.wheelDistance * (1 - Math.exp(-dt * 15));
        this.wheelDistance -= step;
        const radius = this.orbitOffset.copy(this.camera.position).sub(this.controls.target).length();
        if (radius > 0) {
          const zoom = THREE.MathUtils.clamp(radius * Math.exp(step), 6.7, this.controls.maxDistance);
          this.camera.position.copy(this.controls.target).addScaledVector(this.orbitOffset, zoom / radius);
        }
      }
      this.controls.dampingFactor = 1 - Math.pow(0.93, dt * 60);
      this.controls.update(dt);
      // Keep the eye above the platform and outside the workshop's shell.
      const offset = this.orbitOffset.copy(this.camera.position).sub(this.orbitCenter);
      const distance = offset.length();
      if (distance > 0 && distance < 7.8) {
        const safeDistance = THREE.MathUtils.damp(distance, 7.8, 17, dt);
        this.camera.position.copy(this.orbitCenter).addScaledVector(offset, safeDistance / distance);
      }
      this.camera.position.y = Math.max(2.15, this.camera.position.y);
    }
    this.camera.lookAt(this.controls.target);
  }

  dispose(): void {
    this.cancelTransitions();
    this.domElement.removeEventListener('wheel', this.onWheel, true);
    this.controls.dispose();
  }
}
