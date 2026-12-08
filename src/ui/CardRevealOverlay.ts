import gsap from 'gsap';
import { HoloCardRenderer } from '../cards/HoloCardRenderer';
import { CardCatalog, CardCatalogItem } from '../cards/types';
import { CardScreenRect } from '../integration/IntegrationBridge';
import { isRewardClaimed, PendingReward } from '../collection/StorageService';
import { RewardNotice } from './RewardNotice';
import { RewardStarlight } from './RewardStarlight';
import { SpreadMotion } from './SpreadMotion';
import type { WorkshopThemeName } from '../scene/WorkshopTheme';

export interface RevealEntry {
  card: CardCatalogItem;
  isNew: boolean;
  ownedCount: number;
  flavorText: string;
  returnToCollection?: boolean;
}

export interface CardRevealCallbacks {
  onCloseToWorkshop: () => void;
  onReturnCollected: () => void;
  onFlipAudio: () => void;
  onRevealResultAudio: (isNew: boolean, collector: boolean, card: CardCatalogItem) => void;
  onUiClick: () => void;
  onCardPreviewAudio: (collector: boolean, card?: CardCatalogItem) => void;
  onCollect: (ticketId: string, ordinal: number) => Promise<{ isNew: boolean } | null>;
  onCollected: (ordinal: number, isNew: boolean, collector: boolean, card: CardCatalogItem) => void;
  onCardArrival?: (index: number) => void;
  onCardFlight?: (card: CardCatalogItem) => void;
  getAppraisalOrigin?: () => DOMRect | undefined;
  onPauseBackground3D?: () => void;
  onResumeBackground3D?: () => void;
}

interface CardPose {
  scale: number;
  x: number;
  y: number;
}

type RewardSlot = { entry: RevealEntry; revealed: boolean; collected: boolean };

/** One two-sided WebGL stage for a single reward, a three-card spread or collection appraisal. */
export class CardRevealOverlay {
  private readonly root: HTMLDivElement;
  private readonly backdrop: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: HoloCardRenderer;
  private readonly headerEl: HTMLDivElement;
  private readonly statusBadge: HTMLSpanElement;
  private statusKey = '';
  private readonly titleEl: HTMLHeadingElement;
  private readonly footerEl: HTMLDivElement;
  private readonly btnFlip: HTMLButtonElement;
  private readonly btnResetTilt: HTMLButtonElement;
  private readonly btnAutoSway: HTMLButtonElement;
  private readonly btnEnhance: HTMLButtonElement;
  private readonly btnCollect: HTMLButtonElement;
  private readonly btnSpread: HTMLButtonElement;
  private readonly btnClose: HTMLButtonElement;
  private readonly collectionTarget: HTMLButtonElement;
  private readonly hitAreas: HTMLButtonElement[] = [];
  private readonly trail: HTMLSpanElement[] = [];
  private readonly starlight = new RewardStarlight();
  private readonly collectorReveals = new Set<number>();
  private readonly spreadMotion = new SpreadMotion();
  private readonly livePoses: CardPose[] = [];
  private focusMoving = false;
  private previewChimeAt = -Infinity;
  private readonly notice: RewardNotice;
  private readonly confirmation = document.createElement('div');

  private catalog: CardCatalog | null = null;
  private slots: RewardSlot[] = [];
  private ticket: Pick<PendingReward, 'id' | 'claimed' | 'claimedOrdinals'> | null = null;
  private focused: number | null = null;
  private openMode: 'reveal' | 'appraisal' = 'reveal';
  private visible = false;
  private interactionReady = false;
  private depositing = false;
  private returning = false;
  private sequenceToken = 0;
  private motion: gsap.core.Tween | null = null;
  private reducedMotion = false;
  private autoSway = false;
  private detailEnhance = false;

  constructor(parent: HTMLElement, private readonly callbacks: CardRevealCallbacks, maxCachedCards = 4) {
    this.root = document.createElement('div');
    this.root.id = 'card-reveal-overlay';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'cr-title');
    this.root.className = 'card-overlay is-hidden';

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'card-overlay-backdrop';
    const afterglow = document.createElement('div');
    afterglow.className = 'card-afterglow';
    afterglow.setAttribute('aria-hidden', 'true');
    this.confirmation.className = 'reward-confirmation';
    this.confirmation.setAttribute('role', 'status');

    this.canvas = document.createElement('canvas');
    this.canvas.id = 'holo-reveal-canvas';
    this.canvas.className = 'card-overlay-canvas';

    this.headerEl = document.createElement('div');
    this.headerEl.className = 'card-overlay-header';
    this.headerEl.innerHTML = `
      <h2 class="sr-only" id="cr-title">闪卡鉴赏</h2>
      <span class="card-status-pill" id="cr-status-pill" role="status"></span>
    `;


    const targets = document.createElement('div');
    targets.className = 'reward-hit-areas';
    const trails = document.createElement('div');
    trails.className = 'reward-flight-trail';
    trails.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < 3; index++) {
      const hit = document.createElement('button');
      hit.type = 'button';
      hit.className = 'reward-card-hit';
      const label = document.createElement('span');
      label.className = 'reward-card-label';
      hit.append(label);
      hit.addEventListener('click', () => this.pickSlot(index));
      hit.addEventListener('pointerenter', (event) => this.previewSlot(index, event));
      hit.addEventListener('pointermove', (event) => this.previewSlot(index, event));
      hit.addEventListener('pointerleave', () => {
        if (this.spreadMotion.hovered === index) this.clearPreview();
      });
      targets.append(hit);
      this.hitAreas.push(hit);
    }
    for (let i = 0; i < 32; i++) {
      const spark = document.createElement('span');
      spark.className = i === 0 ? 'flight-spark is-flight-halo' :
        i < 13 ? 'flight-spark is-thread' : i % 4 === 0 ? 'flight-spark is-star' :
        i % 4 === 1 ? 'flight-spark is-crystal' : 'flight-spark';
      trails.append(spark);
      this.trail.push(spark);
    }

    this.footerEl = document.createElement('div');
    this.footerEl.className = 'card-overlay-footer';
    this.footerEl.innerHTML = `
      <div class="card-tool-row">
        <button type="button" class="pill-btn" id="cr-btn-flip">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 15a9 9 0 0 1 15-7l2 2m0-5v5h-5M21 11a9 9 0 0 1-15 7l-2-2m0 5v-5h5"/></svg>
          <span>翻牌</span>
        </button>
        <button type="button" class="pill-btn" id="cr-btn-reset" title="回正卡牌" aria-label="回正卡牌">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6.5" y="4" width="11" height="16" rx="2"/><path d="M12 8v8m-3-4h6"/></svg>
        </button>
        <button type="button" class="pill-btn" id="cr-btn-sway" title="自动轻晃" aria-label="自动轻晃" aria-pressed="false">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 14c4 0 4-5 7-5s3 6 6 6 3-5 7-5"/></svg>
        </button>
        <button type="button" class="pill-btn is-hidden" id="cr-btn-enhance" title="光效强化" aria-label="光效强化" aria-pressed="false">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.1 5.9L20 10l-5.9 2.1L12 18l-2.1-5.9L4 10l5.9-2.1z"/></svg>
          <span>光效强化</span>
        </button>
      </div>
      <div class="card-cta-row">
        <button type="button" class="cta-secondary" id="cr-btn-spread">返回三卡</button>
        <button type="button" class="cta-secondary is-hidden" id="cr-btn-close">合上鉴赏</button>
        <button type="button" class="cta-primary" id="cr-btn-collect">放入卡册</button>
      </div>
    `;
    this.root.append(this.backdrop, afterglow, this.starlight.root, trails, this.canvas, targets, this.headerEl, this.footerEl, this.confirmation);
    this.notice = new RewardNotice(this.root);
    parent.appendChild(this.root);
    const byId = <T extends HTMLElement>(id: string): T => this.root.querySelector<T>('#' + id)!;
    this.statusBadge = byId('cr-status-pill');
    this.titleEl = byId('cr-title');
    this.btnFlip = byId('cr-btn-flip');
    this.btnResetTilt = byId('cr-btn-reset');
    this.btnAutoSway = byId('cr-btn-sway');
    this.btnEnhance = byId('cr-btn-enhance');
    this.btnCollect = byId('cr-btn-collect');
    this.btnSpread = byId('cr-btn-spread');
    this.btnClose = byId('cr-btn-close');
    this.collectionTarget = document.querySelector<HTMLButtonElement>('#btn-collection')!;

    this.renderer = new HoloCardRenderer(this.canvas, maxCachedCards);
    this.renderer.onBeforePresentationFrame = (time) => this.animateSpread(time);
    this.renderer.onPresentationFrame = (index, tiltX, tiltY, flip, front) => {
      this.starlight.tilt(index, tiltX, tiltY, flip);
      if (front && this.collectorReveals.delete(index)) {
        this.starlight.reveal(index);
        const { entry } = this.slots[index];
        if (this.isSpread) this.notice.show(entry.card.rarity, 'reveal', this.reducedMotion);
        this.callbacks.onRevealResultAudio(entry.isNew, true, entry.card);
      }
    };
    this.renderer.onFlipChanged = (front) => {
      if (this.focused === null && this.slots.length > 1) return;
      const slot = this.slots[this.focused ?? 0];
      if (slot?.revealed) this.updateFace(front);
    };
    this.btnFlip.addEventListener('click', () => {
      if (!this.interactionReady || this.depositing) return;
      const index = this.focused ?? 0;
      if (!this.slots[index].revealed) this.pickSlot(index);
      else {
        this.callbacks.onFlipAudio();
        this.renderer.toggleFlip();
      }
    });
    this.btnResetTilt.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.setSway(false);
      this.renderer.resetView();
    });
    this.btnAutoSway.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.setSway(!this.autoSway);
    });
    this.btnEnhance.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.setDetailEnhance(!this.detailEnhance);
    });
    this.btnSpread.addEventListener('click', () => this.returnToSpread());
    this.btnCollect.addEventListener('click', () => void this.deposit());
    this.btnClose.addEventListener('click', () => this.requestClose());
    window.addEventListener('resize', this.onResize);
  }

  setCatalog(catalog: CardCatalog): void {
    this.catalog = catalog;
  }

  setLighting(theme: WorkshopThemeName): void {
    this.starlight.setLighting(theme);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.renderer.setReducedMotion(reduced);
    this.root.classList.toggle('is-reduced-motion', reduced);
  }

  setReducedFlash(reduced: boolean): void {
    this.root.classList.toggle('is-reduced-flash', reduced);
    this.renderer.setReducedFlash(reduced);
  }

  get isVisible(): boolean { return this.visible; }

  get isInteractionReady(): boolean { return this.visible && this.interactionReady; }

  get isDepositing(): boolean { return this.depositing || this.returning; }

  getRenderer(): HoloCardRenderer { return this.renderer; }

  async preload(card: CardCatalogItem): Promise<void> {
    if (this.catalog) await this.renderer.preloadCard(card);
  }

  private get isSpread(): boolean { return this.slots.length > 1 && this.focused === null; }

  private setSway(active: boolean): void {
    this.autoSway = active;
    this.btnAutoSway.classList.toggle('is-active', active);
    this.btnAutoSway.setAttribute('aria-pressed', String(active));
    this.renderer.setAutoSway(active);
  }

  private overlayWidth = 1;
  private overlayHeight = 1;

  private measureOverlay(): void {
    this.overlayWidth = Math.max(1, this.canvas.clientWidth);
    this.overlayHeight = Math.max(1, this.canvas.clientHeight);
  }

  private pose(index: number): CardPose {
    const w = this.overlayWidth;
    const h = this.overlayHeight;
    if (!this.isSpread) return { scale: w / h >= 1.18 ? 0.95 : 1.15, x: 0, y: 0 };
    const gap = Math.max(9, Math.min(27, w * 0.023));
    const cardWidth = Math.min((w - 28 - 2 * gap) / 3, h * 0.334);
    const heightAtScaleOne = h * 0.70 * Math.min(1, w / h * 0.92 / this.aspect(index));
    return { scale: cardWidth / (heightAtScaleOne * 0.74), x: (index - 1) * (cardWidth + gap) * 2 / w, y: 0 };
  }

  private aspect(index: number): number {
    const global = this.slots[index].entry.card.renderGlobal;
    return global.uniformSize.canonicalSize.width / global.uniformSize.canonicalSize.height;
  }

  private drawPose(index: number, pose: CardPose, alpha = 1, baseScale = pose.scale): void {
    this.livePoses[index] = pose;
    this.renderer.setPresentation(pose.scale, pose.x, pose.y, alpha, index);
    const w = this.overlayWidth;
    const h = this.overlayHeight;
    const aspect = this.aspect(index);
    const height = h * 0.70 * baseScale * Math.min(1, w / h * 0.92 / aspect);
    this.starlight.pose(index, w * (1 + pose.x) / 2, h * (1 - pose.y) / 2, height * aspect, height, alpha, pose.scale / baseScale);
  }

  private previewSlot(index: number, event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || !this.isSpread || !this.interactionReady ||
        this.depositing || this.focusMoving || this.reducedMotion || this.slots[index]?.collected) return;
    const rect = this.hitAreas[index].getBoundingClientRect();
    const slot = this.spreadMotion.slots[index];
    slot.pointerX = Math.max(-1, Math.min(1, (event.clientX - rect.left) * 2 / rect.width - 1));
    slot.pointerY = Math.max(-1, Math.min(1, (event.clientY - rect.top) * 2 / rect.height - 1));
    if (this.spreadMotion.hovered === index) return;
    this.clearPreview();
    this.spreadMotion.hovered = index;
    this.hitAreas[index].classList.add('is-previewing');
    this.starlight.setHovered(index);
    this.renderer.raiseSlot(index);
    if (event.timeStamp - this.previewChimeAt > 420) {
      const card = this.slots[index].entry.card;
      this.callbacks.onCardPreviewAudio(card.tier === 'collector' || card.tier === 'dream', card);
      this.previewChimeAt = event.timeStamp;
    }
  }

  private clearPreview(): void {
    const index = this.spreadMotion.hovered;
    if (index !== null) this.hitAreas[index].classList.remove('is-previewing');
    this.spreadMotion.hovered = null;
    this.starlight.setHovered(null);
    this.renderer.raiseSlot(null);
  }

  private animateSpread(time: number): void {
    if (!this.visible || !this.isSpread || !this.interactionReady || this.depositing ||
        this.focusMoving || this.reducedMotion) return;
    const elapsed = this.spreadMotion.advance(time);
    const height = this.overlayHeight;
    for (const [index, slot] of this.slots.entries()) {
      if (slot.collected) continue;
      const rest = this.pose(index);
      const cursor = this.spreadMotion.slots[index];
      const beat = elapsed * (1.12 + index * .22) + index * 2.29;
      const idle = 1 - cursor.lift;
      const pulse = Math.sin(beat) * 3.1 * idle;
      this.drawPose(index, {
        scale: rest.scale * (1 + .088 * cursor.lift),
        x: rest.x,
        y: rest.y + (pulse + 13 * cursor.lift) * 2 / height
      }, 1, rest.scale);
      const rx = Math.cos(beat * .82) * .052 * idle - cursor.pointerY * .25 * cursor.lift;
      const ry = Math.sin(beat) * .117 * idle + cursor.pointerX * .29 * cursor.lift;
      this.renderer.setTilt(rx, ry, false, index);
    }
  }

  private layout(): void {
    const w = this.overlayWidth;
    const h = this.overlayHeight;
    this.starlight.setStageOpacity(this.isSpread ? 1 : 0);
    for (const [i, slot] of this.slots.entries()) {
      const pose = this.pose(i);
      const show = !slot.collected && (this.focused === null || this.focused === i);
      this.drawPose(i, pose, show ? 1 : 0);
      const hit = this.hitAreas[i];
      const aspect = this.aspect(i);
      const cardHeight = h * 0.70 * pose.scale * Math.min(1, w / h * 0.92 / aspect);
      hit.style.left = `${w * (1 + pose.x) / 2}px`;
      hit.style.top = `${h * (1 - pose.y) / 2}px`;
      hit.style.width = `${cardHeight * aspect}px`;
      hit.style.height = `${cardHeight}px`;
    }
  }

  private onResize = (): void => {
    this.measureOverlay();
    if (this.visible) this.renderer.resize();
    if (this.visible && this.interactionReady && !this.depositing && !this.focusMoving) this.layout();
  };

  private updateFace(front: boolean): void {
    this.setFlipLabel(front ? '翻看卡背' : '翻回正面');
  }

  private setFlipLabel(label: string): void {
    this.btnFlip.querySelector('span')!.textContent = label;
  }

  private updateControls(): void {
    const spread = this.isSpread;
    const slot = this.slots[this.focused ?? 0];
    const reveal = this.openMode === 'reveal';
    const total = this.slots.length;
    const opened = this.slots.filter((item) => item.revealed).length;
    const remaining = this.slots.filter((item) => !item.collected).length;
    const allCollected = this.slots.every((item) => item.collected);
    const sealed = !spread && !slot.revealed;
    this.root.classList.toggle('is-spread', spread);
    this.root.classList.toggle('is-triple', total > 1);
    this.root.classList.toggle('is-sealed', sealed);
    this.root.classList.toggle('is-collected', reveal && allCollected);
    this.renderer.setInteractionEnabled(!spread && !sealed && !this.depositing);
    this.btnFlip.classList.toggle('is-hidden', spread || allCollected);
    this.btnResetTilt.classList.toggle('is-hidden', spread || sealed || allCollected);
    this.btnAutoSway.classList.toggle('is-hidden', spread || sealed || allCollected);
    const isCollector = !spread && slot.revealed && slot.entry.card.tier === 'collector';
    const isDream = !spread && slot.revealed && slot.entry.card.tier === 'dream';
    this.btnEnhance.classList.toggle('is-hidden', spread || sealed || allCollected || !isDream);
    this.btnSpread.classList.toggle('is-hidden', total < 2 || spread || allCollected);
    this.btnCollect.classList.toggle('is-hidden', !this.ticket || allCollected || (spread ? opened !== total : !slot.revealed));
    this.btnCollect.textContent = spread ? '全部放入卡册' : '放入卡册';
    this.btnClose.classList.toggle('is-hidden', reveal);
    this.btnClose.textContent = slot.entry.returnToCollection ? '返回卡册' : '合上鉴赏';
    if (allCollected) {
      this.setStatus('');
      this.titleEl.textContent = '收藏完成';
    } else if (spread) {
      this.setStatus(opened < total ? `已揭晓 ${opened} / ${total}` :
        remaining < total ? `待收纳 ${remaining} 张` : '');
      this.titleEl.textContent = '三连奖励';
    } else if (sealed) {
      this.setStatus('');
      this.titleEl.textContent = '单抽奖励';
      this.setFlipLabel('翻开卡牌');
    } else {
      const { entry } = slot;
      this.titleEl.textContent = entry.card.title;
      const series = isDream ? '幻梦秘藏' : isCollector ? '星光典藏' : '基础收藏 · R';
      const detail = reveal ? (entry.isNew ? '新发现' : '') :
        (entry.ownedCount > 0 ? `已收藏 ${entry.ownedCount} 张` : '');
      this.setStatus(series, isDream ? 'UR' : isCollector ? 'XR' : undefined, detail, entry.isNew);
      this.updateFace(this.renderer.getFacingFront(this.focused ?? 0));
    }
    this.hitAreas.forEach((hit, i) => {
      const item = this.slots[i];
      hit.hidden = !item || item.collected || this.depositing || (!spread && (i !== 0 || !sealed));
      const card = item?.revealed ? item.entry.card : undefined;
      const text = card
        ? card.rarity === 'R' ? card.title : `${card.rarity} · ${card.title}`
        : `拆开第 ${i + 1} 张`;
      hit.firstElementChild!.textContent = spread && item?.revealed ? text : '';
      hit.setAttribute('aria-label', item?.revealed ? `放大鉴赏 ${text}` : text);
    });
  }

  private setStatus(title: string, rank?: 'XR' | 'UR', detail = '', isNew = false): void {
    const key = [title, rank, detail, isNew].join('|');
    if (key === this.statusKey) return;
    this.statusKey = key;
    this.statusBadge.classList.toggle('is-collector', rank === 'XR');
    this.statusBadge.classList.toggle('is-dream', rank === 'UR');
    this.statusBadge.classList.toggle('is-new', isNew);
    if (!rank) {
      this.statusBadge.textContent = detail ? `${title} · ${detail}` : title;
      return;
    }

    const emblem = document.createElement('strong');
    emblem.className = 'card-rarity-rank';
    emblem.textContent = rank;
    const copy = document.createElement('span');
    copy.className = 'card-rarity-copy';
    const name = document.createElement('strong');
    name.className = 'card-rarity-name';
    name.textContent = title;
    copy.append(name);
    if (detail) {
      const secondary = document.createElement('span');
      secondary.className = 'card-rarity-detail';
      secondary.textContent = detail;
      copy.append(secondary);
    }
    this.statusBadge.replaceChildren(emblem, copy);
  }

  setRewardNoticeEnabled(enabled: boolean): void {
    this.notice.enabled = enabled;
    if (!enabled) this.notice.clear();
  }

  private pickSlot(index: number): void {
    const slot = this.slots[index];
    if (!slot || !this.interactionReady || this.depositing || this.focusMoving || slot.collected) return;
    if (slot.revealed) {
      if (this.isSpread) this.focusSlot(index);
      return;
    }
    slot.revealed = true;
    this.callbacks.onFlipAudio();
    const premium = slot.entry.card.tier === 'collector' || slot.entry.card.tier === 'dream';
    if (premium) this.collectorReveals.add(index);
    else {
      this.callbacks.onRevealResultAudio(slot.entry.isNew, false, slot.entry.card);
      this.starlight.reveal(index);
    }
    this.renderer.setFlip(0, this.reducedMotion, index);
    this.renderer.setTilt(0.03, this.isSpread ? (index - 1) * -0.065 : -0.1, this.reducedMotion, index);
    this.updateControls();
  }

  private focusSlot(index: number): void {
    const from = this.livePoses[index] ?? this.pose(index);
    const previous = [...this.livePoses];
    this.clearPreview();
    this.focused = index;
    this.renderer.activateSlot(index);
    this.layout();
    this.updateControls();
    const to = this.pose(index);
    this.motion?.kill();
    if (!this.reducedMotion) {
      this.focusMoving = true;
      this.renderer.raiseSlot(index);
      this.renderer.setInteractionEnabled(false);
      this.drawPose(index, from);
      this.move(0.43, (p) => {
        for (const [i, slot] of this.slots.entries()) {
          if (i === index || slot.collected || !previous[i]) continue;
          const pose = previous[i];
          this.drawPose(i, { x: pose.x, y: pose.y - p * .04, scale: pose.scale * (1 - .08 * p) }, 1 - p);
        }
        this.drawPose(index, this.interpolate(from, to, p));
      }, () => {
        this.focusMoving = false;
        this.layout();
        this.updateControls();
        this.btnSpread.focus({ preventScroll: true });
      });
    } else {
      this.btnSpread.focus({ preventScroll: true });
    }
  }

  returnToSpread(): boolean {
    if (this.focused === null || this.depositing) return false;
    this.motion?.kill();
    const index = this.focused;
    const from = this.livePoses[index] ?? this.pose(index);
    this.focused = null;
    this.setSway(false);
    this.setDetailEnhance(false);
    for (const [i, item] of this.slots.entries()) {
      this.renderer.setFlip(item.revealed ? 0 : Math.PI, true, i);
      this.renderer.setTilt(0.03, (i - 1) * -0.065, true, i);
    }
    this.layout();
    this.updateControls();
    this.focusMoving = false;
    const focusCard = () => {
      const card = this.hitAreas[index].hidden
        ? this.hitAreas.find((hit) => !hit.hidden)
        : this.hitAreas[index];
      card?.focus({ preventScroll: true });
    };
    if (!this.reducedMotion) {
      this.focusMoving = true;
      this.renderer.raiseSlot(index);
      this.hitAreas.forEach((hit) => { hit.disabled = true; });
      this.drawPose(index, from);
      for (const [i, slot] of this.slots.entries()) if (i !== index && !slot.collected) this.drawPose(i, this.pose(i), 0);
      this.move(.42, (p) => {
        this.drawPose(index, this.interpolate(from, this.pose(index), p));
        for (const [i, slot] of this.slots.entries()) {
          if (i !== index && !slot.collected) this.drawPose(i, this.pose(i), p);
        }
      }, () => {
        this.focusMoving = false;
        this.hitAreas.forEach((hit) => { hit.disabled = false; });
        this.renderer.raiseSlot(null);
        this.layout();
        focusCard();
      });
    } else {
      focusCard();
    }
    return true;
  }

  private interpolate(from: CardPose, to: CardPose, p: number): CardPose {
    return { scale: from.scale + (to.scale - from.scale) * p, x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p };
  }

  private sleevePose(rect: DOMRect): CardPose {
    const width = this.overlayWidth;
    const height = this.overlayHeight;
    const scale = rect.height / (height * .70 * Math.min(1, width / height * .92 / this.aspect(0)));
    return { scale, x: (rect.x + rect.width / 2) * 2 / width - 1, y: 1 - (rect.y + rect.height / 2) * 2 / height };
  }

  private sleeveArc(from: CardPose, to: CardPose, p: number): CardPose {
    const pose = this.interpolate(from, to, p);
    pose.y += Math.sin(p * Math.PI) * .16;
    return pose;
  }

  private move(duration: number, update: (p: number) => void, done?: () => void, interrupt?: () => void): void {
    const state = { p: 0 };
    this.motion = gsap.to(state, {
      p: 1, duration, ease: 'power2.inOut', onUpdate: () => update(state.p), onComplete: done, onInterrupt: interrupt
    });
  }

  async startRevealSequence(entries: RevealEntry[], anchor: CardScreenRect, ticket?: PendingReward): Promise<void> {
    if (!this.catalog || !entries.length) return;
    const token = ++this.sequenceToken;
    this.openMode = 'reveal';
    this.interactionReady = false;
    this.setDetailEnhance(false);
    this.ticket = ticket ?? null;
    this.focused = null;
    this.slots = entries.map((entry, i) => {
      const collected = Boolean(ticket && isRewardClaimed(ticket, i));
      return { entry, revealed: collected, collected };
    });
    await this.renderer.loadCards(entries.map((entry) => entry.card));
    if (token !== this.sequenceToken) return;
    this.motion?.kill();
    this.showContainer();
    this.starlight.setCards(entries.map((entry) => entry.card));
    this.loadSilhouettes(token);
    const premiumSpread = entries.length === 3 && entries.some(({ card }) => card.tier === 'collector' || card.tier === 'dream') &&
      !this.slots.some((slot) => slot.collected) && !this.reducedMotion;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const fit = Math.min(1, w / h * 0.92 / this.aspect(0));
    const start = {
      scale: Math.max(0.03, anchor.height / (h * 0.70 * fit)) * (entries.length > 1 ? 0.48 : 1),
      x: anchor.centerX / w * 2 - 1, y: 1 - anchor.centerY / h * 2
    };
    for (const i of entries.keys()) {
      this.renderer.setFlip(Math.PI, true, i);
      this.renderer.setTilt(-0.13, 0.18, true, i);
      this.drawPose(i, start, 0);
    }
    this.renderer.renderFrame();
    this.updateControls();
    this.root.classList.add('is-arriving');
    this.headerEl.style.opacity = this.footerEl.style.opacity = this.backdrop.style.opacity = '0';
    this.footerEl.inert = true;
    let arrivalMask = 0;
    this.move(this.reducedMotion ? 0.16 : premiumSpread ? 1.75 : entries.length > 1 ? 1.42 : 1.08, (progress) => {
      this.starlight.setStageOpacity(Math.max(0, (progress - 0.25) / 0.75));
      for (const [i, slot] of this.slots.entries()) {
        if (slot.collected) continue;
        if (entries.length > 1 && progress >= .70 + i * .085 && !(arrivalMask & (1 << i))) {
          arrivalMask |= 1 << i;
          if (!this.reducedMotion || i === 1) this.callbacks.onCardArrival?.(i);
        }
        const dest = this.pose(i);
        const stagger = this.isSpread && !this.reducedMotion ? (i === 1 ? 0 : i === 0 ? .034 : .072) : 0;
        const p = Math.max(0, (progress - stagger) / (1 - stagger));
        const origin = this.isSpread ? { ...start, x: start.x + (i - 1) * (premiumSpread ? 0.022 : 0.105),
          y: start.y - Math.abs(i - 1) * 0.027 } : start;
        const route = (t: number) => {
          const location = this.interpolate(origin, dest, t);
          location.y += (premiumSpread ? 0.29 - Math.abs(i - 1) * 0.08 :
            entries.length > 1 ? 0.19 - Math.abs(i - 1) * 0.052 : 0.055) * Math.sin(t * Math.PI);
          if (premiumSpread) location.x -= (dest.x - origin.x) * 0.30 * Math.sin(t * Math.PI);
          if (this.isSpread && t > .72) {
            const settle = (t - .72) / .28;
            location.x += (i - 1) * .010 * Math.sin(settle * Math.PI) * (1 - settle);
          }
          return location;
        };
        const pose = route(p);
        if (premiumSpread) {
          this.starlight.paintRoute(i, p, (t) => {
            const point = route(t);
            return { x: w * (1 + point.x) / 2, y: h * (1 - point.y) / 2 };
          });
        }
        this.drawPose(i, pose, Math.min(1, p * 5));
        this.renderer.setTilt(-0.13 + 0.16 * p, (1 - p) * 0.18 + (i - 1) * -p * 0.065, true, i);
      }
      this.backdrop.style.opacity = String(progress);
      this.headerEl.style.opacity = this.footerEl.style.opacity = String(Math.max(0, (progress - 0.50) * 2));
    }, () => {
      if (token !== this.sequenceToken) return;
      this.starlight.clearRoutes();
      this.layout();
      this.interactionReady = true;
      this.footerEl.inert = false;
      this.root.classList.remove('is-arriving');
      this.root.classList.add('is-settled');
      this.callbacks.onPauseBackground3D?.();
      const first = this.isSpread ? this.hitAreas.find((hit) => !hit.hidden) : this.btnFlip;
      first?.focus({ preventScroll: true });
    });
  }

  async openDirectAppraisal(entry: RevealEntry, origin?: DOMRect): Promise<void> {
    if (!this.catalog || this.depositing) return;
    const token = ++this.sequenceToken;
    this.interactionReady = false;
    this.setDetailEnhance(false);
    this.slots = [{ entry, revealed: true, collected: false }];
    this.focused = null;
    this.ticket = null;
    this.openMode = 'appraisal';
    this.callbacks.onPauseBackground3D?.();
    await this.renderer.loadCard(entry.card);
    if (token !== this.sequenceToken) return;
    this.showContainer();
    this.starlight.setCards([entry.card]);
    this.starlight.identify(0);
    this.loadSilhouettes(token);
    this.renderer.setFlip(0, true);
    this.renderer.setTilt(0.04, -0.1, true);
    this.layout();
    const finish = () => {
      this.interactionReady = true;
      this.footerEl.inert = false;
      this.updateControls();
      this.backdrop.style.opacity = this.headerEl.style.opacity = this.footerEl.style.opacity = '1';
      this.root.classList.add('is-settled');
      this.btnClose.focus({ preventScroll: true });
    };
    if (origin && !this.reducedMotion && origin.width > 0) {
      const from = this.sleevePose(this.callbacks.getAppraisalOrigin?.() ?? origin);
      this.backdrop.style.opacity = this.headerEl.style.opacity = this.footerEl.style.opacity = '0';
      this.drawPose(0, from);
      this.renderer.renderFrame();
      this.move(.58, (p) => {
        this.drawPose(0, this.sleeveArc(from, this.pose(0), p), 1, this.pose(0).scale);
        this.backdrop.style.opacity = String(p);
        this.headerEl.style.opacity = this.footerEl.style.opacity = String(Math.max(0, 2 * p - 1));
      }, finish);
    } else {
      this.renderer.renderFrame();
      finish();
    }
  }

  private loadSilhouettes(token: number): void {
    this.slots.forEach(({ entry }, index) => {
      if (entry.card.tier !== 'collector' && entry.card.tier !== 'dream') return;
      void this.renderer.getSilhouette(index).then((mask) => {
        if (mask && token === this.sequenceToken) this.starlight.setSilhouette(index, mask);
      });
    });
  }

  private async deposit(): Promise<void> {
    const ticket = this.ticket;
    if (!ticket || !this.interactionReady || this.isDepositing) return;
    const ordinals = this.focused === null ? [...this.slots.keys()] : [this.focused];
    const pending = ordinals.filter((i) => !this.slots[i].collected);
    if (!pending.length || pending.some((i) => !this.slots[i].revealed)) return;
    if (this.focusMoving) {
      this.motion?.kill();
      this.focusMoving = false;
      this.hitAreas.forEach((hit) => { hit.disabled = false; });
      this.layout();
    }
    this.clearPreview();
    const token = this.sequenceToken;
    this.callbacks.onUiClick();
    this.depositing = true;
    this.footerEl.inert = true;
    this.root.classList.add('is-depositing');
    this.root.parentElement?.classList.add('reward-deposit');
    this.updateControls();
    let failed = false;
    let lastClaim: { isNew: boolean } | null = null;
    try {
      for (const i of pending) {
        const slot = this.slots[i];
        const arrived = await this.fly(i);
        if (!arrived || token !== this.sequenceToken) return;
        const result = await this.callbacks.onCollect(ticket.id, i);
        if (token !== this.sequenceToken) return;
        if (!result) {
          failed = true;
          return;
        }
        lastClaim = result;
        slot.collected = true;
        for (const other of this.slots) {
          if (!other.collected && other.entry.card.id === slot.entry.card.id) other.entry.isNew = false;
        }
        const collector = slot.entry.card.tier === 'collector';
        const dream = slot.entry.card.tier === 'dream';
        this.collectionTarget.classList.remove('reward-arrival', 'reward-arrival-collector', 'reward-arrival-dream');
        void this.collectionTarget.offsetWidth;
        this.collectionTarget.classList.add('reward-arrival');
        this.collectionTarget.classList.toggle('reward-arrival-collector', collector || dream);
        this.collectionTarget.classList.toggle('reward-arrival-dream', dream);
        this.callbacks.onCollected(i, result.isNew, collector || dream, slot.entry.card);
        this.layout();
        if (!this.reducedMotion) await new Promise((resolve) => setTimeout(resolve, 106));
        if (token !== this.sequenceToken) return;
      }
      this.confirmation.textContent = pending.length > 1 ? `已收纳 ${pending.length} 张闪卡` :
        lastClaim?.isNew ? '新闪卡已解锁' : '重复闪卡已收录';
      this.root.classList.add('has-confirmation');
      await new Promise((resolve) => setTimeout(resolve, this.reducedMotion ? 240 : 510));
    } catch {
      failed = true;
    } finally {
      this.depositing = false;
      this.footerEl.inert = false;
      this.root.classList.remove('is-depositing');
      this.trail.forEach((spark) => { spark.style.opacity = '0'; });
      if (this.visible && token === this.sequenceToken) {
        if (!failed && this.slots.every((slot) => slot.collected)) this.closeCollected();
        else {
          this.root.parentElement?.classList.remove('reward-deposit');
          this.root.classList.remove('has-confirmation');
          if (!failed && this.focused !== null) this.returnToSpread();
          this.layout();
          this.updateControls();
          if (failed) this.setStatus('卡册暂时无法保存，请再试一次。');
          (failed ? this.btnCollect : this.hitAreas.find((hit) => !hit.hidden))?.focus({ preventScroll: true });
        }
      }
    }
  }

  private closeCollected(): void {
    this.returning = true;
    this.interactionReady = false;
    this.footerEl.inert = true;
    this.root.classList.add('is-returning');
    this.move(this.reducedMotion ? 0.14 : 0.42, (p) => {
      this.root.style.opacity = String(1 - p);
    }, () => {
      this.hide();
      this.callbacks.onReturnCollected();
    });
  }

  private fly(index: number): Promise<boolean> {
    const from = this.pose(index);
    const card = this.slots[index].entry.card;
    this.callbacks.onCardFlight?.(card);
    const collector = card.tier === 'collector';
    const dream = card.tier === 'dream';
    this.root.classList.toggle('is-collector-flight', collector || dream);
    this.starlight.setFlightTheme(this.root, index);
    this.renderer.setFlip(0, this.reducedMotion, index);
    const dur = this.reducedMotion ? 0.14 : dream ? 1.20 : collector ? 1.12 : 0.98;
    return new Promise((resolve) => this.move(dur, (p) => {
      const target = this.collectionTarget.getBoundingClientRect();
      const w = this.canvas.clientWidth;
      const h = this.canvas.clientHeight;
      const to = { x: (target.x + target.width / 2) / w * 2 - 1, y: 1 - (target.y + target.height / 2) / h * 2, scale: from.scale * 0.095 };
      const curve = (phase: number): CardPose => {
        const t = Math.max(0, (phase - 0.12) / 0.88);
        const point = this.interpolate(from, to, t);
        const arc = 4 * t * (1 - t);
        point.y += 0.28 * arc;
        point.x += 0.09 * arc;
        point.scale += from.scale * 0.05 * Math.sin(Math.min(1, phase / 0.26) * Math.PI);
        return point;
      };
      this.drawPose(index, curve(p), Math.min(1, (1 - p) * 9));
      if (this.reducedMotion) return;
      this.trail.forEach((spark, j) => {
        const t = p - j * (j < 13 ? 0.011 : 0.014);
        const point = curve(Math.max(t, 0));
        const next = curve(Math.min(1, Math.max(t, 0) + 0.012));
        const dx = (next.x - point.x) * w / 2;
        const dy = (point.y - next.y) * h / 2;
        const angle = Math.atan2(dy, dx);
        const scatter = j < 13 ? 0 : (j - 12) * 0.88;
        const x = w * (point.x + 1) / 2 + Math.sin(j * 2.74) * scatter;
        const y = h * (1 - point.y) / 2 + Math.cos(j * 1.89) * scatter;
        if (j > 0 && j < 13) spark.style.width = `${Math.hypot(dx, dy) + 3}px`;
        spark.style.transform = `translate(${x}px,${y}px) rotate(${angle}rad) scale(${j < 13 ? 1 : 0.66 + j % 5 * 0.12})`;
        spark.style.opacity = String(t > 0.12 ? (1 - j / 35) * Math.min(1, (p - 0.12) * 8, (1 - p) * 9) : 0);
      });
    }, () => resolve(true), () => resolve(false)));
  }

  private showContainer(): void {
    this.visible = true;
    this.root.classList.remove('is-hidden', 'is-settled');
    this.root.parentElement?.classList.add('modal-open');
    this.measureOverlay();
    this.renderer.resume();
  }

  requestClose(): void {
    if (!this.visible || !this.interactionReady || this.isDepositing || this.returnToSpread()) return;
    if (this.openMode !== 'appraisal') return;
    this.callbacks.onUiClick();
    const finish = () => {
      this.hide();
      this.callbacks.onCloseToWorkshop();
    };
    const origin = this.slots[0].entry.returnToCollection && this.callbacks.getAppraisalOrigin?.();
    if (!origin || !origin.width || this.reducedMotion) {
      finish();
      return;
    }
    const from = this.pose(0);
    this.interactionReady = false;
    this.footerEl.inert = true;
    this.setSway(false);
    this.renderer.setFlip(0, false);
    this.renderer.setTilt(0, 0, false);
    this.move(.49, (p) => {
      const target = this.callbacks.getAppraisalOrigin?.() ?? origin;
      this.drawPose(0, this.sleeveArc(from, this.sleevePose(target), p), 1, from.scale);
      this.backdrop.style.opacity = String(1 - p);
      this.headerEl.style.opacity = this.footerEl.style.opacity = String(Math.max(0, 1 - p * 2));
    }, finish);
  }

  hide(): void {
    this.notice.clear();
    this.setStatus('');
    this.sequenceToken++;
    this.interactionReady = false;
    this.motion?.kill();
    this.motion = null;
    this.visible = false;
    this.returning = false;
    this.setSway(false);
    this.setDetailEnhance(false);
    this.renderer.pause();
    this.root.classList.add('is-hidden');
    this.root.style.opacity = '';
    this.root.classList.remove('is-settled', 'is-arriving', 'is-returning', 'is-depositing', 'has-confirmation', 'is-collector-flight', 'is-dream-flight', 'is-detail-enhance');
    this.root.parentElement?.classList.remove('modal-open', 'reward-deposit');
    this.starlight.clear();
    this.starlight.setFlightTheme(this.root, null);
    this.collectorReveals.clear();
    this.clearPreview();
    this.spreadMotion.clear();
    this.livePoses.length = 0;
    this.focusMoving = false;
    this.hitAreas.forEach((hit) => { hit.disabled = false; });
    this.callbacks.onResumeBackground3D?.();
  }

  private setDetailEnhance(active: boolean): void {
    this.detailEnhance = active;
    this.btnEnhance.classList.toggle('is-active', active);
    this.btnEnhance.setAttribute('aria-pressed', String(active));
    this.root.classList.toggle('is-detail-enhance', active);
    this.renderer.setDetailEnhance(active);
  }

  dispose(): void {
    this.hide();
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
    this.root.remove();
  }
}
