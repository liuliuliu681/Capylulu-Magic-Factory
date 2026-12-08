import * as THREE from 'three';
import type { StartupProgress } from '../core/StartupProgress';
import { MagicFactoryConfig, REWARD_POD_Z } from '../config/defaultConfig';
import { MaterialLibrary } from '../scene/MaterialLibrary';
import { createEnergyConduitShaderMaterial, createMagicRuneShaderMaterial } from '../vfx/MagicShaders';
import { Contraptions } from './Contraptions';
import { DreamDecorations } from './DreamDecorations';
import { createPillBoxGeometry, createPuffyStarGeometry, createRoundedLathe } from './GeometryUtils';
import { HappyCoin } from './HappyCoin';
import { MagicCore } from './MagicCore';
import { RewardPod } from './RewardPod';
import { SpiralTrack } from './SpiralTrack';
import { TangerineCrown } from './TangerineCrown';

/**
 * V2.0 Concept-Faithful Collectible Magic Machine Builder:
 * - Squat, plump rounded base (r = 2.12, y = 0.0..1.06): cream lower skirt + sunny mango drum + cream top rim
 * - Pill-shaped front CAPYLULU nameplate + Dual recessed glowing star side buttons + rear gold emblem
 * - Lush tender-green Lulu Garden Pad at (-2.38, 0.0, 1.32) with sculpted leaves & 5-petal white daisy
 * - Orange reward pod and a fallback crafting stage with a puffy center star and rune glow
 * - Glossy bell-jar crystal glass dome (r = 1.88, y = 1.04..3.72)
 */
export class MachineBuilder {
  readonly root = new THREE.Group();

  readonly crown: TangerineCrown;
  readonly track: SpiralTrack;
  readonly coin: HappyCoin;
  readonly contraptions: Contraptions;
  readonly core: MagicCore;
  readonly decorations: DreamDecorations;
  private readonly rewardPod: RewardPod;
  readonly ready: Promise<unknown>;

  private altarRings: THREE.Mesh[] = [];
  private altarCenterStarMat: THREE.MeshStandardMaterial;
  private sideButtonStarMats: THREE.MeshStandardMaterial[] = [];
  private altarPlinth = new THREE.Group();
  private runeShaderMat: THREE.ShaderMaterial;
  private conduitShaderMat: THREE.ShaderMaterial;
  private meterNeedle = new THREE.Group();
  private domeMesh: THREE.Mesh;
  private domeRimMesh: THREE.Mesh;

  private altarCharge = 0;
  private altarSpinSpeed = 0.25;
  private targetPlinthLift = 0;
  private currentPlinthLift = 0;
  private targetMeterLevel = 0.12;
  private currentMeterLevel = 0.12;

  constructor(
    private readonly materials: MaterialLibrary,
    config: MagicFactoryConfig,
    domeSegments: number,
    startup: StartupProgress
  ) {
    this.root.name = 'CapyluluMagicMachine';

    this.runeShaderMat = createMagicRuneShaderMaterial(
      config.animation.magicPrimaryColor,
      config.animation.magicSecondaryColor
    );
    this.conduitShaderMat = createEnergyConduitShaderMaterial(config.animation.magicPrimaryColor);

    this.altarCenterStarMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFF4BC'),
      emissive: new THREE.Color('#FFB838'),
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.06
    });

    this.buildBase();
    this.buildNameplateAndButtons();
    this.buildLuluGardenPad();
    this.buildEnergyBridge();
    const altar = this.buildCraftingAltar();
    this.rewardPod = new RewardPod(() => { altar.visible = false; }, startup);
    this.root.add(this.rewardPod.group);

    this.crown = new TangerineCrown(materials, startup);
    this.ready = Promise.all([this.crown.ready, this.rewardPod.ready]);
    void this.ready.catch(() => {});
    this.track = new SpiralTrack(materials);
    this.coin = new HappyCoin(materials);
    this.contraptions = new Contraptions(this.track, materials);
    this.core = new MagicCore(materials);
    this.decorations = new DreamDecorations(materials);

    this.root.add(
      this.crown.group,
      this.track.group,
      this.coin.group,
      this.contraptions.group,
      this.core.group,
      this.decorations.group
    );

    const { dome, rim } = this.buildGlassDome(domeSegments);
    this.domeMesh = dome;
    this.domeRimMesh = rim;
    this.root.add(this.domeMesh, this.domeRimMesh);
  }

  private buildBase(): void {
    const baseGroup = new THREE.Group();
    baseGroup.name = 'MainBase';

    // 1. Low Flared Cream-White Footing Skirt (y = 0.0..0.24, r = 2.14)
    const creamSkirtProfile: [number, number][] = [
      [0.0, 0.0],
      [1.92, 0.0],
      [2.042, 0.04],
      [2.13, 0.125],
      [2.135, 0.18],
      [2.10, 0.23],
      [2.02, 0.257],
      [0.0, 0.24]
    ];
    const creamSkirt = new THREE.Mesh(createRoundedLathe(creamSkirtProfile, 64), this.materials.creamEnamel);
    creamSkirt.castShadow = true;
    creamSkirt.receiveShadow = true;
    baseGroup.add(creamSkirt);

    // Subtle pastel blush pinstripe around bottom rim (y = 0.09)
    const pinkTrim = new THREE.Mesh(new THREE.TorusGeometry(2.13, 0.016, 10, 72), this.materials.peachBlushVinyl);
    pinkTrim.rotation.x = Math.PI / 2;
    pinkTrim.position.y = 0.09;
    baseGroup.add(pinkTrim);

    // 2. Plump Sunny-Mango Main Waist Drum (y = 0.22..0.88, r = 2.04)
    const mangoDrumProfile: [number, number][] = [
      [1.99, 0.22],
      [2.055, 0.30],
      [2.097, 0.43],
      [2.100, 0.57],
      [2.075, 0.73],
      [2.028, 0.828],
      [1.98, 0.88]
    ];
    const mangoDrum = new THREE.Mesh(createRoundedLathe(mangoDrumProfile, 72, 32), this.materials.mangoEnamel);
    mangoDrum.castShadow = true;
    mangoDrum.receiveShadow = true;
    baseGroup.add(mangoDrum);

    // 3. Smooth Beveled Cream Dome-Seating Collar (y = 0.86..1.06, r = 2.04 -> 1.88)
    const upperCollarProfile: [number, number][] = [
      [1.92, 0.86],
      [2.04, 0.92],
      [2.03, 1.01],
      [1.92, 1.06],
      [1.76, 1.06],
      [1.68, 1.02],
      [0.0, 1.02]
    ];
    const upperCollar = new THREE.Mesh(createRoundedLathe(upperCollarProfile, 64), this.materials.creamEnamel);
    upperCollar.castShadow = true;
    upperCollar.receiveShadow = true;
    baseGroup.add(upperCollar);

    // Delicate Satin Gold Rim Piping
    const lowerGoldTrim = new THREE.Mesh(new THREE.TorusGeometry(2.032, 0.016, 10, 72), this.materials.champagneGold);
    lowerGoldTrim.rotation.x = Math.PI / 2;
    lowerGoldTrim.position.y = 0.24;
    baseGroup.add(lowerGoldTrim);

    const upperGoldTrim = new THREE.Mesh(new THREE.TorusGeometry(1.91, 0.028, 14, 72), this.materials.champagneGold);
    upperGoldTrim.rotation.x = Math.PI / 2;
    upperGoldTrim.position.y = 1.05;
    baseGroup.add(upperGoldTrim);

    // Subtle warm LED band tucked cleanly under the cream upper collar (y = 0.88)
    const ledBand = new THREE.Mesh(new THREE.TorusGeometry(2.01, 0.015, 10, 72), this.materials.ledBandMat);
    ledBand.rotation.x = Math.PI / 2;
    ledBand.position.y = 0.87;
    baseGroup.add(ledBand);

    // Interior Deck Surface inside Glass Dome (y = 1.04)
    const innerDeck = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.035, 56), this.materials.creamEnamel);
    innerDeck.position.y = 1.04;
    innerDeck.receiveShadow = true;
    baseGroup.add(innerDeck);

    // Recessed sockets sit beneath the moving rail and only catch highlights at the glass edge.
    const deckPiping = new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.013, 8, 80), this.materials.brushedGold);
    deckPiping.rotation.x = Math.PI / 2;
    deckPiping.position.y = 1.062;
    baseGroup.add(deckPiping);
    const sockets = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.044, 0.051, 0.022, 12), this.materials.brushedGold, 12);
    const diodes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.024, 12, 9), this.materials.ledBandMat, sockets.count);
    const socketPose = new THREE.Object3D();
    for (let i = 0; i < sockets.count; i++) {
      const angle = (i + 0.5) * Math.PI * 2 / sockets.count;
      socketPose.position.set(Math.cos(angle) * 1.68, 1.065, Math.sin(angle) * 1.68);
      socketPose.updateMatrix();
      sockets.setMatrixAt(i, socketPose.matrix);
      socketPose.position.y += 0.016;
      socketPose.updateMatrix();
      diodes.setMatrixAt(i, socketPose.matrix);
    }
    baseGroup.add(sockets, diodes);

    this.root.add(baseGroup);
  }

  private buildNameplateAndButtons(): void {
    // 1. Rounded Pill CAPYLULU Brand Plaque at front-center (0, 0.56, 2.04)
    const plaqueGroup = new THREE.Group();
    plaqueGroup.position.set(0, 0.56, 2.108);

    const outerGold = new THREE.Mesh(
      createPillBoxGeometry(1.18, 0.34, 0.045, 0.018),
      this.materials.champagneGold
    );
    outerGold.castShadow = true;
    plaqueGroup.add(outerGold);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.28), this.materials.nameplateMat);
    face.position.z = 0.041;
    plaqueGroup.add(face);
    this.root.add(plaqueGroup);

    // 2. Dual Recessed Glowing Star Medallion Buttons flanking the nameplate (concept front detail!)
    const starAngles = [Math.PI * 0.3, Math.PI * 0.7]; // front-right & front-left (centered nicely on yellow drum)
    for (const a of starAngles) {
      const bx = Math.cos(a) * 2.104;
      const bz = Math.sin(a) * 2.104;
      const btnGroup = new THREE.Group();
      btnGroup.position.set(bx, 0.56, bz);
      btnGroup.rotation.y = Math.atan2(bx, bz);

      const outerCream = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.25, 0.06, 28),
        this.materials.creamEnamel
      );
      outerCream.rotation.x = Math.PI / 2;
      outerCream.castShadow = true;
      btnGroup.add(outerCream);

      const goldRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.02, 12, 32), this.materials.champagneGold);
      goldRing.position.z = 0.03;
      btnGroup.add(goldRing);

      const starMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#FFDD68'),
        emissive: new THREE.Color('#FFA21E'),
        emissiveIntensity: 0.95,
        roughness: 0.16
      });
      this.sideButtonStarMats.push(starMat);
      const starBadge = new THREE.Mesh(createPuffyStarGeometry(5, 0.165, 0.078, 0.045, 4, 4), starMat);
      starBadge.position.z = 0.026;
      btnGroup.add(starBadge);

      this.root.add(btnGroup);
    }

    // 3. Cute Compact HAPPY METER on right-side flank (x = 1.98, y = 0.56, z = 0.45)
    const meterGroup = new THREE.Group();
    meterGroup.position.set(2.06, 0.56, 0.46);
    meterGroup.rotation.y = Math.atan2(1.98, 0.45);

    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.09, 28), this.materials.dreamBlueEnamel);
    housing.rotation.x = Math.PI / 2;
    housing.castShadow = true;
    meterGroup.add(housing);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.016, 10, 28), this.materials.champagneGold);
    rim.position.z = 0.046;
    meterGroup.add(rim);

    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.19, 28), this.materials.meterDialMat);
    dial.position.z = 0.05;
    meterGroup.add(dial);

    this.meterNeedle.position.set(0, -0.015, 0.056);
    const needleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.13, 0.01), this.materials.tangerineVinyl);
    needleMesh.position.y = 0.055;
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.016, 14), this.materials.champagneGold);
    pin.rotation.x = Math.PI / 2;
    this.meterNeedle.add(needleMesh, pin);
    meterGroup.add(this.meterNeedle);
    this.root.add(meterGroup);

    // 4. Rear Decorative Cream & Gold Back Panel (for smooth 360° orbit completeness)
    const backPlate = new THREE.Mesh(
      createPillBoxGeometry(0.84, 0.26, 0.04, 0.014),
      this.materials.creamEnamel
    );
    backPlate.position.set(0, 0.56, -2.103);
    backPlate.rotation.y = Math.PI;
    this.root.add(backPlate);
  }

  /**
   * Lush Rounded Grassy Garden Mound at (-2.38, 0.0, 1.32) for the real Capylulu Statue.
   * Features soft tender-leaf-green lawn dome, cream pebble base trim, 2 curved green leaves,
   * and 1 cute 5-petal white daisy with sunny mango center (directly matching Concept Image 1!).
   */
  private buildLuluGardenPad(): void {
    const pad = new THREE.Group();
    pad.name = 'LuluStatueTerrace';
    pad.position.set(-2.38, 0.0, 1.32);

    // Subtle cream stone base ring
    const stoneRim = new THREE.Mesh(
      createRoundedLathe(
        [
          [0.0, 0.0],
          [0.95, 0.0],
          [0.99, 0.04],
          [0.96, 0.09],
          [0.0, 0.09]
        ],
        44
      ),
      this.materials.creamEnamel
    );
    stoneRim.castShadow = true;
    stoneRim.receiveShadow = true;
    pad.add(stoneRim);

    // Plush tender-leaf-green grassy mound top (surface rests at y = 0.22!)
    const lawnProfile: [number, number][] = [
      [0.0, 0.06],
      [0.93, 0.06],
      [0.95, 0.13],
      [0.86, 0.19],
      [0.64, 0.225],
      [0.0, 0.225]
    ];
    const lawn = new THREE.Mesh(createRoundedLathe(lawnProfile, 44), this.materials.leafMatte);
    lawn.castShadow = true;
    lawn.receiveShadow = true;
    pad.add(lawn);

    // 3 Stylized Layered Leaves behind Lulu + 1 cute front-left daisy (matching Concept Image 1!)
    const leafGeo = new THREE.SphereGeometry(0.2, 12, 10);
    leafGeo.scale(0.88, 0.28, 1.65);
    const leafA = new THREE.Mesh(leafGeo, this.materials.leafMatte);
    leafA.position.set(-0.6, 0.32, -0.36);
    leafA.rotation.set(0.45, 0.48, 0.32);
    leafA.castShadow = true;
    const leafB = new THREE.Mesh(leafGeo, this.materials.leafMatte);
    leafB.scale.setScalar(0.84);
    leafB.position.set(-0.74, 0.26, 0.04);
    leafB.rotation.set(0.28, -0.28, 0.48);
    leafB.castShadow = true;
    const leafC = new THREE.Mesh(leafGeo, this.materials.leafMatte);
    leafC.scale.setScalar(0.75);
    leafC.position.set(-0.34, 0.3, -0.56);
    leafC.rotation.set(0.48, 0.92, 0.22);
    leafC.castShadow = true;
    pad.add(leafA, leafB, leafC);

    // Cute 5-petal cream-white daisy flower on front-left edge of mound
    const daisy = new THREE.Group();
    daisy.position.set(-0.56, 0.21, 0.56);
    daisy.rotation.set(0.32, 0.2, 0.18);
    const dPetalGeo = new THREE.SphereGeometry(0.062, 10, 8);
    dPetalGeo.scale(0.95, 0.45, 1.35);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const dp = new THREE.Mesh(dPetalGeo, this.materials.creamEnamel);
      dp.position.set(Math.cos(a) * 0.072, 0, Math.sin(a) * 0.072);
      dp.rotation.y = -a + Math.PI * 0.5;
      dp.castShadow = true;
      daisy.add(dp);
    }
    const dCenter = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), this.materials.mangoEnamel);
    dCenter.position.y = 0.015;
    daisy.add(dCenter);
    pad.add(daisy);

    this.root.add(pad);
  }

  private buildEnergyBridge(): void {
    const bridge = new THREE.Group();
    bridge.name = 'EnergyConduitBridge';

    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.22, 1.84),
      new THREE.Vector3(0, 0.24, 2.24),
      new THREE.Vector3(0, 0.2, REWARD_POD_Z - 0.63)
    ]);
    const spine = new THREE.Mesh(new THREE.TubeGeometry(spineCurve, 10, 0.16, 12, false), this.materials.creamEnamel);
    spine.scale.set(1.4, 0.5, 1);
    spine.castShadow = true;
    spine.receiveShadow = true;
    bridge.add(spine);

    for (const side of [-0.14, 0.14]) {
      const railCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side, 0.29, 1.8),
        new THREE.Vector3(side, 0.3, 2.18),
        new THREE.Vector3(side, 0.26, REWARD_POD_Z - 0.64)
      ]);
      const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 10, 0.022, 8, false), this.conduitShaderMat);
      bridge.add(rail);
    }

    this.root.add(bridge);
  }

  /**
   * Fallback crafting stage used until the reward pod loads.
   * - Clean chunky cream bottom drum + pastel peach upper collar + dreamy lavender-blue top surface
   * - Large glowing puffy 5-point star inlay right at center + subtle concentric GLSL rune glow
   * - 6 tiny pearl studs around the peach collar (zero sharp/cluttered mechanical flaps!)
   */
  private buildCraftingAltar(): THREE.Group {
    const altar = new THREE.Group();
    altar.name = 'CraftingAltar';
    altar.position.z = REWARD_POD_Z - 0.02;

    // 1. Cream Lower Macaron Cushion Drum (r = 1.18, y = 0..0.28)
    const lowerProfile: [number, number][] = [
      [0.0, 0.0],
      [1.12, 0.0],
      [1.18, 0.08],
      [1.18, 0.22],
      [1.08, 0.29],
      [0.0, 0.29]
    ];
    const lowerDrum = new THREE.Mesh(createRoundedLathe(lowerProfile, 56), this.materials.creamEnamel);
    lowerDrum.castShadow = true;
    lowerDrum.receiveShadow = true;
    altar.add(lowerDrum);

    // Delicate gold piping around waist
    const waistGold = new THREE.Mesh(new THREE.TorusGeometry(1.13, 0.018, 10, 56), this.materials.champagneGold);
    waistGold.rotation.x = Math.PI / 2;
    waistGold.position.y = 0.26;
    altar.add(waistGold);

    // 2. Soft Pastel Peach Upper Collar (r = 1.06, y = 0.25..0.38)
    const upperProfile: [number, number][] = [
      [0.0, 0.25],
      [1.05, 0.25],
      [1.08, 0.32],
      [1.02, 0.39],
      [0.88, 0.4],
      [0.0, 0.38]
    ];
    const upperCollar = new THREE.Mesh(createRoundedLathe(upperProfile, 56), this.materials.peachBlushVinyl);
    upperCollar.castShadow = true;
    upperCollar.receiveShadow = true;
    altar.add(upperCollar);

    // 3. Recessed Pastel Lavender-Blue Top Stage Disc (y = 0.385)
    const dishDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.89, 0.89, 0.02, 52),
      this.materials.softLavenderEnamel
    );
    dishDisc.position.y = 0.385;
    dishDisc.receiveShadow = true;
    altar.add(dishDisc);

    // Outer Satin Gold Stage Trim + 6 tiny pearl studs around peach collar
    const topGoldRim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.022, 12, 56), this.materials.champagneGold);
    topGoldRim.rotation.x = Math.PI / 2;
    topGoldRim.position.y = 0.4;
    altar.add(topGoldRim);

    const studGeo = new THREE.SphereGeometry(0.036, 10, 8);
    const studs = new THREE.InstancedMesh(studGeo, this.materials.creamEnamel, 6);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      dummy.position.set(Math.cos(a) * 1.07, 0.32, Math.sin(a) * 1.07);
      dummy.updateMatrix();
      studs.setMatrixAt(i, dummy.matrix);
    }
    studs.instanceMatrix.needsUpdate = true;
    altar.add(studs);

    // 4. Concentric Glowing Magic Rune Disc + 2 Rotating Gold Light Rings
    const runeDisc = new THREE.Mesh(new THREE.CircleGeometry(0.88, 48), this.runeShaderMat);
    runeDisc.rotation.x = -Math.PI / 2;
    runeDisc.position.y = 0.402;
    altar.add(runeDisc);

    const ringRadii = [0.78, 0.6];
    ringRadii.forEach((r, idx) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.015, 10, 56),
        idx === 0 ? this.materials.champagneGold : this.materials.creamEnamel
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.404;
      altar.add(ring);
      this.altarRings.push(ring);
    });

    // 5. Center Elevating Plinth featuring Large Glowing Puffy 5-Point Star Inlay!
    this.altarPlinth.position.y = 0.39;
    const centerStar = new THREE.Mesh(
      createPuffyStarGeometry(5, 0.48, 0.24, 0.06, 6, 5),
      this.altarCenterStarMat
    );
    centerStar.rotation.x = -Math.PI / 2;
    centerStar.position.y = 0.018;
    this.altarPlinth.add(centerStar);
    altar.add(this.altarPlinth);

    this.root.add(altar);
    return altar;
  }

  private buildGlassDome(segments: number): { dome: THREE.Mesh; rim: THREE.Mesh } {
    // Graceful bell-jar profile (r = 1.88 from y = 1.04..2.35, doming smoothly to r = 0.74 at y = 3.72)
    const pts: [number, number][] = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = THREE.MathUtils.lerp(1.04, 3.72, t);
      let r = 1.88;
      if (y > 2.35) {
        const nt = THREE.MathUtils.clamp((y - 2.35) / 1.37, 0, 1);
        r = THREE.MathUtils.lerp(1.88, 0.74, nt * nt * (1.28 - 0.28 * nt));
      }
      pts.push([r, y]);
    }
    const domeGeo = createRoundedLathe(pts, segments);
    const dome = new THREE.Mesh(domeGeo, this.materials.domeGlass);
    dome.name = 'DreamGlassDome';
    dome.renderOrder = 10;

    const rimPts: [number, number][] = pts.map(([r, y]) => [Math.max(0.7, r - 0.014), y]);
    const rimGeo = createRoundedLathe(rimPts, segments);
    const rim = new THREE.Mesh(rimGeo, this.materials.domeRimFresnel);
    rim.name = 'DreamGlassDomeRim';
    rim.renderOrder = 11;

    // Subtle lower curved glass-wall thickness ring at seating collar (y = 1.07)
    const baseWallRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.86, 0.022, 10, segments),
      this.materials.domeRimFresnel
    );
    baseWallRing.rotation.x = Math.PI / 2;
    baseWallRing.position.y = 1.07;
    rim.add(baseWallRing);

    return { dome, rim };
  }

  setMagicColors(primaryHex: string, secondaryHex: string): void {
    this.runeShaderMat.uniforms.uColorPrimary.value.set(primaryHex);
    this.runeShaderMat.uniforms.uColorSecondary.value.set(secondaryHex);
    this.conduitShaderMat.uniforms.uColor.value.set(primaryHex);
  }

  setRewardOpen(progress: number): void {
    this.rewardPod.setOpen(THREE.MathUtils.clamp(progress, 0, 1));
  }

  setPodSeamAccent(mix01: number, radiant = false): void {
    this.rewardPod.setSeamAccent(mix01, radiant);
  }

  setAltarState(opts: {
    charge01: number;
    burstFlash?: number;
    petalOpen01: number;
    plinthLift01: number;
    meter01: number;
    spinSpeed?: number;
  }): void {
    this.altarCharge = opts.charge01;
    this.rewardPod.setCharge(opts.charge01);
    this.runeShaderMat.uniforms.uCharge.value = opts.charge01;
    this.runeShaderMat.uniforms.uBurst.value = opts.burstFlash ?? 0;
    this.conduitShaderMat.uniforms.uEnergy.value = opts.charge01;
    this.targetPlinthLift = opts.plinthLift01;
    this.targetMeterLevel = opts.meter01;
    if (opts.spinSpeed !== undefined) this.altarSpinSpeed = opts.spinSpeed;
  }

  update(dt: number, elapsed: number, isIdle: boolean): void {
    this.crown.update(elapsed, isIdle);
    this.track.updateIdlePulse(elapsed);
    this.contraptions.update(dt);
    this.core.update(dt, elapsed);
    this.decorations.update(dt, elapsed, this.altarCharge);

    this.runeShaderMat.uniforms.uTime.value = elapsed;
    this.conduitShaderMat.uniforms.uTime.value = elapsed;

    this.currentPlinthLift = THREE.MathUtils.lerp(this.currentPlinthLift, this.targetPlinthLift, Math.min(1, dt * 4.5));
    this.currentMeterLevel = THREE.MathUtils.lerp(this.currentMeterLevel, this.targetMeterLevel, Math.min(1, dt * 5.5));

    this.altarRings[0].rotation.z += this.altarSpinSpeed * dt;
    this.altarRings[1].rotation.z -= this.altarSpinSpeed * 1.45 * dt;

    this.altarPlinth.position.y = 0.39 + this.currentPlinthLift * 0.04;
    const starPulse = 0.72 + this.altarCharge * 1.35 + (isIdle ? 0.16 * Math.sin(elapsed * 2.2) : 0);
    this.altarCenterStarMat.emissiveIntensity = starPulse;

    for (const mat of this.sideButtonStarMats) {
      mat.emissiveIntensity = starPulse * 0.88;
    }

    const needleJitter = this.altarCharge > 0.2 ? Math.sin(elapsed * 18) * 0.04 * this.altarCharge : 0;
    this.meterNeedle.rotation.z = THREE.MathUtils.lerp(1.15, -1.15, this.currentMeterLevel) + needleJitter;
  }

  reset(): void {
    this.crown.reset();
    this.setRewardOpen(0);
    this.rewardPod.setSeamAccent(0, false);
    this.track.reset();
    this.coin.resetHidden();
    this.contraptions.reset();
    this.core.reset();
    this.decorations.reset();
    this.setAltarState({
      charge01: 0,
      burstFlash: 0,
      petalOpen01: 0.1,
      plinthLift01: 0,
      meter01: 0.12,
      spinSpeed: 0.25
    });
  }

  dispose(): void {
    this.rewardPod.dispose();
    this.crown.dispose();
    this.runeShaderMat.dispose();
    this.conduitShaderMat.dispose();
    this.altarCenterStarMat.dispose();
    for (const m of this.sideButtonStarMats) m.dispose();
    this.decorations.dispose();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
      }
    });
  }
}
