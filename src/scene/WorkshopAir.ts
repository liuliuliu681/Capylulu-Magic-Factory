import * as THREE from 'three';

/** Three depths of soft lantern haze, drifting dust and occasional sharp glints in one draw. */
export class WorkshopAir extends THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  constructor(pixelRatio: number) {
    const positions: number[] = [];
    const specs: number[] = [];
    const hash = (i: number) => THREE.MathUtils.euclideanModulo(Math.sin(i * 91.73 + 4.12) * 15401.3, 1);
    for (let i = 0; i < 93; i++) {
      const far = i < 26;
      const glint = i >= 73;
      const bubble = i >= 65 && i < 73;
      const right = i % 2 === 0 ? 1 : -1;
      const x = right * (far ? 2.8 + hash(i) * 6.9 : 2.25 + hash(i) * 3.0);
      const y = far ? 1 + hash(i + 113) * 4.7 : 0.34 + hash(i + 113) * 3.35;
      const z = far ? -4.2 - hash(i + 57) * 5.7 : -2.8 + hash(i + 57) * 5.45;
      positions.push(x, y, z);
      specs.push(hash(i + 9) * 12, far ? 0 : glint ? 2 : bubble ? 4 : 1, hash(i + 29));
    }
    const highlights = [
      [-4.6, 4.02, 0.5], [-3.20, 4.25, -1.25], [-2.37, 4.67, -0.65],
      [-1.30, 5.04, -0.70], [1.59, 4.42, -0.64], [2.55, 4.03, -0.64],
      [3.78, 4.35, -1.15], [4.74, 3.59, 0.15], [-3.62, 0.53, 3.72],
      [2.10, 0.48, 3.43], [4.05, 0.62, 2.51], [-4.85, 1.24, 2.29],
      [-2.27, 4.88, -1.22], [2.24, 4.82, -.75], [4.74, 4.55, .28],
      [-3.46, .29, 3.52], [4.91, .43, 2.04]
    ];
    highlights.forEach(([x, y, z], i) => {
      positions.push(x, y, z);
      specs.push(i * 1.72 + 0.22, i < 12 ? 3 : 2, 0.3 + hash(i + 191) * 0.55);
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aMote', new THREE.Float32BufferAttribute(specs, 3));
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMagic: { value: 0 }, uDpr: { value: pixelRatio }, uNight: { value: 0 } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uMagic;
        uniform float uDpr;
        uniform float uNight;
        attribute vec3 aMote;
        varying vec3 vMote;
        varying float vOpacity;
        void main() {
          float phase = aMote.x;
          vec3 p = position;
          p.x += sin(uTime * 0.34 + phase) * (0.14 + uMagic * 0.09);
          p.y += sin(uTime * (0.27 + aMote.z * 0.23) + phase * 2.0) * 0.21;
          p.z += cos(uTime * 0.23 + phase) * 0.19;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float depth = max(1.0, -mv.z);
          float shimmer = 0.5 + 0.5 * sin(uTime * (0.6 + aMote.z * 1.3) + phase * 5.0);
          float flicker = smoothstep(0.56, 0.99, shimmer);
          float diameter = aMote.y < 0.5 ? 34.0 + aMote.z * 23.0 :
                           aMote.y < 1.5 ? 2.4 + aMote.z * 2.7 :
                           aMote.y < 2.5 ? 8.0 + aMote.z * 6.5 : 16.0 + aMote.z * 13.0;
          gl_PointSize = uDpr * clamp(diameter * 11.0 / depth, 1.0, 46.0);
          gl_Position = projectionMatrix * mv;
          vMote = aMote;
          vOpacity = aMote.y > 1.5 ? (0.06 + 0.55 * flicker) : (0.14 + 0.18 * shimmer);
          if (aMote.y > 2.5) vOpacity = 0.34 + 0.60 * flicker;
          vOpacity *= (0.76 + uMagic * 0.43 + uNight * .16) * smoothstep(2.0, 4.0, depth);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uMagic;
        uniform float uNight;
        varying vec3 vMote;
        varying float vOpacity;
        void main() {
          vec2 p = abs(gl_PointCoord * 2.0 - 1.0);
          float r = length(p);
          vec3 warm = vec3(1.0, 0.66, 0.35);
          vec3 cool = vec3(0.59, 0.78, 1.0);
          vec3 rose = mix(vec3(.92, .48, .68), vec3(.65, .52, 1.0), vMote.z);
          vec3 hue = mix(warm, mix(rose, cool, step(.72, vMote.z)), smoothstep(0.42, 0.75, vMote.z) * (0.58 + 0.32 * uMagic));
          float shape;
          if (vMote.y < 0.5) {
            shape = (1.0 - smoothstep(0.1, 1.0, r)) * 0.74;
          } else if (vMote.y < 1.5) {
            shape = 1.0 - smoothstep(0.1, 0.92, r);
            hue = mix(hue, vec3(.93, 1.0, .66), uNight * .63);
          } else if (vMote.y > 3.5) {
            shape = exp(-abs(r - .61) * 17.0) * .30 + exp(-dot(p - vec2(.36,.31), p - vec2(.36,.31)) * 34.0) * .37;
            hue = mix(hue, vec3(.66, .94, 1.0), smoothstep(.0, .8, p.y));
          } else {
            float tips = pow(max(p.x, 0.0), 0.42) + pow(max(p.y, 0.0), 0.42);
            shape = max(1.0 - smoothstep(0.67, 1.05, tips), (1.0 - smoothstep(0.0, 0.84, r)) * 0.21);
            hue = mix(hue, vec3(1.0, 0.95, 0.78), 0.55);
            if (vMote.y > 2.5) hue *= 1.22;
          }
          gl_FragColor = vec4(hue, shape * vOpacity);
        }
      `
    });
    super(geometry, material);
    this.name = 'WorkshopAir';
    this.frustumCulled = false;
  }

  update(elapsed: number, magic: number, night: number): void {
    this.material.uniforms.uTime.value = elapsed;
    this.material.uniforms.uMagic.value = magic;
    this.material.uniforms.uNight.value = night;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
