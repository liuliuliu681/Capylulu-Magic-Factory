import * as THREE from 'three';

/**
 * Creates a smooth lathe geometry from [radius, y] pairs with optional spline subdivision.
 */
export function createRoundedLathe(
  profile: [number, number][],
  radialSegments = 48,
  splineSamples = 0
): THREE.LatheGeometry {
  let pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
  if (splineSamples > 0) {
    const spline = new THREE.SplineCurve(pts);
    pts = spline.getPoints(splineSamples);
  }
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a plump, pillowy, Pixar-like 3D puffy star (both front and back inflate smoothly
 * toward the center instead of sharp flat-faced extrusions).
 */
export function createPuffyStarGeometry(
  numPoints = 5,
  outerRadius = 0.42,
  innerRadius = 0.21,
  halfThickness = 0.14,
  radialRings = 6,
  subdivPerEdge = 6
): THREE.BufferGeometry {
  const totalTips = numPoints * 2;
  const ringPts: [number, number][] = [];

  // Smooth rounded star perimeter by sampling radial star function with rounded tip blending
  const steps = totalTips * subdivPerEdge;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const rawAngle = t * Math.PI * 2;
    const sector = (t * numPoints) % 1; // 0..1 per star arm
    // Smooth cosine-shaped star profile with plump rounded tips
    const wave = 0.5 + 0.5 * Math.cos(sector * Math.PI * 2);
    const shaped = Math.pow(wave, 1.22);
    const r = THREE.MathUtils.lerp(innerRadius, outerRadius, shaped);
    const a = rawAngle + Math.PI * 0.5;
    ringPts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const nPerRing = ringPts.length;

  // Helper to build front (+Z) or back (-Z) dome shell
  const buildSide = (zSign: 1 | -1) => {
    const centerIdx = positions.length / 3;
    positions.push(0, 0, zSign * halfThickness);
    uvs.push(0.5, 0.5);

    const ringStart = positions.length / 3;
    for (let ring = 1; ring <= radialRings; ring++) {
      const f = ring / radialRings; // 0 (center) -> 1 (rim)
      // Quarter-ellipse plump dome profile: flat/round center, steep rounded edge!
      const zCurve = Math.sqrt(Math.max(0, 1 - Math.pow(f, 2.2)));
      const z = zSign * halfThickness * zCurve;
      for (let j = 0; j < nPerRing; j++) {
        const x = ringPts[j][0] * f;
        const y = ringPts[j][1] * f;
        positions.push(x, y, z);
        uvs.push(0.5 + (x / (outerRadius * 2)), 0.5 + (y / (outerRadius * 2)));
      }
    }

    // Center fan to ring 1
    for (let j = 0; j < nPerRing; j++) {
      const nextJ = (j + 1) % nPerRing;
      if (zSign > 0) {
        indices.push(centerIdx, ringStart + j, ringStart + nextJ);
      } else {
        indices.push(centerIdx, ringStart + nextJ, ringStart + j);
      }
    }

    // Quad strips between rings
    for (let ring = 1; ring < radialRings; ring++) {
      const rowA = ringStart + (ring - 1) * nPerRing;
      const rowB = ringStart + ring * nPerRing;
      for (let j = 0; j < nPerRing; j++) {
        const nextJ = (j + 1) % nPerRing;
        if (zSign > 0) {
          indices.push(rowA + j, rowB + j, rowB + nextJ);
          indices.push(rowA + j, rowB + nextJ, rowA + nextJ);
        } else {
          indices.push(rowA + j, rowB + nextJ, rowB + j);
          indices.push(rowA + j, rowA + nextJ, rowB + nextJ);
        }
      }
    }
  };

  buildSide(1);
  buildSide(-1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a rounded designer-toy pill plaque geometry extruded cleanly with soft chamfer bevels.
 */
export function createPillBoxGeometry(
  width: number,
  height: number,
  depth = 0.04,
  bevelSize = 0.015
): THREE.ExtrudeGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(hw, hh);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.absarc(hw - r, 0, r, -Math.PI * 0.5, Math.PI * 0.5, false);
  shape.lineTo(-hw + r, hh);
  shape.absarc(-hw + r, 0, r, Math.PI * 0.5, Math.PI * 1.5, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 16
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a chamfered star geometry suitable for designer-toy pins, pinwheels, and charms.
 */
export function createBeveledStarGeometry(
  numPoints: number,
  outerRadius: number,
  innerRadius: number,
  depth = 0.04,
  bevelSize = 0.012
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const total = numPoints * 2;
  for (let i = 0; i <= total; i++) {
    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 8
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a delicate crescent moon geometry with smooth chamfered edges.
 */
export function createCrescentMoonGeometry(
  outerRadius = 0.14,
  depth = 0.028,
  bevelSize = 0.008
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, -Math.PI * 0.65, Math.PI * 0.65, false);
  shape.absarc(outerRadius * 0.42, 0, outerRadius * 0.78, Math.PI * 0.56, -Math.PI * 0.56, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 20
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a rounded designer-toy brass gear with central shaft hole and beveled teeth.
 */
export function createGearGeometry(
  teeth: number,
  outerRadius: number,
  rootRadius: number,
  holeRadius: number,
  depth = 0.036
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.58;
    const a4 = a0 + step * 0.74;

    const p0x = Math.cos(a0) * rootRadius;
    const p0y = Math.sin(a0) * rootRadius;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);

    shape.lineTo(Math.cos(a1) * rootRadius, Math.sin(a1) * rootRadius);
    shape.lineTo(Math.cos(a2) * outerRadius, Math.sin(a2) * outerRadius);
    shape.lineTo(Math.cos(a3) * outerRadius, Math.sin(a3) * outerRadius);
    shape.lineTo(Math.cos(a4) * rootRadius, Math.sin(a4) * rootRadius);
  }
  shape.closePath();

  if (holeRadius > 0.005) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 12
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a faceted hexagonal magic crystal prism with tapered upper & lower tips.
 */
export function createFacetedCrystalGeometry(radius = 0.22, height = 0.62, sides = 6): THREE.BufferGeometry {
  const positions: number[] = [];
  const halfBody = height * 0.26;
  const tipY = height * 0.5;

  const ringTop: THREE.Vector3[] = [];
  const ringBot: THREE.Vector3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const r = radius * (i % 2 === 0 ? 1.0 : 0.92);
    ringTop.push(new THREE.Vector3(Math.cos(a) * r, halfBody, Math.sin(a) * r));
    ringBot.push(new THREE.Vector3(Math.cos(a) * r * 0.9, -halfBody, Math.sin(a) * r * 0.9));
  }
  const topTip = new THREE.Vector3(0, tipY, 0);
  const botTip = new THREE.Vector3(0, -tipY, 0);

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    pushTri(topTip, ringTop[next], ringTop[i]);
    pushTri(ringTop[i], ringTop[next], ringBot[next]);
    pushTri(ringTop[i], ringBot[next], ringBot[i]);
    pushTri(botTip, ringBot[i], ringBot[next]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a rounded designer-toy puff cloud from soft overlapping spheres.
 */
export function createSoftCloudGroup(material: THREE.Material): THREE.Group {
  const cloud = new THREE.Group();
  const puffs: [number, number, number, number][] = [
    [0, 0.04, 0, 0.16],
    [-0.14, -0.01, 0.02, 0.12],
    [0.14, 0.0, -0.01, 0.125],
    [-0.06, 0.09, -0.04, 0.11],
    [0.07, 0.08, 0.04, 0.105]
  ];
  const baseSphere = new THREE.SphereGeometry(1, 20, 16);
  for (const [x, y, z, r] of puffs) {
    const mesh = new THREE.Mesh(baseSphere, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(r, r * 0.86, r * 0.9);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    cloud.add(mesh);
  }
  return cloud;
}

/**
 * Sweeps a tapered silky flat/curved ribbon strip along a 3D CatmullRomCurve3
 * so magic light ribbons flow like weightless gossamer silk rather than solid tubes.
 */
export function createTaperedSilkRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  segments = 64,
  maxHalfWidth = 0.085,
  twistTurns = 1.5
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const worldUp = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const p = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();

    const side = new THREE.Vector3().crossVectors(tangent, worldUp);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    const binormal = new THREE.Vector3().crossVectors(side, tangent).normalize();

    const twist = u * Math.PI * 2 * twistTurns;
    const dir = side.clone().multiplyScalar(Math.cos(twist)).addScaledVector(binormal, Math.sin(twist)).normalize();

    // Elegant pinch taper at start & tip + airy swelling middle
    const taper = Math.sin(u * Math.PI);
    const hw = maxHalfWidth * (0.14 + 0.86 * Math.pow(taper, 0.72));

    const pL = p.clone().addScaledVector(dir, -hw);
    const pR = p.clone().addScaledVector(dir, hw);
    positions.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
    uvs.push(u, 0, u, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b);
    indices.push(b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sweeps a closed 2D cross-section along a 3D curve using a twist-free radial/world-up frame.
 * Avoids Frenet frame flipping on descending spirals.
 */
export function createExtrudedProfileAlongCurve(
  getFrame: (u: number) => { position: THREE.Vector3; tangent: THREE.Vector3; up: THREE.Vector3; right: THREE.Vector3 },
  steps: number,
  profile: [number, number][],
  capEnds = true
): THREE.BufferGeometry {
  const nProf = profile.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const frame = getFrame(u);
    for (let j = 0; j < nProf; j++) {
      const [rx, uy] = profile[j];
      const v = frame.position
        .clone()
        .addScaledVector(frame.right, rx)
        .addScaledVector(frame.up, uy);
      positions.push(v.x, v.y, v.z);
      uvs.push(j / nProf, u * 8);
    }
  }

  for (let i = 0; i < steps; i++) {
    const rowA = i * nProf;
    const rowB = (i + 1) * nProf;
    for (let j = 0; j < nProf; j++) {
      const nextJ = (j + 1) % nProf;
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + nextJ;
      const d = rowA + nextJ;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  if (capEnds) {
    const startFrame = getFrame(0);
    const startCenterIdx = positions.length / 3;
    positions.push(startFrame.position.x, startFrame.position.y, startFrame.position.z);
    uvs.push(0.5, 0);
    for (let j = 0; j < nProf; j++) {
      const nextJ = (j + 1) % nProf;
      indices.push(startCenterIdx, nextJ, j);
    }

    const endFrame = getFrame(1);
    const endCenterIdx = positions.length / 3;
    positions.push(endFrame.position.x, endFrame.position.y, endFrame.position.z);
    uvs.push(0.5, 1);
    const lastRow = steps * nProf;
    for (let j = 0; j < nProf; j++) {
      const nextJ = (j + 1) % nProf;
      indices.push(endCenterIdx, lastRow + j, lastRow + nextJ);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
