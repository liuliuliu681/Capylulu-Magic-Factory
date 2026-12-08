import { releaseAsset } from '../config/releaseAssets';
import * as THREE from 'three';
import gsap from 'gsap';
import type { StartupProgress } from '../core/StartupProgress';
import { loadStartupModel } from '../core/WorkshopModels';
import { MaterialLibrary } from '../scene/MaterialLibrary';
import { finishCitrusPeel } from '../scene/CitrusPeelFinish';
import { createBeveledStarGeometry, createPillBoxGeometry, createRoundedLathe } from './GeometryUtils';

/**
 * V2.0 Concept-Matched Tangerine Coin-Insert Crown seated cleanly atop dome neck (y = 3.66..4.96):
 * - Chunky sunny-mango collar (y = 3.66..3.94) dotted with 16 cream-white pearl polka dots
 * - Big plump oblate juicy tangerine (r = 0.76, y = 4.38) with organic lobes & peel texture
 * - Front-upper recessed rounded pill coin slot matching concept close-up ("投币装置")
 * - 1 chunky curved tender-green leaf arching up-right + 1 plump 5-petal cream daisy flower
 * - Interior curved golden chute feeding SpiralTrack entry (0, 3.38, 1.38)
 */
export class TangerineCrown {
  readonly group = new THREE.Group();
  readonly wobblePivot = new THREE.Group();
  readonly interactiveHitbox: THREE.Mesh;

  private haloMat: THREE.MeshStandardMaterial;
  private slotGlowMat: THREE.MeshStandardMaterial;
  private wobbleTween: gsap.core.Tween | null = null;
  private haloBoost = 0;
  private sculpt?: THREE.Group;
  private disposed = false;

  readonly worldFocusPoint = new THREE.Vector3(0, 4.32, 0.25);
  readonly ready: Promise<void>;

  constructor(materials: MaterialLibrary, startup: StartupProgress) {
    this.group.name = 'TangerineCrown';
    this.wobblePivot.position.set(0, 3.92, 0);
    this.group.add(this.wobblePivot);

    // 1. Compact Tapered Mango-Yellow Collar hugging dome top seamlessly (y = 3.66..3.94)
    const collarGeo = createRoundedLathe(
      [
        [0.68, 3.66],
        [0.78, 3.72],
        [0.79, 3.83],
        [0.72, 3.92],
        [0.56, 3.97],
        [0.42, 3.97]
      ],
      48
    );
    const collar = new THREE.Mesh(collarGeo, materials.mangoEnamel);
    collar.castShadow = true;
    collar.receiveShadow = true;
    this.group.add(collar);

    const goldRim = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.022, 12, 56), materials.champagneGold);
    goldRim.rotation.x = Math.PI / 2;
    goldRim.position.y = 3.71;
    this.group.add(goldRim);

    const beadGeo = new THREE.SphereGeometry(0.036, 12, 10);
    const beadsInst = new THREE.InstancedMesh(beadGeo, materials.creamEnamel, 16);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 0.77, 3.82, Math.sin(a) * 0.77);
      dummy.scale.set(1, 0.9, 1);
      dummy.updateMatrix();
      beadsInst.setMatrixAt(i, dummy.matrix);
    }
    beadsInst.instanceMatrix.needsUpdate = true;
    this.group.add(beadsInst);

    // 2. Soft Warm Invite Halo around Crown Collar
    this.haloMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFEAA6'),
      emissive: new THREE.Color('#FFB838'),
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.08
    });
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.018, 12, 64), this.haloMat);
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.y = 3.91;
    this.group.add(haloRing);

    // 3. Plump Oblate Juicy Tangerine Fruit (center at wobblePivot + 0.48 => y = 4.40)
    const tangerineGeo = new THREE.SphereGeometry(0.75, 48, 36);
    const pos = tangerineGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const angle = Math.atan2(vz, vx);
      const radialFactor = Math.sqrt(vx * vx + vz * vz) / 0.75;
      const lobe = 1.0 + 0.022 * Math.cos(angle * 10) * Math.sin(radialFactor * Math.PI);
      const poleIndent = vy > 0.48 ? -0.048 * Math.pow((vy - 0.48) / 0.27, 2) : 0;
      pos.setXYZ(i, vx * lobe * 1.08, vy * 0.78 + poleIndent, vz * lobe * 1.08);
    }
    tangerineGeo.computeVertexNormals();

    const tangerineMesh = new THREE.Mesh(tangerineGeo, materials.tangerineVinyl);
    tangerineMesh.position.set(0, 0.48, 0);
    tangerineMesh.castShadow = true;
    tangerineMesh.receiveShadow = true;
    this.wobblePivot.add(tangerineMesh);

    // 4. Sculpted Green Calyx, Curved Leaf & Plump 5-Petal Cream Daisy Blossom
    const calyx = new THREE.Mesh(createBeveledStarGeometry(5, 0.16, 0.075, 0.024, 0.008), materials.leafMatte);
    calyx.rotation.x = Math.PI / 2;
    calyx.position.set(0, 0.99, 0);
    this.wobblePivot.add(calyx);

    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.98, 0),
      new THREE.Vector3(0.03, 1.09, -0.02),
      new THREE.Vector3(0.08, 1.18, -0.04)
    ]);
    const stemMesh = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 10, 0.032, 10, false), materials.leafMatte);
    stemMesh.castShadow = true;
    this.wobblePivot.add(stemMesh);

    // One large expressive curved leaf arching right (concept silhouette)
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.bezierCurveTo(0.14, 0.18, 0.42, 0.2, 0.52, 0.02);
    leafShape.bezierCurveTo(0.38, -0.14, 0.14, -0.1, 0, 0);
    const leafGeo = new THREE.ExtrudeGeometry(leafShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 3,
      curveSegments: 16
    });
    leafGeo.computeVertexNormals();

    const mainLeaf = new THREE.Mesh(leafGeo, materials.leafMatte);
    mainLeaf.position.set(0.04, 1.04, -0.02);
    mainLeaf.rotation.set(0.24, -0.22, 0.36);
    mainLeaf.castShadow = true;
    this.wobblePivot.add(mainLeaf);

    // Plump 5-petal cream daisy nestled cleanly on front-upper left crown
    const blossom = new THREE.Group();
    blossom.position.set(-0.22, 0.96, 0.26);
    blossom.rotation.set(0.55, 0.22, 0.35);
    const petalGeo = new THREE.SphereGeometry(0.072, 12, 10);
    petalGeo.scale(1.0, 0.56, 1.28);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const p = new THREE.Mesh(petalGeo, materials.creamEnamel);
      p.position.set(Math.cos(a) * 0.088, 0, Math.sin(a) * 0.088);
      p.rotation.y = -a + Math.PI * 0.5;
      p.castShadow = true;
      blossom.add(p);
    }
    const blossomCenter = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), materials.mangoEnamel);
    blossomCenter.position.y = 0.02;
    blossom.add(blossomCenter);
    this.wobblePivot.add(blossom);

    // 5. Crisp Horizontal Pill Coin Slot proudly seated on front-upper slope of tangerine
    const slotAssembly = new THREE.Group();
    slotAssembly.position.set(0, 0.65, 0.78);
    slotAssembly.rotation.x = -0.38;

    this.slotGlowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFCB5A'),
      emissive: new THREE.Color('#FFB02E'),
      emissiveIntensity: 0.45,
      roughness: 0.28
    });
    const slotCollar = new THREE.Mesh(
      createPillBoxGeometry(0.44, 0.115, 0.038, 0.016),
      this.slotGlowMat
    );
    slotCollar.castShadow = true;
    slotAssembly.add(slotCollar);

    const innerDark = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.048, 0.05),
      materials.darkRecess
    );
    innerDark.position.z = 0.018;
    slotAssembly.add(innerDark);

    this.wobblePivot.add(slotAssembly);

    // 6. Sleek Interior Curved Golden Chute feeding smoothly into SpiralTrack entry
    const chuteCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 3.74, 0.28),
      new THREE.Vector3(-0.04, 3.58, 0.88),
      new THREE.Vector3(-0.04, 3.43, 1.32),
      new THREE.Vector3(0.0, 3.38, 1.38)
    ]);
    const chuteMesh = new THREE.Mesh(new THREE.TubeGeometry(chuteCurve, 18, 0.07, 12, false), materials.mangoEnamel);
    chuteMesh.castShadow = true;
    this.group.add(chuteMesh);

    // 7. Generous Raycast Hitbox
    this.interactiveHitbox = new THREE.Mesh(
      new THREE.SphereGeometry(0.92, 16, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.interactiveHitbox.position.set(0, 4.42, 0);
    this.interactiveHitbox.userData.interactive = 'tangerineCrown';
    this.group.add(this.interactiveHitbox);
    const fallback = [...this.wobblePivot.children];
    this.ready = loadStartupModel(startup, 'crown', releaseAsset('./assets/workshop/citrus-coin-crown.glb'), ({ scene }) => {
      if (this.disposed) {
        this.freeSculpt(scene);
        return;
      }
      if (!scene.getObjectByProperty('isMesh', true)) throw new Error('Missing citrus crown meshes');
      this.sculpt = scene;
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = object.name === 'Coin_citrus';
          object.receiveShadow = true;
          if (object.material instanceof THREE.MeshStandardMaterial && object.material.name === 'Tangerine glaze') {
            finishCitrusPeel(object.material);
          }
        }
      });
      fallback.forEach((object) => { object.visible = false; });
      this.wobblePivot.add(scene);
    });
  }

  playInsertWobble(): void {
    this.wobbleTween?.kill();
    this.wobblePivot.rotation.set(0, 0, 0);
    this.wobblePivot.scale.set(1, 1, 1);

    const state = { phase: 0 };
    this.wobbleTween = gsap.to(state, {
      phase: 1,
      duration: 0.85,
      ease: 'power2.out',
      onUpdate: () => {
        const p = state.phase;
        const decay = Math.exp(-p * 4.5);
        this.wobblePivot.rotation.z = Math.sin(p * Math.PI * 5) * 0.1 * decay;
        this.wobblePivot.rotation.x = Math.cos(p * Math.PI * 4) * 0.07 * decay;
        const squash = 1 - Math.sin(p * Math.PI * 3) * 0.065 * decay;
        const stretch = 1 / Math.sqrt(squash);
        this.wobblePivot.scale.set(stretch, squash, stretch);
        this.haloBoost = Math.sin(Math.min(1, p * 2.2) * Math.PI) * 1.4;
      },
      onComplete: () => {
        this.wobblePivot.rotation.set(0, 0, 0);
        this.wobblePivot.scale.set(1, 1, 1);
        this.haloBoost = 0;
      }
    });
  }

  update(elapsed: number, isIdle: boolean): void {
    const invitePulse = isIdle ? 0.22 * (0.5 + 0.5 * Math.sin(elapsed * 2.4)) : 0.04;
    this.haloMat.emissiveIntensity = 0.72 + invitePulse + this.haloBoost;
    this.slotGlowMat.emissiveIntensity = 0.72 + invitePulse * 1.2 + this.haloBoost;
  }

  reset(): void {
    this.wobbleTween?.kill();
    this.wobbleTween = null;
    this.wobblePivot.rotation.set(0, 0, 0);
    this.wobblePivot.scale.set(1, 1, 1);
    this.haloBoost = 0;
  }

  private freeSculpt(root: THREE.Object3D): void {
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
    this.reset();
    if (this.sculpt) {
      this.freeSculpt(this.sculpt);
      this.sculpt.removeFromParent();
    }
    this.haloMat.dispose();
    this.slotGlowMat.dispose();
  }
}
