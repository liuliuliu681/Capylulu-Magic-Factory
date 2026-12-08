import { CARD_COUNT } from '../cards/cardCatalog';
import { CardCatalog, CardCatalogItem } from '../cards/types';
import type { RevealEntry } from '../ui/CardRevealOverlay';
import { pickCollectionCardFromPools } from '../config/collectionOdds';
import { CollectionSaveData, isRewardClaimed, OwnedCardRecord, PendingReward, StorageService, UserSettings, type CollectionAchievement } from './StorageService';

export interface CollectionSnapshot {
  ownedCount: number;
  totalCards: number;
  totalDraws: number;
  consecutiveDupes: number;
  owned: Record<string, OwnedCardRecord>;
  settings: UserSettings;
}

const DUPE_FLAVOR_LINES = [
  '今天也是值得被记录的一点点小快乐～',
  '又见到熟面孔啦！快乐能量正在悄悄叠厚～',
  '把这份平淡又治愈的好心情再次收进口袋。',
  '嘿咻～快乐不需要匆忙，重逢也像拆小糖果一样甜。',
  '多一份小收藏，今日份的松弛感也加倍了呢。'
];

/**
 * Draws from configured series weights with replacement.
 * - Persists the pending reward before the show and collects each slot once on arrival.
 */
export class GachaService {
  private storage = new StorageService();
  private data: CollectionSaveData;

  constructor() {
    this.data = this.storage.load();
  }

  getSettings(): UserSettings {
    return { ...this.data.settings };
  }

  updateSettings(partial: Partial<UserSettings>): UserSettings {
    this.data = this.storage.load();
    this.data.settings = { ...this.data.settings, ...partial };
    this.storage.save(this.data);
    return this.getSettings();
  }

  getOwnedRecord(cardId: string): OwnedCardRecord | null {
    return this.data.owned[cardId] ?? null;
  }

  getSnapshot(catalog: CardCatalog | null): CollectionSnapshot {
    const totalCards = catalog?.cards.length ?? CARD_COUNT;
    return {
      ownedCount: Object.keys(this.data.owned).length,
      totalCards,
      totalDraws: this.data.totalDraws,
      consecutiveDupes: this.data.consecutiveDupes,
      owned: { ...this.data.owned },
      settings: this.getSettings()
    };
  }

  getPendingReward(): PendingReward | undefined {
    this.data = this.storage.load();
    return this.data.pendingReward;
  }

  async reserveReward(count: 1 | 3, catalog: CardCatalog): Promise<PendingReward | undefined> {
    return this.withSaveLock(() => {
      this.data = this.storage.load();
      if (this.data.pendingReward) return this.data.pendingReward;
      if (catalog.cards.length === 0) return;
      const basic = catalog.cards.filter((card) => card.tier === 'basic');
      const collector = catalog.cards.filter((card) => card.tier === 'collector');
      const dream = catalog.cards.filter((card) => card.tier === 'dream');
      const cardIds: string[] = [];
      for (let i = 0; i < count; i++) {
        const card = pickCollectionCardFromPools({ basic, collector, dream }, Math.random());
        cardIds.push(card.id);
      }
      const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16)).join('-');
      const reward = { id, cardIds, claimed: 0 };
      const next = { ...this.data, pendingReward: reward };
      if (!this.storage.save(next)) return;
      this.data = next;
      return reward;
    });
  }

  previewReward(reward: PendingReward, catalog: CardCatalog): RevealEntry[] {
    const forecast = this.copySave();
    return reward.cardIds.map((id, index) => {
      const card = catalog.cards.find((item) => item.id === id);
      if (!card) throw new Error('Missing reward card ' + id);
      if (!isRewardClaimed(reward, index)) return this.applyReward(forecast, card, catalog.cards.length);
      return { card, isNew: false, ownedCount: forecast.owned[id]?.count ?? 1, flavorText: card.subtitle };
    });
  }

  async collectReward(ticketId: string, ordinal: number, catalog: CardCatalog): Promise<{ isNew: boolean } | null> {
    return this.withSaveLock(() => {
      this.data = this.storage.load();
      const previous = this.data.history.find((item) => item.rewardId === ticketId && item.rewardOrdinal === ordinal);
      if (previous) return { isNew: previous.isNew };
      const reward = this.data.pendingReward;
      if (!reward || reward.id !== ticketId || !Number.isInteger(ordinal) || ordinal < 0 || ordinal >= reward.cardIds.length) return null;
      if (isRewardClaimed(reward, ordinal)) return { isNew: false };
      const card = catalog.cards.find((item) => item.id === reward.cardIds[ordinal]);
      if (!card) return null;
      const next = this.copySave();
      const { isNew } = this.applyReward(next, card, catalog.cards.length);
      next.history[0].rewardId = ticketId;
      next.history[0].rewardOrdinal = ordinal;
      // Preserve the contiguous prefix understood by V5.0 saves and store only claims beyond it.
      const claimedOrdinals = new Set([...(reward.claimedOrdinals ?? []), ordinal]);
      let claimed = reward.claimed;
      while (claimedOrdinals.delete(claimed)) claimed++;
      next.pendingReward = claimed === reward.cardIds.length ? undefined : {
        ...reward, claimed, claimedOrdinals: claimedOrdinals.size ? [...claimedOrdinals] : undefined
      };
      if (!this.storage.save(next)) return null;
      this.data = next;
      return { isNew };
    });
  }

  private async withSaveLock<T>(action: () => T): Promise<T> {
    return navigator.locks ? navigator.locks.request('capylulu-collection-save', action) : action();
  }

  async claimAlbumAchievements(catalog: CardCatalog): Promise<CollectionAchievement[]> {
    return this.withSaveLock(() => {
      this.data = this.storage.load();
      const already = this.data.albumAchievements ?? [];
      const owned = this.data.owned;
      const newOnes: CollectionAchievement[] = [];
      const complete = (tier: CardCatalogItem['tier']) => {
        const cards = catalog.cards.filter((card) => card.tier === tier);
        return cards.length > 0 && cards.every((card) => owned[card.id]);
      };
      const basic = complete('basic');
      const collector = complete('collector');
      const dream = complete('dream');
      if (basic && !already.includes('expanded-basic')) newOnes.push('expanded-basic');
      if (collector && !already.includes('expanded-collector')) newOnes.push('expanded-collector');
      if (dream && !already.includes('dream')) newOnes.push('dream');
      if (basic && collector && dream && !already.includes('expanded-all')) newOnes.push('expanded-all');
      if (!newOnes.length) return [];
      const next = { ...this.data, albumAchievements: [...already, ...newOnes] };
      if (!this.storage.save(next)) return [];
      this.data = next;
      return newOnes;
    });
  }

  private copySave(): CollectionSaveData {
    return { ...this.data, owned: { ...this.data.owned }, history: [...this.data.history] };
  }

  private applyReward(data: CollectionSaveData, card: CardCatalogItem, totalCards: number): RevealEntry {
    const previous = data.owned[card.id];
    const now = Date.now();
    const isNew = !previous;
    const ownedCount = (previous?.count ?? 0) + 1;
    data.owned[card.id] = { count: ownedCount, firstObtainedAt: previous?.firstObtainedAt ?? now, lastObtainedAt: now };
    data.totalDraws++;
    data.consecutiveDupes = isNew || Object.keys(data.owned).length >= totalCards ? 0 : data.consecutiveDupes + 1;
    data.history.unshift({ cardId: card.id, obtainedAt: now, isNew });
    const flavorText = isNew ? card.subtitle : DUPE_FLAVOR_LINES[(data.totalDraws + card.index) % DUPE_FLAVOR_LINES.length];
    return { card, isNew, ownedCount, flavorText };
  }

  unlockAllForPreview(catalog: CardCatalog): void {
    if (__WORKSHOP_RELEASE__) return;
    const now = Date.now();
    for (const c of catalog.cards) {
      const prev = this.data.owned[c.id];
      this.data.owned[c.id] = {
        count: Math.max(1, prev?.count ?? 1),
        firstObtainedAt: prev?.firstObtainedAt ?? now,
        lastObtainedAt: now
      };
    }
    this.data.consecutiveDupes = 0;
    this.storage.save(this.data);
  }

  resetCollection(): void {
    this.data = this.storage.resetCollection(this.data.settings);
  }

  exportSaveJSON(): string {
    return this.storage.exportJSON(this.data);
  }

  importSaveJSON(raw: string): boolean {
    const imported = this.storage.importJSON(raw);
    if (!imported) return false;
    this.data = imported;
    return true;
  }
}
