import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MaterialLibrary } from '../scene/MaterialLibrary';
import { createExtrudedProfileAlongCurve } from './GeometryUtils';

export interface TrackFrame {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  up: THREE.Vector3;
  right: THREE.Vector3;
  bankAngle: number;
  speedFactor: number;
}

/**
 * V2.0 Concept-Matched Rounded Mango & Gold Spiral Coin Track (y = 3.38 -> 1.24, 2.05 turns):
 * - Smooth chunky rounded U-channel bed + plump outer & inner mango guard rails + champagne gold piping
 * - ZERO vertical interior pillars blocking the front view! Uses clean diagonal gold struts anchored
 *   from the central pedestal & rear arc to keep the bell-jar dome airy & sculptural.
 * - 28 inlaid glowing energy tiles in 1 single InstancedMesh
 */
export class SpiralTrack {
  readonly group = new THREE.Group();
  readonly curve: THREE.CatmullRomCurve3;
  readonly totalLength: number;

  private tileInstanced!: THREE.InstancedMesh;
  private tileCount = 28;
  private litProgress = 0;
  private trackGlowIntensity = 2.0;

  private colorIdle = new THREE.Color('#CFA158');
  private colorLit = new THREE.Color('#FFB234');
  private colorHead = new THREE.Color('#FF8BB4');
  private tempColor = new THREE.Color();

  readonly exitPosition: THREE.Vector3;
  readonly exitTangent: THREE.Vector3;

  constructor(materials: MaterialLibrary) {
    this.group.name = 'SpiralTrack';

    // 2.05 turns starting front (+Z, PI/2) descending gracefully to central golden basin
    const numSamples = 64;
    const totalAngle = Math.PI * 2 * 2.05;
    const pts: THREE.Vector3[] = [];

    for (let i = 0; i <= numSamples; i++) {
      const u = i / numSamples;
      const theta = Math.PI * 0.5 + u * totalAngle;

      let r = 1.38 + 0.14 * Math.sin(u * Math.PI * 0.85) + 0.04 * Math.sin(u * Math.PI * 4.0);
      if (u > 0.84) {
        const inwardT = (u - 0.84) / 0.16;
        const smoothIn = inwardT * inwardT * (3 - 2 * inwardT);
        r = THREE.MathUtils.lerp(r, 0.58, smoothIn);
      }

      const baseDrop = 3.38 - u * 2.14;
      const slopeWave = 0.055 * Math.sin(u * Math.PI * 4.0) * (1 - u * 0.4);
      const y = baseDrop + slopeWave;

      pts.push(new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r));
    }

    this.curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.42);
    this.totalLength = this.curve.getLength();

    const endFrame = this.getFrameAt(1);
    this.exitPosition = endFrame.position.clone();
    this.exitTangent = endFrame.tangent.clone();

    // 1. Glossy Cream-Gold Track Bed with rounded underside
    const bedProfile: [number, number][] = [
      [-0.145, -0.045],
      [-0.08, -0.068],
      [0.08, -0.068],
      [0.145, -0.045],
      [0.16, 0.012],
      [-0.16, 0.012]
    ];
    const bedGeo = createExtrudedProfileAlongCurve((u) => this.getFrameAt(u), 160, bedProfile, true);
    const bedMesh = new THREE.Mesh(bedGeo, materials.apricotEnamel);
    bedMesh.castShadow = true;
    bedMesh.receiveShadow = true;
    this.group.add(bedMesh);

    // 2. Plump Rounded Mango Outer Bumper Rail (matches "轨道与机关" close-up!)
    const outerRailProfile: [number, number][] = [
      [0.125, -0.042],
      [0.185, -0.032],
      [0.195, 0.035],
      [0.182, 0.095],
      [0.132, 0.098],
      [0.12, 0.04]
    ];
    const outerRailGeo = createExtrudedProfileAlongCurve((u) => this.getFrameAt(u), 160, outerRailProfile, true);
    const outerRailMesh = new THREE.Mesh(outerRailGeo, materials.mangoEnamel);
    outerRailMesh.castShadow = true;
    outerRailMesh.receiveShadow = true;
    this.group.add(outerRailMesh);

    // 3. Rounded Champagne-Gold Inner Rim
    const innerRailProfile: [number, number][] = [
      [-0.168, -0.036],
      [-0.128, -0.036],
      [-0.124, 0.056],
      [-0.158, 0.062]
    ];
    const innerRailGeo = createExtrudedProfileAlongCurve((u) => this.getFrameAt(u), 160, innerRailProfile, true);
    const innerRailMesh = new THREE.Mesh(innerRailGeo, materials.champagneGold);
    innerRailMesh.castShadow = true;
    this.group.add(innerRailMesh);

    // 3b. Rounded Sculpted End Caps at track start (u=0) & exit lip (u=1) so no flat floating tube ends show
    for (const uEnd of [0, 1]) {
      const fEnd = this.getFrameAt(uEnd);
      const capGeo = new THREE.SphereGeometry(0.165, 16, 12);
      capGeo.scale(1.05, 0.52, 0.85);
      const cap = new THREE.Mesh(capGeo, materials.mangoEnamel);
      cap.position.copy(fEnd.position).addScaledVector(fEnd.up, 0.015);
      cap.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fEnd.right, fEnd.up, fEnd.tangent));
      cap.castShadow = true;
      this.group.add(cap);
    }

    // 4. Airy Radial Gold Support Struts anchored inward (ZERO blocking front pillars!)
    this.buildStructuralSupports(materials);

    // 5. 28 Inlaid Energy Tiles in 1 Single InstancedMesh
    this.buildEnergyTiles();
  }

  private buildStructuralSupports(materials: MaterialLibrary): void {
    const strutParts: THREE.BufferGeometry[] = [];
    const collarParts: THREE.BufferGeometry[] = [];

    // 2 slender rear-arc cream/gold posts strictly behind Z < -1.1 + radial inward arms from center column
    const backAngles = [-Math.PI * 0.25, -Math.PI * 0.75];
    for (const angle of backAngles) {
      const px = Math.cos(angle) * 1.56;
      const pz = Math.sin(angle) * 1.56;
      const post = new THREE.CylinderGeometry(0.036, 0.048, 2.0, 12);
      post.translate(px, 1.06 + 1.0, pz);
      strutParts.push(post);

      const foot = new THREE.CylinderGeometry(0.075, 0.095, 0.1, 14);
      foot.translate(px, 1.1, pz);
      collarParts.push(foot);
      for (const y of [1.20, 2.72, 3.03]) {
        const ferrule = new THREE.TorusGeometry(0.047, 0.010, 8, 18);
        ferrule.rotateX(Math.PI / 2);
        ferrule.translate(px, y, pz);
        collarParts.push(ferrule);
      }
    }

    // Discreet curved support arms anchoring track segments toward center core column (0, y-0.35, 0)
    const supportUs = [0.12, 0.34, 0.56, 0.76, 0.9];
    for (const u of supportUs) {
      const f = this.getFrameAt(u);
      const trackUnder = f.position.clone().addScaledVector(f.up, -0.065);
      const radialIn = new THREE.Vector3(-trackUnder.x, 0, -trackUnder.z).normalize();
      const hubAnchor =
        trackUnder.y < 1.95
          ? new THREE.Vector3(trackUnder.x * 0.55, 1.08, trackUnder.z * 0.55)
          : new THREE.Vector3(radialIn.x * -0.18, trackUnder.y - 0.55, radialIn.z * -0.18);
      const mid = trackUnder.clone().lerp(hubAnchor, 0.5);
      mid.y -= 0.08;
      const curve = new THREE.CatmullRomCurve3([hubAnchor, mid, trackUnder]);
      collarParts.push(new THREE.TubeGeometry(curve, 10, 0.026, 8, false));

      const cap = new THREE.CylinderGeometry(0.06, 0.048, 0.045, 12);
      cap.translate(trackUnder.x, trackUnder.y - 0.02, trackUnder.z);
      collarParts.push(cap);

      const fastener = new THREE.SphereGeometry(0.024, 10, 7);
      fastener.scale(0.78, 1, 0.79);
      fastener.translate(trackUnder.x, trackUnder.y + 0.014, trackUnder.z);
      collarParts.push(fastener);
    }

    const mergedPosts = mergeGeometries(strutParts, false);
    strutParts.forEach((g) => g.dispose());
    const postMesh = new THREE.Mesh(mergedPosts, materials.creamEnamel);
    postMesh.castShadow = true;
    this.group.add(postMesh);

    const mergedArms = mergeGeometries(collarParts, false);
    collarParts.forEach((g) => g.dispose());
    const armMesh = new THREE.Mesh(mergedArms, materials.champagneGold);
    armMesh.castShadow = true;
    this.group.add(armMesh);
  }

  private buildEnergyTiles(): void {
    const segGeo = new THREE.BoxGeometry(0.095, 0.012, 0.17);
    const tileMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFFFFF') });
    this.tileInstanced = new THREE.InstancedMesh(segGeo, tileMat, this.tileCount);
    this.tileInstanced.name = 'TrackEnergyTiles';

    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.tileCount; i++) {
      const u = (i + 0.5) / this.tileCount;
      const frame = this.getFrameAt(u);
      dummy.position.copy(frame.position).addScaledVector(frame.up, 0.012);
      const m = new THREE.Matrix4().makeBasis(frame.right, frame.up, frame.tangent);
      dummy.quaternion.setFromRotationMatrix(m);
      dummy.updateMatrix();
      this.tileInstanced.setMatrixAt(i, dummy.matrix);
      this.tileInstanced.setColorAt(i, this.colorIdle);
    }
    this.tileInstanced.instanceMatrix.needsUpdate = true;
    if (this.tileInstanced.instanceColor) this.tileInstanced.instanceColor.needsUpdate = true;
    this.group.add(this.tileInstanced);
  }

  getFrameAt(u: number): TrackFrame {
    const clampedU = THREE.MathUtils.clamp(u, 0, 1);
    const position = this.curve.getPointAt(clampedU);
    const tangent = this.curve.getTangentAt(clampedU).normalize();

    const radial = new THREE.Vector3(position.x, 0, position.z);
    if (radial.lengthSq() < 1e-4) radial.set(0, 0, 1);
    radial.normalize();

    const bankAngle = 0.22 * (1 - Math.max(0, (clampedU - 0.84) / 0.16));
    const worldUp = new THREE.Vector3(0, 1, 0);
    const bankedUp = worldUp.clone().addScaledVector(radial, -Math.sin(bankAngle)).normalize();

    const right = new THREE.Vector3().crossVectors(bankedUp, tangent).normalize();
    if (right.dot(radial) < 0) right.negate();
    const up = new THREE.Vector3().crossVectors(tangent, right).normalize();

    const slope = -tangent.y;
    const speedFactor = THREE.MathUtils.clamp(0.86 + slope * 1.55, 0.74, 1.36);

    return { position, tangent, up, right, bankAngle, speedFactor };
  }

  setTrackGlowIntensity(intensity: number): void {
    this.trackGlowIntensity = intensity;
  }

  setLitProgress(u: number): void {
    this.litProgress = u;
    const glowScale = Math.min(1.55, 0.72 + this.trackGlowIntensity * 0.34);
    for (let i = 0; i < this.tileCount; i++) {
      const segU = (i + 0.5) / this.tileCount;
      if (u <= 0) {
        this.tileInstanced.setColorAt(i, this.colorIdle);
      } else if (segU <= u) {
        const headDist = u - segU;
        const headMix = Math.exp(-headDist * 9.0);
        this.tempColor.copy(this.colorLit).lerp(this.colorHead, headMix * 0.75).multiplyScalar(glowScale);
        this.tileInstanced.setColorAt(i, this.tempColor);
      } else {
        this.tileInstanced.setColorAt(i, this.colorIdle);
      }
    }
    if (this.tileInstanced.instanceColor) this.tileInstanced.instanceColor.needsUpdate = true;
  }

  updateIdlePulse(elapsed: number): void {
    if (this.litProgress > 0.001) return;
    for (let i = 0; i < this.tileCount; i++) {
      const wave = 0.5 + 0.5 * Math.sin(elapsed * 2.2 - i * 0.35);
      this.tempColor.copy(this.colorIdle).lerp(this.colorLit, wave * 0.36);
      this.tileInstanced.setColorAt(i, this.tempColor);
    }
    if (this.tileInstanced.instanceColor) this.tileInstanced.instanceColor.needsUpdate = true;
  }

  reset(): void {
    this.setLitProgress(0);
  }
}
