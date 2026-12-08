import * as THREE from 'three';
import { MagicFactoryConfig } from '../config/defaultConfig';
import type { CollectorLight } from '../vfx/CollectorProcession';

const COPPER = new THREE.Color('#ffd19b');
const ROSE = new THREE.Color('#ffa5c7');
const MINT = new THREE.Color('#97f0db');
const CREAM = new THREE.Color('#fff4d0');
const APRICOT = new THREE.Color('#ffcf90');
const NIGHT = {
  sky: new THREE.Color('#bac8ff'), ground: new THREE.Color('#a48abb'),
  key: new THREE.Color('#ffe3c1'), fill: new THREE.Color('#a7bcff'),
  rim: new THREE.Color('#b9caff'), core: new THREE.Color('#ffda8b'),
  keyPosition: new THREE.Vector3(-5.8, 6.25, 5.9)
};
const DAY_KEY_POSITION = new THREE.Vector3(-4.9, 7.2, 4.1);
const SNOW_SKY = new THREE.Color('#d7e4ff');
const SNOW_MOON = new THREE.Color('#b9c3ff');

/**
 * 5-point Paradise Toy Lighting Rig + Magic Theater Dimming & Multi-Color Dynamic Lights.
 * Separates warm sunny key from cool sky-blue fill and peach-gold rim,
 * and dims ambient lights smoothly during Magic Charging/Burst so magic VFX pop dramatically.
 */
export class LightingRig {
  readonly group = new THREE.Group();
  readonly hemiLight: THREE.HemisphereLight;
  readonly keyLight: THREE.DirectionalLight;
  readonly fillLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;
  readonly coreLight: THREE.PointLight;
  readonly altarLight: THREE.PointLight;
  readonly magicAccentLight: THREE.PointLight;
  private readonly packingLight: THREE.PointLight;
  private readonly cafeWindowLight: THREE.PointLight;

  private baseKeyIntensity: number;
  private baseFillIntensity: number;
  private baseHemiIntensity: number;
  private baseRimIntensity: number;
  private baseCoreIntensity: number;
  private readonly baseCoreColor: THREE.Color;
  private readonly daylight: {
    sky: THREE.Color; ground: THREE.Color; key: THREE.Color; fill: THREE.Color; rim: THREE.Color;
  };
  private previousNight = -1;
  private previousSnow = -1;
  private twilightDimmingStrength: number;

  private targetDim = 0;
  private currentDim = 0;

  constructor(config: MagicFactoryConfig, shadowMapSize: number) {
    this.group.name = 'LightingRig';
    const L = config.lights;
    this.baseKeyIntensity = L.keyIntensity;
    this.baseFillIntensity = L.fillIntensity;
    this.baseHemiIntensity = L.hemiIntensity;
    this.baseRimIntensity = L.rimIntensity;
    this.baseCoreIntensity = L.coreBaseIntensity;
    this.baseCoreColor = new THREE.Color(L.coreColor);
    this.daylight = {
      sky: new THREE.Color(L.hemiSkyColor), ground: new THREE.Color(L.hemiGroundColor),
      key: new THREE.Color(L.keyColor), fill: new THREE.Color(L.fillColor), rim: new THREE.Color(L.rimColor)
    };
    this.twilightDimmingStrength = L.twilightDimming;

    this.hemiLight = new THREE.HemisphereLight(L.hemiSkyColor, L.hemiGroundColor, L.hemiIntensity);
    this.group.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(L.keyColor, L.keyIntensity);
    this.keyLight.position.set(-4.9, 7.2, 4.1);
    this.keyLight.castShadow = L.shadowsEnabled;
    this.keyLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    this.keyLight.shadow.camera.near = 1.0;
    this.keyLight.shadow.camera.far = 24.0;
    const frustum = 5.4;
    this.keyLight.shadow.camera.left = -frustum;
    this.keyLight.shadow.camera.right = frustum;
    this.keyLight.shadow.camera.top = frustum;
    this.keyLight.shadow.camera.bottom = -frustum;
    this.keyLight.shadow.bias = L.shadowBias;
    this.keyLight.shadow.normalBias = 0.025;
    this.keyLight.shadow.radius = L.shadowRadius;
    this.group.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(L.fillColor, L.fillIntensity);
    this.fillLight.position.set(5.6, 3.6, 4.8);
    this.group.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(L.rimColor, L.rimIntensity);
    this.rimLight.position.set(-2.8, 6.7, -5.6);
    this.group.add(this.rimLight);

    this.coreLight = new THREE.PointLight(L.coreColor, L.coreBaseIntensity, 7.2, 2.0);
    this.coreLight.position.set(0, 2.52, 0);
    this.group.add(this.coreLight);

    this.altarLight = new THREE.PointLight(L.altarColor, 0.25, 9.0, 1.8);
    this.altarLight.position.set(0, 1.62, config.anchors.cardSpawn.position[2] - 0.20);
    this.group.add(this.altarLight);

    // Secondary pastel sky-blue / pink accent light active during magic bursts
    this.magicAccentLight = new THREE.PointLight('#9CD6FF', 0, 8.5, 1.8);
    this.magicAccentLight.position.set(0.85, 2.4, 3.15);
    this.group.add(this.magicAccentLight);

    this.packingLight = new THREE.PointLight('#ffcf90', 0.68, 4.35, 2);
    this.packingLight.position.set(2.94, 1.42, 0.91);
    this.group.add(this.packingLight);

    this.cafeWindowLight = new THREE.PointLight('#ffd19b', 2.0, 3.0, 2.0);
    this.cafeWindowLight.position.set(-4.11, 1.44, -0.60);
    this.group.add(this.cafeWindowLight);
  }

  applyConfig(config: MagicFactoryConfig): void {
    const L = config.lights;
    this.baseKeyIntensity = L.keyIntensity;
    this.baseFillIntensity = L.fillIntensity;
    this.baseHemiIntensity = L.hemiIntensity;
    this.baseRimIntensity = L.rimIntensity;
    this.baseCoreIntensity = L.coreBaseIntensity;
    this.twilightDimmingStrength = L.twilightDimming;

    this.hemiLight.color.set(L.hemiSkyColor);
    this.hemiLight.groundColor.set(L.hemiGroundColor);
    this.keyLight.color.set(L.keyColor);
    this.keyLight.castShadow = L.shadowsEnabled;
    this.keyLight.shadow.radius = L.shadowRadius;
    this.keyLight.shadow.bias = L.shadowBias;
    this.fillLight.color.set(L.fillColor);
    this.rimLight.color.set(L.rimColor);
    this.coreLight.color.set(L.coreColor);
    this.baseCoreColor.set(L.coreColor);
    this.altarLight.color.set(L.altarColor);
    this.altarLight.position.z = config.anchors.cardSpawn.position[2] - 0.20;
    this.daylight.sky.set(L.hemiSkyColor);
    this.daylight.ground.set(L.hemiGroundColor);
    this.daylight.key.set(L.keyColor);
    this.daylight.fill.set(L.fillColor);
    this.daylight.rim.set(L.rimColor);
    this.previousNight = -1;
  }

  setShadowMapSize(size: number): void {
    if (this.keyLight.shadow.mapSize.x === size) return;
    this.keyLight.shadow.mapSize.set(size, size);
    if (this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }
  }

  setTheaterDimming(dim01: number): void {
    this.targetDim = THREE.MathUtils.clamp(dim01, 0, 1);
  }

  /**
   * Modulates theater ambient dimming + dynamic core/altar/accent illumination.
   */
  setMagicDynamics(
    dt: number,
    coreBoost: number,
    altarIntensity: number,
    accentIntensity: number,
    accentHex: string | null,
    idleTime: number,
    workshopMagic: number,
    sideBoost = 0,
    collector?: CollectorLight,
    night = 0,
    snow = 0
  ): void {
    this.currentDim = THREE.MathUtils.lerp(this.currentDim, this.targetDim, Math.min(1, dt * 3.2));
    const dimming = this.twilightDimmingStrength * (1 - night * .47);
    const dimFactor = 1.0 - this.currentDim * dimming;

    if (night !== this.previousNight || snow !== this.previousSnow) {
      this.previousNight = night;
      this.previousSnow = snow;
      this.keyLight.position.copy(DAY_KEY_POSITION).lerp(NIGHT.keyPosition, night);
      this.hemiLight.color.copy(this.daylight.sky).lerp(NIGHT.sky, night);
      this.hemiLight.groundColor.copy(this.daylight.ground).lerp(NIGHT.ground, night);
      this.keyLight.color.copy(this.daylight.key).lerp(NIGHT.key, night);
      this.fillLight.color.copy(this.daylight.fill).lerp(NIGHT.fill, night);
      this.rimLight.color.copy(this.daylight.rim).lerp(NIGHT.rim, night);
      this.hemiLight.color.lerp(SNOW_SKY, snow * .29);
      this.fillLight.color.lerp(SNOW_MOON, snow * (.13 + .26 * night));
    }
    this.keyLight.intensity = this.baseKeyIntensity * (1 - night * .44) * dimFactor * (1 - snow * .08);
    this.hemiLight.intensity = this.baseHemiIntensity * (1 - night * .13) * (1 - this.currentDim * dimming * .75) * (1 + snow * .10);
    this.fillLight.intensity = this.baseFillIntensity * (1 + night * .23 + snow * .14) * (1 - this.currentDim * .35);
    this.rimLight.intensity = this.baseRimIntensity * (1 + night * .09) * (1 + this.currentDim * .25);

    const breath = 0.08 * Math.sin(idleTime * 1.6);
    this.coreLight.intensity = Math.max(0.25, this.baseCoreIntensity * (1 + coreBoost * (1 - night * .22) + night * .42) + breath) + (collector?.core ?? 0)*1.17;
    this.altarLight.intensity = Math.max(0.15, altarIntensity * (1 - night * .14) + breath * .35 + night * .18);
    this.magicAccentLight.intensity = Math.max(0, accentIntensity);
    if (accentHex) this.magicAccentLight.color.set(accentHex);
    this.packingLight.intensity = 0.56 + night * (1.25 + snow * .21) + 0.08 * Math.sin(idleTime * 0.92 + 1.38) + workshopMagic * 0.85 + sideBoost * 1.56 + (collector?.sorter ?? 0)*2.44;
    this.cafeWindowLight.intensity = 1.52 + night * (2.7 + snow * .35) + 0.12 * Math.sin(idleTime * 0.81 + 0.76) + workshopMagic * 0.72 + sideBoost * 1.25 + (collector?.cafe ?? 0)*2.14;
    this.coreLight.color.copy(this.baseCoreColor).lerp(NIGHT.core, night * .44).lerp(CREAM, Math.min(1, (collector?.core ?? 0)*.78));
    this.packingLight.color.copy(APRICOT).lerp(MINT, Math.min(1, (collector?.sorter ?? 0)*.67));
    this.cafeWindowLight.color.copy(COPPER).lerp(ROSE, Math.min(1, (collector?.cafe ?? 0)*.69));
  }

  dispose(): void {
    if (this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
    }
  }
}
