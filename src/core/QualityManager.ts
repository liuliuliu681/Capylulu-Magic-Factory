export type QualityTier = 'high' | 'medium' | 'low';
export type QualityOverride = 'auto' | QualityTier;

export interface QualityProfile {
  tier: QualityTier;
  isMobileViewport: boolean;
  maxPixelRatio: number;
  shadowMapSize: number;
  msaaSamples: number;
  bloomEnabled: boolean;
  particleScale: number;
  crystalGlassSegments: number;
}

/**
 * Evaluates device capability & viewport dimensions to select appropriate
 * rendering resolution, shadow accuracy, MSAA, and particle budget.
 */
export class QualityManager {
  private override: QualityOverride = 'auto';
  private profile: QualityProfile;
  private visibilityListeners = new Set<(hidden: boolean) => void>();
  private boundOnVisibility: () => void;

  constructor() {
    this.profile = this.computeProfile();
    this.boundOnVisibility = () => {
      const hidden = document.hidden;
      for (const cb of this.visibilityListeners) cb(hidden);
    };
    document.addEventListener('visibilitychange', this.boundOnVisibility);
  }

  get current(): QualityProfile {
    return this.profile;
  }

  getOverride(): QualityOverride {
    return this.override;
  }

  setOverride(mode: QualityOverride): QualityProfile {
    this.override = mode;
    return this.refresh();
  }

  refresh(): QualityProfile {
    this.profile = this.computeProfile();
    return this.profile;
  }

  onVisibilityChange(cb: (hidden: boolean) => void): () => void {
    this.visibilityListeners.add(cb);
    return () => this.visibilityListeners.delete(cb);
  }

  dispose(): void {
    document.removeEventListener('visibilitychange', this.boundOnVisibility);
    this.visibilityListeners.clear();
  }

  private computeProfile(): QualityProfile {
    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 800;
    const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const isMobileViewport = width < 768 || (isCoarsePointer && Math.min(width, height) < 900);
    const cores = navigator.hardwareConcurrency ?? 8;
    const dpr = window.devicePixelRatio || 1;

    const tier: QualityTier =
      this.override !== 'auto'
        ? this.override
        : isMobileViewport && (cores <= 4 || width < 420)
          ? 'low'
          : isMobileViewport || cores <= 4
            ? 'medium'
            : 'high';

    if (tier === 'low') {
      return {
        tier: 'low',
        isMobileViewport,
        maxPixelRatio: Math.min(dpr, 1.35),
        shadowMapSize: 1024,
        msaaSamples: 0,
        bloomEnabled: true,
        particleScale: 0.5,
        crystalGlassSegments: 40
      };
    }

    if (tier === 'medium') {
      return {
        tier: 'medium',
        isMobileViewport,
        maxPixelRatio: Math.min(dpr, 1.5),
        shadowMapSize: 1024,
        msaaSamples: 0,
        bloomEnabled: true,
        particleScale: 0.72,
        crystalGlassSegments: 52
      };
    }

    return {
      tier: 'high',
      isMobileViewport,
      maxPixelRatio: Math.min(dpr, 2.0),
      shadowMapSize: 2048,
      msaaSamples: 4,
      bloomEnabled: true,
      particleScale: 1.0,
      crystalGlassSegments: 64
    };
  }
}
