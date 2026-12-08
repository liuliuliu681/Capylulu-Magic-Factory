import { releaseAsset } from '../config/releaseAssets';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { StartupProgress } from '../core/StartupProgress';
import { loadStartupModel } from '../core/WorkshopModels';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const WORLD_ASSET = releaseAsset('./assets/workshop/v5.2-fairytale-world.glb');
type Placement = readonly [x: number, y: number, z: number, scale: number, heading: number];

// Each compass quarter has a distant silhouette and a lower bank. Low clouds stay beneath the plinth.
const cloudPlaces: Record<string, Placement[]> = {
  CitronBillow: [
    [-11.4, 2.3, -15.8, 1.36, -.05], [7.6, 7.0, -17.8, .72, .30],
    [-16.2, 4.6, .8, .89, 1.32], [15.5, 3.2, 11.3, .89, 2.36],
    [5.5, -1.83, 7.45, 1.29, .31], [-7.9, -2.80, -7.0, 1.58, 2.30]
  ],
  RoseRuffle: [
    [11.3, 2.14, -16.3, 1.30, -.20], [-6.9, 7.35, -20.3, .89, -.24],
    [13.4, 1.52, 14.0, 1.34, -2.70], [-17.5, 2.69, 10.3, 1.20, 1.10], [7.9, 6.3, 22.1, .87, 2.64],
    [-6.9, -1.69, 6.4, 1.18, -.12], [6.35, -2.37, -4.9, 1.35, 2.15]
  ],
  LavenderWisp: [
    [0.0, 3.1, -19.8, 1.14, .08], [4.6, 1.91, -27.0, 1.75, -.13],
    [20.8, 4.51, -1.05, 1.34, -1.46], [-21.2, 5.35, -4.7, 1.19, 1.75],
    [-5.0, 6.12, 24.2, 1.26, 2.85], [3.0, -2.60, -9.4, 1.67, .71],
    [-4.95, -2.30, 9.36, 1.29, -.18]
  ],
  SilkBank: [
    [0.3, -2.60, -15.0, 1.98, -.10], [-12.1, -2.3, -13.0, 1.71, .49],
    [10.1, -2.71, -10.8, 1.66, -.7], [13.8, -3.15, 3.0, 2.04, -1.27],
    [-10.4, -3.22, 3.4, 1.86, 1.05], [1.8, -2.74, 12.0, 1.81, .28],
    [-9.88, -2.0, 16.5, 1.64, -.4], [12.1, -3.8, 17.2, 2.15, -.25],
    [-21.0, -1.7, -7.75, 1.59, 1.65], [25.0, -1.84, -7.0, 1.48, -1.2],
    [-5.7, -3.70, -.62, 1.66, 1.62], [7.1, -3.35, -.17, 1.79, -1.45], [0.6, -3.77, 7.92, 1.52, -.15]
  ]
};

const islandPlaces: Record<string, Placement[]> = {
  RoofGarden: [
    [-13.7, -.4, -14.0, 1.31, .33], [14.0, -.36, 7.8, 1.44, -1.74],
    [-7.2, -.9, 15.5, 1.46, 2.54]
  ],
  UpperHamlet: [
    [13.1, -.53, -11.5, 1.25, -.34], [-16.4, -.68, 1.6, 1.28, 1.54],
    [6.43, .32, 19.6, .99, -2.66], [4.8, -.24, -24.5, 1.07, .42]
  ],
  CloudGrove: [
    [-8.0, -.93, -18.2, 1.03, .71], [17.7, .19, -6.0, 1.13, -1.26],
    [12.3, -.92, 15.7, 1.20, -2.20], [-17.7, -.50, 11.6, 1.24, 1.62], [-4.2, .65, 23.9, .92, -.60]
  ]
};

function populateInstances(mesh: THREE.InstancedMesh, placements: Placement[], cloud: boolean): void {
  const transform = new THREE.Object3D();
  const tint = new THREE.Color();
  placements.forEach(([x, y, z, scale, heading], i) => {
    transform.position.set(x, y, z);
    transform.rotation.set(0, heading, 0);
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
    if (cloud) {
      const fade = .93 + .07 * (.5 + .5 * Math.sin(i * 3.2 + x));
      tint.setRGB(fade, fade, fade);
      mesh.setColorAt(i, tint);
    }
  });
  mesh.computeBoundingSphere();
  if (cloud && mesh.boundingSphere) mesh.boundingSphere.radius += .45;
}

/** Opaque sculpted clouds and small vertex-lit island kits. */
export class FairytaleWorld {
  readonly group = new THREE.Group();
  readonly ready: Promise<void>;
  private readonly cloudClock = { value: 0 };
  private readonly nightCloud = new THREE.Color('#bda5ce');
  private readonly nightIsland = new THREE.Color('#c7acce');
  private readonly morningMist = new THREE.Color('#d5b5cf');
  private readonly eveningMist = new THREE.Color('#816a91');
  private readonly starlightMist = new THREE.Color('#6871a9');
  private readonly frostMist = new THREE.Color('#cbd3e6');
  private readonly moonMist = new THREE.Color('#8d9dca');
  private readonly starlightCloud = new THREE.Color('#aaaee7');
  private readonly starlightIsland = new THREE.Color('#878bb9');
  private readonly mist = { value: new THREE.Color() };
  private readonly snow = { value: 0 };
  private cloudMaterial?: THREE.MeshBasicMaterial;
  private islandMaterial?: THREE.MeshBasicMaterial;
  private disposed = false;

  constructor(startup: StartupProgress) {
    this.group.name = 'Cloud Orange Village';
    this.ready = loadStartupModel(startup, 'village', WORLD_ASSET, ({ scene }) => {
      const cloudMaterial = this.createDistanceMaterial(true);
      const islandMaterial = this.createDistanceMaterial(false);
      this.cloudMaterial = cloudMaterial;
      this.islandMaterial = islandMaterial;
      const originalMaterials = new Set<THREE.Material>();
      let loadedAssets = 0;
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) originalMaterials.add(material);
        if (object.name === 'Cafe_BackWindow' && !this.disposed) {
          const rearWindow = new THREE.Mesh(object.geometry, new THREE.MeshStandardMaterial({
            vertexColors: true, roughness: .76, envMapIntensity: .37
          }));
          rearWindow.name = object.name;
          rearWindow.position.copy(object.position);
          rearWindow.receiveShadow = true;
          this.group.add(rearWindow);
          loadedAssets++;
          return;
        }
        const cloud = object.name.startsWith('Cloud_');
        const key = object.name.slice(cloud ? 6 : 7);
        const places = cloud ? cloudPlaces[key] : islandPlaces[key];
        if (!places || this.disposed) {
          object.geometry.dispose();
          return;
        }
        loadedAssets++;
        if (!cloud) {
          for (const [index, [x, y, z, scale, heading]] of places.entries()) {
            const mesh = new THREE.Mesh(object.geometry, islandMaterial);
            mesh.name = `${object.name}_${index}`;
            mesh.position.set(x, y, z);
            mesh.rotation.y = heading;
            mesh.scale.setScalar(scale);
            mesh.updateMatrix();
            mesh.matrixAutoUpdate = false;
            this.group.add(mesh);
          }
          return;
        }
        const mesh = new THREE.InstancedMesh(object.geometry, cloud ? cloudMaterial : islandMaterial, places.length);
        mesh.name = object.name;
        populateInstances(mesh, places, cloud);
        this.group.add(mesh);
      });
      originalMaterials.forEach((material) => material.dispose());
      if (this.disposed) {
        cloudMaterial.dispose();
        islandMaterial.dispose();
      }
      if (!this.disposed && loadedAssets !== 1 + Object.keys(cloudPlaces).length + Object.keys(islandPlaces).length) {
        throw new Error('Missing cloud village meshes');
      }
    }, new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
  }

  private createDistanceMaterial(cloud: boolean): THREE.MeshBasicMaterial {
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    material.customProgramCacheKey = () => cloud ? 'cream-cloud-air' : 'village-island-air';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.cloudClock = this.cloudClock;
      shader.uniforms.villageMist = this.mist;
      shader.uniforms.villageSnow = this.snow;
      shader.vertexShader = `uniform float cloudClock;\nvarying float villageDepth;\n${shader.vertexShader}`
        .replace('#include <project_vertex>', '#include <project_vertex>\nvillageDepth = -mvPosition.z;');
      if (cloud) {
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 base = instanceMatrix[3].xyz;
          float phase = base.x * 0.38 + base.z * 0.28;
          transformed.x += (sin(cloudClock * 0.105 + phase) - sin(phase)) * 0.085;
          transformed.y += (sin(cloudClock * 0.139 + phase * 0.7) - sin(phase * 0.7)) * 0.034;`);
      }
      shader.fragmentShader = `uniform vec3 villageMist;\nuniform float villageSnow;\nvarying float villageDepth;\n${shader.fragmentShader}`
        .replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight, villageMist,
          smoothstep(12.0 - 3.0 * villageSnow, 39.0 - 5.0 * villageSnow, villageDepth)
            * (${cloud ? '0.38' : '0.63'} + 0.10 * villageSnow));
          #include <opaque_fragment>`);
    };
    return material;
  }

  update(elapsed: number, twilight: number, night: number, snow: number): void {
    this.cloudClock.value = elapsed;
    this.snow.value = snow;
    this.mist.value.copy(this.morningMist).lerp(this.eveningMist, twilight).lerp(this.starlightMist, night);
    this.mist.value.lerp(this.frostMist, snow * (1 - night) * .38).lerp(this.moonMist, snow * night * .37);
    this.cloudMaterial?.color.setRGB(1, 1, 1).lerp(this.nightCloud, twilight * .73).lerp(this.starlightCloud, night);
    this.islandMaterial?.color.setRGB(1, 1, 1).lerp(this.nightIsland, twilight * .88).lerp(this.starlightIsland, night);
  }

  stopLoading(): void {
    this.disposed = true;
  }
}
