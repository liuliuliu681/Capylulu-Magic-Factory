import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const LENGTH = 1.36;
const BELT_Y = 0.55;
const CRATED_FRUIT = [
  [0.84, 0.29, -0.13], [1.03, 0.29, -0.10], [1.02, 0.29, 0.12], [0.86, 0.44, 0.01]
] as const;
const BELT_FRUIT_COUNT = 4;

/** A small packing line placed beside the main machine, outside the coin and reward paths. */
export class CitrusPackingStation {
  readonly group = new THREE.Group();
  private readonly rollers: THREE.InstancedMesh;
  private readonly fruit: THREE.InstancedMesh;
  private readonly leaves: THREE.InstancedMesh;
  private readonly wheels: THREE.Group[] = [];
  private readonly signal: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private readonly pulses: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly leafTransform = new THREE.Matrix4().makeRotationZ(0.37).setPosition(0.026, 0.093, 0);
  private readonly leafMatrix = new THREE.Matrix4();
  private readonly guide = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.96, 0.19, -0.18),
    new THREE.Vector3(-1.63, 0.19, -0.17),
    new THREE.Vector3(-1.34, 0.16, -0.06),
    new THREE.Vector3(-1.19, 0.16, 0.21),
    new THREE.Vector3(-0.82, 0.20, 0.52),
    new THREE.Vector3(-0.27, 0.29, 0.54)
  ]);
  private beltPhase = 0;
  private lastFruitBounce = 0;

  constructor() {
    this.group.name = 'CitrusPackingStation';
    this.group.position.set(3.00, 0, 0.30);
    this.group.scale.setScalar(0.82);
    const enamel = (color: string, roughness = 0.43) =>
      new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.24 });
    const jade = enamel('#578c79');
    const cream = enamel('#f9dbaf');
    const deepGreen = enamel('#3b6660', 0.65);
    const brass = new THREE.MeshStandardMaterial({ color: '#bf8b4e', metalness: 0.56, roughness: 0.37 });
    const wood = new THREE.MeshStandardMaterial({ color: '#cc9360', roughness: 0.67 });
    const terracotta = enamel('#c77955');
    const peel = enamel('#eb8634', 0.49);
    const leaf = enamel('#659250', 0.64);
    const lamp = new THREE.MeshStandardMaterial({ color: '#ffcf83', emissive: '#ffae50', emissiveIntensity: 0.28 });
    const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const stamp = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      geometry.translate(x, y, z);
      const bucket = parts.get(material) ?? [];
      bucket.push(geometry.index ? geometry.toNonIndexed() : geometry);
      if (geometry.index) geometry.dispose();
      parts.set(material, bucket);
    };
    const box = (w: number, h: number, depth: number, radius = 0.035) =>
      new RoundedBoxGeometry(w, h, depth, 1, radius);
    const cylinder = (radius: number, depth: number, segments = 16) =>
      new THREE.CylinderGeometry(radius, radius, depth, segments).rotateX(Math.PI / 2);

    // An apron and a recessed belt below the lip of the guides.
    stamp(box(2.62, 0.13, 1.17, 0.06), cream, -0.01, 0.068, -0.02);
    stamp(box(2.53, 0.045, 1.10, 0.02), terracotta, -0.01, 0.135, -0.02);
    stamp(box(1.47, 0.20, 0.68, 0.06), jade, 0.02, 0.39, 0);
    stamp(box(1.30, 0.051, 0.50, 0.024), deepGreen, 0.02, 0.506, 0);
    for (const x of [-0.50, 0.55]) {
      for (const z of [-0.22, 0.22]) {
        stamp(box(0.17, 0.24, 0.16), jade, x, 0.255, z);
        stamp(box(0.21, 0.055, 0.20, 0.02), cream, x, 0.174, z);
      }
    }
    for (const z of [-0.31, 0.31]) {
      stamp(box(1.53, 0.11, 0.095, 0.038), cream, 0.02, 0.54, z);
      stamp(box(1.34, 0.027, 0.025, 0.012), brass, 0.02, 0.575, z + Math.sign(z) * 0.043);
      for (const x of [-0.56, 0.02, 0.60]) {
        stamp(cylinder(0.019, 0.012, 10), brass, x, 0.51, z + Math.sign(z) * 0.05);
      }
    }

    // A compact feed gate on one end and a slatted collection crate at the other.
    stamp(box(0.38, 0.46, 0.70, 0.075), jade, -0.61, 0.69, 0);
    stamp(box(0.09, 0.25, 0.44), deepGreen, -0.39, 0.64, 0);
    stamp(box(0.43, 0.095, 0.73, 0.042), cream, -0.62, 0.905, 0);
    stamp(box(0.31, 0.047, 0.54, 0.02), brass, -0.63, 0.961, 0);
    stamp(box(0.20, 0.16, 0.38, 0.03).rotateZ(-0.48), terracotta, 0.715, 0.46, 0);
    const crateX = 0.94;
    stamp(box(0.56, 0.072, 0.62), wood, crateX, 0.19, 0);
    for (const x of [crateX - 0.25, crateX + 0.25]) {
      for (const z of [-0.27, 0.27]) stamp(box(0.068, 0.25, 0.069, 0.025), cream, x, 0.32, z);
      for (const y of [0.26, 0.37]) stamp(box(0.05, 0.075, 0.56, 0.022), wood, x, y, 0);
    }
    for (const z of [-0.27, 0.27]) {
      for (const y of [0.26, 0.37]) stamp(box(0.51, 0.076, 0.051, 0.022), wood, crateX, y, z);
      stamp(box(0.25, 0.115, 0.024, 0.011), jade, crateX, 0.315, z * 1.1);
      stamp(cylinder(0.043, 0.011), brass, crateX, 0.315, z * 1.16);
    }

    stamp(new THREE.TubeGeometry(this.guide, 24, 0.044, 8, false), deepGreen, 0, 0, 0);
    for (const fraction of [0.02, 0.22, 0.48, 0.69, 0.98]) {
      const p = this.guide.getPointAt(fraction);
      const axis = this.guide.getTangentAt(fraction);
      const ferrule = new THREE.CylinderGeometry(0.067, 0.067, 0.065, 12)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, axis));
      stamp(ferrule, brass, p.x, p.y, p.z);
    }
    for (const [material, bucket] of parts) {
      const mesh = new THREE.Mesh(mergeGeometries(bucket)!, material);
      mesh.receiveShadow = true;
      mesh.castShadow = material !== brass && material !== deepGreen;
      this.group.add(mesh);
      bucket.forEach((geometry) => geometry.dispose());
    }

    this.rollers = new THREE.InstancedMesh(box(0.055, 0.035, 0.44, 0.016), terracotta, 16);
    this.rollers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rollers.frustumCulled = false;
    this.group.add(this.rollers);
    const peelGeometry = new THREE.SphereGeometry(0.108, 16, 10).scale(1, 0.88, 0.96);
    const leafGeometry = new THREE.SphereGeometry(0.042, 8, 5).scale(1.23, 0.22, 0.53);
    const fruitCount = CRATED_FRUIT.length + BELT_FRUIT_COUNT;
    this.fruit = new THREE.InstancedMesh(peelGeometry, peel, fruitCount);
    this.leaves = new THREE.InstancedMesh(leafGeometry, leaf, fruitCount);
    for (const mesh of [this.fruit, this.leaves]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    CRATED_FRUIT.forEach(([x, y, z], i) => this.placeFruit(i, x, y, z, 0.96 + i * 0.055, i * 2.15, 0));
    this.group.add(this.fruit, this.leaves);

    const teeth = new THREE.Shape();
    for (let i = 0; i < 48; i++) {
      const angle = i * Math.PI / 24;
      const r = i % 4 === 0 || i % 4 === 3 ? 0.84 : 1;
      if (i === 0) teeth.moveTo(r, 0);
      else teeth.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    teeth.closePath();
    const wheelGeometry = new THREE.ExtrudeGeometry(teeth, {
      depth: 0.23, steps: 1, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1
    });
    const hubGeometry = cylinder(0.41, 0.33);
    for (const [x, y, size] of [[-0.24, 0.35, 0.135], [0.01, 0.32, 0.112]]) {
      const wheel = new THREE.Group();
      wheel.position.set(x, y, 0.37);
      wheel.scale.setScalar(size);
      const sprocket = new THREE.Mesh(wheelGeometry, brass);
      const hub = new THREE.Mesh(hubGeometry, jade);
      hub.position.z = 0.19;
      wheel.add(sprocket, hub);
      this.wheels.push(wheel);
      this.group.add(wheel);
    }
    this.signal = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 10, 6), lamp, 4);
    this.group.add(this.signal);
    for (let i = 0; i < this.signal.count; i++) {
      this.dummy.position.set(-0.73 + i * 0.078, 0.79, 0.345);
      this.dummy.updateMatrix();
      this.signal.setMatrixAt(i, this.dummy.matrix);
    }
    this.pulses = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.026, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#ffcb86' }),
      4
    );
    this.pulses.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pulses.frustumCulled = false;
    this.group.add(this.pulses);
    this.update(0, 0, 0, false);
  }

  private placeFruit(index: number, x: number, y: number, z: number, scale: number, turn: number, roll: number): void {
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(0, turn, roll);
    this.dummy.scale.setScalar(scale);
    this.dummy.updateMatrix();
    this.fruit.setMatrixAt(index, this.dummy.matrix);
    this.leaves.setMatrixAt(index, this.leafMatrix.multiplyMatrices(this.dummy.matrix, this.leafTransform));
  }

  update(dt: number, elapsed: number, magic: number, reduced: boolean, boost = 0, fruitBounce = 0): void {
    if (!reduced) this.beltPhase += dt * (0.28 + magic * 0.28 + boost * .48);
    const [x, y, z] = CRATED_FRUIT[3];
    if (fruitBounce > 0 || this.lastFruitBounce > 0) {
      this.placeFruit(3, x, y + fruitBounce * .095, z, .96 + 3 * .055, 3 * 2.15 + fruitBounce * .4, 0);
    }
    this.lastFruitBounce = fruitBounce;
    const stride = LENGTH / this.rollers.count;
    const beltOffset = this.beltPhase % stride;
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.setScalar(1);
    for (let i = 0; i < this.rollers.count; i++) {
      this.dummy.position.set(-0.67 + (i * stride + beltOffset), BELT_Y, 0);
      this.dummy.updateMatrix();
      this.rollers.setMatrixAt(i, this.dummy.matrix);
    }
    this.rollers.instanceMatrix.needsUpdate = true;
    const t = reduced ? 0 : elapsed;
    for (let i = 0; i < BELT_FRUIT_COUNT; i++) {
      const u = (0.09 + i / BELT_FRUIT_COUNT + this.beltPhase / LENGTH) % 1;
      const enter = THREE.MathUtils.smoothstep(u, 0.08, 0.26);
      const drop = THREE.MathUtils.smoothstep(u, 0.83, 1);
      const scale = (0.85 + i * 0.08) * enter * (1 - drop);
      this.placeFruit(CRATED_FRUIT.length + i, -0.60 + u * 1.54, BELT_Y + 0.11 - drop * 0.22,
        0.061 * Math.sin(i * 4.6), Math.max(0.0001, scale), i * 2.6, -this.beltPhase * 1.8 + i * 0.76);
    }
    this.fruit.instanceMatrix.needsUpdate = true;
    this.leaves.instanceMatrix.needsUpdate = true;
    this.dummy.rotation.set(0, 0, 0);
    this.wheels[0].rotation.z = this.beltPhase * 2.4;
    this.wheels[1].rotation.z = -this.beltPhase * 2.89 + 0.1;
    this.signal.material.emissiveIntensity = 0.30 + 0.09 * Math.sin(t * 1.63) + magic * 0.84;
    for (let i = 0; i < this.pulses.count; i++) {
      const u = (i / this.pulses.count + this.beltPhase * 0.91) % 1;
      this.guide.getPointAt(u, this.dummy.position);
      this.dummy.position.y += 0.040;
      this.dummy.scale.setScalar(0.60 + Math.sin(u * Math.PI) * (0.21 + magic * 0.55));
      this.dummy.updateMatrix();
      this.pulses.setMatrixAt(i, this.dummy.matrix);
    }
    this.pulses.instanceMatrix.needsUpdate = true;
  }
}
