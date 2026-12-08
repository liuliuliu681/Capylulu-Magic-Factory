import * as THREE from 'three';
import { BLOSSOM_BEATS, BLOSSOM_END } from './OrangeBlossom';

const palette = /* glsl */ `
  vec3 prism(float phase) {
    return 0.51 + 0.47 * cos(6.283185 * (phase + vec3(0.0, 0.72, 0.44)));
  }
`;

const output = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

/** Analytical paths are shared by the game and the seekable lab. */
export class StarlightSpell {
  readonly group = new THREE.Group();
  private readonly attributes = new THREE.BufferGeometry();
  private readonly curtainGeometry: THREE.BufferGeometry;
  private readonly sealGeometry = new THREE.PlaneGeometry(6.2, 6.2);
  private readonly uniforms = {
    clock: { value: 0 }, spread: { value: 0 }, legacy: { value: 0 },
    gentle: { value: 0 }, viewport: { value: 800 }
  };
  private readonly dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly curtain: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly seal: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    this.group.name = 'StarlightSpell';
    const slots = 600;
    const traces = new Float32Array(slots * 4);
    let seed = 511;
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < slots; i++) traces.set([random(), random(), random(), i % 12], i * 4);
    this.attributes.setAttribute('position', new THREE.BufferAttribute(new Float32Array(slots * 3), 3));
    this.attributes.setAttribute('aTrace', new THREE.BufferAttribute(traces, 4));
    const material = (vertexShader: string, fragmentShader: string) => new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: this.uniforms,
      depthWrite: false, transparent: true, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.AdditiveBlending
    });
    this.dust = new THREE.Points(this.attributes, material(/* glsl */ `
      uniform float clock, spread, legacy, gentle, viewport;
      attribute vec4 aTrace;
      varying float vAlpha, vForm, vAngle;
      varying vec3 vColor;
      ${palette}
      void main() {
        float seed = aTrace.x;
        float turn = aTrace.y;
        float drift = aTrace.z;
        float family = aTrace.w;
        float sector = mod(family, 3.0) - 1.0;
        float intro = smoothstep(0.04, 0.65, clock);
        float pull = smoothstep(.35 + seed * .25, 2.11, clock);
        float release = max(0.0, clock - ${BLOSSOM_BEATS.latch.toFixed(2)} - seed * .43);
        float angle = turn * 6.283185 + clock * (.6 + .45 * drift) + pull * 4.8;
        float radius = mix(1.35 + seed * 1.12, .11 + seed * .22, pull);
        vec3 source = vec3(sector * (1.4 + spread * 1.8), .55 + drift * 1.75, -spread * 1.95);
        vec3 orbit = vec3(cos(angle) * radius, mix(.24 + drift * .9, .17, pull), sin(angle) * radius * .54);
        orbit += source * spread * (1.0 - pull);
        float spray = 1.0 - exp(-release * (1.55 + seed));
        vec3 direction = vec3(cos(turn * 6.283185), .58 + 1.36 * drift, sin(turn * 6.283185) * .7);
        vec3 flight = vec3(.09 * sector, .06, .08) + direction * spray * (1.2 + seed * 1.55 + spread * .82);
        flight.y -= release * release * (.44 + .42 * seed);
        vec3 p = mix(orbit, flight, smoothstep(0.0, .23, release));
        bool rain = family >= 9.0 && legacy > 0.0;
        float fall = fract(drift + clock * (.36 + .22 * seed));
        if (rain) {
          float sweep = turn * 6.283185 + clock * .72;
          float extent = 1.25 + spread * 1.42;
          p = vec3(cos(sweep) * extent * (.25 + seed), .20 + 2.48 * (1.0 - fall), -.38 + sin(sweep) * extent * .62);
        }
        float twinkle = .68 + .32 * sin(seed * 143.0 + clock * (2.8 + drift * 4.6));
        float pulse = mix(twinkle, .76, gentle);
        float tail = 1.0 - smoothstep(3.15, ${BLOSSOM_END.toFixed(2)}, clock);
        vAlpha = intro * tail * pulse * (1.0 - gentle * .62);
        if (rain) vAlpha *= (.56 + legacy * .22) * smoothstep(0.0, .17, fall) * (1.0 - smoothstep(.81, 1.0, fall));
        vForm = mod(family, 8.0);
        vAngle = angle * .34;
        vec3 amber = mix(vec3(1.0,.50,.12), vec3(1.0,.95,.71), drift);
        vColor = mix(amber, prism(turn * .87 + clock * .12), smoothstep(.43,.86,seed) * (.58 + legacy * .26));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float diameter = 0.040 + drift * 0.072;
        if (vForm > 2.0) diameter += .040;
        gl_PointSize = clamp(diameter * viewport * projectionMatrix[1][1] * .5 / max(0.35, -mv.z), 1.0, 54.0);
      }
    `, /* glsl */ `
      varying float vAlpha, vForm, vAngle;
      varying vec3 vColor;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        p = mat2(cos(vAngle), -sin(vAngle), sin(vAngle), cos(vAngle)) * p;
        float r = length(p);
        vec2 a = abs(p);
        float core = exp(-14.0 * dot(p,p));
        float shape = core;
        if (vForm > 2.5 && vForm < 4.5) shape = exp(-20.0 * min(a.x, a.y)) * (1.0 - smoothstep(.1, .94, r));
        else if (vForm > 4.5 && vForm < 5.5) shape = (1.0 - smoothstep(.35, .57, a.x + a.y * .64)) * .85;
        else if (vForm > 5.5) {
          float theta = atan(p.y, abs(p.x) + .001);
          float rays = vForm < 6.5 ? 4.0 : 6.0;
          shape = 1.0 - smoothstep(.17, .22 + .49 * pow(max(0.0, cos(theta * rays)), 5.0), r);
        }
        float alpha = min(.92, vAlpha * (shape * .83 + .14 * exp(-4.4 * r * r)));
        if (alpha < .009) discard;
        gl_FragColor = vec4(mix(vColor, vec3(1.0,.95,.79), core * .48) * 1.18, alpha);
        ${output}
      }
    `));
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 17;

    // Three silk bands, generated as a single indexed mesh.
    const base = new THREE.PlaneGeometry(2, 1, 60, 6);
    const positions: number[] = [];
    const coords: number[] = [];
    const indices: number[] = [];
    const band = base.getAttribute('uv');
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < band.count; i++) {
        positions.push(0, 0, 0);
        coords.push(band.getX(i), band.getY(i), j);
      }
      for (const i of base.index!.array) indices.push(i + j * band.count);
    }
    base.dispose();
    this.curtainGeometry = new THREE.BufferGeometry();
    this.curtainGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.curtainGeometry.setAttribute('aBand', new THREE.Float32BufferAttribute(coords, 3));
    this.curtainGeometry.setIndex(indices);
    this.curtain = new THREE.Mesh(this.curtainGeometry, material(/* glsl */ `
      attribute vec3 aBand;
      uniform float clock, spread;
      varying vec3 vBand;
      void main() {
        vBand = aBand;
        float x = (aBand.x * 2.0 - 1.0) * (1.82 + spread * 1.57);
        float t = clock * 1.65 + aBand.z * 1.61;
        float ridge = sin(aBand.x * 8.2 + t) * .25 + sin(aBand.x * 13.2 - t * .8) * .10;
        float y = .74 + .27 * aBand.z + ridge + (1.0 - abs(aBand.x * 2.0 - 1.0)) * .58;
        y += aBand.y * (.49 + .23 * sin(t + aBand.x * 7.0));
        float z = -.73 - .26 * aBand.z + sin(aBand.x * 7.0 - t) * .38 + aBand.y * .17;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(x, y, z, 1.0);
      }
    `, /* glsl */ `
      uniform float clock, legacy, gentle;
      varying vec3 vBand;
      ${palette}
      void main() {
        float envelope = smoothstep(.34, 1.12, clock) * (1.0 - smoothstep(2.7, 3.92, clock));
        float edge = sin(3.141593 * vBand.x);
        float spine = .29 + sin(vBand.x * 12.0 + clock * 2.2 + vBand.z) * .10;
        float gap = abs(vBand.y - spine);
        float wisp = exp(-gap * 8.0) * smoothstep(0.0, .15, vBand.y) * (1.0 - smoothstep(.64, 1.0, vBand.y));
        float pleats = .73 + .27 * sin(vBand.x * 116.0 + 2.6 * sin(vBand.x * 16.0 + clock * 2.5) + vBand.z);
        vec3 tint = mix(prism(vBand.x * .71 + clock * .09 + vBand.z * .16), vec3(1.0,.80,.46), .18);
        gl_FragColor = vec4(tint * 1.36, edge * wisp * pleats * envelope * (.60 + legacy * .26) * (1.0 - gentle * .65));
        ${output}
      }
    `));
    this.curtain.frustumCulled = false;
    this.curtain.renderOrder = 15;
    this.seal = new THREE.Mesh(this.sealGeometry, material(/* glsl */ `
      varying vec2 vSeal;
      void main() { vSeal = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `, /* glsl */ `
      varying vec2 vSeal;
      uniform float clock, legacy, gentle, spread;
      ${palette}
      void main() {
        float r = length(vSeal);
        float a = atan(vSeal.y, vSeal.x + .00001);
        float unfolding = smoothstep(.38, 1.6, clock) * (1.0 - smoothstep(2.27, 2.92, clock));
        float petal = .32 + .081 * cos(5.0 * (a - clock * .16));
        float star = 1.0 - smoothstep(.004, .022, abs(r - petal));
        float rungs = (1.0 - smoothstep(.004,.014,abs(r-.445))) * smoothstep(.18,.8,cos(a * 28.0 - clock * .6));
        float time = max(0.0, clock - 2.23);
        float wave = (1.0 - smoothstep(.014,.067,abs(r - (.16 + time * (.65 + spread * .25))))) *
          smoothstep(0.0,.13,time) * (1.0 - smoothstep(.24, .86,time));
        vec3 tint = mix(vec3(1.0,.72,.32), prism(a * .55 + clock * .19), .5 + wave * .27);
        gl_FragColor = vec4(tint * 1.35, (unfolding * (.45 * star + .37 * rungs) + .78 * wave) * legacy * (1.0 - gentle * .65));
        ${output}
      }
    `));
    this.seal.rotation.x = -Math.PI / 2;
    this.seal.position.y = -.43;
    this.seal.renderOrder = 14;
    this.group.add(this.dust, this.curtain, this.seal);
  }

  evaluate(time: number, density: number, count: 1 | 3, collectors: number, gentle: boolean, viewport = 800): void {
    this.group.visible = time > 0.008 && time < BLOSSOM_END;
    this.curtain.visible = this.seal.visible = collectors > 0;
    this.uniforms.clock.value = time;
    this.uniforms.spread.value = count === 3 ? 1 : 0;
    this.uniforms.legacy.value = collectors ? Math.min(1, .61 + collectors * .13) : 0;
    this.uniforms.gentle.value = gentle ? 1 : 0;
    this.uniforms.viewport.value = viewport;
    this.attributes.setDrawRange(0, Math.round(density * (collectors ? count === 3 ? 574 : 436 : count === 3 ? 392 : 262)));
  }

  dispose(): void {
    this.attributes.dispose();
    this.curtainGeometry.dispose();
    this.sealGeometry.dispose();
    this.dust.material.dispose();
    this.curtain.material.dispose();
    this.seal.material.dispose();
  }
}
