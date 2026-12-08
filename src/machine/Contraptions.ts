import * as THREE from 'three';
import { MaterialLibrary } from '../scene/MaterialLibrary';
import {
  createBeveledStarGeometry,
  createFacetedCrystalGeometry,
  createGearGeometry,
  createPuffyStarGeometry
} from './GeometryUtils';
import { SpiralTrack } from './SpiralTrack';

export interface ContraptionTriggerEvent {
  index: 0 | 1 | 2 | 3;
  worldPosition: THREE.Vector3;
  spawnBubbles: boolean;
  fireCorePulse: boolean;
}

interface ContraptionUnit {
  index: 0 | 1 | 2 | 3;
  triggerU: number;
  triggered: boolean;
  anchor: THREE.Group;
  energy: number;
  phase: number;
  glowMat: THREE.MeshStandardMaterial;
  onUpdate: (dt: number, tempo: number) => void;
  onTrigger: () => void;
  onReset: () => void;
}

/**
 * V2.0 Concept-Matched IP Mechanical Contraptions along the open front hemisphere:
 *  0. Smiling Puffy Mango Star with Glossy Eyes & Rosy Cheeks (u = 0.10, Upper Front-Left)
 *  1. Pastel Strawberry-Vanilla Swirl Ice-Cream Cone (u = 0.42, Mid Front-Right)
 *  2. Hanging Brass Fairy Bell with Sculpted Coral-Pink Ribbon Bow (u = 0.62, Upper Dome Ceiling)
 *  3. Tangerine-Mint Twin Meshed Gears & Rainbow Crystal Node (u = 0.93, Lower Front-Right)
 */
export class Contraptions {
  readonly group = new THREE.Group();
  private units: ContraptionUnit[] = [];
  private crystalNodes: { u: number; mat: THREE.MeshStandardMaterial; lit: boolean }[] = [];
  private tempo = 1.0;

  private pulseBeamMat: THREE.MeshBasicMaterial;
  private pulseBeam: THREE.Mesh;
  private pulseBeamT = -1;

  getInteractionAnchor(index: 1 | 2): THREE.Object3D {
    return this.units[index].anchor;
  }

  playIdleInteraction(index: 1 | 2): void {
    this.units[index].onTrigger();
  }

  constructor(track: SpiralTrack, materials: MaterialLibrary) {
    this.group.name = 'Contraptions';

    this.units.push(this.buildSmilingStar(track, materials, 0.1));
    this.units.push(this.buildIceCreamCarousel(track, materials, 0.42));
    this.units.push(this.buildHangingBowBell(materials, 0.62));
    this.units.push(this.buildTwinGearsCrystal(track, materials, 0.93));

    // 5 subtle golden bead energy nodes mounted along track bumper rail
    const nodeUs = [0.22, 0.34, 0.54, 0.72, 0.84];
    const nodeGeo = new THREE.SphereGeometry(0.048, 12, 10);
    const prongGeo = new THREE.CylinderGeometry(0.024, 0.032, 0.04, 10);

    for (const u of nodeUs) {
      const f = track.getFrameAt(u);
      const holder = new THREE.Group();
      holder.position.copy(f.position).addScaledVector(f.right, 0.16).addScaledVector(f.up, 0.105);
      const prong = new THREE.Mesh(prongGeo, materials.champagneGold);
      prong.position.y = -0.025;
      holder.add(prong);

      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#FFE59A'),
        emissive: new THREE.Color('#FFA826'),
        emissiveIntensity: 0.25,
        roughness: 0.16,
        metalness: 0.08
      });
      const pearl = new THREE.Mesh(nodeGeo, mat);
      pearl.position.y = 0.015;
      holder.add(pearl);
      this.group.add(holder);
      this.crystalNodes.push({ u, mat, lit: false });
    }

    // Prismatic energy arc beam from Contraption 3 -> Central Core (0, 2.28, 0)
    const f4 = track.getFrameAt(0.93);
    const startP = f4.position.clone().addScaledVector(f4.right, 0.12).addScaledVector(f4.up, 0.16);
    const endP = new THREE.Vector3(0, 2.28, 0);
    const midP = startP.clone().lerp(endP, 0.5).add(new THREE.Vector3(0, 0.25, 0));
    const beamCurve = new THREE.QuadraticBezierCurve3(startP, midP, endP);
    this.pulseBeamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#86D4FF'),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.pulseBeam = new THREE.Mesh(new THREE.TubeGeometry(beamCurve, 18, 0.032, 8, false), this.pulseBeamMat);
    this.group.add(this.pulseBeam);
  }

  private createBracketToTrack(
    track: SpiralTrack,
    u: number,
    outOffset: number,
    upOffset: number,
    materials: MaterialLibrary
  ): THREE.Group {
    const f = track.getFrameAt(u);
    const anchor = new THREE.Group();
    const mountPos = f.position.clone().addScaledVector(f.right, outOffset).addScaledVector(f.up, upOffset);
    anchor.position.copy(mountPos);

    const outward = new THREE.Vector3(f.position.x, 0, f.position.z).normalize();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(worldUp, outward).normalize();
    anchor.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, worldUp, outward));

    const trackUnder = f.position.clone().addScaledVector(f.right, 0.12).addScaledVector(f.up, 0.01);
    const strutCurve = new THREE.CatmullRomCurve3([
      trackUnder,
      trackUnder.clone().lerp(mountPos, 0.5).add(new THREE.Vector3(0, -0.025, 0)),
      mountPos
    ]);
    const strut = new THREE.Mesh(new THREE.TubeGeometry(strutCurve, 8, 0.024, 8, false), materials.champagneGold);
    strut.castShadow = true;
    this.group.add(strut);
    this.group.add(anchor);
    return anchor;
  }

  /** Contraption 0: Smiling Puffy Mango Star facing front 3/4 so eyes & blush read clearly */
  private buildSmilingStar(track: SpiralTrack, materials: MaterialLibrary, triggerU: number): ContraptionUnit {
    const anchor = this.createBracketToTrack(track, triggerU, 0.08, 0.26, materials);

    const starPivot = new THREE.Group();
    starPivot.rotation.y = 1.12; // Rotate face cleanly toward front/3-4 showcase camera!
    const starMesh = new THREE.Mesh(
      createPuffyStarGeometry(5, 0.28, 0.15, 0.11, 5, 5),
      materials.mangoEnamel
    );
    starMesh.castShadow = true;
    starPivot.add(starMesh);

    // Cute glossy dark eyes + rosy blush cheeks (matching Concept Image 1!)
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#3F2719', roughness: 0.12, metalness: 0.05 });
    const blushMat = new THREE.MeshStandardMaterial({ color: '#FF7FA0', roughness: 0.45 });
    const eyeGeo = new THREE.SphereGeometry(0.022, 10, 8);
    const blushGeo = new THREE.SphereGeometry(0.026, 10, 8);
    blushGeo.scale(1.3, 0.72, 0.45);

    for (const sx of [-0.062, 0.062]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(sx, 0.018, 0.098);
      starPivot.add(eye);

      const cheek = new THREE.Mesh(blushGeo, blushMat);
      cheek.position.set(sx * 1.48, -0.026, 0.092);
      starPivot.add(cheek);
    }

    const glowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFF4BF'),
      emissive: new THREE.Color('#FFB838'),
      emissiveIntensity: 0.42,
      roughness: 0.18
    });
    const badge = new THREE.Mesh(createBeveledStarGeometry(4, 0.055, 0.022, 0.014, 0.004), glowMat);
    badge.position.set(0.16, 0.18, 0.02);
    starPivot.add(badge);
    anchor.add(starPivot);

    const unit: ContraptionUnit = {
      index: 0,
      triggerU,
      triggered: false,
      anchor,
      energy: 0,
      phase: 0,
      glowMat,
      onTrigger: () => {
        unit.energy = 1.0;
        unit.phase = 0;
      },
      onUpdate: (dt, tempo) => {
        if (unit.energy > 0.001) {
          unit.phase += dt * tempo;
          starPivot.rotation.z = Math.sin(unit.phase * 10.0) * 0.35 * unit.energy;
          starPivot.position.y = Math.abs(Math.sin(unit.phase * 8.0)) * 0.085 * unit.energy;
          starPivot.scale.setScalar(1 + unit.energy * 0.16);
          glowMat.emissiveIntensity = 0.42 + unit.energy * 2.2;
          unit.energy = Math.max(0, unit.energy - dt * 0.62);
        } else {
          starPivot.rotation.z = Math.sin(performance.now() * 0.0016) * 0.06;
          starPivot.position.y = THREE.MathUtils.lerp(starPivot.position.y, 0, dt * 6);
          starPivot.scale.setScalar(1);
          glowMat.emissiveIntensity = 0.42;
        }
      },
      onReset: () => {
        unit.energy = 0;
        unit.phase = 0;
        unit.triggered = false;
        starPivot.position.y = 0;
        starPivot.rotation.set(0, 0, 0);
        starPivot.scale.setScalar(1);
        glowMat.emissiveIntensity = 0.42;
      }
    };
    return unit;
  }

  /** Contraption 1: Pastel Swirl Soft-Serve Ice-Cream Cone (Concept Image 1 & 2) */
  private buildIceCreamCarousel(track: SpiralTrack, materials: MaterialLibrary, triggerU: number): ContraptionUnit {
    const anchor = this.createBracketToTrack(track, triggerU, 0.14, 0.22, materials);

    const carouselPivot = new THREE.Group();
    anchor.add(carouselPivot);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.118, 0.28, 20), materials.apricotEnamel);
    cone.rotation.x = Math.PI;
    cone.position.y = -0.06;
    cone.castShadow = true;
    carouselPivot.add(cone);

    const waffleTrim = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.018, 10, 24), materials.champagneGold);
    waffleTrim.rotation.x = Math.PI / 2;
    waffleTrim.position.y = 0.078;
    carouselPivot.add(waffleTrim);

    // Three plump swirled soft-serve tiers (cream -> pastel pink -> cream tip)
    const swirl1 = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.05, 14, 24), materials.peachBlushVinyl);
    swirl1.rotation.x = Math.PI / 2;
    swirl1.position.y = 0.11;
    swirl1.castShadow = true;

    const swirl2 = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.044, 14, 24), materials.creamEnamel);
    swirl2.rotation.x = Math.PI / 2;
    swirl2.position.y = 0.175;
    swirl2.castShadow = true;

    const swirl3 = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 12), materials.peachBlushVinyl);
    swirl3.scale.set(1.0, 1.35, 1.0);
    swirl3.position.set(0.01, 0.245, 0);
    carouselPivot.add(swirl1, swirl2, swirl3);

    const glowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFF0B8'),
      emissive: new THREE.Color('#FFB838'),
      emissiveIntensity: 0.45,
      roughness: 0.18
    });
    const starSprinkle = new THREE.Mesh(createBeveledStarGeometry(4, 0.044, 0.018, 0.014, 0.004), glowMat);
    starSprinkle.position.set(-0.045, 0.255, 0.045);
    starSprinkle.rotation.y = 0.4;
    carouselPivot.add(starSprinkle);

    const unit: ContraptionUnit = {
      index: 1,
      triggerU,
      triggered: false,
      anchor,
      energy: 0,
      phase: 0,
      glowMat,
      onTrigger: () => {
        unit.energy = 1.0;
        unit.phase = 0;
      },
      onUpdate: (dt, tempo) => {
        if (unit.energy > 0.001) {
          unit.phase += dt * tempo;
          carouselPivot.rotation.y += (2.4 + unit.energy * 12.0) * tempo * dt;
          carouselPivot.position.y = Math.abs(Math.sin(unit.phase * 9.0)) * 0.075 * unit.energy;
          unit.energy = Math.max(0, unit.energy - dt * 0.62);
          glowMat.emissiveIntensity = 0.45 + unit.energy * 2.3;
        } else {
          carouselPivot.rotation.y += 0.28 * dt;
          carouselPivot.position.y = THREE.MathUtils.lerp(carouselPivot.position.y, 0, dt * 6);
          glowMat.emissiveIntensity = 0.45;
        }
      },
      onReset: () => {
        unit.energy = 0;
        unit.phase = 0;
        unit.triggered = false;
        carouselPivot.position.y = 0;
        glowMat.emissiveIntensity = 0.45;
      }
    };
    return unit;
  }

  /** Contraption 2: Hanging Golden Fairy Bell with Coral-Pink Bow ("铃铛机关" inset!) */
  private buildHangingBowBell(materials: MaterialLibrary, triggerU: number): ContraptionUnit {
    const anchor = new THREE.Group();
    anchor.position.set(0.24, 3.44, 0.34);
    this.group.add(anchor);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.36, 10), materials.champagneGold);
    rod.position.y = -0.14;
    anchor.add(rod);

    const bellPivot = new THREE.Group();
    bellPivot.position.set(0, -0.32, 0);
    anchor.add(bellPivot);

    // Sculpted 3D Coral-Pink Ribbon Bow perched on bell top!
    const bowGroup = new THREE.Group();
    bowGroup.position.y = 0.04;
    const loopGeo = new THREE.SphereGeometry(0.068, 12, 10);
    loopGeo.scale(1.35, 0.8, 0.55);
    const loopL = new THREE.Mesh(loopGeo, materials.peachBlushVinyl);
    loopL.position.set(-0.075, 0.015, 0);
    loopL.rotation.z = 0.35;
    const loopR = new THREE.Mesh(loopGeo, materials.peachBlushVinyl);
    loopR.position.set(0.075, 0.015, 0);
    loopR.rotation.z = -0.35;
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), materials.peachBlushVinyl);
    bowGroup.add(loopL, loopR, knot);
    bellPivot.add(bowGroup);

    // Rounded Warm Golden Bell Body
    const bellPts = [
      new THREE.Vector2(0.0, 0.02),
      new THREE.Vector2(0.065, -0.02),
      new THREE.Vector2(0.115, -0.12),
      new THREE.Vector2(0.158, -0.22),
      new THREE.Vector2(0.175, -0.255),
      new THREE.Vector2(0.14, -0.255)
    ];
    const bellMesh = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 28), materials.champagneGold);
    bellMesh.castShadow = true;
    bellPivot.add(bellMesh);

    const glowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFF4C4'),
      emissive: new THREE.Color('#FFB838'),
      emissiveIntensity: 0.45,
      roughness: 0.16
    });
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), glowMat);
    clapper.position.y = -0.26;
    bellPivot.add(clapper);

    const chimeRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFD466'),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const chimeRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.014, 10, 36), chimeRingMat);
    chimeRing.rotation.x = Math.PI / 2;
    chimeRing.position.set(0, -0.5, 0.04);
    anchor.add(chimeRing);

    const unit: ContraptionUnit = {
      index: 2,
      triggerU,
      triggered: false,
      anchor,
      energy: 0,
      phase: 0,
      glowMat,
      onTrigger: () => {
        unit.energy = 1.0;
        unit.phase = 0;
      },
      onUpdate: (dt, tempo) => {
        if (unit.energy > 0.001) {
          unit.phase += dt * tempo;
          bellPivot.rotation.z = Math.sin(unit.phase * 15.0) * 0.34 * unit.energy;
          bellPivot.rotation.x = Math.cos(unit.phase * 11.0) * 0.14 * unit.energy;
          glowMat.emissiveIntensity = 0.45 + unit.energy * 2.1;

          const ringP = Math.min(1, unit.phase * 1.4);
          chimeRing.scale.setScalar(1 + ringP * 1.9);
          chimeRingMat.opacity = (1 - ringP) * 0.48 * unit.energy;
          unit.energy = Math.max(0, unit.energy - dt * 0.6);
        } else {
          bellPivot.rotation.z = Math.sin(performance.now() * 0.0012) * 0.04;
          bellPivot.rotation.x = THREE.MathUtils.lerp(bellPivot.rotation.x, 0, dt * 6);
          chimeRingMat.opacity = 0;
          glowMat.emissiveIntensity = 0.45;
        }
      },
      onReset: () => {
        unit.energy = 0;
        unit.phase = 0;
        unit.triggered = false;
        bellPivot.rotation.set(0, 0, 0);
        chimeRingMat.opacity = 0;
        glowMat.emissiveIntensity = 0.45;
      }
    };
    return unit;
  }

  /** Contraption 3: Tangerine & Mint Twin Meshed Gears + Prismatic Resonance Crystal */
  private buildTwinGearsCrystal(track: SpiralTrack, materials: MaterialLibrary, triggerU: number): ContraptionUnit {
    const anchor = this.createBracketToTrack(track, triggerU, 0.14, 0.2, materials);

    const gearA = new THREE.Mesh(
      createGearGeometry(12, 0.165, 0.125, 0.042, 0.036),
      materials.dreamBlueEnamel
    );
    gearA.position.set(-0.07, 0.0, 0.0);
    gearA.castShadow = true;

    const gearB = new THREE.Mesh(
      createGearGeometry(9, 0.118, 0.088, 0.028, 0.036),
      materials.leafMatte
    );
    gearB.position.set(0.185, -0.05, 0.008);
    gearB.castShadow = true;

    const glowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#B4E6FF'),
      emissive: new THREE.Color('#66C4FF'),
      emissiveIntensity: 0.6,
      roughness: 0.1,
      metalness: 0.08
    });
    const crystalProng = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 0.06, 12), materials.champagneGold);
    crystalProng.position.set(-0.24, 0.08, 0.02);
    const crystal = new THREE.Mesh(createFacetedCrystalGeometry(0.064, 0.2, 6), glowMat);
    crystal.position.set(-0.24, 0.2, 0.02);
    anchor.add(gearA, gearB, crystalProng, crystal);

    const unit: ContraptionUnit = {
      index: 3,
      triggerU,
      triggered: false,
      anchor,
      energy: 0,
      phase: 0,
      glowMat,
      onTrigger: () => {
        unit.energy = 1.0;
        unit.phase = 0;
      },
      onUpdate: (dt, tempo) => {
        if (unit.energy > 0.001) {
          const w = (1.8 + unit.energy * 10.0) * tempo;
          gearA.rotation.z += w * dt;
          gearB.rotation.z -= w * (12 / 9) * dt;
          crystal.rotation.y += w * 1.4 * dt;
          crystal.position.y = 0.2 + Math.sin(unit.phase * 8) * 0.02 * unit.energy;
          unit.phase += dt;
          unit.energy = Math.max(0, unit.energy - dt * 0.65);
          glowMat.emissiveIntensity = 0.6 + unit.energy * 2.4;
        } else {
          gearA.rotation.z += 0.18 * dt;
          gearB.rotation.z -= 0.18 * (12 / 9) * dt;
          crystal.rotation.y += 0.4 * dt;
          glowMat.emissiveIntensity = 0.6;
        }
      },
      onReset: () => {
        unit.energy = 0;
        unit.phase = 0;
        unit.triggered = false;
        crystal.position.y = 0.2;
        glowMat.emissiveIntensity = 0.6;
      }
    };
    return unit;
  }

  setTempo(tempo: number): void {
    this.tempo = tempo;
  }

  checkTriggers(u: number, onContraption: (ev: ContraptionTriggerEvent) => void, onNode?: () => void): void {
    for (const unit of this.units) {
      if (!unit.triggered && u >= unit.triggerU) {
        unit.triggered = true;
        unit.onTrigger();
        const worldPos = new THREE.Vector3();
        unit.anchor.getWorldPosition(worldPos);
        if (unit.index === 3) this.pulseBeamT = 0;
        onContraption({
          index: unit.index,
          worldPosition: worldPos,
          spawnBubbles: unit.index === 1,
          fireCorePulse: unit.index === 3
        });
      }
    }

    for (const node of this.crystalNodes) {
      if (!node.lit && u >= node.u) {
        node.lit = true;
        node.mat.emissiveIntensity = 1.9;
        onNode?.();
      }
    }
  }

  triggerAllPreview(onContraption?: (ev: ContraptionTriggerEvent) => void): void {
    this.units.forEach((unit, idx) => {
      setTimeout(() => {
        unit.triggered = true;
        unit.onTrigger();
        if (unit.index === 3) this.pulseBeamT = 0;
        const worldPos = new THREE.Vector3();
        unit.anchor.getWorldPosition(worldPos);
        onContraption?.({
          index: unit.index,
          worldPosition: worldPos,
          spawnBubbles: unit.index === 1,
          fireCorePulse: unit.index === 3
        });
      }, idx * 60);
    });
    for (const node of this.crystalNodes) {
      node.lit = true;
      node.mat.emissiveIntensity = 1.9;
    }
  }

  update(dt: number): void {
    for (const unit of this.units) unit.onUpdate(dt, this.tempo);
    for (const node of this.crystalNodes) {
      if (node.lit) node.mat.emissiveIntensity = Math.max(0.85, node.mat.emissiveIntensity - dt * 0.45);
    }
    if (this.pulseBeamT >= 0) {
      this.pulseBeamT += dt * 1.8;
      if (this.pulseBeamT >= 1) {
        this.pulseBeamT = -1;
        this.pulseBeamMat.opacity = 0;
      } else {
        this.pulseBeamMat.opacity = Math.sin(this.pulseBeamT * Math.PI) * 0.85;
      }
    }
  }

  reset(): void {
    for (const unit of this.units) unit.onReset();
    for (const node of this.crystalNodes) {
      node.lit = false;
      node.mat.emissiveIntensity = 0.25;
    }
    this.pulseBeamT = -1;
    this.pulseBeamMat.opacity = 0;
  }
}
