import * as THREE from 'three';
import { MagicFactoryConfig } from '../config/defaultConfig';
import { BLOSSOM_BEATS, BLOSSOM_END, OrangeBlossom } from './OrangeBlossom';
import { QuarksVFXManager } from './QuarksVFXManager';
import { StarlightSpell } from './StarlightSpell';
import { CollectorProcession } from './CollectorProcession';
import { DreamVaultCeremony } from './DreamVaultCeremony';

export class MagicEffects {
  readonly group = new THREE.Group();
  readonly quarks: QuarksVFXManager;
  private readonly blossom = new OrangeBlossom();
  private readonly starlight = new StarlightSpell();
  private readonly procession = new CollectorProcession();
  private readonly dream = new DreamVaultCeremony();
  private readonly light = { well: 0, sides: 0, horizon: 0 };
  private clock = 0;
  private holdAt = 0;
  private density = 1;
  private reducedMotion = false;
  private speed = 1;
  private drawCount: 1 | 3 = 1;
  private collectorCount = 0;
  private dreamGrade: 0 | 2 = 0;
  private nightAmount = 0;
  private reducedFlash = false;

  constructor(config: MagicFactoryConfig, qualityParticleScale: number) {
    this.group.name = 'MagicEffects';
    this.quarks = new QuarksVFXManager(config, qualityParticleScale);
    this.group.add(this.quarks.group, this.blossom.group, this.starlight.group, this.procession.group, this.dream.group);
    this.applyConfig(config, qualityParticleScale);
  }

  applyConfig(config: MagicFactoryConfig, qualityParticleScale: number) {
    this.blossom.group.position.set(...config.anchors.cardSpawn.position);
    this.starlight.group.position.copy(this.blossom.group.position);
    this.procession.setWorkshopAnchor(config.anchors.cardSpawn.position);
    this.dream.setWorkshopAnchor(config.anchors.cardSpawn.position);
    this.density = Math.min(1, qualityParticleScale * config.animation.particleCountScale);
    this.reducedMotion = config.animation.reducedMotion;
    this.speed = Math.max(0.25,config.animation.shockwaveSpeed);
    this.quarks.applyConfig(config,qualityParticleScale);
  }

  setCoinTrailActive(active: boolean, position?: THREE.Vector3) {
    this.quarks.setCoinTrailActive(active, position);
  }

  setDrawCount(count: 1 | 3): void {
    this.drawCount = count;
  }

  setCollectorCount(count: number): void {
    this.collectorCount = count;
  }

  setDreamGrade(grade: 0 | 2): void {
    this.dreamGrade = grade;
  }

  setNightAmount(night: number): void {
    this.nightAmount = night;
  }

  setReducedFlash(reduced: boolean): void {
    this.reducedFlash = reduced;
  }

  get stageLight() {
    return this.light;
  }

  get isDreamCeremony(): boolean {
    return this.dreamGrade > 0;
  }

  get isCollectorTriple(): boolean {
    return this.drawCount === 3 && this.collectorCount > 0 && this.dreamGrade === 0;
  }

  get collectorLighting() {
    if (this.dreamGrade > 0) return this.dream.light;
    return this.isCollectorTriple ? this.procession.light : undefined;
  }

  setCollectorOverture(progress: number): void {
    if (this.dreamGrade > 0) {
      this.clock = -0.74 + 0.74 * THREE.MathUtils.smoothstep(progress, 0.10, 1);
      this.holdAt = this.clock;
      return;
    }
    if (!this.isCollectorTriple) return;
    this.clock = -.62 + .62 * THREE.MathUtils.smoothstep(progress,.12,1);
    this.holdAt = this.clock;
  }

  emitContraptionBurst(position: THREE.Vector3, count = 24) {
    this.quarks.emitContraptionBurst(position,count);
  }

  setChargingProgress(progress: number) {
    this.clock = THREE.MathUtils.clamp(progress,0,1)*BLOSSOM_BEATS.compression;
    this.holdAt = this.clock;
  }

  triggerBurst(tier: 1 | 2 | 3, intensity = 1) {
    this.clock = [BLOSSOM_BEATS.compression,BLOSSOM_BEATS.latch,BLOSSOM_BEATS.open][tier-1];
    this.holdAt = [BLOSSOM_BEATS.latch,BLOSSOM_BEATS.open,BLOSSOM_END][tier-1];
    if(tier===3 && intensity>0.05 && !this.reducedFlash && !this.isCollectorTriple && this.dreamGrade===0) this.quarks.triggerBurst(tier);
  }

  enterCompleteShowcase() {
    this.holdAt = BLOSSOM_END;
    this.quarks.setAfterglowActive(true);
  }

  update(dt: number, _elapsed: number, viewport = 800) {
    this.clock=Math.min(this.holdAt,this.clock+dt*this.speed);
    const calm = this.reducedMotion || this.reducedFlash;
    const limit = this.reducedFlash ? 0.58 : 1;
    if (this.dreamGrade > 0) {
      this.blossom.group.visible = this.starlight.group.visible = this.procession.group.visible = false;
      this.dream.evaluate(this.clock, this.density * limit, this.drawCount, this.dreamGrade, calm, viewport, this.nightAmount);
      this.light.well = this.dream.light.well * limit;
      this.light.sides = this.dream.light.sides * limit;
      this.light.horizon = this.dream.light.horizon * limit;
      this.quarks.update(dt);
      return;
    }
    this.dream.group.visible = false;
    if (this.isCollectorTriple) {
      this.blossom.group.visible = this.starlight.group.visible = false;
      this.procession.evaluate(this.clock, this.density, calm, viewport);
      this.light.well = this.procession.light.well;
      this.light.sides = this.procession.light.sides;
      this.light.horizon = this.procession.light.horizon;
      this.quarks.update(dt);
      return;
    }
    this.procession.group.visible = false;
    this.blossom.evaluate(this.clock, this.density * limit, this.collectorCount ? 0.33 : 0, calm, this.drawCount);
    this.starlight.evaluate(this.clock, this.density, this.drawCount, this.collectorCount, calm, viewport);
    const shine = this.collectorCount
      ? THREE.MathUtils.smoothstep(this.clock, .28, 1.2) * (1 - THREE.MathUtils.smoothstep(this.clock, 2.53, 4.28))
      : 0;
    const source = this.blossom.stageLight;
    this.light.well = (source.well + shine * .43) * limit;
    this.light.sides = (source.sides + shine * (this.drawCount === 3 ? .38 : .14)) * limit;
    this.light.horizon = (source.horizon + shine * .32) * limit;
    this.quarks.update(dt);
  }

  reset() {
    this.clock=this.holdAt=-.65;
    this.blossom.evaluate(0);
    this.starlight.evaluate(0, this.density, 1, 0, false);
    this.procession.evaluate(-.65, this.density, false, 800);
    this.dreamGrade = 0;
    this.dream.evaluate(-0.8, this.density, 1, 0, false, 800, this.nightAmount);
    this.collectorCount = 0;
    this.light.well = this.light.sides = this.light.horizon = 0;
    this.quarks.reset();
  }

  dispose() {
    this.quarks.dispose();
    this.blossom.dispose();
    this.starlight.dispose();
    this.procession.dispose();
    this.dream.dispose();
  }
}
