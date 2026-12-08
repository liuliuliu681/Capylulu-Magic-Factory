export interface CollectionOddsConfig {
  /** Base collection share, split evenly across the basic pool. */
  basic: number;
  /** Collector series share, split evenly across the collector pool. */
  collector: number;
  /** Dream Vault share, split evenly across the dream pool. */
  dream: number;
}

export const DEFAULT_COLLECTION_ODDS: Readonly<CollectionOddsConfig> = {
  basic: 0.60,
  collector: 0.28,
  dream: 0.12
};

export const COLLECTOR_DRAW_SHARE = DEFAULT_COLLECTION_ODDS.collector;
export const DREAM_DRAW_SHARE = DEFAULT_COLLECTION_ODDS.dream;

export interface CollectionCardPools<T> {
  basic: readonly T[];
  collector: readonly T[];
  dream: readonly T[];
}

export function pickCollectionCardFromPools<T>(
  pools: CollectionCardPools<T>,
  roll: number,
  odds: CollectionOddsConfig = DEFAULT_COLLECTION_ODDS
): T {
  const safeRoll = Math.min(0.999999999, Math.max(0, Number.isFinite(roll) ? roll : 0));
  const weighted = [
    { items: pools.basic, weight: odds.basic },
    { items: pools.collector, weight: odds.collector },
    { items: pools.dream, weight: odds.dream }
  ].filter((bucket) => bucket.items.length > 0 && bucket.weight > 0);

  if (!weighted.length) {
    const fallback = [...pools.basic, ...pools.collector, ...pools.dream];
    return fallback[Math.floor(safeRoll * fallback.length)];
  }

  const totalWeight = weighted.reduce((sum, bucket) => sum + bucket.weight, 0);
  let cursor = 0;
  for (let i = 0; i < weighted.length; i++) {
    const bucket = weighted[i];
    const normalized = bucket.weight / totalWeight;
    const isLast = i === weighted.length - 1;
    if (isLast || safeRoll < cursor + normalized) {
      const local = Math.min(0.999999999, Math.max(0, (safeRoll - cursor) / normalized));
      return bucket.items[Math.floor(local * bucket.items.length)];
    }
    cursor += normalized;
  }
  return weighted[weighted.length - 1].items[0];
}

export function pickCollectionCard<T>(
  basic: readonly T[], collector: readonly T[], roll: number, collectorShare = COLLECTOR_DRAW_SHARE
): T {
  const safeRoll = Math.min(0.999999999, Math.max(0, roll));
  if (!collector.length || collectorShare <= 0) return basic[Math.floor(safeRoll * basic.length)];
  if (!basic.length || collectorShare >= 1) return collector[Math.floor(safeRoll * collector.length)];
  const basicShare = 1 - collectorShare;
  return safeRoll < basicShare
    ? basic[Math.floor(safeRoll / basicShare * basic.length)]
    : collector[Math.floor((safeRoll - basicShare) / collectorShare * collector.length)];
}
