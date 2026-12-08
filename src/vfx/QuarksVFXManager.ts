import * as THREE from 'three';
import {
  ApplyForce,
  AxisAngleGenerator,
  BatchedRenderer,
  Bezier,
  ColorOverLife,
  ColorRange,
  ConstantColor,
  ConstantValue,
  DonutEmitter,
  Gradient,
  IntervalValue,
  Noise,
  OrbitOverLife,
  ParticleSystem,
  PiecewiseBezier,
  RenderMode,
  Rotation3DOverLife,
  RotationOverLife,
  SizeOverLife,
  SphereEmitter,
  Vector3 as QVector3,
  Vector4 as QVector4
} from 'three.quarks';
import { MagicFactoryConfig } from '../config/defaultConfig';
import { createParticleTextures, ParticleTextureBundle } from './ParticleTextures';

/**
 * High-performance batched particle engine powered by three.quarks (MIT License).
 * Consolidates 7 distinct fairy-tale emitters (BillBoard, StretchedBillBoard, and 3D Mesh shards)
 * into minimal GPU draw calls via BatchedRenderer:
 * - ambientStars: gentle idle starlight around dome & altar
 * - coinTrail: warm golden comet sparks following the rolling Happy Coin
 * - contraptionBurst: crisp localized celebration bursts
 * - convergeStardust: orbiting mango/peach/blue stardust spiraling into altar during charging
 * - burstStreaks: velocity-stretched starlight rays firing in 3 escalating bursts
 * - burstCrystalShards: true 3D tumbling iridescent octahedron crystals in Burst 2 & 3
 * - afterglowDust: dreamy lingering stardust floating around cardSpawnAnchor
 */
export class QuarksVFXManager {
  readonly batchRenderer = new BatchedRenderer();
  readonly group = new THREE.Group();

  private textures: ParticleTextureBundle;
  private systems: ParticleSystem[] = [];
  private materialsToDispose: THREE.Material[] = [];
  private geometriesToDispose: THREE.BufferGeometry[] = [];

  private ambientStars!: ParticleSystem;
  private coinTrail!: ParticleSystem;
  private contraptionBurst!: ParticleSystem;
  private convergeStardust!: ParticleSystem;
  private burstStreaks!: ParticleSystem;
  private burstCrystalShards!: ParticleSystem;
  private afterglowDust!: ParticleSystem;

  private altarPos = new THREE.Vector3(0, 1.62, 2.48);
  private countScale = 1.0;
  private sizeScale = 1.0;

  constructor(config: MagicFactoryConfig, qualityParticleScale: number) {
    this.group.name = 'QuarksVFXManager';
    this.group.add(this.batchRenderer);
    this.textures = createParticleTextures();
    this.altarPos.set(...config.anchors.cardSpawn.position);
    this.countScale = config.animation.particleCountScale * qualityParticleScale;
    this.sizeScale = config.animation.particleSize;

    this.buildSystems();
  }

  private createSpriteMat(map: THREE.Texture, blending: THREE.Blending = THREE.NormalBlending): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      blending,
      depthWrite: false
    });
    this.materialsToDispose.push(mat);
    return mat;
  }

  private buildSystems(): void {
    const starMat = this.createSpriteMat(this.textures.star4, THREE.NormalBlending);
    const streakMat = this.createSpriteMat(this.textures.sparkStreak, THREE.NormalBlending);

    // 1. Ambient Idle Stardust
    this.ambientStars = new ParticleSystem({
      duration: 6,
      looping: true,
      prewarm: true,
      startLife: new IntervalValue(2.4, 4.2),
      startSpeed: new IntervalValue(0.08, 0.22),
      startSize: new IntervalValue(0.038 * this.sizeScale, 0.105 * this.sizeScale),
      startColor: new ColorRange(new QVector4(1.0, 0.84, 0.42, 0.78), new QVector4(1.0, 0.72, 0.84, 0.78)),
      emissionOverTime: new ConstantValue(Math.max(5, Math.round(12 * this.countScale))),
      shape: new SphereEmitter({ radius: 2.3, thickness: 0.9 }),
      material: starMat,
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new ApplyForce(new QVector3(0, 1, 0), new ConstantValue(0.06)),
        new SizeOverLife(new PiecewiseBezier([[new Bezier(0.1, 1.0, 0.85, 0.0), 0]])),
        new RotationOverLife(new IntervalValue(-0.9, 0.9))
      ]
    });
    this.ambientStars.emitter.position.set(0, 2.3, 0.9);
    this.registerSystem(this.ambientStars, true);

    // 2. Rolling Coin Comet Trail (StretchedBillBoard!)
    this.coinTrail = new ParticleSystem({
      duration: 5,
      looping: true,
      startLife: new IntervalValue(0.32, 0.58),
      startSpeed: new IntervalValue(0.15, 0.55),
      startSize: new IntervalValue(0.09 * this.sizeScale, 0.16 * this.sizeScale),
      startColor: new ColorRange(new QVector4(1.0, 0.74, 0.2, 0.95), new QVector4(1.0, 0.92, 0.55, 0.95)),
      emissionOverTime: new ConstantValue(0),
      shape: new SphereEmitter({ radius: 0.12, thickness: 1 }),
      material: streakMat,
      renderMode: RenderMode.StretchedBillBoard,
      rendererEmitterSettings: { speedFactor: 0.35, lengthFactor: 2.2 },
      behaviors: [
        new SizeOverLife(new PiecewiseBezier([[new Bezier(1.0, 0.7, 0.3, 0.0), 0]])),
        new ColorOverLife(
          new Gradient(
            [
              [new QVector3(1.0, 0.88, 0.45), 0],
              [new QVector3(1.0, 0.55, 0.25), 0.7],
              [new QVector3(1.0, 0.65, 0.78), 1]
            ],
            [
              [0.95, 0],
              [0.0, 1]
            ]
          )
        )
      ]
    });
    this.registerSystem(this.coinTrail, false);

    // 3. Localized Contraption Celebration Sparkles
    this.contraptionBurst = new ParticleSystem({
      duration: 2,
      looping: false,
      startLife: new IntervalValue(0.65, 1.15),
      startSpeed: new IntervalValue(0.9, 2.0),
      startSize: new IntervalValue(0.07 * this.sizeScale, 0.15 * this.sizeScale),
      startColor: new ColorRange(new QVector4(1.0, 0.68, 0.14, 1.0), new QVector4(0.38, 0.76, 1.0, 1.0)),
      emissionOverTime: new ConstantValue(0),
      shape: new SphereEmitter({ radius: 0.12, thickness: 1 }),
      material: starMat,
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new ApplyForce(new QVector3(0, -1, 0), new ConstantValue(0.95)),
        new SizeOverLife(new PiecewiseBezier([[new Bezier(0.4, 1.0, 0.6, 0.0), 0]])),
        new RotationOverLife(new IntervalValue(-3.0, 3.0))
      ]
    });
    this.registerSystem(this.contraptionBurst, false);

    // 4. Charging Swirling Stardust (OrbitOverLife + Noise + DonutEmitter!)
    this.convergeStardust = new ParticleSystem({
      duration: 3,
      looping: true,
      startLife: new IntervalValue(0.7, 1.15),
      startSpeed: new IntervalValue(-1.15, -0.55), // Negative speed pulls inward from Donut radius!
      startSize: new IntervalValue(0.14 * this.sizeScale, 0.27 * this.sizeScale),
      startColor: new ColorRange(new QVector4(1.0, 0.72, 0.22, 0.95), new QVector4(1.0, 0.64, 0.78, 0.95)),
      emissionOverTime: new ConstantValue(0),
      shape: new DonutEmitter({ radius: 1.35, donutRadius: 0.28, thickness: 0.9 }),
      material: starMat,
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new OrbitOverLife(new ConstantValue(3.4), new QVector3(0, 1, 0)),
        new Noise(new ConstantValue(2.5), new ConstantValue(0.45)),
        new SizeOverLife(new PiecewiseBezier([[new Bezier(0.25, 1.0, 0.8, 0.0), 0]])),
        new ColorOverLife(
          new Gradient(
            [
              [new QVector3(1.0, 0.78, 0.28), 0],
              [new QVector3(1.0, 0.66, 0.78), 0.55],
              [new QVector3(0.55, 0.82, 1.0), 1]
            ],
            [
              [0.0, 0],
              [0.95, 0.2],
              [0.0, 1]
            ]
          )
        )
      ]
    });
    this.convergeStardust.emitter.position.copy(this.altarPos);
    this.convergeStardust.emitter.rotation.x = Math.PI / 2;
    this.registerSystem(this.convergeStardust, false);

    // 5. Burst Velocity-Stretched Starlight Streaks (StretchedBillBoard!)
    this.burstStreaks = new ParticleSystem({
      duration: 2.5,
      looping: false,
      startLife: new IntervalValue(0.85, 1.55),
      startSpeed: new IntervalValue(0.55, 1.8),
      startSize: new IntervalValue(0.035 * this.sizeScale, 0.095 * this.sizeScale),
      startColor: new ColorRange(new QVector4(1.0, 0.72, 0.18, 1.0), new QVector4(0.45, 0.82, 1.0, 1.0)),
      emissionOverTime: new ConstantValue(0),
      shape: new SphereEmitter({ radius: 0.16, thickness: 0.8 }),
      material: streakMat,
      renderMode: RenderMode.StretchedBillBoard,
      rendererEmitterSettings: { speedFactor: 0.45, lengthFactor: 2.5 },
      behaviors: [
        new ApplyForce(new QVector3(0, -1, 0), new ConstantValue(1.15)),
        new SizeOverLife(new PiecewiseBezier([[new Bezier(0.85, 1.0, 0.45, 0.0), 0]])),
        new ColorOverLife(
          new Gradient(
            [
              [new QVector3(1.0, 0.92, 0.62), 0],
              [new QVector3(1.0, 0.65, 0.78), 0.5],
              [new QVector3(0.52, 0.82, 1.0), 1]
            ],
            [
              [1.0, 0],
              [0.85, 0.55],
              [0.0, 1]
            ]
          )
        )
      ]
    });
    this.burstStreaks.emitter.position.copy(this.altarPos);
    this.registerSystem(this.burstStreaks, false);

    // 6. 3D Tumbling Iridescent Crystal Shards (RenderMode.Mesh!)
    const shardGeo = new THREE.OctahedronGeometry(0.056, 0);
    shardGeo.scale(0.62, 1.45, 0.62);
    this.geometriesToDispose.push(shardGeo);

    const shardMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFD97A'),
      emissive: new THREE.Color('#FF9F38'),
      emissiveIntensity: 0.55,
      roughness: 0.16,
      metalness: 0.15,
      transparent: true,
      opacity: 0.9
    });
    this.materialsToDispose.push(shardMat);

    this.burstCrystalShards = new ParticleSystem({
      duration: 2.8,
      looping: false,
      startLife: new IntervalValue(1.2, 2.2),
      startSpeed: new IntervalValue(0.42, 1.42),
      startSize: new IntervalValue(0.95 * this.sizeScale, 1.75 * this.sizeScale),
      startColor: new ColorRange(new QVector4(1.0, 0.7, 0.2, 1.0), new QVector4(0.38, 0.78, 1.0, 1.0)),
      emissionOverTime: new ConstantValue(0),
      shape: new SphereEmitter({ radius: 0.22, thickness: 0.9 }),
      instancingGeometry: shardGeo,
      material: shardMat,
      renderMode: RenderMode.Mesh,
      behaviors: [
        new ApplyForce(new QVector3(0, -1, 0), new ConstantValue(1.35)),
        new Rotation3DOverLife(new AxisAngleGenerator(new QVector3(0.6, 1.0, 0.4).normalize(), new ConstantValue(5.5))),
        new SizeOverLife(new PiecewiseBezier([[new Bezier(0.4, 1.0, 0.75, 0.0), 0]])),
        new ColorOverLife(
          new Gradient(
            [
              [new QVector3(1.0, 0.85, 0.45), 0],
              [new QVector3(1.0, 0.68, 0.82), 0.5],
              [new QVector3(0.54, 0.84, 1.0), 1]
            ],
            [
              [0.95, 0],
              [0.9, 0.65],
              [0.0, 1]
            ]
          )
        )
      ]
    });
    this.burstCrystalShards.emitter.position.copy(this.altarPos);
    this.registerSystem(this.burstCrystalShards, false);

    // 7. Post-Burst Dreamy Falling Afterglow Stardust
    this.afterglowDust = new ParticleSystem({
      duration: 4,
      looping: true,
      startLife: new IntervalValue(1.8, 2.8),
      startSpeed: new IntervalValue(0.08, 0.24),
      startSize: new IntervalValue(0.18 * this.sizeScale, 0.34 * this.sizeScale),
      startColor: new ConstantColor(new QVector4(1.0, 0.76, 0.24, 0.95)),
      emissionOverTime: new ConstantValue(0),
      shape: new SphereEmitter({ radius: 0.95, thickness: 0.85 }),
      material: starMat,
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new ApplyForce(new QVector3(0, -1, 0), new ConstantValue(0.12)),
        new Noise(new ConstantValue(1.5), new ConstantValue(0.22)),
        new SizeOverLife(new PiecewiseBezier([[new Bezier(0.0, 1.0, 0.7, 0.0), 0]])),
        new ColorOverLife(
          new Gradient(
            [
              [new QVector3(1.0, 0.86, 0.48), 0],
              [new QVector3(1.0, 0.72, 0.84), 0.55],
              [new QVector3(0.65, 0.86, 1.0), 1]
            ],
            [
              [0.0, 0],
              [0.9, 0.25],
              [0.0, 1]
            ]
          )
        )
      ]
    });
    this.afterglowDust.emitter.position.copy(this.altarPos);
    this.registerSystem(this.afterglowDust, false);
  }

  private registerSystem(sys: ParticleSystem, autoPlay: boolean): void {
    this.group.add(sys.emitter);
    this.batchRenderer.addSystem(sys);
    this.systems.push(sys);
    if (!autoPlay) {
      sys.pause();
    }
  }

  applyConfig(config: MagicFactoryConfig, qualityParticleScale: number): void {
    this.altarPos.set(...config.anchors.cardSpawn.position);
    this.countScale = config.animation.particleCountScale * qualityParticleScale;
    this.sizeScale = config.animation.particleSize;
    this.convergeStardust.emitter.position.copy(this.altarPos);
    this.burstStreaks.emitter.position.copy(this.altarPos);
    this.burstCrystalShards.emitter.position.copy(this.altarPos);
    this.afterglowDust.emitter.position.copy(this.altarPos);
  }

  setCoinTrailActive(active: boolean, coinWorldPos?: THREE.Vector3): void {
    if (active && coinWorldPos) {
      this.coinTrail.emitter.position.copy(coinWorldPos);
      this.coinTrail.emissionOverTime = new ConstantValue(Math.max(12, Math.round(28 * this.countScale)));
      this.coinTrail.play();
    } else {
      this.coinTrail.emissionOverTime = new ConstantValue(0);
    }
  }

  emitContraptionBurst(worldPos: THREE.Vector3, count = 24): void {
    this.contraptionBurst.emitter.position.copy(worldPos);
    this.contraptionBurst.play();
    const n = Math.max(8, Math.round(count * this.countScale));
    this.contraptionBurst.emissionState.waitEmiting = 0;
    this.contraptionBurst.emissionBursts = [{ time: 0, count: new ConstantValue(n), cycle: 1, interval: 0, probability: 1 }];
    this.contraptionBurst.restart();
  }

  setChargingActive(active: boolean, intensity01 = 1): void {
    if (active) {
      const rate = Math.max(18, Math.round((28 + intensity01 * 48) * this.countScale));
      this.convergeStardust.emissionOverTime = new ConstantValue(rate);
      this.convergeStardust.play();
    } else {
      this.convergeStardust.emissionOverTime = new ConstantValue(0);
    }
  }

  triggerBurst(tier: 1 | 2 | 3): void {
    this.setChargingActive(false);

    if (tier === 1) {
      const n = Math.max(16, Math.round(32 * this.countScale));
      this.burstStreaks.emissionBursts = [{ time: 0, count: new ConstantValue(n), cycle: 1, interval: 0, probability: 1 }];
      this.burstStreaks.restart();
    } else if (tier === 2) {
      const nStreaks = Math.max(24, Math.round(54 * this.countScale));
      const nShards = Math.max(10, Math.round(24 * this.countScale));
      this.burstStreaks.emissionBursts = [{ time: 0, count: new ConstantValue(nStreaks), cycle: 1, interval: 0, probability: 1 }];
      this.burstStreaks.restart();
      this.burstCrystalShards.emissionBursts = [{ time: 0, count: new ConstantValue(nShards), cycle: 1, interval: 0, probability: 1 }];
      this.burstCrystalShards.restart();
    } else {
      // Grand Burst 3 Climax (balanced crisp golden-pink-blue stars & shards without washing out foreground!)
      const nStreaks = Math.max(8, Math.round(23 * this.countScale));
      const nShards = Math.max(3, Math.round(8 * this.countScale));
      this.burstStreaks.emissionBursts = [{ time: 0, count: new ConstantValue(nStreaks), cycle: 1, interval: 0, probability: 1 }];
      this.burstStreaks.restart();
      this.burstCrystalShards.emissionBursts = [{ time: 0, count: new ConstantValue(nShards), cycle: 1, interval: 0, probability: 1 }];
      this.burstCrystalShards.restart();
    }
  }

  setAfterglowActive(active: boolean): void {
    if (active) {
      this.afterglowDust.emissionOverTime = new ConstantValue(Math.max(10, Math.round(22 * this.countScale)));
      this.afterglowDust.play();
    } else {
      this.afterglowDust.emissionOverTime = new ConstantValue(0);
    }
  }

  update(dt: number): void {
    this.batchRenderer.update(dt);
  }

  reset(): void {
    this.coinTrail.stop();
    this.coinTrail.emissionOverTime = new ConstantValue(0);
    this.contraptionBurst.stop();
    this.convergeStardust.stop();
    this.convergeStardust.emissionOverTime = new ConstantValue(0);
    this.burstStreaks.stop();
    this.burstCrystalShards.stop();
    this.afterglowDust.stop();
    this.afterglowDust.emissionOverTime = new ConstantValue(0);
  }

  dispose(): void {
    for (const s of this.systems) s.dispose();
    for (const m of this.materialsToDispose) m.dispose();
    for (const g of this.geometriesToDispose) g.dispose();
    this.textures.dispose();
  }
}
