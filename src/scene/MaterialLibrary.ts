import * as THREE from 'three';
import { GlassMode, MagicFactoryConfig } from '../config/defaultConfig';
import { PALETTE } from '../config/palette';

/**
 * Generates procedural Canvas2D micro-textures and manages V2.0 Concept-Matched Toy PBR Materials:
 * - Soft satin vinyl / glossy cream ceramic / glazed mango enamel / velvety tangerine peel
 * - Distinct specular contrast vs satin champagne gold & iridescent crystal glass dome
 * - Cute Capylulu emblem coin face + rounded pill CAPYLULU brand nameplate
 */
export class MaterialLibrary {
  readonly creamEnamel: THREE.MeshPhysicalMaterial;
  readonly mangoEnamel: THREE.MeshPhysicalMaterial;
  readonly apricotEnamel: THREE.MeshPhysicalMaterial;
  readonly peachBlushVinyl: THREE.MeshPhysicalMaterial;
  readonly dreamBlueEnamel: THREE.MeshPhysicalMaterial;
  readonly softLavenderEnamel: THREE.MeshPhysicalMaterial;
  readonly tangerineVinyl: THREE.MeshPhysicalMaterial;
  readonly leafMatte: THREE.MeshPhysicalMaterial;
  readonly champagneGold: THREE.MeshStandardMaterial;
  readonly brushedGold: THREE.MeshStandardMaterial;
  readonly pearlIridescent: THREE.MeshPhysicalMaterial;
  readonly darkRecess: THREE.MeshStandardMaterial;
  readonly domeGlass: THREE.MeshPhysicalMaterial;
  readonly domeRimFresnel: THREE.ShaderMaterial;
  readonly nameplateMat: THREE.MeshStandardMaterial;
  readonly coinFaceMat: THREE.MeshStandardMaterial;
  readonly meterDialMat: THREE.MeshStandardMaterial;
  readonly ledBandMat: THREE.MeshStandardMaterial;
  readonly magicCrystalMat: THREE.MeshPhysicalMaterial;

  private textures: THREE.Texture[] = [];
  private allMaterials: THREE.Material[] = [];

  constructor(config: MagicFactoryConfig) {
    const M = config.materials;
    const envIntensity = config.lights.envMapIntensity;

    const enamelRoughTex = this.createMicroSpeckleTexture(256, 0.78, 0.96);
    const brushedMetalTex = this.createBrushedMetalTexture(256);
    const tangerineBumpTex = this.createTangerineDimpleTexture(256);
    const nameplateTex = this.createNameplateTexture();
    const coinFaceTex = this.createCoinFaceTexture();
    const meterDialTex = this.createMeterDialTexture();

    this.creamEnamel = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(M.enamelColor),
      roughness: M.enamelRoughness,
      roughnessMap: enamelRoughTex,
      metalness: 0.02,
      clearcoat: 0.84,
      clearcoatRoughness: 0.12,
      envMapIntensity: envIntensity * 0.96
    });

    this.mangoEnamel = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PALETTE.mangoYellow),
      roughness: 0.2,
      roughnessMap: enamelRoughTex,
      metalness: 0.02,
      clearcoat: 0.88,
      clearcoatRoughness: 0.12,
      envMapIntensity: envIntensity * 0.94
    });

    this.apricotEnamel = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PALETTE.apricotEnamel),
      roughness: Math.min(1, M.enamelRoughness + 0.06),
      roughnessMap: enamelRoughTex,
      metalness: 0.02,
      clearcoat: 0.62,
      clearcoatRoughness: 0.18,
      envMapIntensity: envIntensity * 0.88
    });

    this.peachBlushVinyl = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PALETTE.peachPink),
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.48,
      clearcoatRoughness: 0.22,
      sheen: 0.42,
      sheenRoughness: 0.44,
      sheenColor: new THREE.Color('#FFE6EE'),
      envMapIntensity: envIntensity * 0.88
    });

    this.dreamBlueEnamel = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PALETTE.dreamBlue),
      roughness: 0.16,
      roughnessMap: enamelRoughTex,
      metalness: 0.04,
      clearcoat: 0.9,
      clearcoatRoughness: 0.09,
      iridescence: 0.35,
      iridescenceIOR: 1.33,
      envMapIntensity: envIntensity * 1.08
    });

    this.softLavenderEnamel = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PALETTE.softLavender),
      roughness: 0.22,
      roughnessMap: enamelRoughTex,
      metalness: 0.03,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
      iridescence: 0.26,
      iridescenceIOR: 1.33,
      envMapIntensity: envIntensity * 0.96
    });

    this.tangerineVinyl = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(M.accentColor),
      roughness: 0.3,
      metalness: 0.02,
      bumpMap: tangerineBumpTex,
      bumpScale: 0.018,
      clearcoat: 0.56,
      clearcoatRoughness: 0.2,
      sheen: 0.44,
      sheenRoughness: 0.44,
      sheenColor: new THREE.Color('#FFDC84'),
      envMapIntensity: envIntensity * 0.92
    });

    this.leafMatte = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PALETTE.tenderLeafGreen),
      roughness: 0.42,
      metalness: 0.01,
      clearcoat: 0.28,
      clearcoatRoughness: 0.28,
      sheen: 0.36,
      sheenColor: new THREE.Color('#CEF0AC'),
      envMapIntensity: envIntensity * 0.82
    });

    this.champagneGold = new THREE.MeshStandardMaterial({
      color: new THREE.Color(PALETTE.champagneGold),
      metalness: M.goldMetalness,
      roughness: M.goldRoughness,
      roughnessMap: brushedMetalTex,
      envMapIntensity: envIntensity * 1.28
    });

    this.brushedGold = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#D3A452'),
      metalness: Math.min(1, M.goldMetalness * 0.92),
      roughness: Math.min(1, M.goldRoughness + 0.08),
      roughnessMap: brushedMetalTex,
      envMapIntensity: envIntensity * 1.15
    });

    this.pearlIridescent = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#FFFBF2'),
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 0.96,
      clearcoatRoughness: 0.05,
      iridescence: 0.86,
      iridescenceIOR: 1.38,
      envMapIntensity: envIntensity * 1.2
    });

    this.darkRecess = new THREE.MeshStandardMaterial({
      color: new THREE.Color(PALETTE.darkRecess),
      roughness: 0.68,
      metalness: 0.12,
      envMapIntensity: 0.35
    });

    this.domeGlass = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#FFFFFF'),
      transparent: M.glassMode === 'crystal',
      opacity: M.glassMode === 'crystal' ? M.glassOpacity : 1.0,
      transmission: M.glassMode === 'transmission' ? M.glassTransmission : 0.0,
      ior: M.glassIor,
      thickness: M.glassThickness,
      roughness: M.glassRoughness,
      metalness: 0.02,
      reflectivity: 0.98,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      iridescence: 0.48,
      iridescenceIOR: 1.34,
      envMapIntensity: envIntensity * 1.85,
      depthWrite: M.glassMode === 'transmission',
      side: THREE.FrontSide
    });

    this.domeRimFresnel = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uRimColor: { value: new THREE.Color('#FFF9EE') },
        uTintColor: { value: new THREE.Color('#C5E6FF') },
        uOpacity: { value: 0.32 }
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vGlassPosition;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          vGlassPosition = position;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uRimColor;
        uniform vec3 uTintColor;
        uniform float uOpacity;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vGlassPosition;
        void main() {
          vec3 N = normalize(vNormalView);
          vec3 V = normalize(vViewDir);
          float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 2.4);
          float crispEdge = pow(1.0 - ndotv, 4.6);
          // Crisp dual studio glossy bell-jar reflections (upper-left key + subtle right fill)
          float specL = smoothstep(0.77, 0.96, dot(N, normalize(vec3(-0.62, 0.52, 0.58)))) * 0.20;
          float specR = smoothstep(0.83, 0.98, dot(N, normalize(vec3(0.68, 0.36, 0.62)))) * 0.15;
          float azimuth = atan(vGlassPosition.x, vGlassPosition.z);
          float y = vGlassPosition.y;
          float gallery = smoothstep(1.10, 1.64, y) * (1.0 - smoothstep(3.13, 3.67, y));
          float shoulder = smoothstep(1.51, 2.32, y) * (1.0 - smoothstep(3.08, 3.68, y));
          float ribbonL = (1.0 - smoothstep(0.024, 0.069, abs(azimuth + 1.10 - (y - 2.20) * 0.11))) * gallery;
          float ribbonR = (1.0 - smoothstep(0.013, 0.044, abs(azimuth - 1.19 + (y - 2.20) * 0.10))) * shoulder;
          float warmEdge = ribbonL * 0.62 + ribbonR * 0.42;
          vec3 col = mix(mix(uTintColor, uRimColor, clamp(crispEdge + specL + specR, 0.0, 1.0)),
                         vec3(1.0, 0.84, 0.63) * 1.18, clamp(warmEdge * 1.2, 0.0, 1.0));
          float alpha = (fresnel * 0.37 + crispEdge * 0.59 + specL + specR) * uOpacity + warmEdge * 0.48;
          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    this.nameplateMat = new THREE.MeshStandardMaterial({
      map: nameplateTex,
      bumpMap: nameplateTex,
      bumpScale: 0.008,
      metalness: 0.18,
      roughness: 0.26,
      envMapIntensity: envIntensity * 0.95
    });

    this.coinFaceMat = new THREE.MeshStandardMaterial({
      map: coinFaceTex,
      bumpMap: coinFaceTex,
      bumpScale: 0.024,
      metalness: 0.56,
      roughness: 0.18,
      emissive: new THREE.Color('#FF9F2A'),
      emissiveIntensity: 0.28,
      envMapIntensity: envIntensity * 1.32
    });

    this.meterDialMat = new THREE.MeshStandardMaterial({
      map: meterDialTex,
      roughness: 0.22,
      metalness: 0.06,
      emissive: new THREE.Color('#FFF2DA'),
      emissiveIntensity: 0.2,
      envMapIntensity: 0.65
    });

    this.ledBandMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFE8A6'),
      emissive: new THREE.Color('#FFB838'),
      emissiveIntensity: 0.95,
      roughness: 0.22,
      metalness: 0.05
    });

    this.magicCrystalMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#FFE08E'),
      emissive: new THREE.Color('#FFB938'),
      emissiveIntensity: 1.15,
      roughness: 0.08,
      metalness: 0.06,
      clearcoat: 1.0,
      iridescence: 0.72,
      iridescenceIOR: 1.42,
      envMapIntensity: envIntensity * 1.4
    });

    this.allMaterials = [
      this.creamEnamel,
      this.mangoEnamel,
      this.apricotEnamel,
      this.peachBlushVinyl,
      this.dreamBlueEnamel,
      this.softLavenderEnamel,
      this.tangerineVinyl,
      this.leafMatte,
      this.champagneGold,
      this.brushedGold,
      this.pearlIridescent,
      this.darkRecess,
      this.domeGlass,
      this.domeRimFresnel,
      this.nameplateMat,
      this.coinFaceMat,
      this.meterDialMat,
      this.ledBandMat,
      this.magicCrystalMat
    ];
  }

  applyConfig(config: MagicFactoryConfig): void {
    const M = config.materials;
    const env = config.lights.envMapIntensity;

    this.creamEnamel.color.set(M.enamelColor);
    this.creamEnamel.roughness = M.enamelRoughness;
    this.creamEnamel.envMapIntensity = env * 0.96;

    this.mangoEnamel.envMapIntensity = env * 0.94;
    this.peachBlushVinyl.envMapIntensity = env * 0.88;
    this.dreamBlueEnamel.envMapIntensity = env * 1.08;
    this.softLavenderEnamel.envMapIntensity = env * 0.96;

    this.apricotEnamel.roughness = Math.min(1, M.enamelRoughness + 0.06);
    this.apricotEnamel.envMapIntensity = env * 0.88;

    this.tangerineVinyl.color.set(M.accentColor);
    this.tangerineVinyl.envMapIntensity = env * 0.92;

    this.champagneGold.metalness = M.goldMetalness;
    this.champagneGold.roughness = M.goldRoughness;
    this.champagneGold.envMapIntensity = env * 1.28;

    this.brushedGold.metalness = Math.min(1, M.goldMetalness * 0.92);
    this.brushedGold.roughness = Math.min(1, M.goldRoughness + 0.08);
    this.brushedGold.envMapIntensity = env * 1.15;

    this.applyGlassMode(
      M.glassMode,
      M.glassOpacity,
      M.glassTransmission,
      M.glassIor,
      M.glassThickness,
      M.glassRoughness,
      env
    );
  }

  private applyGlassMode(
    mode: GlassMode,
    opacity: number,
    transmission: number,
    ior: number,
    thickness: number,
    roughness: number,
    envIntensity: number
  ): void {
    const isCrystal = mode === 'crystal';
    const prevTransparent = this.domeGlass.transparent;
    this.domeGlass.transparent = isCrystal;
    this.domeGlass.opacity = isCrystal ? opacity : 1.0;
    this.domeGlass.transmission = isCrystal ? 0.0 : transmission;
    this.domeGlass.ior = ior;
    this.domeGlass.thickness = thickness;
    this.domeGlass.roughness = roughness;
    this.domeGlass.depthWrite = !isCrystal;
    this.domeGlass.envMapIntensity = envIntensity * 1.85;
    this.domeRimFresnel.visible = isCrystal;
    if (prevTransparent !== this.domeGlass.transparent) {
      this.domeGlass.needsUpdate = true;
    }
  }

  private createMicroSpeckleTexture(size: number, minVal: number, maxVal: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const data = img.data;
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.round((minVal + rand() * (maxVal - minVal)) * 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    this.textures.push(tex);
    return tex;
  }

  private createBrushedMetalTexture(size: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#d4d4d4';
    ctx.fillRect(0, 0, size, size);
    let seed = 4242;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let y = 0; y < size; y++) {
      const shade = Math.round(184 + rand() * 64);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, size, 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    this.textures.push(tex);
    return tex;
  }

  private createTangerineDimpleTexture(size: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#909090';
    ctx.fillRect(0, 0, size, size);
    let seed = 7919;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 820; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.6 + rand() * 2.1;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(56,56,56,0.68)');
      g.addColorStop(1, 'rgba(144,144,144,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    this.textures.push(tex);
    return tex;
  }

  private createNameplateTexture(): THREE.CanvasTexture {
    const w = 512;
    const h = 160;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#FFF7EA';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#FFF5E0';
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 20, 68);
    ctx.fill();
    ctx.strokeStyle = '#B87628';
    ctx.lineWidth = 8;
    ctx.stroke();

    // Cute mini Capylulu icon on left (matching concept plaque!)
    const lx = 78;
    const ly = h / 2 + 2;
    ctx.fillStyle = '#F2AA4C';
    ctx.beginPath();
    ctx.ellipse(lx, ly + 4, 24, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(lx - 17, ly - 11, 7, 0, Math.PI * 2);
    ctx.arc(lx + 17, ly - 11, 7, 0, Math.PI * 2);
    ctx.fill();
    // Tiny top orange
    ctx.fillStyle = '#FF7E22';
    ctx.beginPath();
    ctx.ellipse(lx, ly - 19, 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6EA644';
    ctx.fillRect(lx - 2, ly - 29, 4, 6);
    // Cute eyes + nose
    ctx.fillStyle = '#422716';
    ctx.beginPath();
    ctx.arc(lx - 8, ly + 1, 2.8, 0, Math.PI * 2);
    ctx.arc(lx + 8, ly + 1, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#753D1E';
    ctx.beginPath();
    ctx.ellipse(lx, ly + 8, 5.8, 4.0, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bold dark espresso CAPYLULU lettering for crisp readability
    ctx.fillStyle = '#422716';
    ctx.font = '800 52px "Trebuchet MS", "Segoe UI", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CAPYLULU', w / 2 + 34, h / 2 + 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.textures.push(tex);
    return tex;
  }

  private createCoinFaceTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;

    const grad = ctx.createRadialGradient(cx - 22, cx - 26, 10, cx, cx, cx);
    grad.addColorStop(0, '#FFEA88');
    grad.addColorStop(0.65, '#FFC044');
    grad.addColorStop(1, '#E08C24');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#FFF5D0';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cx, 104, 0, Math.PI * 2);
    ctx.stroke();

    // Cute embossed Capylulu head & tangerine emblem (matches Concept Coin!)
    ctx.strokeStyle = '#7B4A23';
    ctx.fillStyle = '#FFE084';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Ears
    ctx.beginPath();
    ctx.arc(cx - 34, cx - 18, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 34, cx - 18, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Chubby cheeks silhouette
    ctx.beginPath();
    ctx.ellipse(cx, cx + 10, 46, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Top tangerine + leaf
    ctx.fillStyle = '#FF8A2B';
    ctx.beginPath();
    ctx.ellipse(cx, cx - 32, 16, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute eyes + snout
    ctx.fillStyle = '#7B4A23';
    ctx.beginPath();
    ctx.arc(cx - 17, cx + 4, 4.5, 0, Math.PI * 2);
    ctx.arc(cx + 17, cx + 4, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cx + 14, 9, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.textures.push(tex);
    return tex;
  }

  private createMeterDialTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;

    ctx.fillStyle = '#FFF8EB';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#FFCE4E';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cx, 112, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const a = Math.PI * 0.78 + t * Math.PI * 1.44;
      const r1 = i % 2 === 0 ? 74 : 84;
      const r2 = 98;
      ctx.strokeStyle = t > 0.65 ? '#FF8424' : t > 0.35 ? '#FFA3B8' : '#78C4FF';
      ctx.lineWidth = i % 2 === 0 ? 6 : 3.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cx + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cx + Math.sin(a) * r2);
      ctx.stroke();
    }

    ctx.fillStyle = '#5A3B24';
    ctx.font = 'bold 22px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HAPPY', cx, cx + 52);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(tex);
    return tex;
  }

  dispose(): void {
    for (const t of this.textures) t.dispose();
    for (const m of this.allMaterials) m.dispose();
  }
}
