import type { CollectorParticle } from './CollectorCardThemes';

export type DreamEffectId =
  | 'sakura'
  | 'festival'
  | 'snowfall'
  | 'maple'
  | 'moonlight'
  | 'lantern'
  | 'dragonboat'
  | 'birthday';

export type DreamParticle =
  | CollectorParticle
  | 'petal'
  | 'lantern'
  | 'spark'
  | 'snowflake'
  | 'leaf'
  | 'ember'
  | 'lotus'
  | 'ripple'
  | 'bokeh'
  | 'osmanthus'
  | 'firework'
  | 'water';

export interface DreamCardTheme {
  id: DreamEffectId;
  title: string;
  /** Four colors in order: rim highlight, atmosphere, accent, luminous core. */
  colors: readonly [string, string, string, string];
  shapes: readonly DreamParticle[];
  motion: readonly [x: number, y: number, lift: number, period: number, spin: number];
  burst: {
    spread: number;
    lift: number;
    fall: number;
    stagger: number;
    sweep: number;
  };
  trail: readonly [DreamParticle, DreamParticle];
  soundMotif: {
    label: string;
    notes: readonly number[];
    interval: number;
    tone: 'sine' | 'triangle';
    decay: number;
  };
}

export const DREAM_CARD_THEMES = {
  card_25: {
    id: 'sakura',
    title: '春日花见客',
    colors: ['#ffd6e8', '#ffa8cc', '#ffe6a8', '#fff8fb'],
    shapes: ['petal', 'star', 'petal', 'pearl', 'pin', 'crystal'],
    motion: [26, 12, -32, 1.32, 78],
    burst: { spread: 96, lift: 24, fall: 18, stagger: 20, sweep: 0.45 },
    trail: ['petal', 'pin'],
    soundMotif: { label: '春樱风铃', notes: [72, 74, 79, 84, 86, 91], interval: 0.062, tone: 'sine', decay: 0.72 }
  },
  card_26: {
    id: 'festival',
    title: '夏夜祭典游',
    colors: ['#ffd574', '#ff6e9c', '#7fd4ff', '#fff7db'],
    shapes: ['firework', 'pin', 'firework', 'ribbon', 'crystal', 'spark'],
    motion: [34, 28, 18, 0.96, 86],
    burst: { spread: 118, lift: 32, fall: 14, stagger: 14, sweep: 0.78 },
    trail: ['firework', 'pin'],
    soundMotif: { label: '夏祭烟火钟', notes: [74, 79, 81, 86, 91, 93, 98], interval: 0.048, tone: 'triangle', decay: 0.76 }
  },
  card_27: {
    id: 'snowfall',
    title: '冬雪造梦师',
    colors: ['#dcf3ff', '#8fc6ff', '#c9b3ff', '#ffffff'],
    shapes: ['snowflake', 'crystal', 'pearl', 'pin', 'snowflake', 'star'],
    motion: [18, 12, -28, 1.54, 66],
    burst: { spread: 88, lift: 18, fall: 24, stagger: 24, sweep: -0.32 },
    trail: ['snowflake', 'crystal'],
    soundMotif: { label: '初雪八音盒', notes: [76, 83, 84, 88, 95], interval: 0.088, tone: 'sine', decay: 0.88 }
  },
  card_28: {
    id: 'maple',
    title: '秋叶品茶时',
    colors: ['#ffc47e', '#e57452', '#ffe09b', '#fff5df'],
    shapes: ['leaf', 'ember', 'pearl', 'leaf', 'pin', 'star'],
    motion: [33, 16, -30, 1.38, 108],
    burst: { spread: 90, lift: 20, fall: 28, stagger: 22, sweep: 0.52 },
    trail: ['leaf', 'ember'],
    soundMotif: { label: '秋枫古韵弦', notes: [69, 72, 76, 81, 84, 88], interval: 0.072, tone: 'triangle', decay: 0.68 }
  },
  card_29: {
    id: 'moonlight',
    title: '中秋赏月宴',
    colors: ['#ffe89c', '#98a6ff', '#ffc4df', '#fffce8'],
    shapes: ['osmanthus', 'moon', 'osmanthus', 'pin', 'pearl', 'crystal'],
    motion: [16, 16, 10, 1.48, 24],
    burst: { spread: 84, lift: 22, fall: 6, stagger: 26, sweep: 0.36 },
    trail: ['osmanthus', 'pin'],
    soundMotif: { label: '玉兔望月铃', notes: [72, 76, 79, 83, 88, 91], interval: 0.078, tone: 'sine', decay: 0.86 }
  },
  card_30: {
    id: 'lantern',
    title: '元宵灯会游',
    colors: ['#ffda72', '#ff6454', '#ffa8d2', '#fff7dc'],
    shapes: ['lantern', 'ember', 'star', 'bokeh', 'pin', 'crystal'],
    motion: [20, 12, 64, 1.38, 21],
    burst: { spread: 108, lift: 36, fall: -14, stagger: 16, sweep: 0.64 },
    trail: ['lantern', 'ember'],
    soundMotif: { label: '千灯映宵钟', notes: [72, 74, 79, 81, 84, 91, 96], interval: 0.052, tone: 'triangle', decay: 0.78 }
  },
  card_31: {
    id: 'dragonboat',
    title: '端午竞舟行',
    colors: ['#82f3dc', '#ffda72', '#64c0ff', '#f2ffff'],
    shapes: ['water', 'bubble', 'ripple', 'crystal', 'water', 'pin'],
    motion: [26, 16, 14, 1.02, 32],
    burst: { spread: 102, lift: 24, fall: 12, stagger: 18, sweep: -0.58 },
    trail: ['water', 'ripple'],
    soundMotif: { label: '沧浪水晶铃', notes: [67, 72, 74, 79, 84, 86], interval: 0.064, tone: 'triangle', decay: 0.64 }
  },
  card_32: {
    id: 'birthday',
    title: '生日许愿日',
    colors: ['#ffe282', '#ff80ca', '#9e88ff', '#fffbf0'],
    shapes: ['bokeh', 'pin', 'crystal', 'ribbon', 'bokeh', 'heart'],
    motion: [32, 26, 20, 0.94, 74],
    burst: { spread: 122, lift: 30, fall: 16, stagger: 14, sweep: 0.84 },
    trail: ['bokeh', 'star'],
    soundMotif: { label: '星愿加冕曲', notes: [72, 76, 79, 83, 84, 88, 96], interval: 0.050, tone: 'sine', decay: 0.88 }
  }
} as const satisfies Record<string, DreamCardTheme>;

export type DreamCardId = keyof typeof DREAM_CARD_THEMES;

export function dreamThemeFor(cardId: string): DreamCardTheme | undefined {
  return Object.hasOwn(DREAM_CARD_THEMES, cardId)
    ? DREAM_CARD_THEMES[cardId as DreamCardId]
    : undefined;
}
