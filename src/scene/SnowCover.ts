import * as THREE from 'three';

// Heights and slopes of the orchard accents follow the shipped garland orchard GLB.
const CROWN: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
  [-4.65, 4.151, -2.08, .28, .24, .14, -.31], [-4.30, 4.034, -1.97, .16, .14, .49, -.46],
  [-4.02, 4.063, -1.97, .26, .19, -.17, -.51], [-4.55, 4.088, -2.54, .23, .19, 0, .63],
  [3.70, 4.354, -1.78, .22, .17, .14, -.36], [4.05, 4.363, -1.65, .14, .13, .46, -.43],
  [4.43, 4.440, -1.83, .35, .27, -.20, -.12], [4.10, 4.333, -2.21, .24, .18, .33, .65],
  [5.29, 3.995, -2.50, .22, .17, -.36, .14], [5.50, 3.844, -2.61, .13, .12, -.86, .49]
];
const CABLE: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [-5.098, 4.578, .240, -.07, .24], [-4.815, 4.414, -.786, -.01, .05],
  [-4.557, 4.454, -1.724, .04, -.13], [-4.274, 4.704, -2.750, .09, -.33],
  [5.098, 4.466, .240, .06, .23], [4.815, 4.316, -.786, .01, .04],
  [4.557, 4.369, -1.724, -.04, -.14], [4.274, 4.633, -2.750, -.09, -.34]
];

/** A single mesh of shallow, irregular drifts placed on exposed upward surfaces. */
export function createSnowCover() {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const edge = new THREE.Color('#c3cddd');
  const snow = new THREE.Color('#f5f1e7');
  const tint = new THREE.Color();
  const segments = 14;
  let phase = 0;

  function drift(x: number, y: number, z: number, rx: number, rz: number, thickness: number,
    heading = 0, slopeX = 0, slopeZ = 0): void {
    const start = positions.length / 3;
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    phase += 2.39996;
    positions.push(x, y + thickness, z);
    colors.push(snow.r, snow.g, snow.b);

    for (const ring of [.54, .82, 1]) {
      for (let i = 0; i < segments; i++) {
        const angle = i * Math.PI * 2 / segments;
        const wobble = 1 + Math.sin(angle * 3 + phase) * .13 + Math.cos(angle * 5 - phase) * .07;
        const localX = Math.cos(angle) * rx * ring * wobble;
        const localZ = Math.sin(angle) * rz * ring * wobble;
        const dx = localX * cos - localZ * sin;
        const dz = localX * sin + localZ * cos;
        const dome = (1 - ring ** 3) * thickness;
        positions.push(x + dx, y + dx * slopeX + dz * slopeZ + dome - ring ** 3 * .013, z + dz);
        tint.copy(snow).lerp(edge, ring ** 3 * .30);
        colors.push(tint.r, tint.g, tint.b);
      }
    }

    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      indices.push(start, start + 1 + next, start + 1 + i);
      for (let ring = 0; ring < 2; ring++) {
        const inner = start + 1 + ring * segments;
        const outer = inner + segments;
        indices.push(inner + i, inner + next, outer + i, outer + i, inner + next, outer + next);
      }
    }
  }

  // Broken arcs along the lawn lip and smaller deposits beside the flower beds.
  for (let i = 0; i < 46; i++) {
    const a = (i + .24) * Math.PI * 2 / 46;
    const x = Math.cos(a) * 5.98;
    const z = Math.sin(a) * 4.72 - .55;
    if (z > 3.72 && Math.abs(x) < 1.35) continue;
    const tangent = Math.atan2(4.72 * Math.cos(a), -5.98 * Math.sin(a));
    drift(x, .011, z, .26 + .14 * Math.sin(i * 2.31), .075 + .036 * Math.cos(i * 3.19), .032, tangent);
    if (i % 3 !== 1) {
      drift(x * .943, .013, (z + .55) * .953 - .55, .12 + .055 * Math.cos(i * 2), .087, .044, tangent);
    }
  }

  // Follow the cobblestone texture's alternating rows and leave the central patio open.
  for (let row = 11; row < 20; row++) {
    const seamZ = -.55 + ((row * 47 + 2) / 1024 - .5) * 9.622;
    for (const side of [-1, 1]) {
      const x = side * (2.98 + .65 * Math.sin(row * 2.17 + side));
      if (Math.hypot(x, (seamZ + .55) / .79) > 5.29) continue;
      drift(x, -.004, seamZ, .14 + .06 * Math.cos(row * 2 + side), .042, .018);
      if (row % 3 === 1) drift(x + side * .29, -.004, seamZ + .013, .065, .046, .024);
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = -5.08 + i * .43;
    const z = Math.min(2.67 + i * .125, -.88 + .79 * Math.sqrt(5.89 ** 2 - x * x));
    drift(x + .09, .102, z + .12, .17, .09, .036, i * .37, -.14, -.25);
  }

  for (let i = 0; i < 5; i++) {
    drift(-5.05 + i * .49, 2.350, -.62 + .029 * Math.sin(i * 1.72), .26 + .06 * Math.sin(i * 2), .14, .059);
  }
  for (const [x, y, z, rx, rz, sx, sz] of CROWN) drift(x, y - .018, z, rx, rz, .067, 0, sx, sz);
  for (let i = 0; i < 13; i++) {
    if (i === 3 || i === 8) continue;
    drift(2.31 + i * .273, .688, -1.45 - .22 * Math.sin(i * Math.PI / 12), .060, .040, .029);
  }
  for (const [x, y, z, sx, sz] of CABLE) drift(x, y - .010, z, .116, .019, .024, x < 0 ? -1.31 : -1.83, sx, sz);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .91, envMapIntensity: .23, transparent: true, depthWrite: false
  });
  const cover = new THREE.Mesh(geometry, material);
  cover.name = 'Workshop Thin Snow';
  cover.receiveShadow = true;
  return cover;
}
