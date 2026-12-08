import * as THREE from 'three';
import { MaterialLibrary } from '../scene/MaterialLibrary';
import { createBubbleShaderMaterial } from '../vfx/MagicShaders';
import {
  createBeveledStarGeometry,
  createCrescentMoonGeometry,
  createPuffyStarGeometry,
  createSoftCloudGroup
} from './GeometryUtils';

interface BubbleEntry {
  basePos: THREE.Vector3;
  radius: number;
  speed: number;
  phase: number;
  amplitude: number;
  transient: boolean;
  age: number;
  maxAge: number;
}

interface HangingCharm {
  pivot: THREE.Group;
  phase: number;
}

/**
 * V2.0 Dreamy Capylulu Paradise Decorations inside and framing the bell-jar dome:
 * - 3 plush soft white 3D puff clouds nestled organically inside the dome (lower-left, lower-right, upper-back)
 * - Mini glowing hanging stars inside upper dome + gentle floating iridescent soap bubbles (1 InstancedMesh)
 * - Side-hung crescent moon (left) & mini star (right) outside dome shoulder (zero front obstruction!)
 */
export class DreamDecorations {
  readonly group = new THREE.Group();

  private readonly maxBubbles = 20;
  private bubbleMat: THREE.ShaderMaterial;
  private bubbleGeo = new THREE.SphereGeometry(1, 16, 12);
  private bubbleInstanced: THREE.InstancedMesh;
  private bubbles: BubbleEntry[] = [];
  private dummy = new THREE.Object3D();

  private hangingCharms: HangingCharm[] = [];
  private orbitStarsGroup = new THREE.Group();

  constructor(materials: MaterialLibrary) {
    this.group.name = 'DreamDecorations';
    this.bubbleMat = createBubbleShaderMaterial();

    // 1. Plush Interior Puff Clouds matching Concept Images 1 & 2!
    const cloudLeft = createSoftCloudGroup(materials.creamEnamel);
    cloudLeft.position.set(-1.12, 1.32, 0.62);
    cloudLeft.rotation.y = 0.48;
    cloudLeft.scale.setScalar(1.38);
    this.group.add(cloudLeft);

    const cloudRight = createSoftCloudGroup(materials.creamEnamel);
    cloudRight.position.set(1.16, 1.28, 0.44);
    cloudRight.rotation.y = -0.52;
    cloudRight.scale.setScalar(1.24);
    this.group.add(cloudRight);

    const cloudBack = createSoftCloudGroup(materials.pearlIridescent);
    cloudBack.position.set(-0.62, 2.58, -0.86);
    cloudBack.rotation.y = 0.25;
    cloudBack.scale.setScalar(1.2);
    this.group.add(cloudBack);

    // 2. Cute Deck Charms (Mini Tangerine + Pastel Star) along interior floor deck (y = 1.12)
    const miniTang = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), materials.tangerineVinyl);
    miniTang.scale.set(1.08, 0.84, 1.08);
    miniTang.position.set(-0.84, 1.14, 1.06);
    miniTang.castShadow = true;
    const miniLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), materials.leafMatte);
    miniLeaf.scale.set(1.5, 0.5, 0.9);
    miniLeaf.position.set(-0.8, 1.24, 1.06);
    this.group.add(miniTang, miniLeaf);

    const deckStar = new THREE.Mesh(
      createPuffyStarGeometry(5, 0.12, 0.056, 0.045, 4, 4),
      materials.mangoEnamel
    );
    deckStar.position.set(0.86, 1.11, 1.02);
    deckStar.rotation.x = Math.PI / 2;
    deckStar.rotation.z = 0.35;
    this.group.add(deckStar);

    // Subtle floating mini stars near top inside dome
    this.orbitStarsGroup.position.set(0, 3.16, 0);
    this.group.add(this.orbitStarsGroup);
    const orbitStarGeo = createPuffyStarGeometry(4, 0.068, 0.03, 0.025, 4, 4);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.45;
      const st = new THREE.Mesh(
        orbitStarGeo,
        i % 2 === 0 ? materials.mangoEnamel : materials.peachBlushVinyl
      );
      st.position.set(Math.cos(a) * 0.72, Math.sin(i * 1.4) * 0.12, Math.sin(a) * 0.72);
      this.orbitStarsGroup.add(st);
    }

    // 3. Single InstancedMesh for Iridescent Soap Bubbles inside dome (1 Draw Call!)
    this.bubbleInstanced = new THREE.InstancedMesh(this.bubbleGeo, this.bubbleMat, this.maxBubbles);
    this.bubbleInstanced.name = 'DreamSoapBubbles';
    this.bubbleInstanced.renderOrder = 8;

    const ambientCoords: [number, number, number, number][] = [
      [-0.95, 1.95, 0.65, 0.072],
      [0.98, 2.18, 0.55, 0.064],
      [-0.68, 2.92, 0.62, 0.056],
      [0.75, 1.65, -0.68, 0.068],
      [-0.86, 2.55, -0.52, 0.052],
      [0.48, 3.05, -0.58, 0.058],
      [0.24, 1.72, 0.88, 0.048],
      [-0.36, 3.12, 0.56, 0.046]
    ];

    ambientCoords.forEach(([x, y, z, r], idx) => {
      this.bubbles.push({
        basePos: new THREE.Vector3(x, y, z),
        radius: r,
        speed: 0.72 + (idx % 4) * 0.2,
        phase: idx * 1.17,
        amplitude: 0.13,
        transient: false,
        age: 0,
        maxAge: Infinity
      });
    });

    this.syncBubbleMatrices(0);
    this.group.add(this.bubbleInstanced);

    // 4. Exterior Shoulder Collar + Subtle Side-Flank Charms
    this.buildExteriorOrnaments(materials);
  }

  private buildExteriorOrnaments(materials: MaterialLibrary): void {
    const collarY = 3.08;
    const collarR = this.getDomeOuterRadiusAtY(collarY) + 0.02;

    const charmSpecs: { angle: number; type: 'moon' | 'star' }[] = [
      { angle: Math.PI * 0.96, type: 'moon' },
      { angle: Math.PI * 0.04, type: 'star' }
    ];

    for (const spec of charmSpecs) {
      const hx = Math.cos(spec.angle) * (collarR + 0.04);
      const hz = Math.sin(spec.angle) * (collarR + 0.04);

      const puffBracket = createSoftCloudGroup(materials.creamEnamel);
      puffBracket.scale.setScalar(0.5);
      puffBracket.position.set(hx, collarY, hz);
      this.group.add(puffBracket);

      const pivot = new THREE.Group();
      pivot.position.set(hx, collarY, hz);

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.25, 8), materials.champagneGold);
      cord.position.y = -0.125;
      pivot.add(cord);

      const charmGeo =
        spec.type === 'moon'
          ? createCrescentMoonGeometry(0.13, 0.028, 0.008)
          : createBeveledStarGeometry(5, 0.13, 0.056, 0.026, 0.008);
      const charmMesh = new THREE.Mesh(
        charmGeo,
        spec.type === 'moon' ? materials.mangoEnamel : materials.peachBlushVinyl
      );
      charmMesh.position.y = -0.28;
      charmMesh.castShadow = true;
      pivot.add(charmMesh);

      this.group.add(pivot);
      this.hangingCharms.push({ pivot, phase: spec.angle });
    }
  }

  private getDomeOuterRadiusAtY(y: number): number {
    if (y <= 2.35) return 1.88;
    const t = THREE.MathUtils.clamp((y - 2.35) / 1.37, 0, 1);
    return THREE.MathUtils.lerp(1.88, 0.74, t * t * (1.28 - 0.28 * t));
  }

  spawnContraptionBubbles(worldOrigin: THREE.Vector3, count = 6): void {
    for (let i = 0; i < count; i++) {
      if (this.bubbles.length >= this.maxBubbles) break;
      this.bubbles.push({
        basePos: worldOrigin
          .clone()
          .add(new THREE.Vector3((Math.random() - 0.5) * 0.3, Math.random() * 0.18, (Math.random() - 0.5) * 0.3)),
        radius: 0.038 + Math.random() * 0.042,
        speed: 0.45 + Math.random() * 0.36,
        phase: Math.random() * Math.PI * 2,
        amplitude: 0.08,
        transient: true,
        age: 0,
        maxAge: 2.6 + Math.random() * 0.8
      });
    }
  }

  private syncBubbleMatrices(elapsed: number): void {
    const activeCount = Math.min(this.maxBubbles, this.bubbles.length);
    for (let i = 0; i < this.maxBubbles; i++) {
      if (i >= activeCount) {
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.bubbleInstanced.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const b = this.bubbles[i];
      if (b.transient) {
        const lifeFade = Math.sin((b.age / b.maxAge) * Math.PI);
        this.dummy.position.set(
          b.basePos.x + Math.sin(elapsed * 2.4 + b.phase) * b.amplitude,
          b.basePos.y,
          b.basePos.z + Math.cos(elapsed * 2.0 + b.phase) * b.amplitude
        );
        this.dummy.scale.setScalar(Math.max(0.005, b.radius * lifeFade * 1.1));
      } else {
        this.dummy.position.set(
          b.basePos.x + Math.sin(elapsed * b.speed * 0.8 + b.phase) * 0.06,
          b.basePos.y + Math.sin(elapsed * b.speed + b.phase) * b.amplitude,
          b.basePos.z + Math.cos(elapsed * b.speed * 0.7 + b.phase) * 0.06
        );
        this.dummy.scale.setScalar(b.radius);
      }
      this.dummy.updateMatrix();
      this.bubbleInstanced.setMatrixAt(i, this.dummy.matrix);
    }
    this.bubbleInstanced.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, elapsed: number, energyBoost: number): void {
    this.bubbleMat.uniforms.uTime.value = elapsed;
    this.orbitStarsGroup.rotation.y = elapsed * (0.28 + energyBoost * 0.8);

    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (b.transient) {
        b.age += dt;
        b.basePos.y += b.speed * dt;
        if (b.age >= b.maxAge) {
          this.bubbles.splice(i, 1);
        }
      }
    }
    this.syncBubbleMatrices(elapsed);

    for (const c of this.hangingCharms) {
      c.pivot.rotation.z = Math.sin(elapsed * 1.15 + c.phase) * 0.05;
      c.pivot.rotation.x = Math.cos(elapsed * 0.95 + c.phase) * 0.035;
    }
  }

  reset(): void {
    this.bubbles = this.bubbles.filter((b) => !b.transient);
    this.syncBubbleMatrices(0);
  }

  dispose(): void {
    this.bubbleGeo.dispose();
    this.bubbleMat.dispose();
  }
}
