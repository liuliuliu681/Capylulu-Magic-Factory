export type CardTier = 'basic' | 'collector' | 'dream';
export type CardRarity = 'R' | 'XR' | 'UR';

export interface HoloLayerTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  visible: boolean;
}

export interface HoloCardLayers {
  bg: HoloLayerTransform;
  sub: HoloLayerTransform;
  frame: HoloLayerTransform;
  foil: HoloLayerTransform;
  emissive: HoloLayerTransform;
  fg: HoloLayerTransform;
}

export interface HoloUrFxParams {
  seasonPreset?: string;
  glowStrength: number;
  glowRadius: number;
  glowMode: number; // 0=steady, 1=breathe, 2=flicker, 3=pulse
  glowSpeed: number;
  particleType: number; // 0..8
  particleDensity: number;
  particleSize: number;
  particleSpeed: number;
  fgSway: number;
  fgSpeed: number;
}

export interface HoloCardParams {
  subScale: number;
  subOffsetX: number;
  subOffsetY: number;
  bgScale: number;
  depth: number;
  subZ: number;
  fgZ?: number;
  shadow: number;
  thickness: number;
  holo: number;
  holoHue: number;
  sparkle: number;
  faceProtect: number;
  useFoil: boolean;
  foilStr: number;
  foilColor: string;
  backHolo: number;
  layers?: HoloCardLayers;
  urFx?: HoloUrFxParams;
}

export interface DetectedContentBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface HoloCardNormalization {
  originalSize: { width: number; height: number } | null;
  detectedContentBox: DetectedContentBox;
  shaderNormRect?: [number, number, number, number];
}

export interface HoloCardFiles {
  bg: string | null;
  sub: string | null;
  frame: string | null;
  foil: string | null;
  emissive?: string | null;
  fg?: string | null;
}

export interface HoloCardConfigEntry {
  index: number;
  id: string;
  folderName: string;
  rarity?: CardRarity | 'SR';
  tuned: boolean;
  files: HoloCardFiles;
  normalization: HoloCardNormalization;
  params: HoloCardParams;
}

export interface HoloGlobalConfig {
  uniformSize: {
    enabled: boolean;
    targetAspect: number;
    fitMode: 'exact' | 'height';
    canonicalSize: { width: number; height: number };
    safeMarginRatio: number;
  };
  cardAspect: number;
  cardBackFile: string;
  useCustomBack: boolean;
  backTransform: {
    scale: number;
    offsetX: number;
    offsetY: number;
  };
}

export interface HoloCardsConfigDocument {
  schemaVersion: string;
  exportedAt: string;
  cardCount: number;
  global: HoloGlobalConfig;
  cards: HoloCardConfigEntry[];
}

export interface CardLayerUrls {
  bg: string | null;
  sub: string | null;
  frame: string | null;
  foil: string | null;
  emissive?: string | null;
  fg?: string | null;
}

export interface CardCatalogItem extends HoloCardConfigEntry {
  tier: CardTier;
  wave: number;
  rarity: CardRarity;
  sourceRarity?: HoloCardConfigEntry['rarity'];
  renderSchema: 'v1' | 'v2';
  renderGlobal: HoloGlobalConfig;
  cardBackUrl: string;
  title: string;
  subtitle: string;
  themeColor: string;
  layerUrls: CardLayerUrls;
  thumbUrl: string;
}

export interface CardCatalog {
  schemaVersion: string;
  global: HoloGlobalConfig;
  cardBackUrl: string;
  cardBackThumbUrl: string;
  cards: CardCatalogItem[];
  byId: Map<string, CardCatalogItem>;
}
