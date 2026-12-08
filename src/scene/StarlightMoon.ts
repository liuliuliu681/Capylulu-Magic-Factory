import { releaseAsset } from '../config/releaseAssets';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class StarlightMoon {
  static readonly modelUrl = releaseAsset('./assets/workshop/v5.3-starlight-moon.glb');
  readonly root = new THREE.Group();
  readonly center = new THREE.Vector3(3.25, 8.55, -25.8);
  private readonly material = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, fog: false, opacity: 0
  });
  private mesh?: THREE.Mesh;
  private disposed = false;

  constructor() {
    this.root.name = 'Starlight Moon';
    this.root.position.copy(this.center);
    this.root.scale.setScalar(1.22);
    this.root.visible = false;
  }

  attach({ scene }: GLTF): void {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (this.disposed) object.geometry.dispose();
      else {
        this.mesh = new THREE.Mesh(object.geometry, this.material);
        this.root.add(this.mesh);
      }
      const original = object.material as THREE.Material;
      original.dispose();
    });
    if (!this.disposed && !this.mesh) throw new Error('Missing starlight moon mesh');
  }

  update(night: number): void {
    this.material.opacity = THREE.MathUtils.smoothstep(night, .15, .94);
    this.root.visible = this.material.opacity > 0 && Boolean(this.mesh);
  }

  dispose(): void {
    this.disposed = true;
    // The studio owns the attached mesh on its normal disposal path.
    if (!this.mesh) this.material.dispose();
  }
}
