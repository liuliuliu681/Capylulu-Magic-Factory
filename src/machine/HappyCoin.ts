import * as THREE from 'three';
import { MaterialLibrary } from '../scene/MaterialLibrary';
import { SpiralTrack } from './SpiralTrack';

/**
 * V2.0 Enlarged Collectible Happy Coin (r = 0.22, thickness = 0.056)
 * synced to the V2.0 Tangerine Crown slot (y = 4.56, z = 0.64),
 * descending spiral track (y = 3.38 -> 1.24), and golden collection basin (y = 1.15).
 */
export class HappyCoin {
  readonly group = new THREE.Group();
  readonly spinPivot = new THREE.Group();

  readonly radius = 0.22;
  private rollAngle = 0;
  private prevU = 0;
  readonly worldPos = new THREE.Vector3();

  constructor(materials: MaterialLibrary) {
    this.group.name = 'HappyCoin';
    this.group.add(this.spinPivot);

    const bodyGeo = new THREE.CylinderGeometry(this.radius, this.radius, 0.056, 36, 1, true);
    bodyGeo.rotateZ(Math.PI / 2);
    const edgeRim = new THREE.Mesh(bodyGeo, materials.champagneGold);
    edgeRim.castShadow = true;
    this.spinPivot.add(edgeRim);

    const faceGeo = new THREE.CircleGeometry(this.radius * 0.95, 36);
    const facePosX = new THREE.Mesh(faceGeo, materials.coinFaceMat);
    facePosX.rotation.y = Math.PI / 2;
    facePosX.position.x = 0.0285;
    facePosX.castShadow = true;
    this.spinPivot.add(facePosX);

    const faceNegX = new THREE.Mesh(faceGeo, materials.coinFaceMat);
    faceNegX.rotation.y = -Math.PI / 2;
    faceNegX.position.x = -0.0285;
    faceNegX.castShadow = true;
    this.spinPivot.add(faceNegX);

    const rimGeo = new THREE.TorusGeometry(this.radius * 0.96, 0.016, 10, 36);
    rimGeo.rotateY(Math.PI / 2);
    const rimA = new THREE.Mesh(rimGeo, materials.champagneGold);
    rimA.position.x = 0.024;
    const rimB = new THREE.Mesh(rimGeo, materials.champagneGold);
    rimB.position.x = -0.024;
    this.spinPivot.add(rimA, rimB);

    const auraMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFAC38'),
      transparent: true,
      opacity: 0.3,
      depthWrite: false
    });
    const aura = new THREE.Mesh(new THREE.SphereGeometry(this.radius * 1.32, 14, 10), auraMat);
    this.group.add(aura);

    this.group.visible = false;
  }

  getWorldPosition(target = this.worldPos): THREE.Vector3 {
    this.group.getWorldPosition(target);
    return target;
  }

  showAtInsertProgress(t01: number, trackStartPos: THREE.Vector3): void {
    this.group.visible = true;
    const t = THREE.MathUtils.clamp(t01, 0, 1);

    // Enters visibly into the front-upper pill slot on the tangerine crown (0, 4.56, 0.64)
    const pStart = new THREE.Vector3(0, 5.22, 0.88);
    const pSlot = new THREE.Vector3(0, 4.54, 0.62);
    const pChuteMid = new THREE.Vector3(0, 3.74, 0.94);

    if (t < 0.44) {
      const k = t / 0.44;
      const ease = k * k * (3 - 2 * k);
      this.group.position.lerpVectors(pStart, pSlot, ease);
      // Flat face visible on approach, tilting cleanly into the horizontal pill slit!
      this.group.rotation.set(0.2 * (1 - ease) + 0.48 * ease, Math.PI * 0.5 * (1 - ease), Math.PI * 0.5 * ease);
      this.spinPivot.rotation.set(0, 0, Math.sin(k * Math.PI) * 0.12);
    } else {
      const k = (t - 0.44) / 0.56;
      const ease = k * k;
      const curve = new THREE.QuadraticBezierCurve3(
        pSlot,
        pChuteMid,
        trackStartPos.clone().add(new THREE.Vector3(0, this.radius + 0.012, 0))
      );
      this.group.position.copy(curve.getPoint(ease));
      this.group.rotation.set(0.18, 0, 0);
      this.rollAngle = k * Math.PI * 2.2;
      this.spinPivot.rotation.set(this.rollAngle, 0, 0);
    }
    this.prevU = 0;
  }

  updateAlongTrack(track: SpiralTrack, u: number): void {
    this.group.visible = true;
    const clampedU = THREE.MathUtils.clamp(u, 0, 1);
    const du = Math.max(0, clampedU - this.prevU);
    this.prevU = clampedU;

    const ds = du * track.totalLength;
    this.rollAngle += ds / this.radius;

    const frame = track.getFrameAt(clampedU);
    const microBounce = Math.abs(Math.sin(clampedU * Math.PI * 18)) * 0.008;
    this.group.position
      .copy(frame.position)
      .addScaledVector(frame.up, this.radius + 0.012 + microBounce);

    const leanedUp = frame.up.clone().addScaledVector(frame.right, -0.14).normalize();
    const leanedRight = new THREE.Vector3().crossVectors(leanedUp, frame.tangent).normalize();
    const mat = new THREE.Matrix4().makeBasis(leanedRight, leanedUp, frame.tangent);
    this.group.quaternion.setFromRotationMatrix(mat);

    this.spinPivot.rotation.set(this.rollAngle, 0, 0);
  }

  updateDropAndBounce(track: SpiralTrack, t01: number): void {
    this.group.visible = true;
    const t = THREE.MathUtils.clamp(t01, 0, 1);
    const startFrame = track.getFrameAt(1);
    const p0 = startFrame.position.clone().addScaledVector(startFrame.up, this.radius + 0.012);
    const pLand1 = new THREE.Vector3(0.06, 1.2, 0.2);
    const pLand2 = new THREE.Vector3(0.0, 1.15, 0.06);

    if (t < 0.52) {
      const k = t / 0.52;
      this.group.position.lerpVectors(p0, pLand1, k);
      this.group.position.y = THREE.MathUtils.lerp(p0.y, pLand1.y, k * k) + Math.sin(k * Math.PI) * 0.08;
      this.rollAngle += 0.16;
      this.spinPivot.rotation.set(this.rollAngle, 0, k * 0.65);
    } else if (t < 0.8) {
      const k = (t - 0.52) / 0.28;
      this.group.position.lerpVectors(pLand1, pLand2, k);
      this.group.position.y = pLand2.y + Math.sin(k * Math.PI) * 0.15;
      this.spinPivot.rotation.set(this.rollAngle + k * 1.4, 0, THREE.MathUtils.lerp(0.65, 1.45, k));
    } else {
      const k = (t - 0.8) / 0.2;
      this.group.position.copy(pLand2);
      this.group.position.y = pLand2.y + Math.sin(k * Math.PI) * 0.05;
      this.spinPivot.rotation.set(this.rollAngle + 1.4, 0, Math.PI * 0.5);
    }
  }

  resetHidden(): void {
    this.group.visible = false;
    this.rollAngle = 0;
    this.prevU = 0;
    this.spinPivot.rotation.set(0, 0, 0);
  }
}
