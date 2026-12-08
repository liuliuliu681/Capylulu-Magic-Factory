export type CollectorEffectId = 'constellation' | 'balloon' | 'lullaby' | 'tidal' | 'storybook' | 'overture' | 'bakery' | 'ribbons' |
  'campfire' | 'hot-spring' | 'harvest' | 'woodland' | 'stage' | 'painting' | 'fishing' | 'tea-garden';
export type CollectorParticle = 'comet' | 'star' | 'pin' | 'crystal' | 'cloud' | 'balloon' | 'moon' | 'bubble' |
  'drop' | 'pearl' | 'page' | 'note' | 'beat' | 'steam' | 'crumb' | 'ribbon' | 'heart' | 'confetti' |
  'ember' | 'ripple' | 'sprout' | 'leaf' | 'ticket' | 'paint' | 'bobber' | 'rose';

export interface CollectorCardTheme {
  id: CollectorEffectId;
  title: string;
  colors: readonly [string, string, string, string];
  shapes: readonly CollectorParticle[];
  motion: readonly [x: number, y: number, lift: number, period: number, spin: number];
  burst: {
    spread: number;
    lift: number;
    fall: number;
    stagger: number;
    sweep: number;
  };
  trail: readonly [CollectorParticle, CollectorParticle];
  soundMotif: {
    label: string;
    notes: readonly number[];
    interval: number;
    tone: 'sine' | 'triangle';
    decay: number;
  };
}

/** Four colors in order: rim highlight, atmosphere, accent and luminous neutral. */
export const COLLECTOR_CARD_THEMES = {
  card_17: {
    id: 'constellation', title: '星愿守护者',
    colors: ['#ffc774', '#9e8cff', '#8ccbff', '#fff5c5'],
    shapes: ['comet', 'pin', 'star', 'crystal', 'pearl', 'pin'],
    motion: [34, 24, 0, 1, 64],
    burst: { spread: 98, lift: 3, fall: 16, stagger: 20, sweep: .53 },
    trail: ['comet', 'pin'],
    soundMotif: { label: '星弧钟琴', notes: [76, 83, 88, 90, 95], interval: .057, tone: 'sine', decay: .68 }
  },
  card_18: {
    id: 'balloon', title: '云端探险家',
    colors: ['#ffd177', '#ffa598', '#91deef', '#fff5db'],
    shapes: ['balloon', 'cloud', 'pearl', 'pin', 'cloud', 'star'],
    motion: [24, 13, 20, 1.17, 19],
    burst: { spread: 77, lift: 34, fall: -21, stagger: 25, sweep: .6 },
    trail: ['cloud', 'balloon'],
    soundMotif: { label: '乘风木管', notes: [69, 74, 78, 81, 86], interval: .074, tone: 'triangle', decay: .48 }
  },
  card_19: {
    id: 'lullaby', title: '甜梦晚安',
    colors: ['#ffdb9a', '#aaa3ff', '#e2a7eb', '#fff5d9'],
    shapes: ['moon', 'star', 'cloud', 'pearl', 'pin', 'pearl'],
    motion: [12, 14, 4, 1.46, 15],
    burst: { spread: 63, lift: 15, fall: 2, stagger: 31, sweep: .34 },
    trail: ['moon', 'pearl'],
    soundMotif: { label: '月灯摇篮', notes: [72, 76, 79, 83], interval: .114, tone: 'sine', decay: .85 }
  },
  card_20: {
    id: 'tidal', title: '海洋小潜员',
    colors: ['#ffe598', '#63e3e9', '#8cb5ff', '#eaffff'],
    shapes: ['bubble', 'drop', 'pearl', 'bubble', 'pin', 'crystal'],
    motion: [17, 19, 24, 1.12, 23],
    burst: { spread: 94, lift: 27, fall: -16, stagger: 18, sweep: -.35 },
    trail: ['bubble', 'drop'],
    soundMotif: { label: '潮水水晶琴', notes: [74, 81, 84, 88, 86], interval: .088, tone: 'sine', decay: .59 }
  },
  card_21: {
    id: 'storybook', title: '魔法小书友',
    colors: ['#ffc96e', '#bc91ff', '#94b6ee', '#fff2c7'],
    shapes: ['page', 'pin', 'page', 'crystal', 'pearl', 'star'],
    motion: [30, 22, 3, 1.31, 116],
    burst: { spread: 87, lift: 18, fall: 22, stagger: 23, sweep: .25 },
    trail: ['page', 'crystal'],
    soundMotif: { label: '书页藏钟', notes: [67, 74, 79, 82, 86], interval: .081, tone: 'triangle', decay: .55 }
  },
  card_22: {
    id: 'overture', title: '快乐指挥家',
    colors: ['#ffd478', '#ffa8c4', '#c495f2', '#fff0cb'],
    shapes: ['note', 'beat', 'pin', 'note', 'ribbon', 'star'],
    motion: [28, 11, 14, .82, 35],
    burst: { spread: 87, lift: 15, fall: 9, stagger: 27, sweep: -.65 },
    trail: ['note', 'beat'],
    soundMotif: { label: '小舞台序曲', notes: [72, 76, 79, 84, 88], interval: .064, tone: 'triangle', decay: .47 }
  },
  card_23: {
    id: 'bakery', title: '小小烘焙师',
    colors: ['#ffda90', '#ffaeb6', '#f5b47d', '#fff0d2'],
    shapes: ['steam', 'crumb', 'pearl', 'steam', 'pin', 'star'],
    motion: [19, 15, 20, 1.21, 28],
    burst: { spread: 70, lift: 25, fall: 16, stagger: 18, sweep: .6 },
    trail: ['steam', 'crumb'],
    soundMotif: { label: '奶油玛林巴', notes: [65, 69, 72, 77, 81], interval: .070, tone: 'triangle', decay: .37 }
  },
  card_24: {
    id: 'ribbons', title: '惊喜礼物盒',
    colors: ['#ffcc6e', '#ff83cb', '#b5a2ff', '#fff3c6'],
    shapes: ['ribbon', 'heart', 'confetti', 'star', 'crystal', 'pin'],
    motion: [32, 30, 10, .91, 132],
    burst: { spread: 111, lift: 13, fall: 38, stagger: 13, sweep: .87 },
    trail: ['ribbon', 'confetti'],
    soundMotif: { label: '丝带庆典铃', notes: [74, 78, 81, 86, 90, 93], interval: .051, tone: 'triangle', decay: .57 }
  },
  card_49: {
    id: 'campfire', title: '星空露营记',
    colors: ['#ffd49a', '#7796ec', '#ffaf58', '#fff3ce'],
    shapes: ['ember', 'comet', 'pearl', 'ember', 'pin', 'star'],
    motion: [19, 14, 24, 1.08, 55],
    burst: { spread: 95, lift: 32, fall: 10, stagger: 21, sweep: -0.62 },
    trail: ['ember', 'comet'],
    soundMotif: { label: '营火与星弧', notes: [67, 72, 79, 86, 91], interval: 0.077, tone: 'sine', decay: 0.62 }
  },
  card_50: {
    id: 'hot-spring', title: '温泉泡汤日',
    colors: ['#ffd7a1', '#f7af8a', '#81e2ec', '#fff8e7'],
    shapes: ['steam', 'ripple', 'bubble', 'steam', 'pearl', 'ripple'],
    motion: [16, 17, 34, 1.37, 19],
    burst: { spread: 68, lift: 34, fall: -17, stagger: 28, sweep: 0.34 },
    trail: ['ripple', 'steam'],
    soundMotif: { label: '暖泉水琴', notes: [69, 76, 81, 84, 88], interval: 0.097, tone: 'sine', decay: 0.66 }
  },
  card_51: {
    id: 'harvest', title: '田园小农夫',
    colors: ['#ffe095', '#f7ad64', '#a6d46d', '#fff4cb'],
    shapes: ['sprout', 'crumb', 'pearl', 'sprout', 'pin', 'leaf'],
    motion: [25, 14, 0, 1.16, 97],
    burst: { spread: 79, lift: 25, fall: 40, stagger: 22, sweep: 0.85 },
    trail: ['sprout', 'crumb'],
    soundMotif: { label: '田园木琴', notes: [65, 69, 74, 77, 81], interval: 0.079, tone: 'triangle', decay: 0.41 }
  },
  card_52: {
    id: 'woodland', title: '森林探险家',
    colors: ['#e7f9ab', '#82cc73', '#6dd9a0', '#f3ffd2'],
    shapes: ['leaf', 'pearl', 'leaf', 'pin', 'sprout', 'pearl'],
    motion: [42, 25, 5, 1.29, 123],
    burst: { spread: 108, lift: 14, fall: 29, stagger: 19, sweep: -0.92 },
    trail: ['leaf', 'pin'],
    soundMotif: { label: '林间风铃', notes: [71, 76, 81, 83, 90], interval: 0.083, tone: 'sine', decay: 0.57 }
  },
  card_53: {
    id: 'stage', title: '舞台小演员',
    colors: ['#ffdb86', '#f480c0', '#a885fb', '#fff2d0'],
    shapes: ['ticket', 'note', 'star', 'confetti', 'note', 'ticket'],
    motion: [30, 16, 16, 0.85, 92],
    burst: { spread: 102, lift: 26, fall: 33, stagger: 15, sweep: 0.6 },
    trail: ['ticket', 'note'],
    soundMotif: { label: '开场喝彩', notes: [72, 76, 79, 83, 88, 91], interval: 0.052, tone: 'triangle', decay: 0.43 }
  },
  card_54: {
    id: 'painting', title: '画画小艺术家',
    colors: ['#ffe09e', '#e497f2', '#79dccc', '#fff2d6'],
    shapes: ['paint', 'ribbon', 'drop', 'paint', 'pearl', 'paint'],
    motion: [38, 20, 12, 0.99, 149],
    burst: { spread: 102, lift: 24, fall: 21, stagger: 16, sweep: -0.72 },
    trail: ['paint', 'ribbon'],
    soundMotif: { label: '彩绘拨弦', notes: [69, 74, 77, 84, 89], interval: 0.067, tone: 'triangle', decay: 0.44 }
  },
  card_55: {
    id: 'fishing', title: '钓鱼小达人',
    colors: ['#beeefd', '#73c2f8', '#ff9c71', '#f2fff5'],
    shapes: ['bobber', 'ripple', 'drop', 'bobber', 'bubble', 'ripple'],
    motion: [11, 19, 8, 1.03, 20],
    burst: { spread: 85, lift: 21, fall: 42, stagger: 22, sweep: 0.47 },
    trail: ['bobber', 'ripple'],
    soundMotif: { label: '浮漂轻响', notes: [74, 81, 86, 88, 86], interval: 0.085, tone: 'sine', decay: 0.53 }
  },
  card_56: {
    id: 'tea-garden', title: '花园下午茶',
    colors: ['#ffe2ba', '#eda2b4', '#b3d991', '#fff2df'],
    shapes: ['rose', 'steam', 'leaf', 'rose', 'pearl', 'heart'],
    motion: [30, 23, 7, 1.44, 102],
    burst: { spread: 74, lift: 15, fall: 33, stagger: 30, sweep: -0.43 },
    trail: ['rose', 'steam'],
    soundMotif: { label: '花园茶铃', notes: [72, 76, 79, 84, 86], interval: 0.108, tone: 'sine', decay: 0.74 }
  }
} as const satisfies Record<string, CollectorCardTheme>;

export type CollectorCardId = keyof typeof COLLECTOR_CARD_THEMES;

export function collectorThemeFor(cardId: string): CollectorCardTheme | undefined {
  return Object.hasOwn(COLLECTOR_CARD_THEMES, cardId)
    ? COLLECTOR_CARD_THEMES[cardId as CollectorCardId]
    : undefined;
}
