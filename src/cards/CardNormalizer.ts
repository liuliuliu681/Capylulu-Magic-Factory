import type { CardCatalogItem, HoloGlobalConfig } from './types';
import { buildAutoBleedBg, buildBundle, loadImage, releaseLayer, type Canvas, type NormalizedCardBundle } from './CardNormalization';

type WorkerResponse =
  | { id: number; bundle: NormalizedCardBundle }
  | { id: number; error: string };

/**
 * Bounded LRU cache converting raw 4-layer PNGs + uniform card back into GPU-ready normalized canvases
 * on demand so mobile/desktop memory never grows unbounded across 16 cards (64 PNGs).
 */
export class CardNormalizer {
  private cache = new Map<string, NormalizedCardBundle>();
  private inFlight = new Map<string, Promise<NormalizedCardBundle>>();
  private readonly backs = new Map<string, Promise<Canvas>>();
  private readonly workerTasks = new Map<number, { resolve: (bundle: NormalizedCardBundle) => void; reject: (error: Error) => void }>();
  private worker: Worker | undefined;
  private jobId = 0;
  private disposed = false;

  constructor(private readonly maxCachedCards = 4) {}

  async getCardBack(url: string): Promise<Canvas> {
    const existing = this.backs.get(url);
    if (existing) return existing;
    const promise = loadImage(url).then(buildAutoBleedBg).catch((error) => {
      this.backs.delete(url);
      throw error;
    });
    this.backs.set(url, promise);
    return promise;
  }

  async getNormalizedCard(card: CardCatalogItem, globalCfg: HoloGlobalConfig): Promise<NormalizedCardBundle> {
    const u = globalCfg.uniformSize;
    const key = `${card.id}|${u.enabled}|${u.targetAspect.toFixed(4)}|${u.fitMode}|${u.canonicalSize.width}x${u.canonicalSize.height}`;

    const hit = this.cache.get(key);
    if (hit) {
      // Refresh LRU recency
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const job = this.normalize(card, globalCfg, key)
      .then((bundle) => {
        this.inFlight.delete(key);
        if (this.disposed) {
          this.releaseBundle(bundle);
          throw new Error('Card normalizer disposed');
        }
        this.cache.set(key, bundle);
        this.evictIfNeeded();
        return bundle;
      })
      .catch((err) => {
        this.inFlight.delete(key);
        throw err;
      });

    this.inFlight.set(key, job);
    return job;
  }

  private async normalize(card: CardCatalogItem, config: HoloGlobalConfig, key: string): Promise<NormalizedCardBundle> {
    if (this.disposed) throw new Error('Card normalizer disposed');
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
      return buildBundle(card, config, key);
    }
    try {
      if (!this.worker) {
        this.worker = new Worker(new URL('./CardNormalizer.worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
          const callback = this.workerTasks.get(data.id);
          this.workerTasks.delete(data.id);
          if (!callback) return;
          if ('bundle' in data) callback.resolve(data.bundle);
          else callback.reject(new Error(data.error));
        };
        this.worker.onerror = () => this.stopWorker();
      }
      const id = ++this.jobId;
      const layerUrls = { ...card.layerUrls };
      for (const key of Object.keys(layerUrls) as (keyof typeof layerUrls)[]) {
        const url = layerUrls[key];
        if (url) layerUrls[key] = new URL(url, document.baseURI).href;
      }
      return await new Promise<NormalizedCardBundle>((resolve, reject) => {
        this.workerTasks.set(id, { resolve, reject });
        this.worker!.postMessage({ id, card: { ...card, layerUrls }, config, key });
      });
    } catch (error) {
      if (this.disposed) throw error;
      return buildBundle(card, config, key);
    }
  }

  private evictIfNeeded(): void {
    while (this.cache.size > this.maxCachedCards) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      const old = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (old) this.releaseBundle(old);
    }
  }

  private releaseBundle(bundle: NormalizedCardBundle): void {
    for (const layer of [
      bundle.bgSource,
      bundle.subSource,
      bundle.frameSource,
      bundle.foilSource,
      bundle.maskSource,
      bundle.emissiveSource,
      bundle.fgSource
    ]) {
      releaseLayer(layer);
    }
  }

  private stopWorker(): void {
    this.worker?.terminate();
    this.worker = undefined;
    for (const callback of this.workerTasks.values()) callback.reject(new Error('Card normalization worker stopped'));
    this.workerTasks.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.stopWorker();
    for (const bundle of this.cache.values()) this.releaseBundle(bundle);
    this.cache.clear();
    for (const back of this.backs.values()) void back.then(releaseLayer, () => {});
    this.backs.clear();
  }
}
