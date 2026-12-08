import { CARD_COUNT, publishedCardId } from '../cards/cardCatalog';
import { QualityOverride } from '../core/QualityManager';
import type { WorkshopThemeName } from '../scene/WorkshopTheme';
import type { WorkshopWeatherName } from '../scene/WorkshopWeather';

export interface OwnedCardRecord {
  count: number;
  firstObtainedAt: number;
  lastObtainedAt: number;
}

export interface UserSettings {
  theme: WorkshopThemeName;
  weather: WorkshopWeatherName;
  snowAmbienceEnabled: boolean;
  soundMuted: boolean;
  volume: number;
  bgmEnabled: boolean;
  ambienceEnabled: boolean;
  sfxEnabled: boolean;
  quality: QualityOverride;
  reducedMotion: boolean;
  reducedFlash: boolean;
}

export interface DrawHistoryEntry {
  cardId: string;
  obtainedAt: number;
  isNew: boolean;
  rewardId?: string;
  rewardOrdinal?: number;
}

const ACHIEVEMENTS = ['basic', 'collector', 'dream', 'all', 'expanded-basic', 'expanded-collector', 'expanded-all'] as const;
export type CollectionAchievement = typeof ACHIEVEMENTS[number];

export interface PendingReward {
  id: string;
  cardIds: string[];
  claimed: number;
  claimedOrdinals?: number[];
}

export function isRewardClaimed(reward: Pick<PendingReward, 'claimed' | 'claimedOrdinals'>, ordinal: number): boolean {
  return ordinal < reward.claimed || (reward.claimedOrdinals?.includes(ordinal) ?? false);
}

export interface CollectionSaveData {
  schemaVersion: 1;
  owned: Record<string, OwnedCardRecord>;
  totalDraws: number;
  consecutiveDupes: number;
  history: DrawHistoryEntry[];
  settings: UserSettings;
  updatedAt: number;
  pendingReward?: PendingReward;
  albumAchievements?: CollectionAchievement[];
}

export const STORAGE_KEY = 'capylulu_magic_factory_save_v1';
const MAX_HISTORY_ITEMS = 80;
const publishedIds = new Set(Array.from({ length: CARD_COUNT }, (_, i) => publishedCardId(i + 1)));

function detectReducedMotionDefault(): boolean {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}

export function createDefaultSettings(): UserSettings {
  return {
    theme: 'day',
    weather: 'snow',
    snowAmbienceEnabled: true,
    soundMuted: false,
    volume: 0.75,
    bgmEnabled: true,
    ambienceEnabled: true,
    sfxEnabled: true,
    quality: 'auto',
    reducedMotion: detectReducedMotionDefault(),
    reducedFlash: detectReducedMotionDefault()
  };
}

export function createDefaultSaveData(keepSettings?: UserSettings): CollectionSaveData {
  return {
    schemaVersion: 1,
    owned: {},
    totalDraws: 0,
    consecutiveDupes: 0,
    history: [],
    settings: keepSettings ? { ...keepSettings } : createDefaultSettings(),
    updatedAt: Date.now()
  };
}

function sanitizeSettings(raw: unknown): UserSettings {
  const def = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;
  const q = r.quality;
  const validQuality: QualityOverride =
    q === 'auto' || q === 'high' || q === 'medium' || q === 'low' ? q : def.quality;

  return {
    theme: r.theme === 'night' ? 'night' : 'day',
    weather: r.weather === 'clear' || r.weather === 'snow' ? r.weather : def.weather,
    snowAmbienceEnabled: typeof r.snowAmbienceEnabled === 'boolean' ? r.snowAmbienceEnabled : def.snowAmbienceEnabled,
    soundMuted: typeof r.soundMuted === 'boolean' ? r.soundMuted : def.soundMuted,
    volume: typeof r.volume === 'number' && Number.isFinite(r.volume) ? Math.min(1, Math.max(0, r.volume)) : def.volume,
    bgmEnabled: typeof r.bgmEnabled === 'boolean' ? r.bgmEnabled : def.bgmEnabled,
    ambienceEnabled: typeof r.ambienceEnabled === 'boolean' ? r.ambienceEnabled : def.ambienceEnabled,
    sfxEnabled: typeof r.sfxEnabled === 'boolean' ? r.sfxEnabled : def.sfxEnabled,
    quality: validQuality,
    reducedMotion: typeof r.reducedMotion === 'boolean' ? r.reducedMotion : def.reducedMotion,
    reducedFlash: typeof r.reducedFlash === 'boolean' ? r.reducedFlash : def.reducedFlash
  };
}

function sanitizeSaveData(raw: unknown): CollectionSaveData {
  const base = createDefaultSaveData();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;

  const owned: Record<string, OwnedCardRecord> = {};
  if (r.owned && typeof r.owned === 'object') {
    for (const [cardId, val] of Object.entries(r.owned as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const rec = val as Record<string, unknown>;
      const count = typeof rec.count === 'number' && rec.count >= 1 ? Math.floor(rec.count) : 0;
      if (count <= 0) continue;
      const first = typeof rec.firstObtainedAt === 'number' && Number.isFinite(rec.firstObtainedAt) ? rec.firstObtainedAt : Date.now();
      const last = typeof rec.lastObtainedAt === 'number' && Number.isFinite(rec.lastObtainedAt) ? rec.lastObtainedAt : first;
      owned[cardId] = { count, firstObtainedAt: first, lastObtainedAt: last };
    }
  }

  const history: DrawHistoryEntry[] = Array.isArray(r.history)
    ? r.history
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
        .slice(0, MAX_HISTORY_ITEMS)
        .map((h) => ({
          cardId: String(h.cardId || ''),
          obtainedAt: typeof h.obtainedAt === 'number' ? h.obtainedAt : Date.now(),
          isNew: Boolean(h.isNew),
          rewardId: typeof h.rewardId === 'string' && h.rewardId.length <= 80 ? h.rewardId : undefined,
          rewardOrdinal: typeof h.rewardOrdinal === 'number' && Number.isInteger(h.rewardOrdinal) &&
            h.rewardOrdinal >= 0 && h.rewardOrdinal <= 2 ? h.rewardOrdinal : undefined
        }))
        .filter((h) => h.cardId.length > 0)
    : [];

  const reward = r.pendingReward as Partial<PendingReward> | undefined;
  const pendingReward: PendingReward | undefined = reward && typeof reward.id === 'string' && reward.id.length > 0 && reward.id.length <= 80 &&
    Array.isArray(reward.cardIds) && (reward.cardIds.length === 1 || reward.cardIds.length === 3) &&
    reward.cardIds.every((id) => publishedIds.has(id)) &&
    typeof reward.claimed === 'number' && Number.isInteger(reward.claimed) &&
    reward.claimed >= 0 && reward.claimed < reward.cardIds.length
    ? { id: reward.id, cardIds: reward.cardIds, claimed: reward.claimed }
    : undefined;
  if (pendingReward && Array.isArray(reward?.claimedOrdinals)) {
    const remaining = [...new Set(reward.claimedOrdinals)].filter((ordinal) =>
      Number.isInteger(ordinal) && ordinal >= pendingReward.claimed && ordinal < pendingReward.cardIds.length
    );
    if (remaining.length < pendingReward.cardIds.length - pendingReward.claimed && remaining.length) {
      pendingReward.claimedOrdinals = remaining;
    }
  }
  return {
    schemaVersion: 1,
    owned,
    totalDraws: typeof r.totalDraws === 'number' && r.totalDraws >= 0 ? Math.floor(r.totalDraws) : 0,
    consecutiveDupes:
      typeof r.consecutiveDupes === 'number' && r.consecutiveDupes >= 0 ? Math.floor(r.consecutiveDupes) : 0,
    history,
    settings: sanitizeSettings(r.settings),
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : Date.now(),
    pendingReward,
    albumAchievements: Array.isArray(r.albumAchievements)
      ? [...new Set(r.albumAchievements.filter((value): value is CollectionAchievement =>
          ACHIEVEMENTS.some((achievement) => achievement === value)
        ))]
      : undefined
  };
}

/**
 * Versioned localStorage persistence wrapper with resilient parse guards and JSON export/import.
 */
export class StorageService {
  load(): CollectionSaveData {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultSaveData();
      return sanitizeSaveData(JSON.parse(raw));
    } catch {
      return createDefaultSaveData();
    }
  }

  save(data: CollectionSaveData): boolean {
    try {
      data.updatedAt = Date.now();
      if (data.history.length > MAX_HISTORY_ITEMS) {
        data.history = data.history.slice(0, MAX_HISTORY_ITEMS);
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (err) {
      console.warn('[StorageService] Failed to persist save data:', err);
      return false;
    }
  }

  resetCollection(keepSettings?: UserSettings): CollectionSaveData {
    const fresh = createDefaultSaveData(keepSettings);
    this.save(fresh);
    return fresh;
  }

  exportJSON(data: CollectionSaveData): string {
    return JSON.stringify(data, null, 2);
  }

  importJSON(rawJson: string): CollectionSaveData | null {
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed || typeof parsed !== 'object') return null;
      const sanitized = sanitizeSaveData(parsed);
      return this.save(sanitized) ? sanitized : null;
    } catch {
      return null;
    }
  }
}
