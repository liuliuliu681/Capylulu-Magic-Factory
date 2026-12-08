import * as THREE from 'three';
import { createSnowCover } from './SnowCover';

export type WorkshopWeatherName = 'clear' | 'snow';

const FLAKE_COUNT = 480;

/** One draw for the distant, garden and near-lens layers. All motion stays on the GPU. */
function createFlakes() {
  const seeds = new Float32Array(FLAKE_COUNT * 3);
  const specs = new Float32Array(FLAKE_COUNT * 4);
  let seed = 1729;
  for (let i = 0; i < FLAKE_COUNT; i++) {
    for (let j = 0; j < 3; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      seeds[i * 3 + j] = seed / 2 ** 32;
    }
  }
  for (let i = 0; i < FLAKE_COUNT; i++) {
    const offset = i * 4;
    // Interleave the layers so reducing drawRange preserves their proportions.
    specs[offset] = i % 30 === 0 ? 2 : i % 3 === 0 ? 0 : 1;
    // Independent fall speed, size and silhouette.
    for (let j = 1; j < 4; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      specs[offset + j] = seed / 2 ** 32;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  geometry.setAttribute('aFlake', new THREE.BufferAttribute(specs, 4));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 }, uOpacity: { value: 0 }, uNight: { value: 0 },
      uActivity: { value: 0 }, uDpr: { value: 1 }, uHeight: { value: 1 },
      uLulu: { value: new THREE.Vector3() }
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uOpacity, uNight, uActivity, uDpr, uHeight;
      uniform vec3 uLulu;
      attribute vec4 aFlake;
      varying vec3 vTint;
      varying float vAlpha, vSoftness, vAngle, vShape;

      void main() {
        vec3 seed = position;
        float phase = seed.z * 6.28318;
        bool farLayer = aFlake.x < 0.5;
        bool nearLayer = aFlake.x > 1.5;
        float speed = mix(0.022, 0.056, aFlake.y) * (farLayer ? 0.64 : nearLayer ? 1.38 : 1.0);
        float wobble = uTime * mix(0.61, 1.19, aFlake.w) + phase;
        float flutter = sin(wobble);
        float fall = fract(seed.z - speed * uTime + flutter * 0.007);
        float loopFade = smoothstep(0.0, 0.10, fall) * (1.0 - smoothstep(0.88, 1.0, fall));
        float angle = seed.x * 6.28318;
        float radius = farLayer ? mix(7.9, 23.0, seed.y) : mix(3.3, 9.7, seed.y);
        vec3 p = vec3(cos(angle) * radius,
          mix(farLayer ? -1.8 : 0.13, farLayer ? 11.0 : 7.1, fall),
          sin(angle) * radius - 0.45);
        // Nearby flakes share the breeze, with a smaller flutter unique to each flake.
        float breeze = sin(uTime * 0.29 + p.z * 0.22 + p.y * 0.17);
        p.x += (0.47 - fall) * 0.52 + breeze * 0.38 + flutter * mix(0.08, 0.28, aFlake.w);
        p.z += sin(uTime * 0.37 + p.x * 0.19) * 0.24 + cos(wobble) * 0.15;
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        vec4 clip = projectionMatrix * view;
        float depth = max(0.1, -view.z);
        float scale = aFlake.z * mix(0.75, 1.0, aFlake.z);
        float diameter = farLayer ? mix(0.050, 0.129, scale) : mix(0.043, 0.133, scale);
        float size = diameter * uHeight * projectionMatrix[1][1] / (2.0 * depth);
        float alpha = (farLayer ? 0.39 : 0.73) * mix(0.58, 1.0, seed.y);
        alpha *= smoothstep(1.85, 4.0, depth);
        vSoftness = farLayer ? 0.74 : mix(0.30, 0.61, aFlake.w);

        if (nearLayer) {
          float side = seed.x < 0.5 ? -1.0 : 1.0;
          vec2 edge = vec2(side * (0.69 + fract(seed.x * 2.0) * 0.43) + breeze * 0.048 + flutter * 0.043,
            mix(-1.07, 1.04, fall));
          clip = projectionMatrix * vec4(0.0, 0.0, -2.35, 1.0);
          clip.xy = edge * clip.w;
          size = mix(10.0, 22.0, scale) * uDpr;
          alpha = (1.0 - uActivity) * 0.24;
          vSoftness = 0.92;
        } else {
          alpha *= mix(1.0, farLayer ? 0.78 : 0.39, uActivity);
        }

        vec4 luluClip = projectionMatrix * viewMatrix * vec4(uLulu, 1.0);
        if (clip.w > 0.1 && clip.w < luluClip.w) {
          vec2 offset = clip.xy / clip.w - luluClip.xy / luluClip.w;
          offset *= luluClip.w / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
          alpha *= smoothstep(0.57, 0.91, length(offset * vec2(1.0, 0.83)));
        }

        float warm = !nearLayer && !farLayer ? (1.0 - smoothstep(0.0, 4.8, abs(p.z + 1.1))) * 0.46 : 0.12;
        vec3 cool = mix(vec3(0.92, 0.96, 1.0), vec3(0.67, 0.76, 0.97), uNight);
        vTint = mix(cool, vec3(1.0, 0.91, 0.76), warm);
        vAlpha = alpha * loopFade * uOpacity * mix(0.91, 1.0, uNight);
        vAngle = phase + uTime * mix(-1.26, 1.26, aFlake.w) + flutter * 0.32;
        vShape = aFlake.w;
        gl_Position = clip;
        gl_PointSize = clamp(size, uDpr, 22.0 * uDpr);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vTint;
      varying float vAlpha, vSoftness, vAngle, vShape;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float s = sin(vAngle), c = cos(vAngle);
        p = mat2(c, -s, s, c) * p;
        p.x *= mix(1.0, 1.42, vShape);
        float unevenEdge = clamp(p.y * (p.y * p.y - 2.2 * p.x * p.x), -0.6, 0.6);
        float distanceToEdge = length(p) + mix(-0.15, 0.18, vShape) * unevenEdge + 0.085 * p.x * p.y;
        float feather = 1.0 - smoothstep(0.60 - 0.46 * vSoftness, 0.96, distanceToEdge);
        gl_FragColor = vec4(vTint, vAlpha * feather * mix(0.72, 1.0, feather));
      }
    `
  });
  const flakes = new THREE.Points(geometry, material);
  flakes.name = 'Workshop Snowfall';
  flakes.frustumCulled = false;
  flakes.visible = false;
  return flakes;
}

export class WorkshopWeather {
  private name: WorkshopWeatherName = 'clear';
  private blend = 0;
  private activity = 0;
  private time = 0;
  private flakes?: ReturnType<typeof createFlakes>;
  private cover?: ReturnType<typeof createSnowCover>;

  constructor(private readonly scene: THREE.Scene) {}

  select(name: WorkshopWeatherName, immediate: boolean): void {
    this.name = name;
    if (immediate) this.blend = name === 'snow' ? 1 : 0;
  }

  update(dt: number, night: number, activity: boolean, reduced: boolean, density: number,
    viewportHeight: number, pixelRatio: number, lulu: THREE.Object3D): number {
    this.blend = THREE.MathUtils.clamp(this.blend + dt * (this.name === 'snow' ? 1.12 : -1.65), 0, 1);
    const amount = this.blend * this.blend * (3 - 2 * this.blend);
    if (amount === 0) {
      this.hideFlakes();
      if (this.cover) this.cover.visible = false;
      return 0;
    }
    if (!this.flakes || !this.cover) {
      this.flakes = createFlakes();
      this.cover = createSnowCover();
      this.scene.add(this.flakes, this.cover);
    }
    this.activity = THREE.MathUtils.lerp(this.activity, activity ? 1 : 0, Math.min(1, dt * 4));
    if (!reduced) this.time += dt * (1 - 0.35 * this.activity);
    this.flakes.visible = !reduced;
    this.cover.visible = true;
    this.cover.material.opacity = amount;
    this.flakes.geometry.setDrawRange(0, Math.floor(FLAKE_COUNT * density));
    const u = this.flakes.material.uniforms;
    u.uTime.value = this.time;
    u.uOpacity.value = amount;
    u.uNight.value = night;
    u.uActivity.value = this.activity;
    u.uHeight.value = viewportHeight;
    u.uDpr.value = pixelRatio;
    if (!reduced) lulu.localToWorld((u.uLulu.value as THREE.Vector3).set(0, 0.54, 0));
    return amount;
  }

  hideFlakes(): boolean {
    if (!this.flakes?.visible) return false;
    this.flakes.visible = false;
    return true;
  }

  dispose(): void {
    for (const object of [this.flakes, this.cover]) {
      if (!object) continue;
      object.removeFromParent();
      object.geometry.dispose();
      object.material.dispose();
    }
  }
}
