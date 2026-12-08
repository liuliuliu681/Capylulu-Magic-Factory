import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { monitor, readSave, visibleCards } from './v51-browser-helpers.mjs';

const base = process.env.CAPYLULU_TEST_URL ?? 'http://127.0.0.1:49267/Capylulu-Magic-Factory/';
const output = process.env.CAPYLULU_TEST_EVIDENCE ?? 'tests/artifacts/release-preview';
const captures = process.argv.includes('--capture');
const mode = process.argv.includes('--mobile-only') ? 'mobile' : 'desktop';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const errors = [];
const results = { browser: browser.version(), mode };

async function ready(page) {
  await page.goto(base);
  await page.waitForFunction(() => performance.getEntriesByName('workshop:interactive').length, null, { timeout: 120_000 });
  assert.equal(await page.locator('canvas').count(), 2);
}

async function settled(page) {
  await page.locator('#card-reveal-overlay.is-settled').waitFor();
}

async function saved(page, total) {
  await page.waitForFunction((total) => {
    const save = JSON.parse(localStorage.getItem('capylulu_magic_factory_save_v1'));
    return save?.totalDraws === total && !save.pendingReward && !document.querySelector('#app.modal-open') &&
      !document.querySelector('#btn-primary').disabled;
  }, total);
  assert.equal(await page.locator('canvas').count(), 2);
}

async function screenshot(page, name) {
  if (captures) await page.screenshot({ path: path.join(output, name + '.png') });
}

async function record(page, name, action) {
  if (!captures) return action();
  const session = await page.context().newCDPSession(page);
  const frames = [];
  session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ data, time: metadata.timestamp });
    void session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 960, maxHeight: 600 });
  try {
    await page.waitForTimeout(350);
    await action();
    await page.waitForTimeout(400);
  } finally {
    await session.send('Page.stopScreencast');
    await session.detach();
  }
  assert.ok(frames.length > 20, `${name} capture lacks frames`);
  const dir = path.join(output, 'frames', name);
  await fs.mkdir(dir, { recursive: true });
  await Promise.all(frames.map(({ data }, index) => fs.writeFile(path.join(dir, `${index}.jpg`), Buffer.from(data, 'base64'))));
  await fs.writeFile(path.join(dir, 'times.json'), JSON.stringify(frames.map(frame => frame.time)));
}

async function setDrawRolls(page, rolls) {
  await page.evaluate((rolls) => {
    const locks = navigator.locks;
    const request = locks.request;
    locks.request = function (name, callback) {
      if (name !== 'capylulu-collection-save') return request.call(this, name, callback);
      locks.request = request;
      return request.call(this, name, (...args) => {
        const random = Math.random;
        Math.random = () => rolls.shift() ?? random();
        try { return callback(...args); } finally { Math.random = random; }
      });
    };
  }, rolls);
}

async function environment(page) {
  return page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const resources = performance.getEntriesByType('resource');
    const interactiveMs = performance.getEntriesByName('workshop:interactive')[0].startTime;
    return {
      renderer: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
      interactiveMs: Math.round(interactiveMs),
      layersBeforeInteractive: resources.filter(r => r.startTime < interactiveMs && /\/cards\/(?:[^/]+\/)?\d+\//.test(r.name)).length,
      encodedBytesBeforeInteractive: resources.filter(r => r.startTime < interactiveMs).reduce((sum, r) => sum + r.encodedBodySize, 0)
    };
  });
}

async function assertFits(page, selector) {
  const target = page.locator(selector);
  await target.waitFor();
  const fits = await target.evaluate(element => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return left >= -1 && right <= innerWidth + 1 && top >= -1 && bottom <= innerHeight + 1;
  });
  assert.ok(fits, `${selector} outside the viewport`);
}

try {
  const mobile = mode === 'mobile';
  const context = await browser.newContext(mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  monitor(page, errors);
  await ready(page);
  results.initial = await environment(page);
  assert.equal(results.initial.layersBeforeInteractive, 0);
  assert.equal(await page.evaluate(() => Boolean(window.CapyluluMagicFactory || window.__holoTest)), false);
  if (mobile) {
    await assertFits(page, '#btn-primary');
    await assertFits(page, '#btn-triple');
    await screenshot(page, 'mobile-home');
    await page.locator('#btn-primary').tap();
    await settled(page);
    await assertFits(page, '#cr-btn-flip');
    await page.locator('#cr-btn-flip').tap();
    await assertFits(page, '#cr-btn-collect');
    await screenshot(page, 'mobile-card');
    await page.locator('#cr-btn-collect').tap();
    await saved(page, 1);
    await page.locator('#btn-collection').tap();
    await page.locator('#collection-modal.is-open').waitFor();
    await assertFits(page, '#col-btn-close');
    await screenshot(page, 'mobile-album');
    await page.locator('#col-btn-close').tap();
    results.draws = (await readSave(page)).totalDraws;
  } else {
    await screenshot(page, 'cover');
    await page.locator('#btn-theme').click();
    await page.waitForFunction(() => document.querySelector('#app').dataset.theme === 'night');
    await page.waitForTimeout(1900);
    await screenshot(page, 'workshop-night');
    await record(page, 'single-draw', async () => {
      await setDrawRolls(page, [.94]);
      await page.locator('#btn-primary').click();
      await settled(page);
      await page.locator('#cr-btn-flip').click();
      await page.waitForTimeout(1400);
      await page.locator('#cr-btn-sway').click();
      await screenshot(page, 'holo-card');
      await page.waitForTimeout(1400);
      await page.locator('#cr-btn-flip').click();
      await page.waitForTimeout(1000);
    });
    await page.locator('#cr-btn-collect').click();
    await saved(page, 1);
    await record(page, 'triple-draw', async () => {
      await setDrawRolls(page, [.35, .85, .99]);
      await page.locator('#btn-triple').click();
      await settled(page);
      assert.equal(await visibleCards(page).count(), 3);
      for (const card of await visibleCards(page).all()) {
        await card.click();
        await page.waitForTimeout(650);
      }
      await screenshot(page, 'triple-reveal');
      await page.waitForTimeout(800);
      await page.locator('#cr-btn-collect').click();
      await saved(page, 4);
    });
    await record(page, 'collection-album', async () => {
      await page.locator('#btn-collection').click();
      await page.locator('#collection-modal.is-open').waitFor();
      await page.waitForTimeout(850);
      await page.locator('[data-album-tier="dream"]').click();
      await page.waitForTimeout(1100);
      await screenshot(page, 'collection');
      await page.locator('#col-btn-close').click();
    });
    if (await page.evaluate(() => 'weather' in document.querySelector('#app').dataset)) {
      await page.locator('#btn-settings').click();
      const snow = page.locator('#settings-modal button[data-weather="snow"]');
      await snow.click();
      assert.equal(await snow.getAttribute('aria-pressed'), 'true');
      await page.locator('#set-snow-ambience').uncheck();
      await page.locator('#set-btn-close').click();
      await page.waitForTimeout(1800);
      assert.equal(await page.locator('#app').getAttribute('data-weather'), 'snow');
      await screenshot(page, 'workshop-snow');
      await page.reload();
      await page.waitForFunction(() => performance.getEntriesByName('workshop:interactive').length, null, { timeout: 120_000 });
      assert.equal(await page.locator('#app').getAttribute('data-weather'), 'snow');
      await page.locator('#btn-settings').click();
      assert.equal(await page.locator('#set-snow-ambience').isChecked(), false);
      await page.locator('#settings-modal button[data-weather="clear"]').click();
      await page.locator('#set-btn-close').click();
      assert.equal(await page.locator('#app').getAttribute('data-weather'), 'clear');
      results.weather = 'snow, reload, ambience preference, clear';
    }
    results.draws = (await readSave(page)).totalDraws;
  }
  assert.deepEqual(errors, []);
  results.errors = errors;
  await fs.writeFile(path.join(output, `preview-${mode}.json`), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
