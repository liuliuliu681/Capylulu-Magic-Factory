import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Group untouched opaque ornament meshes by material and spatial cluster. */
export function batchStaticOrchard(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const rootInverse = root.matrixWorld.clone().invert();
  const position = new THREE.Vector3();
  const bins = new Map<string, THREE.Mesh[]>();
  root.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh) || object.children.length || object.matrixWorld.determinant() <= 0 ||
        !(object.material instanceof THREE.MeshStandardMaterial) || object.material.transparent ||
        object.material.alphaTest > 0 || object.geometry.morphAttributes.position ||
        object.geometry.groups.length || object.customDepthMaterial) return;
    for (let cursor: THREE.Object3D | null = object; cursor && cursor !== root; cursor = cursor.parent) {
      if (cursor.name.startsWith('Pendant_') || cursor.name === 'DistantOrchard') return;
    }
    position.setFromMatrixPosition(object.matrixWorld).applyMatrix4(rootInverse);
    const geometry = object.geometry as THREE.BufferGeometry;
    const layout = Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b))
      .map(([name, attribute]) => `${name}:${attribute.itemSize}:${attribute.normalized}:${attribute.array.constructor.name}`);
    const key = [object.material.uuid, object.castShadow, object.receiveShadow,
      Math.floor((position.x + 2) / 4), Math.floor((position.z + 2) / 4), Boolean(geometry.index), ...layout].join('/');
    const bin = bins.get(key) ?? [];
    bin.push(object);
    bins.set(key, bin);
  });

  const released = new Set<THREE.BufferGeometry>();
  const matrix = new THREE.Matrix4();
  for (const bin of bins.values()) {
    if (bin.length < 2) continue;
    const transformed = bin.map((mesh) => mesh.geometry.clone().applyMatrix4(matrix.multiplyMatrices(rootInverse, mesh.matrixWorld)));
    const geometry = mergeGeometries(transformed);
    transformed.forEach((copy) => copy.dispose());
    if (!geometry) continue;
    geometry.computeBoundingSphere();
    const first = bin[0];
    const material = first.material as THREE.MeshStandardMaterial;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `Orchard batch (${bin.length}) · ${material.name}`;
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    root.add(mesh);
    for (const source of bin) {
      released.add(source.geometry);
      source.removeFromParent();
    }
  }
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) released.delete(object.geometry);
  });
  released.forEach((geometry) => geometry.dispose());
}
