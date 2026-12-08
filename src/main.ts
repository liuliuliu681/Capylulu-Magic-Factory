import { loadCardCatalog } from './cards/cardCatalog';
import { HoloCardRenderer } from './cards/HoloCardRenderer';
export { MagicFactoryApp } from './workshop';

export async function mountIsolatedCardTest(initialCardId: string): Promise<void> {
  document.getElementById('app')?.remove();
  document.body.style.margin = '0';
  document.body.style.width = '100vw';
  document.body.style.height = '100vh';
  document.body.style.overflow = 'hidden';
  document.body.style.background = 'radial-gradient(circle at 46% 38%, #1e2235 0%, #0b0d14 74%)';

  const canvas = document.createElement('canvas');
  canvas.id = 'cardtest-canvas';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.touchAction = 'none';
  document.body.appendChild(canvas);

  const catalog = await loadCardCatalog('./assets/cards');
  const renderer = new HoloCardRenderer(canvas, 4);
  renderer.resume();

  const loadById = async (id: string) => {
    const item = catalog.byId.get(id) ?? catalog.cards[0];
    await renderer.loadCard(item);
    renderer.renderFrame();
    return renderer.getLoadedStatus();
  };

  await loadById(initialCardId);

  (window as unknown as Record<string, unknown>).__holoTest = {
    loadCard: loadById,
    setPose: (flipRad: number, tiltX: number, tiltY: number, timeMs?: number) => {
      renderer.setFlip(flipRad, true);
      renderer.setTilt(tiltX, tiltY, true);
      renderer.renderFrame(timeMs);
    },
    setUrFxOverride: (ov: unknown) => {
      renderer.setUrFxOverride(ov as never);
      renderer.renderFrame();
    },
    clearUrFxOverride: () => {
      renderer.clearUrFxOverride();
      renderer.renderFrame();
    },
    setDetailEnhance: (active: boolean) => {
      renderer.setDetailEnhance(active);
      renderer.renderFrame();
    },
    getCardMeta: (id: string) => {
      const c = catalog.byId.get(id);
      return c
        ? {
            id: c.id,
            tier: c.tier,
            rarity: c.rarity,
            renderSchema: c.renderSchema,
            params: c.params,
            normalization: c.normalization,
            renderGlobal: c.renderGlobal,
            hasFgUrl: Boolean(c.layerUrls.fg),
            hasEmissiveUrl: Boolean(c.layerUrls.emissive)
          }
        : null;
    },
    getLoadedStatus: () => renderer.getLoadedStatus(),
    getCardIds: () => catalog.cards.map((c) => c.id),
    dispose: () => renderer.dispose()
  };
}
