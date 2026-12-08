import { CardCatalogItem, HoloGlobalConfig } from './types';

export type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Source = HTMLImageElement | Canvas | ImageBitmap;
export type Layer = Canvas | ImageBitmap;

export interface NormalizedBox {
  nx0: number;
  ny0: number;
  nx1: number;
  ny1: number;
}

export interface NormalizedCardBundle {
  cardId: string;
  key: string;
  aspect: number;
  renderSchema: 'v1' | 'v2';
  normRect: [number, number, number, number];
  bgSource: Layer | null;
  subSource: Layer | null;
  frameSource: Layer | null;
  foilSource: Layer | null;
  maskSource: Layer | null;
  emissiveSource: Layer | null;
  fgSource: Layer | null;
  silhouette?: string | null;
}

function getSourceDims(src: Source): { w: number; h: number } {
  if ('naturalWidth' in src) {
    return { w: src.naturalWidth || src.width || 1, h: src.naturalHeight || src.height || 1 };
  }
  return { w: src.width || 1, h: src.height || 1 };
}

function createCanvas(width: number, height: number): Canvas {
  if (typeof document === 'undefined') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export async function loadImage(url: string): Promise<HTMLImageElement | ImageBitmap> {
  if (typeof document === 'undefined') {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to load image: ${url}`);
    return createImageBitmap(await response.blob());
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

/**
 * Fallback alpha-box detection if a card JSON entry lacks `normalization.detectedContentBox`.
 */
export function detectContentBox(src: Source): NormalizedBox {
  const { w: sw, h: sh } = getSourceDims(src);
  const maxSide = 512;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const c = createCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const alphaTh = 110;
  const minPx = Math.max(3, Math.round(Math.min(w, h) * 0.008));

  let minY = 0;
  let maxY = h - 1;
  let minX = 0;
  let maxX = w - 1;
  let found = false;

  for (let y = 0; y < h; y++) {
    let cnt = 0;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] >= alphaTh) cnt++;
    if (cnt >= minPx) {
      minY = y;
      found = true;
      break;
    }
  }
  if (!found) {
    c.width = 0;
    c.height = 0;
    return { nx0: 0, ny0: 0, nx1: 1, ny1: 1 };
  }

  for (let y = h - 1; y >= minY; y--) {
    let cnt = 0;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] >= alphaTh) cnt++;
    if (cnt >= minPx) {
      maxY = y;
      break;
    }
  }
  for (let x = 0; x < w; x++) {
    let cnt = 0;
    for (let y = minY; y <= maxY; y++) if (data[(y * w + x) * 4 + 3] >= alphaTh) cnt++;
    if (cnt >= minPx) {
      minX = x;
      break;
    }
  }
  for (let x = w - 1; x >= minX; x--) {
    let cnt = 0;
    for (let y = minY; y <= maxY; y++) if (data[(y * w + x) * 4 + 3] >= alphaTh) cnt++;
    if (cnt >= minPx) {
      maxX = x;
      break;
    }
  }

  c.width = 0;
  c.height = 0;
  return {
    nx0: minX / w,
    ny0: minY / h,
    nx1: (maxX + 1) / w,
    ny1: (maxY + 1) / h
  };
}

/**
 * Radial background bleed extension matching original holo workbench 1:1 (prevents dark edge seams).
 */
export function buildAutoBleedBg(src: Source, maxSide = 1400): Canvas {
  const { w: sw, h: sh } = getSourceDims(src);
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const c = createCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const corners = [3, (w - 1) * 4 + 3, (h - 1) * w * 4 + 3, ((h - 1) * w + (w - 1)) * 4 + 3];
  if (corners.every((i) => data[i] >= 245)) return c;

  const copy = new Uint8ClampedArray(data);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const solidTh = 245;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (copy[idx + 3] >= solidTh) {
        data[idx + 3] = 255;
        continue;
      }
      const dx = cx - x;
      const dy = cy - y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1) {
        data[idx + 3] = 255;
        continue;
      }
      let lo = 0;
      let hi = 1;
      for (let step = 0; step < 10; step++) {
        const mid = (lo + hi) * 0.5;
        const sx = Math.round(x + dx * mid);
        const sy = Math.round(y + dy * mid);
        if (copy[(sy * w + sx) * 4 + 3] >= solidTh) hi = mid;
        else lo = mid;
      }
      const tIn = Math.min(1.0, hi + 5.0 / dist);
      const fx = Math.max(0, Math.min(w - 1, Math.round(x + dx * tIn)));
      const fy = Math.max(0, Math.min(h - 1, Math.round(y + dy * tIn)));
      const fIdx = (fy * w + fx) * 4;
      data[idx] = copy[fIdx];
      data[idx + 1] = copy[fIdx + 1];
      data[idx + 2] = copy[fIdx + 2];
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return c;
}

function fillOuterMarginSolid(
  canvasEl: Canvas,
  innerLeft: number,
  innerTop: number,
  innerRight: number,
  innerBottom: number
): void {
  const w = canvasEl.width;
  const h = canvasEl.height;
  const l = Math.max(0, Math.min(w - 1, Math.ceil(innerLeft) + 2));
  const t = Math.max(0, Math.min(h - 1, Math.ceil(innerTop) + 2));
  const r = Math.max(l, Math.min(w - 1, Math.floor(innerRight) - 2));
  const b = Math.max(t, Math.min(h - 1, Math.floor(innerBottom) - 2));
  if (l <= 0 && t <= 0 && r >= w - 1 && b >= h - 1) return;

  const ctx = canvasEl.getContext('2d')!;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let y = 0; y < h; y++) {
    const sy = y < t ? t : y > b ? b : y;
    for (let x = 0; x < w; x++) {
      if (x >= l && x <= r && y >= t && y <= b) continue;
      const sx = x < l ? l : x > r ? r : x;
      const dstIdx = (y * w + x) * 4;
      const srcIdx = (sy * w + sx) * 4;
      d[dstIdx] = d[srcIdx];
      d[dstIdx + 1] = d[srcIdx + 1];
      d[dstIdx + 2] = d[srcIdx + 2];
      d[dstIdx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Resamples all 4 layers using the EXACT same detectedContentBox affine transform so zero drift can occur.
 */
export function resampleLayerToCanonical(
  src: Source,
  box: NormalizedBox,
  targetW: number,
  targetH: number,
  padPx: number,
  fitMode: 'exact' | 'height',
  srcVisibleAspect: number,
  isSolidBg: boolean
): Canvas {
  const c = createCanvas(targetW, targetH);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const maxInnerW = targetW - 2 * padPx;
  const maxInnerH = targetH - 2 * padPx;
  let innerW = maxInnerW;
  let innerH = maxInnerH;

  if (fitMode === 'height') {
    innerH = maxInnerH;
    innerW = innerH * srcVisibleAspect;
    if (innerW > maxInnerW) {
      innerW = maxInnerW;
      innerH = innerW / srcVisibleAspect;
    }
  }

  const nw = Math.max(0.05, box.nx1 - box.nx0);
  const nh = Math.max(0.05, box.ny1 - box.ny0);
  const dw = innerW / nw;
  const dh = innerH / nh;
  const dx = (targetW - innerW) * 0.5 - box.nx0 * dw;
  const dy = (targetH - innerH) * 0.5 - box.ny0 * dh;

  ctx.drawImage(src, dx, dy, dw, dh);

  if (isSolidBg) {
    fillOuterMarginSolid(c, dx, dy, dx + dw, dy + dh);
  }
  return c;
}

export function buildCardMaskFromFrame(src: Source): Canvas {
  const { w: sw, h: sh } = getSourceDims(src);
  const maxSide = 1024;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const c = createCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const total = w * h;
  const outside = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryPush = (p: number) => {
    if (!outside[p] && data[p * 4 + 3] < 110) {
      outside[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    tryPush(x);
    tryPush((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    tryPush(y * w);
    tryPush(y * w + (w - 1));
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) tryPush(p - 1);
    if (x < w - 1) tryPush(p + 1);
    if (y > 0) tryPush(p - w);
    if (y < h - 1) tryPush(p + w);
  }
  for (let p = 0; p < total; p++) {
    const idx = p * 4;
    data[idx] = 255;
    data[idx + 1] = 255;
    data[idx + 2] = 255;
    if (!outside[p]) data[idx + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  return c;
}

function buildCardMaskFromFrameV2(src: Source): Canvas {
  const { w: sw, h: sh } = getSourceDims(src);
  const maxSide = 1024;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const c = createCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const pw = w + 2;
  const ph = h + 2;
  const totalP = pw * ph;
  const outside = new Uint8Array(totalP);
  const queue = new Int32Array(totalP);
  let head = 0;
  let tail = 0;

  const isTransparent = (px: number, py: number) => {
    if (px === 0 || px === pw - 1 || py === 0 || py === ph - 1) return true;
    return data[((py - 1) * w + (px - 1)) * 4 + 3] < 110;
  };
  const tryPush = (px: number, py: number) => {
    const idx = py * pw + px;
    if (!outside[idx] && isTransparent(px, py)) {
      outside[idx] = 1;
      queue[tail++] = idx;
    }
  };
  tryPush(0, 0);
  while (head < tail) {
    const idx = queue[head++];
    const px = idx % pw;
    const py = (idx - px) / pw;
    if (px > 0) tryPush(px - 1, py);
    if (px < pw - 1) tryPush(px + 1, py);
    if (py > 0) tryPush(px, py - 1);
    if (py < ph - 1) tryPush(px, py + 1);
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      if (!outside[(y + 1) * pw + (x + 1)]) data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return c;
}

function ensureSafeTexSize(src: Source | null, maxSide = 2048): Canvas | null {
  if (!src) return null;
  const { w, h } = getSourceDims(src);
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const c = createCanvas(cw, ch);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, cw, ch);
  return c;
}

function computeNormMapping(
  box: NormalizedBox,
  visibleAspect: number,
  origAspect: number,
  u: HoloGlobalConfig['uniformSize']
): { aspect: number; rect: [number, number, number, number] } {
  if (!u.enabled) {
    return { aspect: origAspect, rect: [1, 1, 0, 0] };
  }
  const targetH = u.canonicalSize.height;
  const targetW = u.canonicalSize.width || Math.round(targetH * u.targetAspect);
  const padPx = Math.round(targetH * u.safeMarginRatio);
  const maxInnerW = targetW - 2 * padPx;
  const maxInnerH = targetH - 2 * padPx;
  let innerW = maxInnerW;
  let innerH = maxInnerH;
  if (u.fitMode === 'height') {
    innerH = maxInnerH;
    innerW = innerH * visibleAspect;
    if (innerW > maxInnerW) {
      innerW = maxInnerW;
      innerH = innerW / visibleAspect;
    }
  }
  const nw = Math.max(0.05, box.nx1 - box.nx0);
  const nh = Math.max(0.05, box.ny1 - box.ny0);
  const iw = innerW / targetW;
  const ih = innerH / targetH;
  const ix0 = (1.0 - iw) * 0.5;
  const iv0 = (1.0 - ih) * 0.5;
  const sx = nw / iw;
  const sy = nh / ih;
  const bx = box.nx0 - ix0 * sx;
  const by = (1.0 - box.ny1) - iv0 * sy;
  return { aspect: targetW / targetH, rect: [sx, sy, bx, by] };
}

function buildFallbackMaskFromBg(src: Source): Canvas {
  const { w, h } = getSourceDims(src);
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 255;
    d[i + 1] = 255;
    d[i + 2] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  return c;
}

export function releaseLayer(c: Layer | null): void {
  if (!c) return;
  if ('close' in c) c.close();
  else {
    c.width = 0;
    c.height = 0;
  }
}

export async function buildBundle(
  card: CardCatalogItem,
  globalCfg: HoloGlobalConfig,
  key: string
): Promise<NormalizedCardBundle> {
  const isV2 = card.renderSchema === 'v2';
  const [bgImg, subImg, frameImg, foilImg, emissiveImg, fgImg] = await Promise.all([
    card.layerUrls.bg ? loadImage(card.layerUrls.bg) : Promise.resolve(null),
    card.layerUrls.sub ? loadImage(card.layerUrls.sub) : Promise.resolve(null),
    card.layerUrls.frame ? loadImage(card.layerUrls.frame) : Promise.resolve(null),
    card.layerUrls.foil ? loadImage(card.layerUrls.foil) : Promise.resolve(null),
    isV2 && card.layerUrls.emissive ? loadImage(card.layerUrls.emissive) : Promise.resolve(null),
    isV2 && card.layerUrls.fg ? loadImage(card.layerUrls.fg) : Promise.resolve(null)
  ]);

  const bgBleed = bgImg ? buildAutoBleedBg(bgImg, isV2 ? 1600 : 1400) : null;
  const refImg = frameImg || bgImg || subImg;
  const jsonBox = card.normalization?.detectedContentBox;
  const box: NormalizedBox = jsonBox
    ? { nx0: jsonBox.x0, ny0: jsonBox.y0, nx1: jsonBox.x1, ny1: jsonBox.y1 }
    : refImg
      ? detectContentBox(refImg)
      : { nx0: 0, ny0: 0, nx1: 1, ny1: 1 };

  const origW = card.normalization?.originalSize?.width || (refImg ? getSourceDims(refImg).w : 1000);
  const origH = card.normalization?.originalSize?.height || (refImg ? getSourceDims(refImg).h : 1350);
  const nw = Math.max(0.05, box.nx1 - box.nx0);
  const nh = Math.max(0.05, box.ny1 - box.ny0);
  const visibleAspect = (nw * origW) / (nh * origH);

  const u = globalCfg.uniformSize;
  if (isV2) {
    // v2.1.0 UR/XR lossless path: NEVER physically crop sub/emissive/fg; shader applies shaderNormRect.
    const computed = computeNormMapping(box, visibleAspect, origW / origH, u);
    const normRect: [number, number, number, number] = card.normalization?.shaderNormRect
      ? [...card.normalization.shaderNormRect]
      : computed.rect;
    const maskSource = frameImg
      ? buildCardMaskFromFrameV2(frameImg)
      : bgImg
        ? buildFallbackMaskFromBg(bgImg)
        : null;
    const subSource = ensureSafeTexSize(subImg, 2048);
    const frameSource = ensureSafeTexSize(frameImg, 2048);
    const foilSource = ensureSafeTexSize(foilImg, 2048);
    const emissiveSource = ensureSafeTexSize(emissiveImg, 2048);
    const fgSource = ensureSafeTexSize(fgImg, 2048);
    for (const image of [bgImg, subImg, frameImg, foilImg, emissiveImg, fgImg]) {
      if (image && 'close' in image) image.close();
    }
    return {
      cardId: card.id,
      key,
      aspect: computed.aspect,
      renderSchema: 'v2',
      normRect,
      bgSource: bgBleed,
      subSource,
      frameSource,
      foilSource,
      maskSource,
      emissiveSource,
      fgSource
    };
  }

  if (!u.enabled) {
    const toCanvas = (img: HTMLImageElement | ImageBitmap | null) => {
      if (!img) return null;
      const { w, h } = getSourceDims(img);
      const c = createCanvas(w, h);
      c.getContext('2d')!.drawImage(img, 0, 0, w, h);
      return c;
    };
    const maskSource = frameImg
      ? buildCardMaskFromFrame(frameImg)
      : bgImg
        ? buildFallbackMaskFromBg(bgImg)
        : null;
    return {
      cardId: card.id,
      key,
      aspect: origW / origH,
      renderSchema: 'v1',
      normRect: [1, 1, 0, 0],
      bgSource: bgBleed,
      subSource: toCanvas(subImg),
      frameSource: toCanvas(frameImg),
      foilSource: toCanvas(foilImg),
      maskSource,
      emissiveSource: null,
      fgSource: null
    };
  }

  const targetH = u.canonicalSize.height;
  const targetW = u.canonicalSize.width || Math.round(targetH * u.targetAspect);
  const padPx = Math.round(targetH * u.safeMarginRatio);
  const fit = u.fitMode;

  const bgSource = bgBleed
    ? resampleLayerToCanonical(bgBleed, box, targetW, targetH, padPx, fit, visibleAspect, true)
    : null;
  if (bgBleed && bgBleed !== bgSource) {
    releaseLayer(bgBleed);
  }

  const subSource = subImg
    ? resampleLayerToCanonical(subImg, box, targetW, targetH, padPx, fit, visibleAspect, false)
    : null;
  const frameSource = frameImg
    ? resampleLayerToCanonical(frameImg, box, targetW, targetH, padPx, fit, visibleAspect, false)
    : null;
  const foilSource = foilImg
    ? resampleLayerToCanonical(foilImg, box, targetW, targetH, padPx, fit, visibleAspect, false)
    : null;

  let maskSource: Canvas | null = null;
  if (frameSource) {
    maskSource = buildCardMaskFromFrame(frameSource);
  } else if (bgImg) {
    const rawMask = buildFallbackMaskFromBg(bgImg);
    maskSource = resampleLayerToCanonical(rawMask, box, targetW, targetH, padPx, fit, visibleAspect, false);
    releaseLayer(rawMask);
  }

  for (const image of [bgImg, subImg, frameImg, foilImg]) {
    if (image && 'close' in image) image.close();
  }
  return {
    cardId: card.id,
    key,
    aspect: targetW / targetH,
    renderSchema: 'v1',
    normRect: [1, 1, 0, 0],
    bgSource,
    subSource,
    frameSource,
    foilSource,
    maskSource,
    emissiveSource: null,
    fgSource: null
  };
}
