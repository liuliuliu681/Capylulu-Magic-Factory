import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { monitor } from './v51-browser-helpers.mjs';

const base = process.env.CAPYLULU_TEST_URL ?? 'http://127.0.0.1:49256/';
const capture = process.argv.includes('--write-thumbs');
const out = 'tests/artifacts/v5.6';
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const context = await browser.newContext({ viewport: { width: 1300, height: 900 } });
const page = await context.newPage();
const errors = [];
const results = [];
monitor(page, errors);

function readCanvas(canvas, format) {
  const source = document.createElement('canvas');
  source.width = canvas.width;
  source.height = canvas.height;
  const context = source.getContext('2d');
  context.drawImage(canvas, 0, 0);
  const rgba = context.getImageData(0, 0, source.width, source.height).data;
  let left = source.width, top = source.height, right = -1, bottom = -1;
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      if (rgba[(y * source.width + x) * 4 + 3] > 12) {
        left = Math.min(x, left);
        right = Math.max(x, right);
        top = Math.min(y, top);
        bottom = Math.max(y, bottom);
      }
    }
  }
  const width = right - left + 1;
  const height = bottom - top + 1;
  if (width < 150 || height < 200 || left < 5 || top < 5 || right >= source.width - 5 || bottom >= source.height - 5) {
    throw new Error('Invalid or clipped card canvas bounds: ' + JSON.stringify({ left, top, right, bottom }));
  }
  const thumb = document.createElement('canvas');
  thumb.width = format ? 286 : 100;
  thumb.height = format ? 400 : 140;
  const paint = thumb.getContext('2d');
  paint.imageSmoothingQuality = 'high';
  paint.drawImage(source, left, top, width, height, 0, 0, thumb.width, thumb.height);
  return format ? thumb.toDataURL('image/webp', .91) : Array.from(paint.getImageData(0, 0, thumb.width, thumb.height).data);
}

function mae(actual, expected) {
  let error = 0;
  for (const [i, value] of actual.entries()) error += Math.abs(value - expected[i]);
  return Number((error / actual.length).toFixed(2));
}

try {
  await page.goto(new URL('?cardtest=1', base).href);
  await page.waitForFunction(() => Boolean(window.__holoTest));
  const ids = await page.evaluate(() => window.__holoTest.getCardIds());
  const gpu = await page.evaluate(() => {
    const gl = document.querySelector('#cardtest-canvas').getContext('webgl');
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
  });
  assert.match(gpu, /RTX 5070 Laptop GPU.*Direct3D11/);
  assert.deepEqual(ids, Array.from({ length: 56 }, (_, i) => 'card_' + String(i + 1).padStart(2, '0')));
  const studio = capture ? null : await context.newPage();
  const groups = JSON.parse(await fs.readFile('src/cards/cardGroups.json', 'utf8'));
  for (const { filename, namespace, first, tier, count } of groups) {
    const folder = path.join('public/assets/cards', namespace);
    const jsonPath = path.join(folder, filename);
    const doc = JSON.parse(await fs.readFile(jsonPath, 'utf8'));
    if (studio && namespace) {
      await studio.goto(new URL('tools/holo-card-ur-studio-v2.html', base).href);
      await studio.locator('#folderInput').setInputFiles(path.resolve(folder));
      await studio.waitForFunction((n) => cards.length === n && textures.frame.loaded, count);
      await studio.locator('#backInput').setInputFiles(path.resolve('public/assets/cards', doc.global.cardBackFile));
      await studio.waitForFunction(() => textures.back.loaded);
      await studio.locator('#jsonInput').setInputFiles(path.resolve(jsonPath));
      await studio.waitForFunction((y) => backTransform.offsetY === y, doc.global.backTransform.offsetY);
    }
    for (const [index, source] of doc.cards.entries()) {
      const id = ids[first + index - 1];
      if (capture && !namespace) continue;
      const { status, meta } = await page.evaluate(async (id) => ({
        status: await window.__holoTest.loadCard(id), meta: window.__holoTest.getCardMeta(id)
      }), id);
      assert.ok(status.hasBg && status.hasSub && status.hasFrame && status.hasFoil && status.hasBack, id);
      assert.equal(status.hasEmissive, Boolean(source.files.emissive), id);
      assert.equal(status.hasFg, Boolean(source.files.fg), id);
      assert.equal(meta.tier, tier, id);
      assert.equal(meta.rarity, { basic: 'R', collector: 'XR', dream: 'UR' }[tier], id);
      assert.deepEqual(meta.renderGlobal, doc.global, id);
      assert.deepEqual(meta.normalization, source.normalization, id);
      assert.deepEqual(Object.fromEntries(Object.keys(source.params).map((key) => [key, meta.params[key]])), source.params, id);
      const result = { id, tier, renderSchema: status.renderSchema };
      if (namespace) {
        assert.equal(status.renderSchema, 'v2', id);
        assert.deepEqual([status.urFx.particleType, status.urFx.glowStrength], [0, 0], id);
        const render = (flip, format) => page.evaluate(({ flip, format, reader }) => {
          window.__holoTest.setPose(flip, 0, 0, 1250);
          return (0, eval)('(' + reader + ')')(document.querySelector('#cardtest-canvas'), format);
        }, { flip, format, reader: readCanvas.toString() });
        if (capture) {
          const data = await render(0, true);
          assert.match(data, /^data:image\/webp;base64,/);
          await fs.writeFile(`public/assets/cards/thumbs/${id}.webp`, Buffer.from(data.split(',')[1], 'base64'));
        } else {
          await studio.evaluate((i) => selectCard(i), index);
          for (const [side, flip] of [['front', 0], ['back', Math.PI]]) {
            const reference = await studio.evaluate(({ flip, reader }) => {
              document.getElementById('chkAuto').checked = false;
              curFlip = targetFlip = flip;
              curTiltX = targetTiltX = curTiltY = targetTiltY = 0;
              render(1250);
              return (0, eval)('(' + reader + ')')(canvas, false);
            }, { flip, reader: readCanvas.toString() });
            const actual = await render(flip, false);
            result[side] = mae(actual, reference);
            assert.ok(result[side] < 28, `${id} ${side} workbench MAE: ${result[side]}`);
          }
        }
      }
      results.push(result);
      console.log(id, tier, result.front ?? '');
    }
  }
  assert.deepEqual(errors, []);
  await fs.writeFile(`${out}/cards.json`, JSON.stringify({ gpu, results, errors }, null, 2));
} finally {
  await browser.close();
}
