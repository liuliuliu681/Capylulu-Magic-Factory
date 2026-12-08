import * as THREE from 'three';
import { MaterialLibrary } from '../scene/MaterialLibrary';
import { createPuffyStarGeometry, createRoundedLathe } from './GeometryUtils';

/**
 * V2.0 Concept-Matched Central Magic Energy Core at (0, 2.28, 0):
 * - Smooth flared warm-gold goblet pedestal rising from inner deck (y = 1.05..1.58) + collection basin
 * - Plump puffy 5-point Happy Golden Star (custom warm amber-to-buttercream inner luminescence shader)
 * - Surrounded by a luminous pastel sky-blue halo ring with 4 pearl compass nodes + crystal aura shell
 */
export class MagicCore {
  readonly group = new THREE.Group();
  readonly crystalGroup = new THREE.Group();

  private starMesh: THREE.Mesh;
  private starShaderMat: THREE.ShaderMaterial;
  private blueHaloGroup = new THREE.Group();
  private blueHaloMat: THREE.MeshPhysicalMaterial;
  private innerAuraMat: THREE.ShaderMaterial;
  private basinGlowMat: THREE.MeshStandardMaterial;

  private energyLevel = 0;
  private targetEnergy = 0;
  private idleSpeed = 0.55;
  private chargeSpeed = 3.6;

  constructor(materials: MaterialLibrary) {
    this.group.name = 'MagicCore';

    // 1. Flared Warm-Gold Goblet Pedestal + Collection Basin (y = 1.05..1.58)
    const pedestalProfile: [number, number][] = [
      [0.64, 1.05],
      [0.68, 1.12],
      [0.52, 1.2],
      [0.34, 1.3],
      [0.24, 1.44],
      [0.28, 1.54],
      [0.42, 1.6],
      [0.24, 1.62]
    ];
    const pedestal = new THREE.Mesh(createRoundedLathe(pedestalProfile, 40), materials.mangoEnamel);
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    this.group.add(pedestal);

    const wellRim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.034, 12, 36), materials.champagneGold);
    wellRim.rotation.x = Math.PI / 2;
    wellRim.position.set(0, 1.15, 0.08);
    this.group.add(wellRim);

    this.basinGlowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFEAA6'),
      emissive: new THREE.Color('#FFB838'),
      emissiveIntensity: 0.45,
      roughness: 0.25
    });
    const basinPad = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.025, 28), this.basinGlowMat);
    basinPad.position.set(0, 1.12, 0.08);
    this.group.add(basinPad);

    // 2. Central Floating Puffy Golden Happy Star at (0, 2.28, 0)
    this.crystalGroup.position.set(0, 2.28, 0);
    this.group.add(this.crystalGroup);

    // Custom inner-luminescence shader keeps rich butter-gold gradients & NEVER blows out to pure flat white!
    this.starShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0 }
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uEnergy;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        void main() {
          vec3 N = normalize(vNormalView);
          vec3 V = normalize(vViewDir);
          float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

          float core = pow(ndotv, 1.35);
          float rim = pow(1.0 - ndotv, 2.0);
          float swirl = 0.5 + 0.5 * sin(vLocalPos.x * 9.0 + uTime * 2.5) * cos(vLocalPos.y * 9.0 - uTime * 2.1);

          vec3 butterCenter = vec3(1.0, 0.88, 0.36);
          vec3 honeyEdge = vec3(1.0, 0.56, 0.06);
          vec3 peachShimmer = vec3(1.0, 0.66, 0.24);

          float outline = smoothstep(0.21, 0.72, rim);
          vec3 col = mix(honeyEdge, butterCenter, clamp(core * 0.83 + swirl * 0.14, 0.0, 1.0));
          col = mix(col, mix(peachShimmer, vec3(1.0, 0.82, 0.40), 0.68), outline * 0.78);
          float bloomRim = outline * (0.54 + uEnergy * 0.28);
          float glowBoost = 1.02 + uEnergy * 0.42 + 0.045 * sin(uTime * 3.0) + bloomRim;
          gl_FragColor = vec4(col * glowBoost, 1.0);
        }
      `
    });
    const starGeo = createPuffyStarGeometry(5, 0.44, 0.22, 0.19, 7, 6);
    this.starMesh = new THREE.Mesh(starGeo, this.starShaderMat);
    this.starMesh.castShadow = true;
    this.crystalGroup.add(this.starMesh);

    // Dreamy translucent crystal aura shell surrounding the star
    this.innerAuraMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uEnergy: { value: 0 }
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uEnergy;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 2.2);
          float glow = pow(ndotv, 2.4) * 0.25 + rim * 0.55;
          vec3 col = mix(vec3(0.55, 0.84, 1.0), vec3(1.0, 0.88, 0.55), ndotv);
          float alpha = glow * (0.28 + uEnergy * 0.42);
          gl_FragColor = vec4(col, alpha);
        }
      `
    });
    const auraSphere = new THREE.Mesh(new THREE.SphereGeometry(0.62, 28, 20), this.innerAuraMat);
    this.crystalGroup.add(auraSphere);

    // 3. Signature Luminous Pastel Sky-Blue Halo Ring (front-facing around the star!)
    this.crystalGroup.add(this.blueHaloGroup);
    this.blueHaloMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#96D6FF'),
      emissive: new THREE.Color('#5BB4FF'),
      emissiveIntensity: 0.68,
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 1.0,
      iridescence: 0.65,
      iridescenceIOR: 1.35,
      transparent: true,
      opacity: 0.9
    });
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.052, 16, 64), this.blueHaloMat);
    this.blueHaloGroup.add(haloRing);

    // 4 Tiny Pearl-White Compass Nodes at N/S/E/W along the blue halo
    const pipGeo = new THREE.SphereGeometry(0.05, 12, 10);
    for (let p = 0; p < 4; p++) {
      const a = (p / 4) * Math.PI * 2;
      const pip = new THREE.Mesh(pipGeo, materials.creamEnamel);
      pip.position.set(Math.cos(a) * 0.66, Math.sin(a) * 0.66, 0);
      this.blueHaloGroup.add(pip);
    }
  }

  setSpeeds(idleSpeed: number, chargeSpeed: number): void {
    this.idleSpeed = idleSpeed;
    this.chargeSpeed = chargeSpeed;
  }

  setEnergyLevel(level: number): void {
    this.targetEnergy = Math.max(0, level);
  }

  pulseBasinCollect(): void {
    this.basinGlowMat.emissiveIntensity = 2.2;
  }

  update(dt: number, elapsed: number): void {
    this.energyLevel = THREE.MathUtils.lerp(this.energyLevel, this.targetEnergy, Math.min(1, dt * 4.5));
    const spinRate = THREE.MathUtils.lerp(this.idleSpeed, this.chargeSpeed, Math.min(1.25, this.energyLevel));

    this.crystalGroup.position.y =
      2.28 + Math.sin(elapsed * (1.7 + this.energyLevel * 2.0)) * (0.045 + this.energyLevel * 0.02);

    // Gentle inviting sway facing forward rather than wild tumbling
    this.starMesh.rotation.y = Math.sin(elapsed * 0.9) * 0.22 + this.energyLevel * elapsed * 1.4;
    this.starMesh.rotation.z = Math.sin(elapsed * 1.3) * 0.08;
    const starScale = 1.0 + Math.sin(elapsed * 2.4) * 0.025 + this.energyLevel * 0.08;
    this.starMesh.scale.setScalar(starScale);

    this.blueHaloGroup.rotation.z += spinRate * 0.45 * dt;
    this.blueHaloGroup.rotation.y = Math.sin(elapsed * 0.7) * 0.22;
    this.blueHaloGroup.rotation.x = Math.cos(elapsed * 0.55) * 0.14;

    this.starShaderMat.uniforms.uTime.value = elapsed;
    this.starShaderMat.uniforms.uEnergy.value = this.energyLevel;
    this.innerAuraMat.uniforms.uEnergy.value = this.energyLevel;

    this.blueHaloMat.emissiveIntensity = 0.65 + this.energyLevel * 1.3;
    this.basinGlowMat.emissiveIntensity = THREE.MathUtils.lerp(
      this.basinGlowMat.emissiveIntensity,
      0.45 + this.energyLevel * 1.0,
      Math.min(1, dt * 3.0)
    );
  }

  reset(): void {
    this.targetEnergy = 0;
  }
}
