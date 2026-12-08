/** A narrow external light mask shaped by the same alpha used by front, back and bevel. */
export async function makeCardSilhouette(
  mask: HTMLCanvasElement | OffscreenCanvas | ImageBitmap,
  canonicalAspect?: number,
  normRect?: readonly [number, number, number, number]
): Promise<string> {
  const height = 258;
  const aspect = canonicalAspect && canonicalAspect > 0 ? canonicalAspect : mask.width / mask.height;
  const width = Math.round(height * aspect);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  if (normRect && (normRect[0] !== 1 || normRect[1] !== 1 || normRect[2] !== 0 || normRect[3] !== 0)) {
    const [sx, sy, bx, by] = normRect;
    const dw = width / Math.max(0.05, sx);
    const dh = height / Math.max(0.05, sy);
    const dx = -bx * dw;
    const dy = -(1 - sy - by) * dh;
    context.drawImage(mask, dx, dy, dw, dh);
  } else {
    context.drawImage(mask, 0, 0, width, height);
  }
  const image = context.getImageData(0, 0, width, height);
  const result = context.createImageData(width, height);
  const offsets = [-2, -1, 0, 1, 2];
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const pixel = (y * width + x) * 4;
      const inside = image.data[pixel + 3];
      if (inside >= 252) continue;
      let rim = 0;
      for (const dy of offsets) {
        for (const dx of offsets) {
          if (Math.abs(dx) + Math.abs(dy) > 3) continue;
          rim = Math.max(rim, image.data[((y + dy) * width + x + dx) * 4 + 3]);
        }
      }
      result.data[pixel] = result.data[pixel + 1] = result.data[pixel + 2] = 255;
      result.data[pixel + 3] = Math.max(0, rim - inside);
    }
  }
  context.putImageData(result, 0, 0);
  const blob = await canvas.convertToBlob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
