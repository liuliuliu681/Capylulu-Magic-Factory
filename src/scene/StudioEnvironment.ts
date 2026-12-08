import { releaseAsset } from '../config/releaseAssets';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { StartupProgress } from '../core/StartupProgress';
import { loadStartupModel } from '../core/WorkshopModels';
import { REWARD_POD_Z } from '../config/defaultConfig';
import { PALETTE } from '../config/palette';
import { createRoundedLathe } from '../machine/GeometryUtils';
import { batchStaticOrchard } from './BatchStaticOrchard';
import { CitrusPackingStation } from './CitrusPackingStation';
import { FairytaleWorld } from './FairytaleWorld';
import { StarlightMoon } from './StarlightMoon';
import { WorkshopAir } from './WorkshopAir';

/** Studio reflections, a painted sky sweep and the orchard surrounding the live packing line. */
export class StudioEnvironment {
  readonly group = new THREE.Group();
  private envRenderTarget: THREE.WebGLRenderTarget;
  private readonly lightboxScene = new THREE.Scene();

  private backdropMat: THREE.ShaderMaterial;
  private aoDisc: THREE.Mesh;
  private tableDisc: THREE.Mesh;
  private readonly fairytale: FairytaleWorld;
  readonly ready: Promise<void>;
  readonly moon = new StarlightMoon();
  private dummy = new THREE.Object3D();
  private pmremGenerator: THREE.PMREMGenerator;
  private fog: THREE.Fog;
  private readonly dayHorizon = new THREE.Color(PALETTE.skyHorizon);
  private readonly nightHorizon = new THREE.Color(PALETTE.twilightHorizon);
  private readonly starHorizon = new THREE.Color('#7471a7');
  private readonly snowDayHorizon = new THREE.Color('#cfccdc');
  private readonly snowNightHorizon = new THREE.Color('#8997c5');
  private readonly studioScene: THREE.Scene;
  private targetTwilight = 0;
  private currentTwilight = 0;
  private targetDreamOmen = 0;
  private currentDreamOmen = 0;
  private dreamRadiance = 0;
  private readonly packingStation = new CitrusPackingStation();
  private readonly air: WorkshopAir;
  private readonly orchard = new THREE.Group();
  private readonly pendants: THREE.Object3D[] = [];
  private readonly lanterns: THREE.MeshStandardMaterial[] = [];
  private readonly orchardGlowSpecs: Array<{ name: string; diameter: number }> = [
    ...['L', 'R'].flatMap((side) => [
      ...Array.from({ length: 9 }, (_, i) => ({ name: `Glow_Bulb_${side}_${i}`, diameter: 0.28 })),
      { name: `Glow_Star_${side}_0`, diameter: 0.52 },
      { name: `Glow_Star_${side}_1`, diameter: 0.43 },
      { name: `Glow_Lantern_${side}`, diameter: 0.67 },
      ...Array.from({ length: 3 }, (_, i) => ({ name: `Glow_Rim_${side}_${i}`, diameter: 0.25 - 0.024 * i }))
    ]),
    { name: 'Glow_Lantern_CafeLeft', diameter: 0.86 },
    { name: 'Glow_Lantern_CafeRight', diameter: 0.86 },
    { name: 'Glow_Lantern_Packing', diameter: 0.79 }
  ];
  private readonly orchardGlow = this.createOrchardGlow();
  private readonly glowAnchors: THREE.Object3D[] = [];
  private readonly glowPosition = new THREE.Vector3();
  private readonly cafeLamp = new THREE.MeshStandardMaterial({
    color: '#ffd293', emissive: '#ffb254', emissiveIntensity: 0.35, roughness: 0.3
  });
  private disposed = false;
  private readonly surpriseTimes = { sorter: 0, fruit: 0, shop: 0, garland: 0, moon: 0 };
  readonly garlandSurpriseAnchor = new THREE.Object3D();
  get packingAnchor(): THREE.Group { return this.packingStation.group; }

  playSurprise(kind: keyof typeof this.surpriseTimes): void { this.surpriseTimes[kind] = 1; }
  clearSurprises(): void {
    for (const key of Object.keys(this.surpriseTimes) as Array<keyof typeof this.surpriseTimes>) this.surpriseTimes[key] = 0;
  }

  get cafeSurpriseLight(): number { return this.surpriseTimes.shop; }

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, startup: StartupProgress) {
    this.fairytale = new FairytaleWorld(startup);
    this.studioScene = scene;
    this.group.name = 'StudioEnvironment';
    this.air = new WorkshopAir(renderer.getPixelRatio());
    this.fog = new THREE.Fog(this.dayHorizon, 14, 32);
    scene.fog = this.fog;

    // 1. Studio Softbox Lightbox -> PMREM Environment Map
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();

    const lightboxScene = this.lightboxScene;
    lightboxScene.background = new THREE.Color('#E8DCF2');

    lightboxScene.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(28, 24, 16),
        new THREE.MeshBasicMaterial({ color: '#ECD6DE', side: THREE.BackSide })
      )
    );

    const addBox = (w: number, h: number, color: string, mult: number, pos: [number, number, number], look?: [number, number, number]) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(mult), side: THREE.DoubleSide })
      );
      m.position.set(...pos);
      if (look) m.lookAt(...look);
      else m.rotation.x = Math.PI / 2;
      lightboxScene.add(m);
    };

    // Crisp upper-left key highlight for glass bell-jar glossy reflection
    addBox(6.5, 13, '#FFF8EE', 1.55, [-7.5, 8.5, 8.2], [0, 2.2, 0]);
    // Overhead sky-blue softbox
    addBox(16, 16, '#CBE8FF', 1.15, [0, 11.5, 1.0]);
    // Right sunny mango softbox
    addBox(10, 12, '#FFE0A6', 1.25, [9.5, 5.2, 6.5], [0, 2.2, 0]);
    // Warm peach back rim
    addBox(8, 12, '#FFC2D6', 1.1, [-8.5, 5.5, -7.5], [0, 2.2, 0]);

    const bounceFloor = new THREE.Mesh(
      new THREE.CircleGeometry(18, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#EDD1B4').multiplyScalar(0.95), side: THREE.DoubleSide })
    );
    bounceFloor.position.set(0, -6, 0);
    bounceFloor.rotation.x = -Math.PI / 2;
    lightboxScene.add(bounceFloor);

    this.envRenderTarget = this.pmremGenerator.fromScene(lightboxScene, 0.03);
    scene.environment = this.envRenderTarget.texture;

    // 2. Pastel Paradise Sky Dome
    this.backdropMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uTwilightMix: { value: 0 },
        uDayTop: { value: new THREE.Color('#909ace') },
        uDayMid: { value: new THREE.Color('#c7a8d5') },
        uDayHorizon: { value: new THREE.Color('#f6bdab') },
        uDaySea: { value: new THREE.Color('#b8a3c4') },
        uNightTop: { value: new THREE.Color(PALETTE.twilightTop) },
        uNightMid: { value: new THREE.Color(PALETTE.twilightMid) },
        uNightHorizon: { value: new THREE.Color(PALETTE.twilightHorizon) },
        uNight: { value: 0 },
        uSnow: { value: 0 },
        uReduced: { value: 0 },
        uMoon: { value: this.moon.center },
        uMoonCue: { value: 0 },
        uDreamOmen: { value: 0 },
        uDreamRadiance: { value: 0 }
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uTwilightMix;
        uniform float uNight;
        uniform float uSnow;
        uniform float uReduced;
        uniform vec3 uMoon;
        uniform float uMoonCue;
        uniform float uDreamOmen;
        uniform float uDreamRadiance;
        uniform vec3 uDayTop;
        uniform vec3 uDayMid;
        uniform vec3 uDayHorizon;
        uniform vec3 uNightTop;
        uniform vec3 uNightMid;
        uniform vec3 uNightHorizon;
        uniform vec3 uDaySea;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        void main() {
          vec3 dir = normalize(vWorldPos - cameraPosition);
          float h = dir.y;

          vec3 topCol = mix(uDayTop, uNightTop, uTwilightMix);
          vec3 midCol = mix(uDayMid, uNightMid, uTwilightMix);
          vec3 horCol = mix(uDayHorizon, uNightHorizon, uTwilightMix);

          vec3 col = mix(horCol, midCol, smoothstep(-0.03, 0.19, h));
          col = mix(col, topCol, smoothstep(0.07, 0.36, h));
          vec3 sunset = normalize(vec3(-0.45, 0.09, -1.0));
          float warmBank = smoothstep(0.49, 0.98, dot(dir, sunset)) * (1.0 - smoothstep(0.02, 0.41, abs(h)));
          col = mix(col, mix(vec3(0.98, 0.67, 0.51), vec3(0.42, 0.23, 0.35), uTwilightMix), warmBank * 0.29);

          float heading = atan(dir.x, -dir.z);
          float wave = sin(heading * 6.0 + 0.71) * .028 + cos(heading * 11.0 - .83) * .014;
          float cloudBank = 1.0 - smoothstep(-0.142 + wave, -.071 + wave, h);
          vec3 seaCol = mix(uDaySea, vec3(.16, .104, .24), uTwilightMix);
          col = mix(col, seaCol, cloudBank * .88);
          float lowerAir = smoothstep(.13, .64, -h);
          col = mix(col, mix(vec3(.70,.49,.58), vec3(.18,.107,.235), uTwilightMix), lowerAir * .63);
          float stripedMist = sin(56.0 * h + 1.29 * sin(heading * 3.0));
          col += stripedMist * smoothstep(.10, .4, -h) * (1.0 - smoothstep(.4,.72,-h)) * .015;

          float starElevation = smoothstep(-.08, .37, h);
          if (uNight > 0.001) {
            vec3 indigo = mix(vec3(.105,.069,.206), vec3(.012,.020,.079), smoothstep(-.15,.24,h));
            vec3 lilac = vec3(.145,.102,.245) * exp(-9.3 * abs(h + .12));
            col = mix(col, indigo + lilac + vec3(.095,.082,.13) * warmBank, uNight);
            vec3 moonDirection = normalize(uMoon - cameraPosition);
            float moonDistance = distance(moonDirection, dir);
            col += vec3(.27,.18,.124) * exp(-moonDistance * 20.0) * uNight;
            float arc = h - .19 - .11 * sin(1.7 * heading + .8);
            float milkyBand = exp(-23. * abs(arc)) * (0.55 + .45 * sin(2.7 * heading + 1.2));
            col += vec3(.084,.094,.177) * milkyBand * uNight * (.72 + .20 * uTwilightMix);
            vec2 tinyUv = vec2(heading * 116.0, h * 143.0);
            vec2 tinyCell = floor(tinyUv);
            float tinyRnd = hash21(tinyCell);
            vec2 jitter = vec2(hash21(tinyCell + 8.3), hash21(tinyCell - 9.2)) * .55 + .22;
            float tinyStar = (1.0 - smoothstep(.014, .144, length(fract(tinyUv) - jitter))) *
              step(.895, tinyRnd) * smoothstep(-.08, .06, h);
            col += mix(vec3(.68,.77,1.0), vec3(1.0,.84,.63), tinyRnd) * tinyStar * (.20 + .25 * milkyBand) * uNight;
            if (uReduced < .5) {
              float cycle = mod(uTime + 12.0, 34.0);
              float flight = min(cycle / 1.45, 1.0);
              float manual = uMoonCue > 0.0 ? 1.0 : 0.0;
              flight = mix(flight, 1.0 - uMoonCue, manual);
              vec2 delta = vec2(heading - .34 + flight * .32, h - .29 + flight * .12);
              float across = abs(dot(delta, vec2(-.351,.936)));
              float along = dot(delta, vec2(.936,.351));
              float ray = exp(-460.0 * across - 38.0 * abs(along)) * smoothstep(-.013,.009, along);
              col += vec3(.75,.84,1.) * ray * sin(flight * 3.14159) * uNight * .68;
            }
          }

          if (dir.y > 0.08) {
            vec2 skyUv = vec2(atan(dir.z, dir.x) * 3.8, dir.y * 8.0) * 6.0;
            vec2 cell = floor(skyUv);
            vec2 gv = fract(skyUv) - 0.5;
            float rnd = hash21(cell);
            if (rnd > 0.91) {
              vec2 offset = vec2(rnd - 0.95, fract(rnd * 37.0) - 0.5) * 0.5;
              float d = length(gv - offset);
              float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + rnd * 3.0) + rnd * 40.0);
              float star = (1.0 - smoothstep(0.02, 0.16, d)) * twinkle * smoothstep(0.08, 0.35, dir.y);
              col += vec3(1.0, 0.96, 0.85) * star * (0.26 + uTwilightMix * 0.65 + uNight * (.53 + starElevation * .13));
            }
          }

          if (uDreamOmen > 0.001) {
            float arcH = smoothstep(-0.02, 0.14, h) * (1.0 - smoothstep(0.24, 0.56, h));
            float phase = heading * 2.2 - uTime * (0.28 + uDreamRadiance * 0.14);
            // Day rainbow prism band
            float band = exp(-36.0 * pow(max(abs(h - 0.16 - 0.045 * sin(phase)), 1e-4), 1.5));
            vec3 rainbow = 0.52 + 0.44 * cos(vec3(0.0, 2.094, 4.188) + (h - 0.12) * 28.0 + sin(phase) * 0.8);
            vec3 dayGlow = rainbow * band * (0.34 + 0.14 * uDreamRadiance);
            // Night celestial aurora curtain
            float curtain = 0.5 + 0.5 * sin(heading * 4.5 + uTime * 0.45 + 1.4 * sin(heading * 2.0 - uTime * 0.22));
            float auroraH = smoothstep(0.02, 0.18, h) * (1.0 - smoothstep(0.26, 0.58, h));
            vec3 auroraCol = mix(vec3(0.28, 0.92, 0.78), mix(vec3(0.66, 0.48, 1.0), vec3(1.0, 0.48, 0.78), uDreamRadiance), curtain);
            vec3 nightGlow = auroraCol * auroraH * (0.24 + 0.28 * curtain) * (0.85 + uDreamRadiance * 0.35);
            vec3 omenAdd = mix(dayGlow, nightGlow, smoothstep(0.15, 0.75, uNight + uTwilightMix * 0.5));
            col += omenAdd * uDreamOmen * (1.0 - uReduced * 0.35);
            // Zenith dream halo above workshop
            col += mix(vec3(1.0, 0.88, 0.58), vec3(0.78, 0.64, 1.0), uNight) * arcH * uDreamOmen * (0.06 + uDreamRadiance * 0.05);
          }

          float snowHaze = 1.0 - smoothstep(0.02, 0.36, abs(h + 0.10));
          vec3 snowSky = mix(vec3(.63,.67,.80), vec3(.22,.25,.43), uNight);
          col = mix(col, snowSky, uSnow * (.045 + snowHaze * .13));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const backdropDome = new THREE.Mesh(new THREE.SphereGeometry(42, 36, 24), this.backdropMat);
    backdropDome.name = 'ParadiseSkyDome';
    this.group.add(backdropDome, this.moon.root);

    this.group.add(this.fairytale.group);

    // A single enamel-edged display plinth under the whole workshop.
    const plinth = new THREE.Mesh(
      createRoundedLathe([[0,-0.38],[6.05,-0.38],[6.22,-0.32],[6.28,-0.18],[6.24,-0.08],[6.08,-0.009]], 112),
      new THREE.MeshPhysicalMaterial({ color: '#638f6c', roughness: 0.55, clearcoat: 0.20 })
    );
    plinth.scale.z = 0.79;
    plinth.position.z = -0.55;
    plinth.castShadow = true;
    this.group.add(plinth);
    const plantedLip = new THREE.Mesh(
      createRoundedLathe([[6.19, -0.063], [6.10, -0.004], [6.0, 0.015], [5.85, 0.015], [5.70, -0.004]], 112),
      new THREE.MeshStandardMaterial({ color: '#8d9c55', roughness: 0.84, envMapIntensity: 0.37 })
    );
    plantedLip.scale.z = 0.79;
    plantedLip.position.z = -0.55;
    plantedLip.receiveShadow = true;
    this.group.add(plantedLip);
    const rewardLanding = new THREE.Mesh(
      createRoundedLathe([[0, -0.17], [0.95, -0.17], [1.09, -0.13], [1.15, -0.05], [1.14, -0.004],
        [1.065, 0.016], [0, 0.016]], 64),
      new THREE.MeshPhysicalMaterial({ color: '#f0b89b', roughness: 0.53, clearcoat: 0.17 })
    );
    rewardLanding.scale.z = 0.84;
    rewardLanding.position.z = REWARD_POD_Z + 0.13;
    rewardLanding.receiveShadow = true;
    this.group.add(rewardLanding);
    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(6.265, 0.018, 8, 112),
      new THREE.MeshStandardMaterial({ color: '#c8a66f', metalness: 0.47, roughness: 0.4 })
    );
    trim.rotation.x = -Math.PI / 2;
    trim.scale.y = 0.79;
    trim.position.set(0, -0.22, -0.55);
    this.group.add(trim);

    const tableTex = this.createCobblestoneTexture();
    const heightTex = this.createCobblestoneTexture(true);
    const tableMat = new THREE.MeshStandardMaterial({
      map: tableTex,
      bumpMap: heightTex,
      bumpScale: 0.028,
      roughness: 0.79,
      metalness: 0.0,
      envMapIntensity: 0.34
    });
    this.tableDisc = new THREE.Mesh(new THREE.CircleGeometry(6.09, 112), tableMat);
    this.tableDisc.rotation.x = -Math.PI / 2;
    this.tableDisc.scale.y = 0.79;
    this.tableDisc.position.set(0, -0.008, -0.55);
    this.tableDisc.receiveShadow = true;
    this.tableDisc.name = 'ParadiseTabletop';
    this.group.add(this.tableDisc);

    // 6. Baked contact shadows for the base, reward pod and Lulu terrace.
    const aoTex = this.createContactAOTexture();
    const aoMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.77,
      depthWrite: false
    });
    this.aoDisc = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 9.0), aoMat);
    this.aoDisc.rotation.x = -Math.PI / 2;
    this.aoDisc.position.set(-0.32, 0.003, 0.78);
    this.aoDisc.name = 'ContactAODecal';
    this.group.add(this.aoDisc);

    // 7. Miniature Dreamy Tangerine Paradise Background Scenery!
    const firstFallback = this.group.children.length;
    this.buildTangerineShopAndSign();
    this.buildTreesAndFence();
    const fallback = this.group.children.slice(firstFallback).filter((item) => item.name !== 'WoodenCardEasel');
    this.ready = this.loadOrchard(fallback, startup);
    this.group.add(this.packingStation.group, this.air);
  }

  private loadOrchard(fallback: THREE.Object3D[], startup: StartupProgress): Promise<void> {
    this.orchard.name = 'Starlight orchard';
    this.group.add(this.orchard, this.orchardGlow);
    this.group.add(this.garlandSurpriseAnchor);
    this.garlandSurpriseAnchor.visible = false;
    return loadStartupModel(startup, 'orchard', releaseAsset('./assets/workshop/v5.1-garland-orchard.glb'), async ({scene}) => {
      if (this.disposed) {
        this.disposeMeshes(scene);
        return;
      }
      if (!scene.getObjectByName('CitrusCafe') || !scene.getObjectByName('DistantOrchard')) {
        this.disposeMeshes(scene);
        throw new Error('Missing orchard and cafe scene nodes');
      }
      scene.traverse((item) => {
        if (item.name.startsWith('Pendant_') && !(item instanceof THREE.Mesh)) this.pendants.push(item);
        if (!(item instanceof THREE.Mesh)) return;
        item.receiveShadow = true;
        item.castShadow = /^(Orchard|CitrusCafe|GardenGarland)/.test(item.name);
        if (item.material instanceof THREE.MeshStandardMaterial &&
            item.material.name === 'Lantern honey glass' && !this.lanterns.includes(item.material)) this.lanterns.push(item.material);
      });
      batchStaticOrchard(scene);
      fallback.forEach((object) => { object.visible = false; });
      this.orchard.add(scene);
      const distant = scene.getObjectByName('DistantOrchard');
      const anchors = this.orchardGlowSpecs.map(({name}) => scene.getObjectByName(name));
      if (anchors.every((anchor): anchor is THREE.Object3D => Boolean(anchor))) {
        this.glowAnchors.push(...anchors);
        this.orchardGlow.visible = true;
        const star = scene.getObjectByName('Glow_Star_R_0')!;
        this.garlandSurpriseAnchor.position.copy(this.group.worldToLocal(star.getWorldPosition(new THREE.Vector3())));
        this.garlandSurpriseAnchor.visible = true;
      }
      await this.fairytale.ready;
      if (distant) distant.visible = false;
    });
  }

  private createOrchardGlow(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const sizes = this.orchardGlowSpecs.map(({diameter}) => diameter);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sizes.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('haloSize', new THREE.Float32BufferAttribute(sizes, 1));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uViewport: { value: 700 }, uTime: { value: 0 }, uMagic: { value: 0 }, uNight: { value: 0 } },
      vertexShader: /* glsl */`
        attribute float haloSize;
        uniform float uViewport;
        uniform float uTime;
        uniform float uMagic;
        uniform float uNight;
        varying float vGlow;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
          gl_PointSize = clamp(haloSize * projectionMatrix[1][1] * uViewport * 0.5 / max(0.1, -p.z), 1.0, 148.0);
          float ignition = smoothstep(abs(position.x) * .035, .78 + abs(position.x) * .035, uNight);
          vGlow = (0.36 + uMagic * 0.19 + ignition * .42) * (0.87 + 0.13 * sin(uTime * 0.91 + position.x * 1.67));
        }
      `,
      fragmentShader: /* glsl */`
        varying float vGlow;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float dist = dot(p, p);
          float falloff = exp(-8.0 * dist) * (1.0 - smoothstep(0.41, 1.0, dist));
          float wick = exp(-45.0 * dist);
          gl_FragColor = vec4(mix(vec3(1.0, 0.57, 0.21), vec3(1.0, 0.91, 0.59), wick), falloff * vGlow);
        }
      `
    });
    const glow = new THREE.Points(geometry, material);
    glow.frustumCulled = false;
    glow.visible = false;
    glow.renderOrder = 12;
    return glow;
  }

  private buildTangerineShopAndSign(): void {
    const foliageMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#86BF58'),
      roughness: 0.52,
      clearcoat: 0.16,
      envMapIntensity: 0.55
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#C58550'),
      roughness: 0.65,
      metalness: 0.02
    });
    const creamWallMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFF2DF'),
      roughness: 0.55,
      metalness: 0.02
    });
    const awningOrangeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FF892B'),
      roughness: 0.42
    });

    // Left midground cozy miniature shop kiosk (-5.35, 0, -2.85) framed cleanly left of machine
    const shop = new THREE.Group();
    shop.name = 'TangerineShopKiosk';
    shop.position.set(-4.23, 0, -1.85);
    shop.scale.setScalar(0.84);
    shop.rotation.y = 0.42;

    // Shop base house
    const house = new THREE.Mesh(new RoundedBoxGeometry(2.5, 2.3, 1.8, 3, .18), creamWallMat);
    house.position.y = 1.15;
    house.castShadow = true;
    house.receiveShadow = true;
    shop.add(house);

    // Warm cream roof cap
    const roof = new THREE.Mesh(new RoundedBoxGeometry(2.71, 0.27, 1.96, 3, .11), woodMat);
    roof.position.y = 2.30;
    shop.add(roof);

    // Striped Tangerine & Cream Awning (alternating wedges across width!)
    const awningGroup = new THREE.Group();
    awningGroup.position.set(0, 1.88, 1.16);
    awningGroup.rotation.x = 0.42;
    const stripeCount = 7;
    const stripeW = 2.5 / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      const x = -1.25 + (i + 0.5) * stripeW;
      const stripe = new THREE.Mesh(
        new RoundedBoxGeometry(stripeW + 0.005, 0.13, 0.9, 2, .053),
        i % 2 === 0 ? awningOrangeMat : creamWallMat
      );
      stripe.position.x = x;
      stripe.castShadow = true;
      awningGroup.add(stripe);

      // Scalloped drop puff at awning front tip
      const scallop = new THREE.Mesh(
        new THREE.SphereGeometry(stripeW * 0.5, 10, 8),
        i % 2 === 0 ? awningOrangeMat : creamWallMat
      );
      scallop.scale.set(1, 0.65, 0.6);
      scallop.position.set(x, -0.04, 0.44);
      awningGroup.add(scallop);
    }
    shop.add(awningGroup);

    const lanternGlass = new THREE.SphereGeometry(0.10, 14, 10).scale(0.91, 1.25, 0.91);
    const lanternCap = new THREE.CylinderGeometry(0.081, 0.077, 0.065, 12);
    for (const x of [-0.96, 0.93]) {
      const glass = new THREE.Mesh(lanternGlass, this.cafeLamp);
      glass.position.set(x, 1.48, 1.045);
      const cap = new THREE.Mesh(lanternCap, woodMat);
      cap.position.set(x, 1.61, 1.045);
      shop.add(glass, cap);
    }

    // Cute Capylulu shop sign mounted on shop window front
    const signTex = this.createSignboardTexture('CAPY CAFE');
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.65),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 })
    );
    signBoard.position.set(0.18, 1.15, 0.92);
    shop.add(signBoard);

    this.group.add(shop);

    // Mini Wooden A-frame Star Card Easel beside Lulu terrace (-4.45, 0, -1.05) clear of luluStatueAnchor
    const easel = new THREE.Group();
    easel.name = 'WoodenCardEasel';
    easel.position.set(-3.62, 0, 0.34);
    easel.scale.setScalar(.68);
    easel.rotation.y = 0.55;

    const frameBoard = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.04, 0.08), woodMat);
    frameBoard.position.set(0, 0.62, 0);
    frameBoard.rotation.x = -0.14;
    frameBoard.castShadow = true;
    easel.add(frameBoard);

    const easelBackLeg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.96, 0.06), woodMat);
    easelBackLeg.position.set(0, 0.54, -0.22);
    easelBackLeg.rotation.x = 0.28;
    easel.add(easelBackLeg);

    const cardArtTex = this.createSignboardTexture('STAR_CARD');
    const chalkboard = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.88),
      new THREE.MeshStandardMaterial({ map: cardArtTex, roughness: 0.55 })
    );
    chalkboard.position.set(0, 0.62, 0.045);
    chalkboard.rotation.x = -0.14;
    easel.add(chalkboard);

    // Cute tiny grass bush flanking easel
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), foliageMat);
    bush.scale.set(1.2, 0.75, 1.0);
    bush.position.set(-0.55, 0.2, -0.15);
    easel.add(bush);

    this.group.add(easel);
  }

  private buildTreesAndFence(): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#B87A4B', roughness: 0.72 });
    const leafMat = new THREE.MeshPhysicalMaterial({
      color: '#62896b',
      roughness: 0.73,
      clearcoat: 0.08,
      envMapIntensity: 0.58
    });
    const fruitMat = new THREE.MeshStandardMaterial({
      color: '#FF8424',
      roughness: 0.34,
      emissive: '#FF7014',
      emissiveIntensity: 0.08
    });
    const picketMat = new THREE.MeshStandardMaterial({ color: '#FFF0EA', roughness: 0.45 });

    // 4 Stylized Tangerine Trees positioned strictly on outer left & right flanks so sky behind dome stays open & clean!
    const treeSpecs: { pos: [number, number, number]; scale: number }[] = [
      { pos: [-3.72, 0, -3.24], scale: 1.0 },
      { pos: [4.03, 0, -2.50], scale: 0.95 },
      { pos: [2.95, 0, -3.85], scale: 0.76 }
    ];

    const trunkParts: THREE.BufferGeometry[] = [];
    const canopyParts: THREE.BufferGeometry[] = [];
    const fruitTransforms: [number, number, number, number][] = [];

    for (const spec of treeSpecs) {
      const [tx, ty, tz] = spec.pos;
      const s = spec.scale;

      const trunk = new THREE.CylinderGeometry(0.16 * s, 0.24 * s, 1.85 * s, 12);
      trunk.translate(tx, ty + 0.92 * s, tz);
      trunkParts.push(trunk);

      const canopyBlobs: [number, number, number, number][] = [
        [0, 2.25, 0, 0.92],
        [-0.58, 1.95, 0.25, 0.68],
        [0.62, 1.98, 0.22, 0.7],
        [0.05, 2.02, -0.56, 0.66],
        [0.12, 2.68, -0.05, 0.64]
      ];
      for (const [bx, by, bz, br] of canopyBlobs) {
        const g = new THREE.SphereGeometry(br * s, 14, 12);
        g.scale(1.06, 0.88, 1.04);
        g.translate(tx + bx * s, ty + by * s, tz + bz * s);
        canopyParts.push(g);
      }

      // 4 bright cute tangerines nestled visibly on front slopes of each tree
      const fruitOffsets: [number, number, number][] = [
        [-0.67, 2.10, 0.91],
        [0.43, 2.01, 0.95],
        [-0.08, 2.55, 0.89],
        [0.79, 1.71, 0.85]
      ];
      for (const [fx, fy, fz] of fruitOffsets) {
        fruitTransforms.push([tx + fx * s, ty + fy * s, tz + fz * s, 0.13 * s]);
      }
    }

    const mergedTrunks = mergeGeometries(trunkParts, false);
    trunkParts.forEach((g) => g.dispose());
    const trunkMesh = new THREE.Mesh(mergedTrunks, trunkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    this.group.add(trunkMesh);

    const mergedCanopy = mergeGeometries(canopyParts, false);
    canopyParts.forEach((g) => g.dispose());
    const canopyMesh = new THREE.Mesh(mergedCanopy, leafMat);
    canopyMesh.castShadow = true;
    canopyMesh.receiveShadow = true;
    this.group.add(canopyMesh);

    const fruitGeo = new THREE.SphereGeometry(1, 16, 12);
    const fruitInst = new THREE.InstancedMesh(fruitGeo, fruitMat, fruitTransforms.length);
    const leaves = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 9, 6),
      new THREE.MeshStandardMaterial({ color: '#8ca858', roughness: 0.63 }),
      fruitTransforms.length
    );
    fruitTransforms.forEach(([fx, fy, fz, fr], idx) => {
      this.dummy.position.set(fx, fy, fz);
      this.dummy.scale.set(fr * 1.08, fr * 0.88, fr * 1.08);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      fruitInst.setMatrixAt(idx, this.dummy.matrix);

      this.dummy.position.set(fx + fr * 0.31, fy + fr * 0.88, fz + fr * 0.20);
      this.dummy.rotation.z = idx % 2 ? 0.48 : -0.32;
      this.dummy.scale.set(fr * 0.59, fr * 0.24, fr * 0.30);
      this.dummy.updateMatrix();
      leaves.setMatrixAt(idx, this.dummy.matrix);
    });
    this.group.add(fruitInst, leaves);

    // Soft distant grassy hillock mounds framing the horizon
    const hillParts: THREE.BufferGeometry[] = [];
    const hills: [number, number, number, number, number][] = [
      [3.5, -0.36, -2.6, 1.24, 0.55],
      [-0.6, -0.36, -3.32, 2.1, 0.68],
      [-3.70, -0.36, -2.7, 1.1, 0.56]
    ];
    for (const [hx, hy, hz, hr, hScaleY] of hills) {
      const hg = new THREE.SphereGeometry(hr, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
      hg.scale(1.3, hScaleY / hr, 0.9);
      hg.translate(hx, hy, hz);
      hillParts.push(hg);
    }
    const mergedHills = mergeGeometries(hillParts, false);
    hillParts.forEach((g) => g.dispose());
    const hillMesh = new THREE.Mesh(mergedHills, leafMat);
    hillMesh.receiveShadow = true;
    this.group.add(hillMesh);

    // Cute Rounded Pastel Pink-Cream Picket Fence along right midground clearly visible in front of right hillock
    const fenceCount = 8;
    const postGeo = new RoundedBoxGeometry(0.14, 0.57, 0.07, 2, .028);
    const fenceInst = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ color: '#e1a9a2', roughness: 0.48 }), fenceCount);
    fenceInst.castShadow = true;
    const capGeo = new THREE.SphereGeometry(0.066, 10, 8);
    const capInst = new THREE.InstancedMesh(capGeo, picketMat, fenceCount);
    for (let i = 0; i < fenceCount; i++) {
      const t = i / (fenceCount - 1);
      const x = THREE.MathUtils.lerp(2.72, 5.04, t);
      const z = -1.45 - Math.sin(t * Math.PI) * 0.32;
      this.dummy.position.set(x, 0.285, z);
      this.dummy.rotation.set(0, -0.22, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      fenceInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(x, 0.56, z);
      this.dummy.scale.set(1, 0.85, 0.5);
      this.dummy.updateMatrix();
      capInst.setMatrixAt(i, this.dummy.matrix);
    }
    fenceInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    this.group.add(fenceInst, capInst);

    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.7, 0.24, -1.45),
      new THREE.Vector3(3.88, 0.24, -1.77),
      new THREE.Vector3(5.06, 0.24, -1.45)
    ]);
    const railMat = new THREE.MeshStandardMaterial({ color: '#FFE4EA', roughness: 0.48 });
    const botRail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 16, 0.042, 8, false), railMat);
    const topRail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 16, 0.042, 8, false), railMat);
    topRail.position.y = 0.20;
    this.group.add(botRail, topRail);
  }

  private createSignboardTexture(mode: 'CAPY CAFE' | 'STAR_CARD'): THREE.CanvasTexture {
    const w = 256;
    const h = mode === 'CAPY CAFE' ? 180 : 320;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    if (mode === 'CAPY CAFE') {
      ctx.fillStyle = '#FFF5E2';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#E09A48';
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, w - 16, h - 16);

      // Cute capybara face silhouette
      ctx.fillStyle = '#F2AF58';
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2 + 8, 52, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w / 2 - 38, h / 2 - 22, 13, 0, Math.PI * 2);
      ctx.arc(w / 2 + 38, h / 2 - 22, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5A3B24';
      ctx.beginPath();
      ctx.arc(w / 2 - 18, h / 2 + 2, 5, 0, Math.PI * 2);
      ctx.arc(w / 2 + 18, h / 2 + 2, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2 + 14, 11, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#4A362C';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#F8D482';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.roundRect(28, 32, w - 56, h - 64, 22);
      ctx.stroke();

      // Drawn glowing yellow star card chalk motif
      const cx = w / 2;
      const cy = h / 2;
      ctx.fillStyle = '#FFD968';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? 52 : 24;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createCobblestoneTexture(relief = false): THREE.CanvasTexture {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;

    const grad = ctx.createRadialGradient(cx, cx, 24, cx, cx, cx);
    grad.addColorStop(0.00, relief ? '#505050' : '#cfa889');
    grad.addColorStop(0.68, relief ? '#5d5d5d' : '#c6a386');
    grad.addColorStop(0.80, relief ? '#747474' : '#b1aa66');
    grad.addColorStop(0.90, relief ? '#808080' : '#a5a24e');
    grad.addColorStop(1.00, relief ? '#717171' : '#8d904b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle soft rounded cobblestone garden patio pavers near the machine
    let seed = 2026;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const step = 47;
    for (let row = 0; row < size / step; row++) {
      const y = row * step + step * 0.5;
      const offsetX = (row % 2) * (step * 0.5);
      for (let col = 0; col < size / step; col++) {
        const x = col * step + offsetX;
        const dist = Math.hypot(x - cx, y - cx);
        const shade = Math.round(rand() * 24 - 12);
        const fade = 1 - THREE.MathUtils.smoothstep(dist / cx, 0.77, 0.93);
        if (fade <= 0.02) continue;
        ctx.fillStyle = relief
          ? `rgba(${174 + shade}, ${174 + shade}, ${174 + shade}, ${fade})`
          : `rgba(${244 + shade}, ${204 + shade}, ${177 + shade}, ${fade * 0.88})`;
        ctx.strokeStyle = relief ? `rgba(122, 122, 122, ${0.88 * fade})` : `rgba(145, 105, 82, ${0.28 * fade})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x - 22, y - 20, 44, 40, 8 + (shade + 12) / 5);
        ctx.fill();
        ctx.stroke();
      }
    }
    const pixels = ctx.getImageData(0, 0, size, size);
    for (let p = 0; p < pixels.data.length; p += 4) {
      const x = (p / 4) % size;
      const y = Math.floor(p / 4 / size);
      const grass = THREE.MathUtils.smoothstep(Math.hypot(x - cx, y - cx) / cx, 0.78, 0.96);
      const grain = (rand() - 0.5) * (relief ? 13 : 24) +
        Math.sin(x * 0.44 + y * 0.62) * Math.sin(y * 0.27 - x * 0.91) * grass * 6;
      pixels.data[p] += grain;
      pixels.data[p + 1] += grain;
      pixels.data[p + 2] += grain;
    }
    ctx.putImageData(pixels, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = relief ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private createContactAOTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    const scale = size / 9.0;
    const toPx = (wx: number, wz: number): [number, number] => [
      size * 0.5 + (wx - -0.32) * scale,
      size * 0.5 + (wz - 0.78) * scale
    ];

    const drawSoftBlob = (wx: number, wz: number, radiusM: number, alpha: number) => {
      const [px, py] = toPx(wx, wz);
      const r = radiusM * scale;
      const g = ctx.createRadialGradient(px, py, r * 0.16, px, py, r);
      g.addColorStop(0, `rgba(110, 66, 50, ${alpha})`);
      g.addColorStop(0.55, `rgba(128, 80, 64, ${alpha * 0.44})`);
      g.addColorStop(1, 'rgba(128, 80, 64, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    };

    drawSoftBlob(0.0, 0.0, 2.48, 0.55);
    drawSoftBlob(0.0, REWARD_POD_Z, 1.32, 0.52);
    drawSoftBlob(-2.38, 1.32, 1.18, 0.5);
    drawSoftBlob(-4.07, -1.35, 1.53, 0.5);
    drawSoftBlob(3.05, 0.36, 1.31, 0.39);
    drawSoftBlob(4.04, -1.95, 1.22, 0.46);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  setTwilightMix(mix01: number): void {
    this.targetTwilight = THREE.MathUtils.clamp(mix01, 0, 1);
  }

  setDreamOmen(mix01: number, radiant = false): void {
    this.targetDreamOmen = THREE.MathUtils.clamp(mix01, 0, 1);
    if (mix01 > 0.001) this.dreamRadiance = radiant ? 1 : 0;
  }

  update(dt: number, elapsed: number, magic: number, reduced: boolean, pixelRatio: number, night = 0, snow = 0): void {
    const cues = this.surpriseTimes;
    cues.sorter = Math.max(0, cues.sorter - dt * .55);
    cues.fruit = Math.max(0, cues.fruit - dt * 1.8);
    cues.shop = Math.max(0, cues.shop - dt * .74);
    cues.garland = Math.max(0, cues.garland - dt * .77);
    cues.moon = Math.max(0, cues.moon - dt * .73);
    this.currentTwilight = THREE.MathUtils.lerp(this.currentTwilight, this.targetTwilight, Math.min(1, dt * 2.8));
    this.currentDreamOmen = THREE.MathUtils.lerp(this.currentDreamOmen, this.targetDreamOmen, Math.min(1, dt * 4.2));
    const ambientTime = reduced ? 0 : elapsed;
    this.backdropMat.uniforms.uTime.value = ambientTime;
    this.backdropMat.uniforms.uTwilightMix.value = this.currentTwilight;
    this.backdropMat.uniforms.uNight.value = night;
    this.backdropMat.uniforms.uSnow.value = snow;
    this.backdropMat.uniforms.uReduced.value = reduced ? 1 : 0;
    this.backdropMat.uniforms.uMoonCue.value = cues.moon;
    this.backdropMat.uniforms.uDreamOmen.value = this.currentDreamOmen;
    this.backdropMat.uniforms.uDreamRadiance.value = this.dreamRadiance;
    this.fog.color.copy(this.dayHorizon).lerp(this.nightHorizon, this.currentTwilight);
    this.fog.color.lerp(this.starHorizon, night);
    this.fog.color.lerp(this.snowDayHorizon, snow * (1 - night) * .30).lerp(this.snowNightHorizon, snow * night * .36);
    this.fog.near = 14 - snow * 2.6;
    this.fog.far = 32 - snow * 4.7;
    this.studioScene.environmentIntensity = 1 - night * .24;
    this.studioScene.environmentRotation.y = night * .38;
    this.moon.update(night);
    this.cafeLamp.emissiveIntensity = 0.45 + night * 1.11 + magic * 0.36 + 0.065 * Math.sin(ambientTime * 0.92 + 1.38);
    this.lanterns.forEach((light, index) => {
      light.emissiveIntensity = 1.15 + night * (.91 + snow * .14) + magic * 0.71 + 0.11 * Math.sin(ambientTime * 0.87 + index * 1.69);
    });
    this.pendants.forEach((pendant, index) => {
      pendant.rotation.z = Math.sin(ambientTime * (0.72 + index * .11) + index * 1.76) * (0.039 + magic * 0.035);
    });
    if (this.glowAnchors.length) {
      const position = this.orchardGlow.geometry.getAttribute('position');
      this.glowAnchors.forEach((anchor, i) => {
        const p = anchor.getWorldPosition(this.glowPosition);
        position.setXYZ(i, p.x, p.y, p.z);
      });
      position.needsUpdate = true;
    }
    this.orchardGlow.material.uniforms.uMagic.value = Math.max(magic, cues.garland * .79);
    this.orchardGlow.material.uniforms.uNight.value = night;
    this.orchardGlow.material.uniforms.uTime.value = ambientTime;
    this.orchardGlow.material.uniforms.uViewport.value = window.innerHeight * pixelRatio;
    this.air.material.uniforms.uDpr.value = pixelRatio;
    this.air.update(ambientTime, magic, night);
    this.packingStation.update(dt, elapsed, magic, reduced, cues.sorter, reduced ? 0 : Math.sin(cues.fruit * Math.PI) * cues.fruit);
    this.fairytale.update(ambientTime, this.currentTwilight, night, snow);
  }

  restoreEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(this.lightboxScene, 0.03);
    scene.environment = this.envRenderTarget.texture;
  }

  private disposeMeshes(root: THREE.Object3D): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        geometries.add(obj.geometry);
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if ('map' in m && m.map instanceof THREE.Texture) textures.add(m.map);
          if ('alphaMap' in m && m.alphaMap instanceof THREE.Texture) textures.add(m.alphaMap);
          if ('bumpMap' in m && m.bumpMap instanceof THREE.Texture) textures.add(m.bumpMap);
          materials.add(m);
        }
      }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.fairytale.stopLoading();
    this.moon.dispose();
    this.air.dispose();
    this.orchardGlow.geometry.dispose();
    this.orchardGlow.material.dispose();
    this.disposeMeshes(this.group);
    this.disposeMeshes(this.lightboxScene);
  }
}
