import type { CardCatalogItem } from '../cards/types';
import { collectorThemeFor, type CollectorCardTheme } from './CollectorCardThemes';
import { dreamThemeFor, type DreamCardTheme } from './DreamCardThemes';
import '../styles/collector-themes.css';
import '../styles/dream-themes.css';

const PALETTE = ['#ffda91', '#fff2c8', '#ffa9db', '#a6e5ff', '#ccb6ff', '#a9ffdb'];
const SHAPES = ['dust', 'pin', 'dust', 'crystal', 'dust', 'star', 'pearl', 'cross', 'dust', 'ribbon'];
const ROUTE_COLORS = ['#ffb2d9', '#fee3a5', '#aff4ff'];
const ROUTE_STEPS = 20;
type Point = { x: number; y: number };
type CollectorFrame = { edge: HTMLElement; emblem: HTMLElement; field?: HTMLElement; previous: [number, number, number] };
type ShellBounds = { width: number; height: number; alpha: number };
type SlotSparks = { ambient: HTMLElement[]; burst: HTMLElement[] };
type RewardTheme = CollectorCardTheme | DreamCardTheme;
const THEME_COLORS = ['--collector-rim', '--collector-aura', '--collector-accent', '--collector-light'];
const DREAM_COLORS = ['--dream-rim', '--dream-aura', '--dream-accent', '--dream-light'];

function layer(className: string): HTMLDivElement {
  const element = document.createElement('div');
  element.className = className;
  return element;
}

/** DOM sprites share the holo stage's poses and stay behind the artwork. */
export class RewardStarlight {
  readonly root = document.createElement('div');
  private shells: HTMLDivElement[] = [];
  private bounds: ShellBounds[] = [];
  private frames: Array<CollectorFrame | undefined> = [];
  private routes: HTMLSpanElement[][] = [];
  private stage: HTMLDivElement | null = null;
  private cards: CardCatalogItem[] = [];
  private sparks: SlotSparks[] = [];
  private identities: Array<RewardTheme | undefined> = [];
  private silhouettes: Array<string | undefined> = [];

  constructor() {
    this.root.className = 'reward-starlight';
    this.root.setAttribute('aria-hidden', 'true');
  }

  setCards(cards: CardCatalogItem[]): void {
    this.clear();
    this.cards = cards;
    if (cards.length === 3) {
      this.stage = layer('reward-spread-stage');
      const hasCollector = cards.some((card) => card.tier === 'collector' || card.tier === 'dream');
      const hasDream = cards.some((card) => card.tier === 'dream');
      this.stage.classList.toggle('has-collector', hasCollector);
      this.stage.classList.toggle('has-dream', hasDream);
      this.stage.append(layer('reward-spread-inlay'), layer('reward-spread-lights'));
      this.root.append(this.stage);
      if (hasCollector) this.makeRoutes();
    }
    this.shells = cards.map((card, index) => {
      const shell = document.createElement('div');
      const dream = card.tier === 'dream';
      const collector = card.tier === 'collector' || dream;
      shell.className = `starlight-shell${collector ? ' is-collector' : ''}${dream ? ' is-dream' : ''}`;
      shell.style.setProperty('--card-color', dream ? '#ffd985' : collector ? '#d5b0fa' : '#ffd78e');
      shell.append(layer('reward-slot-footlight'));
      if (collector) {
        if (dream) shell.append(layer('dream-aura'), layer('dream-reveal-ring'));
        shell.append(layer('collector-halo'), layer('collector-rays'));
        const emblem = layer('collector-theme-emblem');
        shell.append(emblem);
        const orbit = layer('collector-orbit');
        orbit.append(layer('collector-orbit-bead'), layer('collector-orbit-bead'));
        shell.append(orbit);
        const edge = layer('collector-edge');
        edge.append(layer('collector-edge-ring'), layer('collector-edge-glint'), layer('collector-edge-glint'));
        shell.append(edge);
        this.frames[index] = { edge, emblem, previous: [Infinity, Infinity, Infinity] };
        shell.append(layer('collector-reveal-wave'), layer('collector-reveal-wave is-echo'));
      }
      const flare = layer('starlight-flare');
      const triple = cards.length > 1;
      const makeSparks = (count: number) => Array.from({ length: count }, () => document.createElement('i'));
      const ambientCount = dream ? (triple ? 40 : 56) : collector ? (triple ? 49 : 62) : (triple ? 28 : 34);
      const burstCount = dream ? (triple ? 20 : 30) : collector ? (triple ? 19 : 24) : 8;
      const ambient = makeSparks(ambientCount);
      const burst = makeSparks(burstCount);
      this.sparks[index] = { ambient, burst };
      this.paintSparks(index);
      if (dream) {
        const field = layer('dream-particle-field');
        field.append(...ambient, flare);
        shell.append(field);
        const frame = this.frames[index];
        if (frame) frame.field = field;
      } else shell.append(...ambient, flare);
      flare.append(...burst);
      this.root.append(shell);
      return shell;
    });
  }

  /** Applies the known front's theme without starting an animation, for direct appraisal. */
  identify(index: number): void {
    const card = this.cards[index];
    const shell = this.shells[index];
    if (!card || !shell || shell.classList.contains('is-identified')) return;
    const dream = card.tier === 'dream';
    const theme: RewardTheme | undefined = dream
      ? dreamThemeFor(card.id)
      : card.tier === 'collector'
        ? collectorThemeFor(card.id)
        : undefined;
    shell.classList.add('is-identified');
    shell.style.setProperty('--card-color', card.themeColor);
    this.identities[index] = theme;
    if (theme) {
      if (dream) {
        shell.dataset.dreamTheme = theme.id;
        DREAM_COLORS.forEach((property, i) => shell.style.setProperty(property, theme.colors[i]));
      } else {
        shell.dataset.collectorTheme = theme.id;
      }
      THEME_COLORS.forEach((property, i) => shell.style.setProperty(property, theme.colors[i]));
    }
    this.paintSparks(index, theme, card.themeColor);
    const silhouette = this.silhouettes[index];
    if (silhouette) this.setSilhouette(index, silhouette);
  }

  setLighting(mode: 'day' | 'night'): void {
    this.root.dataset.rewardLight = mode;
  }

  /** Styles existing trail sprites. Motion, hit targets and deposit state belong to the overlay. */
  setFlightTheme(target: HTMLElement, index: number | null): void {
    const card = index === null ? undefined : this.cards[index];
    const dream = card?.tier === 'dream';
    const theme = index === null ? undefined : this.identities[index];
    target.classList.toggle('is-dream-flight', Boolean(dream));
    if (theme && !dream) target.dataset.collectorFlight = theme.id;
    else delete target.dataset.collectorFlight;
    if (theme && dream) target.dataset.dreamFlight = theme.id;
    else delete target.dataset.dreamFlight;
    THEME_COLORS.forEach((property, i) => {
      if (theme) target.style.setProperty(property, theme.colors[i]);
      else target.style.removeProperty(property);
    });
    target.querySelectorAll<HTMLSpanElement>('.reward-flight-trail .flight-spark').forEach((spark, i) => {
      if (i < 13) return;
      if (theme) spark.dataset.trailShape = theme.trail[i % theme.trail.length];
      else delete spark.dataset.trailShape;
    });
  }

  private paintSparks(index: number, theme?: RewardTheme, cardColor?: string): void {
    const tier = this.cards[index]?.tier;
    const collector = tier === 'collector' || tier === 'dream';
    const dream = tier === 'dream';
    const spread = this.cards.length === 3;
    const { ambient, burst } = this.sparks[index];
    const palette = theme?.colors ?? PALETTE;
    const motion = theme?.motion ?? [22, 27, 0, 1, 40];
    const style = theme?.burst ?? { spread: collector ? 95 : 36, lift: 0, fall: 23, stagger: 23, sweep: 0 };
    const seed = (i: number) => {
      const wave = Math.sin((i + 17.13) * 12.9898 + index * 78.233) * 43758.5453;
      return wave - Math.floor(wave);
    };
    ambient.forEach((spark, i) => {
      const thematic = theme && i % 3 !== 2;
      const motif = thematic ? theme.shapes[(i - Math.floor(i / 3)) % theme.shapes.length] : SHAPES[i % SHAPES.length];
      const phi = (i + seed(i * 3)) * 2.39996;
      const radial = 0.94 + seed(i * 5 + 1) * (collector ? 0.56 : 0.39);
      const size = dream && thematic ? 12 + seed(i * 7) * 16 : (motif === 'dust' ? 1.5 : 4.5) + seed(i * 7) * (collector ? 12 : 7);
      const sideField = dream && thematic && i % 4 !== 0;
      const fireworks = motif === 'firework';
      const x = fireworks
        ? 50 + (i % 2 ? -1 : 1) * (spread ? 55 + seed(i * 5) * 7 : 63 + seed(i * 5) * 15)
        : sideField
        ? 50 + (i % 2 ? -1 : 1) * (46 + seed(i * 5) * (spread ? 19 : 36))
        : 50 + Math.cos(phi) * radial * 62;
      const y = fireworks ? 8 + seed(i * 19) * 74
        : sideField ? 5 + seed(i * 19) * 90 : 50 + Math.sin(phi) * radial * 64;
      const drift = spread && dream ? .6 : 1;
      spark.className = `starlight-spark spark-${motif}${thematic ? ' is-thematic' : ''}${i > 39 ? ' is-extra' : ''}${i % 9 === 0 ? ' is-near' : ''}`;
      spark.textContent = motif === 'note' ? (i % 2 ? '♪' : '♫') : '';
      const tint = theme ? palette[i % palette.length] : i % 5 === 0 && cardColor ? cardColor : palette[i % palette.length];
      spark.style.cssText = `--x:${x}%;--y:${y}%;--tint:${tint};` +
        `--size:${size}px;` +
        `--period:${fireworks ? 3.8 + seed(i * 11) * 2.6 : (3.2 + seed(i * 11) * 6.1) * motion[3]}s;--offset:${-seed(i * 13) * 9}s;` +
        `--dx:${Math.cos(phi + 1) * motion[0] * drift}px;--dy:${Math.sin(phi + 1) * motion[1] - motion[2]}px;` +
        `--spin:${(seed(i * 17) * 2 - 1) * motion[4]}deg;`;
    });
    burst.forEach((spark, i) => {
      const phi = i * 2.39996;
      const direction = phi + style.sweep;
      const motif = theme?.shapes[(i * 5 + 1) % theme.shapes.length];
      spark.className = motif && i % 4 !== 3
        ? `burst-themed spark-${motif}`
        : ['is-large', 'is-crystal', 'is-fine', 'is-pearl', 'is-petal'][i % 5];
      spark.textContent = motif === 'note' && i % 4 !== 3 ? '♪' : '';
      const distance = 18 + seed(i) * style.spread * (dream && spread ? .7 : 1);
      spark.style.cssText = `--fx:${Math.cos(phi) * 59}%;--fy:${Math.sin(phi) * 60}%;--angle:${phi}rad;` +
        `--tint:${palette[i % palette.length]};--burst-x:${Math.cos(direction) * distance}px;--size:${10 + seed(i * 7) * 11}px;` +
        `--burst-y:${Math.sin(direction) * distance * .9 - style.lift}px;--fall:${style.fall + seed(i * 8) * 22}px;` +
        `--duration:${490 + seed(i * 9) * 290}ms;--start:${i % 4 * style.stagger}ms;`;
    });
  }

  pose(index: number, x: number, y: number, width: number, height: number, alpha: number, scale = 1): void {
    const shell = this.shells[index];
    if (!shell) return;
    const bounds = this.bounds[index] ??= { width: -1, height: -1, alpha: -1 };
    shell.style.transform = `translate(${x}px,${y}px) translate(-50%, -50%) scale(${scale})`;
    if (bounds.width !== width || bounds.height !== height) {
      shell.style.width = `${width}px`;
      shell.style.height = `${height}px`;
      this.frames[index]?.edge.style.setProperty('--frame-depth', `${Math.max(50, height * 4.4 / 1.52)}px`);
      bounds.width = width;
      bounds.height = height;
    }
    if (bounds.alpha !== alpha) {
      shell.style.opacity = String(alpha);
      shell.style.visibility = alpha > 0.005 ? 'visible' : 'hidden';
      bounds.alpha = alpha;
    }
  }

  tilt(index: number, x: number, y: number, flip: number): void {
    const frame = this.frames[index];
    if (!frame) return;
    const last = frame.previous;
    if (Math.abs(last[0] - x) + Math.abs(last[1] - y) + Math.abs(last[2] - flip) < 0.003) return;
    last[0] = x;
    last[1] = y;
    last[2] = flip;
    frame.edge.style.setProperty('--frame-rotation', `rotateY(${y}rad) rotateX(${-x}rad) rotateY(${flip}rad)`);
    if (frame.field) {
      const shiftX = Math.sin(y + flip) * 12;
      const shiftY = Math.sin(x) * 9;
      frame.field.style.transform = `translate(${shiftX}px, ${shiftY}px)`;
    }
    if (this.identities[index]) frame.emblem.style.transform = `rotate(${y * 6 - x * 4}deg)`;
  }

  setStageOpacity(opacity: number): void {
    if (this.stage) this.stage.style.opacity = String(opacity);
  }

  setHovered(index: number | null): void {
    this.shells.forEach((shell, slot) => shell.classList.toggle('is-previewing', slot === index));
  }

  setSilhouette(index: number, silhouette: string): void {
    const frame = this.frames[index];
    if (!frame) return;
    this.silhouettes[index] = silhouette;
    if (!this.identities[index]) return;
    frame.edge.style.setProperty('--silhouette', `url("${silhouette}")`);
    frame.edge.classList.add('matches-card');
  }

  private makeRoutes(): void {
    this.routes = ROUTE_COLORS.map((color) => {
      const route = layer('reward-rise-route');
      route.style.setProperty('--route-color', color);
      this.root.append(route);
      return Array.from({ length: ROUTE_STEPS }, (_, i) => {
        const segment = document.createElement('span');
        if (i % 4 === 0) segment.className = 'route-knot';
        route.append(segment);
        return segment;
      });
    });
  }

  paintRoute(index: number, progress: number, pointAt: (t: number) => Point): void {
    const route = this.routes[index];
    if (!route) return;
    let from = pointAt(0);
    const alpha = Math.min(1, progress * 4, (1.03 - progress) * 5);
    for (let i = 0; i < route.length; i++) {
      const segment = route[i];
      const to = pointAt(progress * (i + 1) / route.length);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      segment.style.transform = `translate(${from.x}px,${from.y}px) rotate(${Math.atan2(dy, dx)}rad)`;
      segment.style.width = `${Math.hypot(dx, dy) + 1}px`;
      segment.style.opacity = String(alpha * (0.38 + i / route.length * 0.62));
      from = to;
    }
  }

  clearRoutes(): void {
    this.root.querySelectorAll('.reward-rise-route').forEach((item) => item.remove());
    this.routes = [];
  }

  reveal(index: number): void {
    const shell = this.shells[index];
    if (!shell) return;
    this.identify(index);
    shell.classList.remove('is-revealing');
    void shell.offsetWidth;
    shell.classList.add('is-revealing');
  }

  clear(): void {
    this.root.replaceChildren();
    this.shells = [];
    this.bounds = [];
    this.frames = [];
    this.routes = [];
    this.stage = null;
    this.cards = [];
    this.sparks = [];
    this.identities = [];
    this.silhouettes = [];
  }
}
