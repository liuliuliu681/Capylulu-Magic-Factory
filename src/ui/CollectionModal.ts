import { releaseAsset } from '../config/releaseAssets';
import { CardCatalog, CardCatalogItem } from '../cards/types';
import { CollectionSnapshot } from '../collection/GachaService';
import { CollectionAchievement, OwnedCardRecord } from '../collection/StorageService';
import '../styles/album.css';

export type CollectionFilter = 'all' | 'owned' | 'locked';
type AlbumAchievement = CollectionAchievement;
export type AlbumSound = 'open' | 'page' | 'pluck' | 'insert' | 'close' | 'complete';
type Tier = CardCatalogItem['tier'];

export interface CollectionModalCallbacks {
  onSelectCard: (card: CardCatalogItem, record: OwnedCardRecord, origin: DOMRect) => void;
  onExportSave: () => string;
  onImportSave: (rawJson: string) => boolean;
  onConfirmReset: () => void;
  onUiClick: () => void;
  onClose: () => void;
  onAlbumSound?: (kind: AlbumSound, level?: Tier | 'all') => void;
}

interface AlbumLeaf {
  tier: Tier;
  wave: number;
  cards: CardCatalogItem[];
}

interface PageTurn {
  destination: number;
  direction: 1 | -1;
  shell: HTMLDivElement;
  ribs: HTMLDivElement[];
  progress: number;
}

interface PageDrag {
  id: number;
  x: number;
  y: number;
  start: number;
  width: number;
}

const CARDS_PER_LEAF = 4;
const PAPER_SEGMENTS = 7;
const TIER_NAMES: Record<Tier, string> = { basic: '基础收藏', collector: '星光典藏', dream: '幻梦秘藏' };
const ACHIEVEMENT_NAMES: Record<AlbumAchievement, string> = {
  basic: '基础收藏集齐',
  collector: '星光典藏集齐',
  dream: '幻梦秘藏集齐',
  all: '初版全套收藏集齐',
  'expanded-basic': '两弹基础收藏集齐',
  'expanded-collector': '两弹星光典藏集齐',
  'expanded-all': '全套快乐扩藏集齐'
};

export class CollectionModal {
  private readonly root: HTMLDivElement;
  private readonly book: HTMLDivElement;
  private readonly pages: HTMLDivElement;
  private readonly visibleLeaves: HTMLDivElement;
  private readonly closeButton: HTMLButtonElement;
  private readonly previousButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly pageNumber: HTMLSpanElement;
  private readonly progress: HTMLSpanElement;
  private readonly coverSeal: HTMLDivElement;
  private readonly backupMenu: HTMLDetailsElement;
  private readonly resetConfirm: HTMLDivElement;
  private readonly toast: HTMLDivElement;
  private readonly fileInput: HTMLInputElement;
  private readonly filters: HTMLButtonElement[];
  private readonly chapters: HTMLButtonElement[];
  private readonly singlePage = matchMedia('(max-width: 700px) and (orientation: portrait)');
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');

  private catalog: CardCatalog | null = null;
  private snapshot: CollectionSnapshot | null = null;
  private leaves: AlbumLeaf[] = [];
  private leaf = 0;
  private filter: CollectionFilter = 'all';
  private visible = false;
  private suspended = false;
  private closing = false;
  private appraisedId: string | null = null;
  private queuedLeaf: number | null = null;
  private turn: PageTurn | null = null;
  private drag: PageDrag | null = null;
  private suppressClickUntil = 0;
  private frame = 0;
  private coverTimer = 0;
  private milestoneTimer = 0;
  private toastTimer = 0;
  private readonly milestones = new Set<AlbumAchievement>();
  private readonly adjacent = new Map<string, HTMLImageElement>();
  private previousFocus: HTMLElement | null = null;

  constructor(parent: HTMLElement, private readonly callbacks: CollectionModalCallbacks) {
    this.root = document.createElement('div');
    this.root.id = 'collection-modal';
    this.root.className = 'modal-shell album-shell is-hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'col-title');
    this.root.inert = true;
    this.root.innerHTML = `
      <div class="modal-backdrop album-backdrop"></div>
      <div class="album-panel">
        <header class="album-toolbar">
          <div class="album-heading"><h2 id="col-title">快乐收藏册</h2><span id="col-progress-text" class="album-progress">—</span></div>
          <div class="album-filters" role="group" aria-label="筛选收藏">
            <button type="button" data-filter="all" aria-pressed="true">全部</button>
            <button type="button" data-filter="owned" aria-pressed="false">已拥有</button>
            <button type="button" data-filter="locked" aria-pressed="false">未收集</button>
          </div>
          <details class="collection-backup album-backup" id="col-backup">
            <summary>存档</summary>
            <div class="collection-backup-btns">
              <button type="button" class="pill-btn" id="col-btn-export">导出存档</button>
              <button type="button" class="pill-btn" id="col-btn-import">导入存档</button>
              <button type="button" class="pill-btn is-danger-soft" id="col-btn-reset">清空收藏</button>
            </div>
          </details>
          <button type="button" class="modal-close-btn album-close" id="col-btn-close" aria-label="合上收藏册">✕</button>
        </header>
        <div class="album-book">
          <div class="album-binding" aria-hidden="true"></div>
          <div class="album-page-stack" aria-hidden="true"></div>
          <div class="album-spine" aria-hidden="true"></div>
          <div class="album-ribbon" aria-hidden="true"></div>
          <div id="col-grid" class="album-pages" role="region" aria-label="收藏卡牌" tabindex="0">
            <div class="album-leaves"></div>
          </div>
          <div class="album-cover-hinge" aria-hidden="true">
            <div class="album-cover">
              <img src="${releaseAsset('./assets/album/cover-mark.svg')}" alt="" draggable="false" />
              <div class="album-cover-title"><span>噜噜的</span>快乐收藏册</div>
              <div class="album-cover-seal"></div>
            </div>
            <div class="album-cover-back"></div>
          </div>
          <div class="album-celebration" aria-hidden="true"></div>
        </div>
        <footer class="album-navigation">
          <button type="button" id="col-prev-page" class="album-page-button" aria-label="上一页" title="上一页"><span aria-hidden="true">‹</span></button>
          <nav class="album-chapters" aria-label="收藏册章节">
            <button type="button" data-album-tier="basic" aria-pressed="true">基础收藏 · R</button>
            <button type="button" data-album-tier="collector" aria-pressed="false">星光典藏 · XR</button>
            <button type="button" data-album-tier="dream" aria-pressed="false">幻梦秘藏 · UR</button>
          </nav>
          <button type="button" id="col-next-page" class="album-page-button" aria-label="下一页" title="下一页"><span aria-hidden="true">›</span></button>
          <span id="col-page-number" role="status"></span>
        </footer>
        <div class="collection-reset-confirm is-hidden" id="col-reset-confirm">
          <span>清空闪卡收藏？可先导出备份，工坊设置会保留。</span>
          <div class="reset-confirm-actions">
            <button type="button" class="pill-btn" id="col-btn-reset-cancel">取消</button>
            <button type="button" class="pill-btn is-danger" id="col-btn-reset-yes">确认清空</button>
          </div>
        </div>
        <div class="collection-toast is-hidden" id="col-toast" role="status"></div>
      </div>
    `;
    const find = <T extends HTMLElement>(selector: string): T => this.root.querySelector<T>(selector)!;
    this.book = find('.album-book');
    this.pages = find('#col-grid');
    this.visibleLeaves = find('.album-leaves');
    this.closeButton = find('#col-btn-close');
    this.previousButton = find('#col-prev-page');
    this.nextButton = find('#col-next-page');
    this.pageNumber = find('#col-page-number');
    this.progress = find('#col-progress-text');
    this.coverSeal = find('.album-cover-seal');
    this.backupMenu = find('#col-backup');
    this.resetConfirm = find('#col-reset-confirm');
    this.toast = find('#col-toast');
    this.filters = [...this.root.querySelectorAll<HTMLButtonElement>('[data-filter]')];
    this.chapters = [...this.root.querySelectorAll<HTMLButtonElement>('[data-album-tier]')];
    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.json,application/json';
    this.fileInput.hidden = true;
    this.root.append(this.fileInput);
    parent.append(this.root);
    this.bindEvents();
  }

  private bindEvents(): void {
    this.root.querySelector('.album-backdrop')?.addEventListener('click', () => this.close());
    this.closeButton.addEventListener('click', () => this.close());
    this.previousButton.addEventListener('click', () => this.advance(-1));
    this.nextButton.addEventListener('click', () => this.advance(1));
    this.root.addEventListener('keydown', (event) => {
      if (this.closing || this.suspended || this.backupMenu.open || !this.resetConfirm.classList.contains('is-hidden')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      if (!event.repeat) this.advance(event.key === 'ArrowLeft' ? -1 : 1);
    });
    this.root.addEventListener('click', (event) => {
      if (!event.detail || !this.pages.contains(event.target as Node) || performance.now() >= this.suppressClickUntil) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    this.pages.addEventListener('pointerdown', this.pointerDown);
    this.pages.addEventListener('pointermove', this.pointerMove);
    this.pages.addEventListener('pointerup', this.pointerUp);
    this.pages.addEventListener('pointercancel', this.pointerCancel);
    this.pages.addEventListener('lostpointercapture', this.pointerCancel);
    this.singlePage.addEventListener('change', this.resize);
    window.addEventListener('resize', this.resizeTurn);
    window.addEventListener('blur', this.cancelDrag);

    for (const button of this.filters) button.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.setFilter(button.dataset.filter as CollectionFilter);
    });
    for (const button of this.chapters) this.bindChapterButton(button, () => {
      const tier = button.dataset.albumTier;
      let index = this.leaves.findIndex((page) => page.tier === tier);
      if (index < 0 && this.filter !== 'all') {
        this.setFilter('all');
        index = this.leaves.findIndex((page) => page.tier === tier);
      }
      if (index >= 0) this.goTo(index);
    });

    this.root.querySelector('#col-btn-export')?.addEventListener('click', () => {
      this.callbacks.onUiClick();
      const url = URL.createObjectURL(new Blob([this.callbacks.onExportSave()], { type: 'application/json' }));
      const download = document.createElement('a');
      download.href = url;
      download.download = `capylulu-collection-save-${new Date().toISOString().slice(0, 10)}.json`;
      download.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.showToast('存档已导出');
    });
    this.root.querySelector('#col-btn-import')?.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.fileInput.value = '';
      this.fileInput.click();
    });
    this.fileInput.addEventListener('change', async () => {
      const file = this.fileInput.files?.[0];
      if (!file) return;
      try {
        const ok = this.callbacks.onImportSave(await file.text());
        this.showToast(ok ? '收藏册已更新' : '无法导入，请检查存档格式。');
      } catch {
        this.showToast('无法读取存档，请重试。');
      }
    });
    this.root.querySelector('#col-btn-reset')?.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.backupMenu.open = false;
      this.resetConfirm.classList.remove('is-hidden');
      this.root.querySelector<HTMLElement>('#col-btn-reset-cancel')?.focus();
    });
    this.root.querySelector('#col-btn-reset-cancel')?.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.hideReset();
    });
    this.root.querySelector('#col-btn-reset-yes')?.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.hideReset();
      this.callbacks.onConfirmReset();
      this.showToast('收藏册已清空');
    });
  }

  private bindChapterButton(button: HTMLButtonElement, activate: () => void): void {
    let touch: { id: number; x: number; y: number } | undefined;
    let lastTouch = -Infinity;
    button.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch' && event.isPrimary) {
        touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }
    });
    button.addEventListener('pointercancel', () => { touch = undefined; });
    button.addEventListener('pointerup', (event) => {
      if (!touch || touch.id !== event.pointerId) return;
      const tapped = Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < 10;
      touch = undefined;
      if (!tapped) return;
      lastTouch = performance.now();
      activate();
    });
    button.addEventListener('click', (event) => {
      if (event.detail === 0 || performance.now() - lastTouch > 370) activate();
    });
  }

  get isVisible(): boolean { return this.visible && !this.suspended; }
  private get stride(): number { return this.singlePage.matches ? 1 : 2; }

  private motionReduced(): boolean {
    return this.reduced.matches || !!this.root.parentElement?.classList.contains('reduced-motion');
  }

  private buttonSound(kind: AlbumSound): void {
    if (this.callbacks.onAlbumSound) this.callbacks.onAlbumSound(kind);
    else this.callbacks.onUiClick();
  }

  open(catalog: CardCatalog | null, snapshot: CollectionSnapshot): void {
    if (this.suspended) {
      this.refresh(catalog, snapshot);
      this.resumeFromAppraisal();
      return;
    }
    if (this.visible && !this.closing) return;
    window.clearTimeout(this.coverTimer);
    this.closing = false;
    this.visible = true;
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.backupMenu.open = false;
    this.resetConfirm.classList.add('is-hidden');
    this.root.classList.remove('is-hidden', 'is-closing', 'is-open');
    this.root.classList.toggle('is-motion-reduced', this.motionReduced());
    this.root.classList.add('is-opening');
    this.root.inert = false;
    this.root.removeAttribute('aria-hidden');
    this.root.parentElement?.classList.add('modal-open');
    this.refresh(catalog, snapshot);
    this.closeButton.focus({ preventScroll: true });
    this.buttonSound('open');
    const finish = () => {
      this.root.classList.remove('is-opening');
      this.root.classList.add('is-open');
      this.showMilestones();
    };
    if (this.motionReduced()) finish();
    else this.coverTimer = window.setTimeout(finish, 715);
  }

  refresh(catalog: CardCatalog | null, snapshot: CollectionSnapshot): void {
    this.catalog = catalog;
    this.snapshot = snapshot;
    this.interruptTurn();
    const total = snapshot.totalCards;
    const owned = snapshot.ownedCount;
    this.progress.textContent = `${owned} / ${total}`;
    this.progress.setAttribute('aria-label', `已收藏 ${owned} 张，共 ${total} 张`);
    this.progress.style.setProperty('--album-progress', `${Math.round(100 * owned / total)}%`);
    this.coverSeal.textContent = owned === total ? '全册珍藏' : `${owned} / ${total}`;
    this.coverSeal.classList.toggle('is-complete', owned === total);
    this.updateLeaves();
    if (this.suspended && this.appraisedId) this.findTile(this.appraisedId)?.classList.add('is-plucked');
  }

  private setFilter(filter: CollectionFilter): void {
    if (filter === this.filter) return;
    this.interruptTurn();
    this.filter = filter;
    this.leaf = 0;
    this.updateLeaves();
  }

  private updateLeaves(): void {
    this.leaves = [];
    for (const tier of ['basic', 'collector', 'dream'] as const) {
      const cards = this.catalog?.cards.filter((card) => card.tier === tier) ?? [];
      const owned = cards.filter((card) => this.snapshot?.owned[card.id]).length;
      const indicator = this.chapters.find((button) => button.dataset.albumTier === tier)!;
      indicator.innerHTML = '';
      const text = document.createElement('span');
      const counter = document.createElement('small');
      text.textContent = TIER_NAMES[tier];
      counter.textContent = `${owned}/${cards.length}`;
      indicator.append(text, counter);
      indicator.classList.toggle('is-complete', cards.length > 0 && owned === cards.length);
      const selected = cards.filter((card) => {
        const has = !!this.snapshot?.owned[card.id];
        return this.filter === 'all' || (this.filter === 'owned' ? has : !has);
      });
      for (const wave of new Set(selected.map((card) => card.wave))) {
        const waveCards = selected.filter((card) => card.wave === wave);
        for (let i = 0; i < waveCards.length; i += CARDS_PER_LEAF) {
          this.leaves.push({ tier, wave, cards: waveCards.slice(i, i + CARDS_PER_LEAF) });
        }
      }
    }
    this.leaf = this.startOfSpread(this.leaf);
    for (const button of this.filters) button.setAttribute('aria-pressed', String(button.dataset.filter === this.filter));
    this.render();
  }

  private startOfSpread(index: number): number {
    const last = Math.max(0, this.leaves.length - 1);
    const clamped = Math.max(0, Math.min(index, last));
    return Math.floor(clamped / this.stride) * this.stride;
  }

  private render(): void {
    this.visibleLeaves.replaceChildren();
    this.root.classList.toggle('is-single-page', this.stride === 1);
    this.visibleLeaves.append(this.createPage(this.leaf, this.stride === 1 ? 'single' : 'left'));
    if (this.stride === 2) this.visibleLeaves.append(this.createPage(this.leaf + 1, 'right'));
    this.renderNavigation();
    this.preloadAdjacent();
  }

  private renderNavigation(): void {
    const count = this.leaves.length;
    const first = this.leaf + 1;
    const last = Math.min(count, this.leaf + this.stride);
    this.pageNumber.textContent = count === 0 ? '' : `${first === last ? first : `${first}–${last}`} / ${count}`;
    this.root.dataset.page = String(this.leaf + 1);
    this.previousButton.setAttribute('aria-disabled', String(!this.turn && this.leaf <= 0));
    this.nextButton.setAttribute('aria-disabled', String(!this.turn && this.leaf + this.stride >= count));
    const tiers = this.leaves.slice(this.leaf, this.leaf + this.stride).map((leaf) => leaf.tier);
    for (const button of this.chapters) {
      button.setAttribute('aria-pressed', String(tiers.includes(button.dataset.albumTier as Tier)));
    }
  }

  private createPage(index: number, position: 'left' | 'right' | 'single'): HTMLDivElement {
    const page = document.createElement('div');
    const leaf = this.leaves[index];
    page.className = `album-page is-${position}`;
    if (!leaf) {
      page.classList.add('is-blank');
      const note = document.createElement('p');
      note.textContent = this.leaves.length ? '' : this.filter === 'owned' ? '还没有收藏闪卡。' : '闪卡已全部集齐。';
      page.append(note);
      return page;
    }
    page.dataset.tier = leaf.tier;
    const header = document.createElement('header');
    header.className = 'album-page-heading';
    const title = document.createElement('h3');
    title.textContent = TIER_NAMES[leaf.tier];
    if (leaf.tier !== 'dream') title.textContent += leaf.wave === 2 ? ' · 第二弹' : ' · 第一弹';
    const ornament = document.createElement('span');
    ornament.className = 'album-chapter-emblem';
    ornament.setAttribute('aria-hidden', 'true');
    ornament.textContent = leaf.tier === 'dream' ? '✧' : leaf.tier === 'collector' ? '✦' : '✿';
    header.append(ornament, title);
    const slots = document.createElement('div');
    slots.className = 'album-pockets';
    for (const card of leaf.cards) slots.append(this.createPocket(card));
    const number = document.createElement('span');
    number.className = 'album-folio';
    number.textContent = String(index + 1);
    page.append(header, slots, number);
    return page;
  }

  private createPocket(card: CardCatalogItem): HTMLButtonElement {
    const owned = this.snapshot?.owned[card.id];
    const number = String(card.index).padStart(2, '0');
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = `collection-tile album-pocket ${owned ? 'is-owned' : 'is-locked'}`;
    tile.dataset.cardId = card.id;
    tile.dataset.tier = card.tier;
    tile.dataset.rarity = card.rarity;
    tile.setAttribute('aria-label', owned ? `鉴赏 ${card.title}，已收藏 ${owned.count} 张` : `${number} 号闪卡未收集`);
    const sleeve = document.createElement('div');
    sleeve.className = 'album-sleeve';
    const cardFace = document.createElement('div');
    cardFace.className = 'album-card-face';
    cardFace.style.setProperty('--album-card-aspect', String(card.renderGlobal.uniformSize.targetAspect));
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    img.src = owned ? card.thumbUrl : this.catalog!.cardBackThumbUrl;
    cardFace.append(img);
    sleeve.append(cardFace);
    if (owned && card.tier !== 'basic') {
      const rarityTag = document.createElement('span');
      rarityTag.className = `album-rarity-tag is-${card.rarity.toLowerCase()}`;
      rarityTag.textContent = card.rarity;
      sleeve.append(rarityTag);
    }
    if (owned?.count && owned.count > 1) {
      const duplicate = document.createElement('span');
      duplicate.className = 'album-duplicates';
      duplicate.textContent = `×${owned.count}`;
      sleeve.append(duplicate);
    }
    const name = document.createElement('span');
    name.className = 'album-card-index';
    name.textContent = owned ? card.title : `№ ${number}`;
    tile.append(sleeve, name);
    tile.addEventListener('click', () => {
      if (!this.isVisible || this.turn || this.closing) return;
      if (!owned) {
        this.showToast(`${number} 号闪卡尚未收集`);
        return;
      }
      this.appraisedId = card.id;
      this.buttonSound('pluck');
      this.callbacks.onSelectCard(card, owned, cardFace.getBoundingClientRect());
    });
    return tile;
  }

  private preloadAdjacent(): void {
    const urls = new Set<string>();
    for (const start of [this.leaf - this.stride, this.leaf + this.stride]) {
      if (start < 0) continue;
      for (const leaf of this.leaves.slice(start, start + this.stride)) {
        for (const card of leaf.cards) {
          urls.add(this.snapshot?.owned[card.id] ? card.thumbUrl : this.catalog!.cardBackThumbUrl);
        }
      }
    }
    for (const url of this.adjacent.keys()) if (!urls.has(url)) this.adjacent.delete(url);
    for (const url of urls) {
      if (this.adjacent.has(url)) continue;
      const image = new Image();
      image.decoding = 'async';
      image.fetchPriority = 'low';
      image.src = url;
      this.adjacent.set(url, image);
    }
  }

  private advance(direction: 1 | -1): void {
    const lastRequested = this.queuedLeaf ?? this.turn?.destination ?? this.leaf;
    this.goTo(lastRequested + direction * this.stride);
  }

  private goTo(index: number): void {
    if (!this.isVisible || this.closing || this.drag) return;
    const destination = this.startOfSpread(index);
    if (this.turn) {
      this.queuedLeaf = destination;
      return;
    }
    if (destination === this.leaf) return;
    const direction = destination > this.leaf ? 1 : -1;
    if (this.motionReduced() || !this.root.classList.contains('is-open')) {
      this.leaf = destination;
      this.render();
      this.buttonSound('page');
      return;
    }
    this.startTurn(destination, direction);
    this.animateTurn(true);
  }

  private startTurn(destination: number, direction: 1 | -1): void {
    const active = this.leaf;
    const single = this.stride === 1;
    const right = direction === 1;
    const turnedSide = single ? 'single' : right ? 'right' : 'left';
    const nextSide = single ? 'single' : right ? 'left' : 'right';
    const front = this.createPage(active + (right && !single ? 1 : 0), turnedSide);
    const back = this.createPage(destination + (!right && !single ? 1 : 0), nextSide);
    if (single) {
      this.visibleLeaves.replaceChildren(this.createPage(destination, 'single'));
    } else {
      this.visibleLeaves.replaceChildren(
        this.createPage(right ? active : destination, 'left'),
        this.createPage((right ? destination : active) + 1, 'right')
      );
    }
    this.visibleLeaves.inert = true;
    const shell = document.createElement('div');
    shell.className = `album-turn-sheet ${right ? 'is-forward' : 'is-backward'}`;
    shell.setAttribute('aria-hidden', 'true');
    shell.inert = true;
    const leafWidth = this.pages.clientWidth / this.stride;
    const ribWidth = leafWidth / PAPER_SEGMENTS;
    const ribs: HTMLDivElement[] = [];
    let joint = shell;
    for (let i = 0; i < PAPER_SEGMENTS; i++) {
      const rib = document.createElement('div');
      rib.className = 'album-paper-rib';
      rib.style.width = `${ribWidth}px`;
      for (const [side, paper, from] of [
        ['front', front, right ? i : PAPER_SEGMENTS - i - 1],
        ['back', back, right ? PAPER_SEGMENTS - i - 1 : i]
      ] as const) {
        const skin = document.createElement('div');
        skin.className = `album-paper-skin is-${side}`;
        const fragment = paper.cloneNode(true) as HTMLDivElement;
        fragment.style.width = `${leafWidth}px`;
        fragment.style.insetInlineStart = `${-from * ribWidth}px`;
        skin.append(fragment);
        rib.append(skin);
      }
      joint.append(rib);
      ribs.push(rib);
      joint = rib;
    }
    this.turn = { destination, direction, shell, ribs, progress: 0 };
    this.pages.append(shell);
    this.renderNavigation();
    this.paintTurn(0);
  }

  private paintTurn(progress: number): void {
    if (!this.turn) return;
    this.turn.progress = progress;
    const lift = Math.sin(Math.PI * progress);
    const direction = this.turn.direction;
    this.turn.shell.style.transform = `rotateY(${direction * (-180 * progress + 8 * lift)}deg)`;
    this.turn.ribs.forEach((rib, i) => {
      rib.style.transform = `rotateY(${-direction * lift * (4.1 + .69 * i)}deg)`;
    });
    this.pages.style.setProperty('--turn-shadow', String(lift * .23));
  }

  private animateTurn(complete: boolean): void {
    if (!this.turn) return;
    const from = this.turn.progress;
    const to = complete ? 1 : 0;
    const duration = Math.max(125, 545 * Math.abs(to - from));
    const first = performance.now();
    if (complete) this.buttonSound('page');
    const tick = (now: number) => {
      const t = Math.min(1, (now - first) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      this.paintTurn(from + (to - from) * eased);
      if (t < 1) this.frame = requestAnimationFrame(tick);
      else {
        if (complete) this.leaf = this.turn!.destination;
        const queued = this.queuedLeaf;
        this.interruptTurn();
        this.render();
        if (queued !== null) this.goTo(queued);
      }
    };
    this.frame = requestAnimationFrame(tick);
  }

  private interruptTurn(): void {
    cancelAnimationFrame(this.frame);
    this.turn?.shell.remove();
    this.turn = this.queuedLeaf = this.drag = null;
    this.visibleLeaves.inert = false;
    this.pages.style.removeProperty('--turn-shadow');
  }

  private readonly pointerDown = (event: PointerEvent): void => {
    if (this.turn || this.closing || !this.root.classList.contains('is-open') || this.drag || !event.isPrimary || event.button !== 0) return;
    if (event.pointerType === 'mouse' && (event.target as Element).closest('.album-pocket')) return;
    this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: performance.now(), width: this.pages.clientWidth / this.stride };
  };

  private readonly pointerMove = (event: PointerEvent): void => {
    if (this.drag?.id !== event.pointerId) return;
    const drag = this.drag;
    const offset = event.clientX - drag.x;
    if (!this.turn) {
      if (Math.abs(offset) < 10 || Math.abs(offset) < Math.abs(event.clientY - drag.y)) return;
      const direction = offset < 0 ? 1 : -1;
      const destination = this.startOfSpread(this.leaf + direction * this.stride);
      if (destination === this.leaf) return;
      this.pages.setPointerCapture(event.pointerId);
      this.pages.focus({ preventScroll: true });
      if (this.motionReduced()) {
        this.leaf = destination;
        this.drag = null;
        this.suppressClickUntil = performance.now() + 360;
        this.render();
        this.buttonSound('page');
        return;
      }
      this.startTurn(destination, direction);
    }
    this.paintTurn(Math.min(.96, Math.max(0, -offset * this.turn!.direction / drag.width)));
  };

  private readonly pointerUp = (event: PointerEvent): void => {
    const drag = this.drag;
    if (drag?.id !== event.pointerId) return;
    this.drag = null;
    if (!this.turn) return;
    this.suppressClickUntil = performance.now() + 360;
    const swift = this.turn.progress > .085 && performance.now() - drag.start < 330;
    this.animateTurn(this.turn.progress > .23 || swift);
  };

  private readonly pointerCancel = (event: PointerEvent): void => {
    if (event.type === 'lostpointercapture' && event.target !== this.pages) return;
    if (this.drag?.id === event.pointerId) this.cancelDrag();
  };

  private readonly cancelDrag = (): void => {
    if (!this.drag) return;
    this.drag = null;
    if (this.turn) this.animateTurn(false);
  };

  private readonly resize = (): void => {
    this.interruptTurn();
    const previous = this.appraisedId;
    if (previous) {
      const leaf = this.leaves.findIndex((page) => page.cards.some((card) => card.id === previous));
      if (leaf >= 0) this.leaf = leaf;
    }
    this.leaf = this.startOfSpread(this.leaf);
    this.render();
    if (previous) this.findTile(previous)?.classList.add('is-plucked');
  };

  private readonly resizeTurn = (): void => {
    if (!this.turn) return;
    this.interruptTurn();
    this.render();
  };

  private findTile(id: string): HTMLButtonElement | null {
    return this.visibleLeaves.querySelector<HTMLButtonElement>(`[data-card-id="${id}"]`);
  }

  getAppraisalOrigin(): DOMRect | undefined {
    if (!this.appraisedId) return undefined;
    return this.findTile(this.appraisedId)?.querySelector('.album-card-face')?.getBoundingClientRect();
  }

  suspendForAppraisal(): void {
    if (!this.isVisible) return;
    this.suspended = true;
    this.root.inert = true;
    this.root.setAttribute('aria-hidden', 'true');
    this.root.classList.add('is-appraising');
    if (this.appraisedId) this.findTile(this.appraisedId)?.classList.add('is-plucked');
  }

  resumeFromAppraisal(): void {
    if (!this.suspended) return;
    this.suspended = false;
    this.root.classList.remove('is-appraising');
    this.root.removeAttribute('aria-hidden');
    this.root.inert = false;
    this.root.parentElement?.classList.add('modal-open');
    const card = this.appraisedId ? this.findTile(this.appraisedId) : null;
    this.appraisedId = null;
    card?.classList.remove('is-plucked');
    (card ?? this.closeButton).focus({ preventScroll: true });
    this.buttonSound('insert');
    this.showMilestones();
  }

  celebrate(achievements: readonly AlbumAchievement[]): void {
    for (const achievement of achievements) this.milestones.add(achievement);
    this.showMilestones();
  }

  private showMilestones(): void {
    if (!this.isVisible || !this.root.classList.contains('is-open') || this.closing || !this.milestones.size) return;
    const milestones = [...this.milestones];
    this.milestones.clear();
    this.setFilter('all');
    const fullAlbum = milestones.includes('expanded-all');
    const tier: Tier = milestones.includes('dream') || fullAlbum
      ? 'dream'
      : milestones.includes('expanded-collector')
        ? 'collector'
        : 'basic';
    const level = fullAlbum ? 'all' : tier;
    this.book.dataset.celebration = level;
    this.goTo(this.leaves.findIndex((page) => page.tier === tier));
    this.callbacks.onAlbumSound?.('complete', level);
    this.showToast(milestones.map((key) => ACHIEVEMENT_NAMES[key]).join(' · '), 2600);
    window.clearTimeout(this.milestoneTimer);
    this.book.classList.remove('is-celebrating');
    void this.book.offsetWidth;
    this.book.classList.add('is-celebrating');
    this.milestoneTimer = window.setTimeout(() => this.book.classList.remove('is-celebrating'), 1250);
  }

  private showToast(message: string, duration = 2300): void {
    window.clearTimeout(this.toastTimer);
    this.toast.textContent = message;
    this.toast.classList.remove('is-hidden');
    this.toastTimer = window.setTimeout(() => this.toast.classList.add('is-hidden'), duration);
  }

  private hideReset(): void {
    this.resetConfirm.classList.add('is-hidden');
    this.backupMenu.querySelector('summary')?.focus();
  }

  close(silent = false): void {
    if (!this.isVisible || this.closing) return;
    if (silent) {
      this.suspendForAppraisal();
      return;
    }
    this.closing = true;
    this.root.inert = true;
    window.clearTimeout(this.coverTimer);
    window.clearTimeout(this.milestoneTimer);
    this.book.classList.remove('is-celebrating');
    this.interruptTurn();
    this.render();
    this.resetConfirm.classList.add('is-hidden');
    this.backupMenu.open = false;
    this.toast.classList.add('is-hidden');
    this.root.classList.remove('is-opening', 'is-open');
    this.root.classList.add('is-closing');
    this.buttonSound('close');
    const finish = () => {
      this.visible = this.closing = false;
      this.adjacent.clear();
      this.visibleLeaves.replaceChildren();
      this.root.classList.replace('is-closing', 'is-hidden');
      this.callbacks.onClose();
      this.previousFocus?.focus({ preventScroll: true });
    };
    if (this.motionReduced()) finish();
    else this.coverTimer = window.setTimeout(finish, 370);
  }

  dispose(): void {
    this.interruptTurn();
    window.clearTimeout(this.coverTimer);
    window.clearTimeout(this.toastTimer);
    window.clearTimeout(this.milestoneTimer);
    this.singlePage.removeEventListener('change', this.resize);
    window.removeEventListener('resize', this.resizeTurn);
    window.removeEventListener('blur', this.cancelDrag);
    this.adjacent.clear();
    this.root.remove();
  }
}
