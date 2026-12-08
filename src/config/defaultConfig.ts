export type ToneMappingMode = 'ACESFilmic' | 'AgX' | 'Neutral';
export type GlassMode = 'crystal' | 'transmission';
export type CameraPresetName = 'default' | 'front' | 'altar' | 'crown';

export interface AnchorTransformConfig {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
}

export interface MagicFactoryConfig {
  camera: {
    defaultPosition: [number, number, number];
    defaultTarget: [number, number, number];
    frontPosition: [number, number, number];
    frontTarget: [number, number, number];
    altarPosition: [number, number, number];
    altarTarget: [number, number, number];
    crownPosition: [number, number, number];
    crownTarget: [number, number, number];
    fov: number;
    pushInSpeed: number;
  };
  lights: {
    keyColor: string;
    keyIntensity: number;
    fillColor: string;
    fillIntensity: number;
    rimColor: string;
    rimIntensity: number;
    hemiSkyColor: string;
    hemiGroundColor: string;
    hemiIntensity: number;
    coreColor: string;
    coreBaseIntensity: number;
    altarColor: string;
    envMapIntensity: number;
    exposure: number;
    toneMapping: ToneMappingMode;
    shadowsEnabled: boolean;
    shadowRadius: number;
    shadowBias: number;
    twilightDimming: number;
  };
  materials: {
    goldMetalness: number;
    goldRoughness: number;
    enamelColor: string;
    accentColor: string;
    enamelRoughness: number;
    glassMode: GlassMode;
    glassOpacity: number;
    glassTransmission: number;
    glassIor: number;
    glassThickness: number;
    glassRoughness: number;
  };
  bloom: {
    enabled: boolean;
    strength: number;
    threshold: number;
    radius: number;
  };
  animation: {
    coinSpeed: number;
    trackGlowIntensity: number;
    contraptionTempo: number;
    coreIdleSpeed: number;
    coreChargeSpeed: number;
    chargeDuration: number;
    burst1Time: number;
    burst1Intensity: number;
    burst2Time: number;
    burst2Intensity: number;
    burst3Time: number;
    burst3Intensity: number;
    shockwaveSpeed: number;
    particleCountScale: number;
    particleSize: number;
    magicPrimaryColor: string;
    magicSecondaryColor: string;
    reducedMotion: boolean;
  };
  anchors: {
    showDebugGuides: boolean;
    luluStatue: AnchorTransformConfig & {
      modelUrl: string;
      idleHop: boolean;
    };
    cardSpawn: {
      position: [number, number, number];
      rotation: [number, number, number];
      width: number;
      height: number;
      riseHeight: number;
    };
  };
}

export const REWARD_POD_Z = 3.29;
export const REWARD_LID_OPEN_RAD = 1.39;
export const REWARD_LID_LIFT = 0.060;
export const REWARD_LID_LIFT_RATE = 3.8;

export function getRewardLidLift(progress: number): number {
  const camTravel = Math.max(0, 1 - progress * REWARD_LID_LIFT_RATE);
  return REWARD_LID_LIFT * (1 - camTravel * camTravel);
}

export const DEFAULT_CONFIG: MagicFactoryConfig = {
  camera: {
    defaultPosition: [0.85, 3.21, 11.42],
    defaultTarget: [0, 2.24, 0.55],
    frontPosition: [0.0, 6.20, 17.65],
    frontTarget: [0.0, 1.94, 0.15],
    altarPosition: [1.15, 2.83, 7.30],
    altarTarget: [0.25, 1.37, 2.78],
    crownPosition: [1.15, 4.95, 3.95],
    crownTarget: [0.0, 4.3, 0.28],
    fov: 36,
    pushInSpeed: 1.0
  },
  lights: {
    keyColor: '#FFF1D4',
    keyIntensity: 2.24,
    fillColor: '#BCDDFE',
    fillIntensity: 0.42,
    rimColor: '#FFD58E',
    rimIntensity: 1.32,
    hemiSkyColor: '#C3DCFF',
    hemiGroundColor: '#9A5D49',
    hemiIntensity: 0.52,
    coreColor: '#FFB030',
    coreBaseIntensity: 0.65,
    altarColor: '#FFC864',
    envMapIntensity: 0.56,
    exposure: 0.93,
    toneMapping: 'Neutral',
    shadowsEnabled: true,
    shadowRadius: 4,
    shadowBias: -0.0004,
    twilightDimming: 0.56
  },
  materials: {
    goldMetalness: 0.72,
    goldRoughness: 0.27,
    enamelColor: '#FFF1D6',
    accentColor: '#FF7E1A',
    enamelRoughness: 0.24,
    glassMode: 'crystal',
    glassOpacity: 0.07,
    glassTransmission: 0.92,
    glassIor: 1.46,
    glassThickness: 0.16,
    glassRoughness: 0.03
  },
  bloom: {
    enabled: true,
    strength: 0.20,
    threshold: 1.44,
    radius: 0.55
  },
  animation: {
    coinSpeed: 1.0,
    trackGlowIntensity: 2.0,
    contraptionTempo: 1.0,
    coreIdleSpeed: 0.55,
    coreChargeSpeed: 3.6,
    chargeDuration: 1.85,
    burst1Time: 0.0,
    burst1Intensity: 0.92,
    burst2Time: 0.65,
    burst2Intensity: 1.18,
    burst3Time: 1.32,
    burst3Intensity: 1.48,
    shockwaveSpeed: 1.0,
    particleCountScale: 1.0,
    particleSize: 1.0,
    magicPrimaryColor: '#FFB636',
    magicSecondaryColor: '#FF8FB4',
    reducedMotion: false
  },
  anchors: {
    showDebugGuides: false,
    luluStatue: {
      modelUrl: './assets/lulu/capylulu_statue.glb',
      position: [-2.38, 0.22, 1.32],
      rotation: [0, 0.36, 0],
      scale: 1.56,
      idleHop: true
    },
    cardSpawn: {
      position: [0.0, 0.64, REWARD_POD_Z + 0.03],
      rotation: [0, 0, 0],
      width: 0.92,
      height: 1.24,
      riseHeight: 0.55
    }
  }
};

export function cloneDefaultConfig(): MagicFactoryConfig {
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as MagicFactoryConfig;
}
