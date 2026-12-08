import { buildBundle, releaseLayer, type Layer } from './CardNormalization';
import { makeCardSilhouette } from './CardSilhouette';
import type { CardCatalogItem, HoloGlobalConfig } from './types';

type Request = { id: number; card: CardCatalogItem; config: HoloGlobalConfig; key: string };
const scope = self as unknown as {
  onmessage: (event: MessageEvent<Request>) => void;
  postMessage: (data: object, transfer?: Transferable[]) => void;
};

scope.onmessage = async ({ data: { id, card, config, key } }) => {
  try {
    const bundle = await buildBundle(card, config, key);
    const keys = ['bgSource', 'subSource', 'frameSource', 'foilSource', 'maskSource', 'emissiveSource', 'fgSource'] as const;
    const layers = keys.map((name) => bundle[name]);
    try {
      const silhouette = (card.tier === 'collector' || card.tier === 'dream') && bundle.maskSource
        ? await makeCardSilhouette(bundle.maskSource, bundle.aspect, bundle.normRect).catch(() => null)
        : null;
      const transfer: ImageBitmap[] = [];
      try {
        for (const [index, name] of keys.entries()) {
          const layer: Layer | null = layers[index];
          if (!layer) continue;
          const premul = name !== 'bgSource' && name !== 'maskSource';
          const bitmap = await createImageBitmap(layer, {
            imageOrientation: 'flipY',
            premultiplyAlpha: premul ? 'premultiply' : 'none',
            colorSpaceConversion: 'none'
          });
          transfer.push(bitmap);
          bundle[name] = bitmap;
        }
        scope.postMessage({ id, bundle: { ...bundle, silhouette } }, transfer);
      } catch (error) {
        for (const bitmap of transfer) bitmap.close();
        throw error;
      }
    } finally {
      for (const layer of layers) releaseLayer(layer);
    }
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
