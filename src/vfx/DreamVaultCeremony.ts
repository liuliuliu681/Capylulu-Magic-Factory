import * as THREE from 'three';
import { BLOSSOM_BEATS, BLOSSOM_END } from './OrangeBlossom';
import type { CollectorLight } from './CollectorProcession';

const { smoothstep } = THREE.MathUtils;
const CONDUIT_STRANDS = 4;
const CONDUIT_SAMPLES = 56;
const CONDUIT_LANES = 4;
const DREAM_SPARKS = 120;

const CONDUIT_PATHS_GLSL = /* glsl */ `
  uniform vec3 uSockets[4];
  uniform float uTime;
  uniform float uCalm;
  uniform float uNight;
  const float openBeat = ${BLOSSOM_BEATS.open.toFixed(2)};
  vec3 cubicBezier(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
    return mix(mix(mix(a, b, t), mix(b, c, t), t), mix(mix(b, c, t), mix(c, d, t), t), t);
  }
  vec3 dreamSocket(float lane) {
    if (lane < 0.5) return uSockets[0];
    if (lane < 1.5) return uSockets[1];
    if (lane < 2.5) return uSockets[2];
    return uSockets[3];
  }
  vec3 dreamColor(float lane, float nightMix) {
    vec3 gold = mix(vec3(1.00, 0.78, 0.36), vec3(1.00, 0.86, 0.48), nightMix);
    vec3 orchid = vec3(0.76, 0.56, 1.00);
    vec3 rose = vec3(1.00, 0.44, 0.74);
    vec3 aqua = vec3(0.36, 0.88, 0.86);
    vec3 base = lane < 0.5 ? gold : lane < 1.5 ? orchid : lane < 2.5 ? rose : aqua;
    return mix(base, mix(gold, rose, 0.52 + 0.48 * sin(lane * 1.7 + uTime * 2.2)), 0.42);
  }
  vec3 conduitPos(float u, float lane, float strand, float outgoing) {
    vec3 mouth = vec3(0.0, 0.14, 0.34);
    vec3 start = dreamSocket(lane);
    float side = lane < 0.5 ? -1.0 : lane < 1.5 ? 0.0 : lane < 2.5 ? 1.0 : 0.0;
    vec3 bend = lane > 2.5
      ? vec3(0.0, 2.95, -1.65)
      : vec3(side * 2.45, 1.82 + (1.0 - abs(side)) * 0.65, -1.05);
    vec3 shoulder = vec3(side * 1.18, 0.82, 1.18);
    vec3 spine = cubicBezier(start, bend, shoulder, mouth, u);
    if (outgoing > 0.5) {
      float spread = (lane - 1.5) * 0.92;
      vec3 lift = vec3(spread * 0.38, 1.38 + (1.5 - abs(lane - 1.5)) * 0.25, 0.85);
      vec3 arc = vec3(spread * 1.48, 2.55, 0.62);
      vec3 wing = vec3(spread * 2.18, 1.98 + 0.35 * sin(lane * 1.8), 0.32);
      spine = cubicBezier(mouth, lift, arc, wing, u);
    }
    float fold = sin(3.14159265 * u);
    float twist = u * 10.5 + strand * 1.570796 - uTime * (2.6 - uCalm * 1.15);
    float swell = (0.036 + 0.059 * strand) * fold;
    spine += vec3(cos(twist), sin(twist) * 0.72, cos(twist + 0.7) * 0.52) * swell;
    return spine;
  }
  float conduitAlpha(float u, float lane, float outgoing) {
    if (outgoing > 0.5) {
      float t = uTime - openBeat - lane * 0.06;
      float head = smoothstep(-0.04, 0.62, t);
      float tail = smoothstep(0.32, 1.24, t);
      return smoothstep(-0.02, 0.14, t) * (1.0 - smoothstep(0.92, 1.52, t))
        * smoothstep(tail - 0.16, tail + 0.06, u)
        * (1.0 - smoothstep(head - 0.08, head + 0.03, u));
    }
    float lag = lane * 0.09 - 0.58;
    float head = smoothstep(lag, lag + 0.92, uTime);
    float tail = smoothstep(lag + 1.18, lag + 2.15, uTime);
    return smoothstep(lag - 0.08, lag + 0.22, uTime) * (1.0 - smoothstep(lag + 2.05, lag + 2.52, uTime))
      * smoothstep(tail - 0.18, tail + 0.05, u)
      * (1.0 - smoothstep(head - 0.12, head + 0.02, u));
  }
`;

/**
 * 3D ceremony layer for the「幻梦秘藏」UR rarity.
 * Strict budget: 5 draw calls total, zero per-frame allocations, NaN-safe math.
 */
export class DreamVaultCeremony {
  readonly group = new THREE.Group();
  readonly light: CollectorLight = { core: 0, cafe: 0, sorter: 0, well: 0, sides: 0, horizon: 0 };

  private readonly uniforms = {
    uTime: { value: -1 },
    uCalm: { value: 0 },
    uViewport: { value: 800 },
    uRadiance: { value: 0 },
    uNight: { value: 0 },
    uSockets: {
      value: [
        new THREE.Vector3(-3.86, 1.64, -0.04),
        new THREE.Vector3(0, 2.33, 0.36),
        new THREE.Vector3(3.02, 1.01, 1.12),
        new THREE.Vector3(0, 3.45, -1.95)
      ]
    }
  };

  private readonly conduits: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly seal: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly pillar: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private readonly crown: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly sparks: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    this.group.name = 'DreamVaultCeremony';
    this.group.visible = false;

    this.conduits = this.buildConduits();
    this.seal = this.buildSeal();
    this.pillar = this.buildPillar();
    this.crown = this.buildCrown();
    this.sparks = this.buildSparks();

    this.group.add(this.conduits, this.seal, this.pillar, this.crown, this.sparks);
  }

  setWorkshopAnchor(anchor: readonly [number, number, number]): void {
    this.group.position.set(...anchor);
    this.uniforms.uSockets.value[0].set(-3.86, 1.64, -0.04).sub(this.group.position);
    this.uniforms.uSockets.value[1].set(0, 2.33, 0.36).sub(this.group.position);
    this.uniforms.uSockets.value[2].set(3.02, 1.01, 1.12).sub(this.group.position);
    this.uniforms.uSockets.value[3].set(0, 3.45, -1.95).sub(this.group.position);
  }

  evaluate(
    t: number,
    density: number,
    count: 1 | 3,
    grade: 0 | 2,
    calm: boolean,
    viewport = 800,
    night = 0
  ): void {
    if (grade === 0) {
      this.group.visible = false;
      this.light.core = this.light.cafe = this.light.sorter = 0;
      this.light.well = this.light.sides = this.light.horizon = 0;
      return;
    }

    const amount = calm ? 0.55 : 1;
    const radiant = grade === 2 ? 1 : 0;
    this.group.visible = t > -0.78 && t < BLOSSOM_END + 0.15;

    const hold = 1 - smoothstep(t, 1.48, 2.48);
    const omen = smoothstep(t, -0.72, -0.10) * (1 - smoothstep(t, 2.55, 3.95)) * amount;
    const release = smoothstep(t, 2.46, 2.74) * (1 - smoothstep(t, 3.10, 4.35)) * amount;
    const gradeScale = (0.72 + radiant * 0.28) * (count === 3 ? 1 : 0.88);

    this.light.core = omen * gradeScale;
    this.light.cafe = smoothstep(t, -0.45, 0.35) * (hold + 0.22 * release) * gradeScale;
    this.light.sorter = smoothstep(t, -0.25, 0.55) * (hold + 0.22 * release) * gradeScale;
    this.light.well = (smoothstep(t, 0.35, 2.35) * (1 - smoothstep(t, 2.95, 4.35)) + release * 0.65) * 0.72 * gradeScale;
    this.light.sides = (Math.max(this.light.cafe, this.light.sorter) * 0.45 + release * 0.48) * gradeScale;
    this.light.horizon = (omen * 0.65 + release * 0.52) * gradeScale;

    if (!this.group.visible) return;

    this.uniforms.uTime.value = t;
    this.uniforms.uCalm.value = calm ? 1 : 0;
    this.uniforms.uViewport.value = viewport;
    this.uniforms.uRadiance.value = radiant;
    this.uniforms.uNight.value = night;

    const activeStrands = Math.max(2, Math.round(CONDUIT_STRANDS * (0.45 + 0.55 * density)));
    this.conduits.geometry.setDrawRange(0, activeStrands * CONDUIT_LANES * 2 * CONDUIT_SAMPLES * 6);
    this.sparks.geometry.setDrawRange(0, Math.round(DREAM_SPARKS * (0.35 + 0.65 * Math.min(1, density))));

    this.seal.visible = t > 0.25 && t < 4.35;
    this.pillar.visible = t > 1.30 && t < 4.42;
    this.crown.visible = t > 2.25 && t < 4.45;
  }

  dispose(): void {
    for (const obj of [this.conduits, this.seal, this.pillar, this.crown, this.sparks]) {
      obj.geometry.dispose();
      obj.material.dispose();
    }
  }

  private buildConduits(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const aPath: number[] = [];
    const indices: number[] = [];
    for (let strand = 0; strand < CONDUIT_STRANDS; strand++) {
      for (let outgoing = 0; outgoing < 2; outgoing++) {
        for (let lane = 0; lane < CONDUIT_LANES; lane++) {
          for (let s = 0; s <= CONDUIT_SAMPLES; s++) {
            const u = s / CONDUIT_SAMPLES;
            for (const side of [-1, 1]) {
              aPath.push(u, lane, strand, outgoing * 2 + (side > 0 ? 1 : 0));
            }
            if (s < CONDUIT_SAMPLES) {
              const base = (aPath.length / 4) - 2;
              indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
            }
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('aPath', new THREE.Float32BufferAttribute(aPath, 4));
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((aPath.length / 4) * 3), 3));
    geo.setIndex(indices);

    const mat = this.shaderMat(
      /* glsl */ `
        attribute vec4 aPath;
        varying float vLane, vEdge, vAlpha, vU;
        ${CONDUIT_PATHS_GLSL}
        void main() {
          float u = aPath.x;
          float lane = aPath.y;
          float strand = aPath.z;
          float outgoing = step(1.5, aPath.w);
          float side = mod(aPath.w, 2.0) * 2.0 - 1.0;
          vec3 p = conduitPos(u, lane, strand, outgoing);
          vec3 nextP = conduitPos(min(1.0, u + 0.015), lane, strand, outgoing);
          vec3 dir = normalize(nextP - p + vec3(0.0, 1e-4, 0.0));
          vec3 viewDir = normalize(cameraPosition - (modelMatrix * vec4(p, 1.0)).xyz);
          vec3 perp = normalize(cross(dir, viewDir) + vec3(1e-4, 0.0, 0.0));
          float width = 0.015 + 0.0175 * sin(3.14159265 * u);
          p += perp * side * width;
          vLane = lane;
          vEdge = side;
          vU = u;
          vAlpha = conduitAlpha(u, lane, outgoing) * (1.0 - strand * 0.14);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      /* glsl */ `
        varying float vLane, vEdge, vAlpha, vU;
        ${CONDUIT_PATHS_GLSL}
        void main() {
          float core = 1.0 - smoothstep(0.15, 1.0, abs(vEdge));
          float glow = pow(max(core, 1e-4), 1.65);
          float pulse = fract(vU * 3.0 - uTime * 2.35 - vLane * 0.17);
          float pearl = smoothstep(0.16, 0.28, pulse) * (1.0 - smoothstep(0.28, 0.52, pulse));
          pearl *= (1.0 - uCalm) * glow;
          vec3 col = mix(dreamColor(vLane, uNight), vec3(1.0, 0.94, 0.72), pearl * 0.68);
          col *= 1.48 + glow * 0.55;
          float alpha = vAlpha * glow * (0.8 + pearl * 0.2) * (1.0 - uCalm * 0.42);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col * alpha, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      true
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 14;
    mesh.frustumCulled = false;
    return mesh;
  }

  private buildSeal(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
    const geo = new THREE.PlaneGeometry(2.6, 2.6);
    geo.rotateX(-Math.PI / 2);
    const mat = this.shaderMat(
      /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      /* glsl */ `
        uniform float uTime, uCalm, uRadiance, uNight;
        varying vec2 vUv;
        void main() {
          float r = length(vUv);
          if (r > 0.99) discard;
          float a = atan(vUv.y, vUv.x + 1e-5);
          float rot = uTime * (0.48 + uRadiance * 0.25) * (1.0 - uCalm * 0.6);
          float poly6 = cos(6.0 * (a + rot));
          float ring1 = 1.0 - smoothstep(0.010, 0.038, abs(r - (0.58 + 0.03 * poly6)));
          float ring2 = 1.0 - smoothstep(0.012, 0.044, abs(r - (0.82 - 0.025 * cos(8.0 * (a - rot * 0.8)))));
          float rays = exp(-14.0 * abs(sin(3.0 * (a + rot * 0.5)))) * (1.0 - smoothstep(0.18, 0.86, r));
          float aura = exp(-3.4 * r * r) * (1.0 - smoothstep(0.65, 0.99, r));

          float buildup = smoothstep(0.25, 1.85, uTime) * (1.0 - smoothstep(3.05, 4.30, uTime));
          float burst = smoothstep(2.45, 2.72, uTime) * (1.0 - smoothstep(3.15, 4.15, uTime));
          vec3 gold = mix(vec3(1.0, 0.80, 0.38), vec3(1.0, 0.90, 0.58), uNight);
          vec3 iris = mix(vec3(0.68, 0.56, 1.0), vec3(1.0, 0.45, 0.78), uRadiance);
          vec3 col = mix(gold, iris, 0.42 + 0.36 * sin(a * 3.0 + uTime * 1.4));
          float strength = (ring1 * 0.85 + ring2 * 0.72 + rays * 0.55 + aura * 0.42) * (buildup * 0.72 + burst * 0.65);
          float alpha = clamp(strength * (1.0 - uCalm * 0.48), 0.0, 1.0);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col * (1.3 + uRadiance * 0.3) * alpha, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      true
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 0.06, 0.28);
    mesh.renderOrder = 13;
    return mesh;
  }

  private buildPillar(): THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> {
    const geo = new THREE.CylinderGeometry(0.76, 0.36, 3.6, 20, 1, true);
    const mat = this.shaderMat(
      /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      /* glsl */ `
        uniform float uTime, uCalm, uRadiance, uNight;
        varying vec2 vUv;
        void main() {
          float phase = smoothstep(1.32, 2.52, uTime) * (1.0 - smoothstep(2.90, 4.35, uTime));
          float burst = smoothstep(2.48, 2.74, uTime) * (1.0 - smoothstep(3.05, 4.10, uTime));
          float vFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.38, 1.0, vUv.y));
          float ribbon = 0.55 + 0.45 * sin(vUv.x * 37.699 + uTime * 3.2 - vUv.y * 5.0);
          float shimmer = pow(max(ribbon, 1e-4), 2.2);
          vec3 gold = vec3(1.0, 0.84, 0.46);
          vec3 aurora = mix(vec3(0.45, 0.82, 1.0), vec3(1.0, 0.46, 0.78), 0.45 + 0.55 * sin(vUv.x * 12.566 + uTime));
          vec3 col = mix(gold, aurora, 0.38 + uRadiance * 0.32 + uNight * 0.18);
          float alpha = vFade * (0.28 + 0.52 * shimmer) * (phase * 0.48 + burst * 0.55) * (1.0 - uCalm * 0.55);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col * 1.25 * alpha, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      true
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 1.85, 0.28);
    mesh.renderOrder = 15;
    return mesh;
  }

  private buildCrown(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
    const geo = new THREE.PlaneGeometry(2.3, 2.3);
    const mat = this.shaderMat(
      /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv * 2.0 - 1.0;
          vec4 viewOrigin = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          gl_Position = projectionMatrix * (viewOrigin + vec4(position.xy, 0.0, 0.0));
        }
      `,
      /* glsl */ `
        uniform float uTime, uCalm, uRadiance, uNight;
        varying vec2 vUv;
        void main() {
          float r = length(vUv);
          if (r > 0.99) discard;
          float a = atan(vUv.y, vUv.x + 1e-5);
          float burst = smoothstep(2.38, 2.66, uTime) * (1.0 - smoothstep(2.95, 4.25, uTime));
          float rayMain = exp(-18.0 * min(abs(vUv.x), abs(vUv.y))) * (1.0 - smoothstep(0.06, 0.95, r));
          vec2 diag = mat2(0.7071, 0.7071, -0.7071, 0.7071) * vUv;
          float rayDiag = exp(-22.0 * min(abs(diag.x), abs(diag.y))) * (1.0 - smoothstep(0.05, 0.76, r));
          float ring = 1.0 - smoothstep(0.015, 0.055, abs(r - (0.34 + 0.06 * sin(uTime * 4.0))));
          float core = exp(-22.0 * r * r);
          float prism = 0.5 + 0.5 * cos(a * 4.0 - uTime * 2.6);
          vec3 col = mix(vec3(1.0, 0.85, 0.45), mix(vec3(0.66, 0.58, 1.0), vec3(1.0, 0.44, 0.76), uRadiance), prism * 0.65);
          float alpha = clamp((rayMain * 0.85 + rayDiag * 0.52 + ring * 0.48 + core * 0.78) * burst * (1.0 - uCalm * 0.58), 0.0, 1.0);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4((col * (1.35 + uRadiance * 0.35) + core * 0.45) * alpha, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      true
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 0.32, 0.42);
    mesh.renderOrder = 17;
    return mesh;
  }

  private buildSparks(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const seeds = new Float32Array(DREAM_SPARKS * 4);
    const positions = new Float32Array(DREAM_SPARKS * 3);
    for (let i = 0; i < DREAM_SPARKS; i++) {
      const i4 = i * 4;
      const frac = i / DREAM_SPARKS;
      seeds[i4] = frac * Math.PI * 2 * 5.0; // azimuth spiral
      seeds[i4 + 1] = 0.35 + ((i * 73) % 100) / 100 * 1.45; // radius
      seeds[i4 + 2] = ((i * 37) % 100) / 100; // phase offset
      seeds[i4 + 3] = 0.6 + ((i * 19) % 100) / 100 * 0.9; // size/speed scale
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = this.shaderMat(
      /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime, uCalm, uViewport, uRadiance;
        varying float vAlpha, vHue;
        void main() {
          float angle = aSeed.x + uTime * (1.25 - uCalm * 0.6) * aSeed.w;
          float life = fract(aSeed.z + uTime * 0.42);
          float burst = smoothstep(2.45, 2.78, uTime);
          float rad = aSeed.y * mix(0.95 - life * 0.55, 0.45 + life * 1.35, burst);
          float y = mix(0.15 + life * 2.25, 0.25 + life * 3.1, burst);
          vec3 pos = vec3(cos(angle) * rad, y, sin(angle) * rad + 0.28);
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          float show = smoothstep(-0.70, 0.15, uTime) * (1.0 - smoothstep(3.55, 4.45, uTime));
          vAlpha = sin(3.14159265 * life) * show * (1.0 - uCalm * 0.45);
          vHue = aSeed.z;
          gl_PointSize = clamp((10.0 + 10.0 * uRadiance) * aSeed.w * (uViewport / 800.0) / max(1.0, -mv.z), 2.0, 26.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      /* glsl */ `
        uniform float uRadiance, uNight;
        varying float vAlpha, vHue;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float star = exp(-6.0 * abs(p.x * p.y)) * (1.0 - r) + exp(-10.0 * r * r);
          vec3 gold = mix(vec3(1.0, 0.84, 0.46), vec3(1.0, 0.92, 0.64), uNight);
          vec3 gem = mix(vec3(0.68, 0.58, 1.0), vec3(1.0, 0.44, 0.78), clamp(uRadiance + vHue * 0.35, 0.0, 1.0));
          vec3 col = mix(gold, gem, vHue);
          float alpha = clamp(star * vAlpha, 0.0, 1.0);
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(col * 1.45 * alpha, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      true
    );
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = 16;
    pts.frustumCulled = false;
    return pts;
  }

  private shaderMat(vertexShader: string, fragmentShader: string, additive: boolean): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
  }
}
