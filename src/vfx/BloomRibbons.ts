import * as THREE from 'three';

const TAU = Math.PI * 2;
const smooth = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;
const SEGMENTS = 36;
const RIBBONS = 27;
const GOLD = new THREE.Color('#ffbc52');
const HONEY = new THREE.Color('#ffe6a1');
const PEACH = new THREE.Color('#ffa477');
const ROSE = new THREE.Color('#efb5ec');
const JADE = new THREE.Color('#92e5db');
const PALE = new THREE.Color('#fff5d8');
const COLORS = [GOLD, PEACH, HONEY, ROSE, JADE, PALE];

export interface BlossomLight {
  well: number;
  sides: number;
  horizon: number;
}

/** Local-space paths, with camera-facing extrusion performed in the vertex shader. */
export class BloomRibbons {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly position: THREE.BufferAttribute;
  private readonly tangent: THREE.BufferAttribute;
  private readonly shape: THREE.BufferAttribute;
  private readonly color: THREE.BufferAttribute;
  private readonly point = new THREE.Vector3();
  private readonly next = new THREE.Vector3();
  private readonly tangentScratch = new THREE.Vector3();
  private readonly colorScratch = new THREE.Color();

  constructor() {
    const geo = new THREE.BufferGeometry();
    const vertices = RIBBONS * (SEGMENTS + 1) * 2;
    const attr = (size: number) => new THREE.BufferAttribute(new Float32Array(vertices * size), size)
      .setUsage(THREE.DynamicDrawUsage);
    this.position = attr(3);
    this.tangent = attr(3);
    this.shape = attr(4);
    this.color = attr(3);
    geo.setAttribute('position', this.position);
    geo.setAttribute('aTangent', this.tangent);
    geo.setAttribute('aShape', this.shape);
    geo.setAttribute('aTint', this.color);
    const indices: number[] = [];
    for (let i = 0; i < RIBBONS; i++) {
      for (let j = 0; j < SEGMENTS; j++) {
        const k = (i * (SEGMENTS + 1) + j) * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    geo.setIndex(indices);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec3 aTangent;
        attribute vec4 aShape;
        attribute vec3 aTint;
        varying vec4 vShape;
        varying vec3 vTint;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 dir = (modelViewMatrix * vec4(aTangent, 0.0)).xyz;
          vec3 normal = cross(dir, -mv.xyz);
          normal *= inversesqrt(max(1e-5, dot(normal, normal)));
          mv.xyz += normal * aShape.x * aShape.y;
          vShape = aShape;
          vTint = aTint;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec4 vShape;
        varying vec3 vTint;
        void main() {
          float across = abs(vShape.x);
          float veil = (1.0 - smoothstep(0.08, 1.0, across)) * 0.53;
          float line = exp(-across * across * 27.0);
          float secondary = (vShape.x + 0.43) * 8.0;
          float lowerVein = exp(-secondary * secondary) * 0.40;
          float dash = 0.60 + 0.40 * sin(37.0 * vShape.w - uTime * 14.0);
          float a = clamp(vShape.z * (veil + line + lowerVein * dash), 0.0, 1.0);
          vec3 hue = vTint * (1.27 + line * 0.66) + vec3(0.32, 0.19, 0.07) * line;
          if (a < 0.009) discard;
          gl_FragColor = vec4(hue, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.name = 'SilkRibbons';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
  }

  private chargePath(out: THREE.Vector3, i: number, u: number, t: number, triple: boolean) {
    // Three separate suppliers for a triple. The single focuses on one descending core.
    const lane = triple ? (i % 3) - 1 : 0;
    const index = Math.floor(i / (triple ? 3 : 1));
    const amplitude = (0.20 + (index % 5) * 0.052) * (1 - u);
    const curl = index * 2.40 + u * (4.1 + (i % 2) * 1.3) - t * 2.8;
    const sourceY = lane === 0 ? 2.18 : lane > 0 ? 0.43 : 0.12;
    const sourceX = lane * (2.82 + (i % 2) * 0.15);
    const sourceZ = lane === 0 ? -3.05 : -2.13;
    const arch = Math.sin(Math.PI * u);
    out.set(
      sourceX * (1 - u) + Math.cos(curl) * amplitude * arch + (lane || 0.5) * arch * (lane ? 0.37 : 0.91),
      sourceY * (1 - u) * (1 - u) + Math.sin(curl) * amplitude * arch + arch * (lane > 0 ? 0.61 : 0.40) - u * 0.025,
      sourceZ * (1 - u) + Math.sin(curl * 0.4) * amplitude * arch + (lane ? arch * 0.38 : 0)
    );
  }

  private flarePath(out: THREE.Vector3, i: number, u: number, age: number, triple: boolean) {
    const lane = triple ? (i % 3) - 1 : 0;
    const fan = Math.floor(i / (triple ? 3 : 1));
    const yaw = triple
      ? (lane < 0 ? Math.PI : lane > 0 ? -0.05 : Math.PI / 2) + ((fan % 7) - 3) * 0.16
      : (fan % 7) * TAU / 7 + Math.floor(fan / 7) * 0.19;
    const r = u * (triple ? (lane ? 2.42 : 1.60) : 1.58) * (0.84 + (fan % 4) * 0.11);
    const s = yaw + (triple ? lane * -0.25 : 0.72) * u + age * 0.32;
    const bow = Math.sin(u * Math.PI * 0.71);
    const firingHeight = triple ? (lane ? 0.91 : 1.86) : 1.12;
    out.set(
      Math.cos(s) * r + lane * (0.19 + u * u * 0.18),
      0.06 + bow * firingHeight * (0.84 + (fan % 5) * 0.08) + u * age * 0.24 - u * u * u * (lane ? 0.22 : 0.33),
      Math.sin(s) * r * (triple ? 0.55 : 0.77) - u * (triple ? 0.07 : 0.10)
    );
  }

  evaluate(time: number, density: number, tint: number, reduced: boolean, triple: boolean, compression: number, open: number) {
    const flare = time >= open;
    const onset = smooth(time, 0.02, 0.48);
    const age = Math.max(0, time - open);
    const baseCharge = onset * (1 - 0.18 * smooth(time, compression, open));
    const pinch = 1 - 0.85 * smooth(time, open - 0.18, open);
    // A short quiet beat before blossom lets the seam emit on its own.
    const alive = flare ? (1 - smooth(age, 0.36, 1.44)) : baseCharge * pinch;
    this.mesh.visible = alive > 0.005;
    if (!this.mesh.visible) return;
    this.mesh.material.uniforms.uTime.value = time;

    const active = Math.round((triple ? RIBBONS : 17) * clamp(density, 0, 1) * (reduced ? 0.65 : 1));
    this.mesh.geometry.setDrawRange(0, active * SEGMENTS * 6);
    for (let i = 0; i < active; i++) {
      const delay = flare && triple ? (i % 3 === 1 ? 0 : 0.06 + (i % 3) * 0.017) : 0;
      const localAge = Math.max(0, age - delay);
      const end = flare
        ? Math.min(1.03, 0.045 + (1 - Math.exp(-localAge * (4.3 + (i % 7) * 0.54))) * 1.02)
        : Math.min(1, 0.13 + onset * 0.38 + smooth(time, 0.28, compression) * 0.49);
      const start = flare
        ? smooth(localAge, 0.13, 0.84) * 0.91
        : Math.max(0, end - (0.51 + (i % 3) * 0.12));
      const activation = flare ? smooth(localAge, 0, 0.067) : (0.48 + 0.52 * smooth(time, 0.08, 0.62));
      const pulse = (0.74 + 0.26 * Math.sin(time * 5.1 + i * 2.37)) * alive * activation;
      this.colorScratch.copy(COLORS[i % COLORS.length]);
      if (triple && i % 3 === 2) this.colorScratch.lerp(JADE, 0.25);
      if (tint > 0) this.colorScratch.offsetHSL(tint * 0.16, 0, 0);
      for (let j = 0; j <= SEGMENTS; j++) {
        const u = j / SEGMENTS;
        const pathU = start + (end - start) * u;
        const nextU = pathU + 0.002;
        if (flare) {
          this.flarePath(this.point, i, pathU, localAge, triple);
          this.flarePath(this.next, i, nextU, localAge, triple);
        } else {
          this.chargePath(this.point, i, pathU, time, triple);
          this.chargePath(this.next, i, nextU, time, triple);
        }
        this.tangentScratch.subVectors(this.next, this.point);
        const taper = Math.sin(u * Math.PI);
        const thread = 0.60 + 0.40 * Math.sin(22 * pathU - time * 11 + i * 2.14);
        const width = (0.007 + taper * (i % 3 ? 0.024 : 0.053)) * (flare ? 1.14 : 0.9);
        const alpha = pulse * smooth(u, 0, 0.16) * (1 - smooth(u, 0.85, 1)) * (0.51 + 0.49 * thread);
        const k = (i * (SEGMENTS + 1) + j) * 2;
        for (let side = 0; side < 2; side++) {
          const vertex = k + side;
          this.position.setXYZ(vertex, this.point.x, this.point.y, this.point.z);
          this.tangent.setXYZ(vertex, this.tangentScratch.x, this.tangentScratch.y, this.tangentScratch.z);
          this.color.setXYZ(vertex, this.colorScratch.r, this.colorScratch.g, this.colorScratch.b);
          this.shape.setXYZW(vertex, side ? 1 : -1, width, alpha, pathU);
        }
      }
    }
    this.position.needsUpdate = this.tangent.needsUpdate = this.shape.needsUpdate = this.color.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
