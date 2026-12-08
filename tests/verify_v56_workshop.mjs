import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { pickCollectionCardFromPools } from '../src/config/collectionOdds.ts';
import { monitor, readSave, saveKey, visibleCards } from './v51-browser-helpers.mjs';

const url = process.env.CAPYLULU_TEST_URL ?? 'http://127.0.0.1:49172/';
const out = 'tests/artifacts/v5.6';
await fs.mkdir(out, { recursive: true });
const range = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i);
const id = (n) => 'card_' + String(n).padStart(2, '0');
const pools = { basic: [...range(1, 16), ...range(33, 48)], collector: [...range(17, 24), ...range(49, 56)], dream: range(25, 32) };
const perCard = Object.fromEntries(Object.values(pools).flat().map(n => [n, 0]));
let seed = 0xcb83265e;
for (let i = 0; i < 200_000; i++) {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  perCard[pickCollectionCardFromPools(pools, seed / 2 ** 32)]++;
}
const simulated = Object.fromEntries(Object.entries(pools).map(([tier, cards]) =>
  [tier, cards.reduce((sum, n) => sum + perCard[n], 0)]));
for (const [tier, probability] of Object.entries({ basic: .60, collector: .28, dream: .12 })) {
  assert.ok(Math.abs(simulated[tier] / 200_000 - probability) < .004);
  const expected = 200_000 * probability / pools[tier].length;
  for (const n of pools[tier]) assert.ok(Math.abs(perCard[n] - expected) / expected < .08, id(n));
}

const startDate = 1700000000000;
const historyMilestones = ['basic', 'collector', 'dream', 'all'];
const legacy = {
  schemaVersion: 1,
  owned: Object.fromEntries(range(1, 32).map(n => [id(n), {
    count: n === 1 ? 3 : 1, firstObtainedAt: startDate + n, lastObtainedAt: startDate + n
  }])),
  totalDraws: 34, consecutiveDupes: 0, updatedAt: startDate + 64,
  history: [{ cardId: 'card_01', obtainedAt: startDate + 64, isNew: false }],
  settings: { theme: 'night', volume: .43, reducedMotion: false, reducedFlash: false },
  albumAchievements: historyMilestones
};
const motifs = ['ember', 'ripple', 'sprout', 'leaf', 'ticket', 'paint', 'bobber', 'rose'];
const themes = ['campfire', 'hot-spring', 'harvest', 'woodland', 'stage', 'painting', 'fishing', 'tea-garden'];
const draws = [[1], [33], [17], [25], ...range(49, 56).map(n => [n]),
  [34, 5, 35], [36, 50, 25], [49, 50, 56], [25, 26, 32], [37, 38, 51], [39, 40, 27],
  [41, 42, 17], [43, 53, 26], [44, 55, 54], [45, 46, 47], [48, 51, 32],
  [49, 17, 56], [25, 16, 45], [2, 54, 32], [38, 39, 40], [26, 31, 30], [50, 52, 55], [42, 51, 25]];
assert.equal(draws.length, 30);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const errors = [];
const results = [];
let performanceMetrics;
let page;

async function ready(page) {
  await page.goto(url);
  await page.locator('#workshop-startup').waitFor({ state: 'detached', timeout: 120_000 });
}
async function whenReveal(page) {
  await page.locator('#card-reveal-overlay.is-settled').waitFor();
}
async function waitForWorkshop(page, total) {
  await page.waitForFunction(({ key, total }) =>
    !document.querySelector('#app.modal-open') && !document.querySelector('#btn-primary').disabled &&
    JSON.parse(localStorage.getItem(key)).totalDraws === total, { key: saveKey, total });
  assert.equal(await page.locator('.starlight-shell').count(), 0);
  assert.equal(await page.locator('canvas').count(), 2);
}
async function setRolls(page, cards) {
  const rolls = cards.map(n => {
    for (const [tier, start, weight] of [['basic', 0, .60], ['collector', .60, .28], ['dream', .88, .12]]) {
      const position = pools[tier].indexOf(n);
      if (position >= 0) return start + (position + .5) * weight / pools[tier].length;
    }
    throw new Error('Unknown test card ' + n);
  });
  await page.evaluate((rolls) => {
    const locks = navigator.locks;
    const original = locks.request;
    locks.request = function(name, invoke) {
      if (name !== 'capylulu-collection-save') return original.call(this, name, invoke);
      locks.request = original;
      return original.call(this, name, (...args) => {
        const random = Math.random;
        Math.random = () => rolls.shift() ?? random();
        try { return invoke(...args); } finally { Math.random = random; }
      });
    };
  }, rolls);
}
async function frames(page, duration = 1200) {
  return page.evaluate(duration => new Promise(resolve => {
    let start, last, times = [];
    const step = time => {
      if (start === undefined) start = time;
      if (last !== undefined) times.push(time - last);
      last = time;
      if (time - start < duration) requestAnimationFrame(step);
      else {
        const elapsed = time - start;
        times.sort((a, b) => a - b);
        resolve({ fps: Math.round(times.length * 1000 / elapsed), p95FrameMs: times[Math.ceil(times.length * .95) - 1] });
      }
    };
    requestAnimationFrame(step);
  }), duration);
}

try {
  await context.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key: saveKey, save: legacy });
  page = await context.newPage();
  monitor(page, errors);
  const layers = [];
  page.on('request', request => {
    if (/\/cards\/(?:[^/]+\/)?\d+\//.test(new URL(request.url()).pathname)) layers.push(request.url());
  });
  await ready(page);
  assert.equal(layers.length, 0, 'start should not download any full-resolution card layers');
  await page.locator('#btn-collection').click();
  assert.equal(await page.locator('#col-progress-text').textContent(), '32 / 56');
  assert.deepEqual(await page.locator('[data-album-tier] small').allTextContents(), ['16/32', '8/16', '8/8']);
  await page.screenshot({ path: `${out}/album-32-of-56.png` });
  assert.deepEqual((await readSave(page)).albumAchievements, historyMilestones);
  assert.deepEqual((await readSave(page)).owned, legacy.owned);
  assert.equal(await page.locator('#app').getAttribute('data-theme'), 'night');
  assert.equal((await readSave(page)).settings.volume, .43);
  assert.equal(await page.evaluate(() => window.__holoTest ?? window.CapyluluMagicFactory), undefined);
  await page.locator('#col-btn-close').click();
  await page.waitForFunction(() => !document.querySelector('#app.modal-open'));
  await page.locator('#btn-theme').click();
  await page.waitForTimeout(2500);
  const hardware = await page.evaluate(() => {
    const gl = document.querySelector('#canvas-root canvas').getContext('webgl2');
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
  });
  assert.match(hardware, /RTX 5070 Laptop GPU.*Direct3D11/);
  performanceMetrics = {
    hardware, existingStartupMs: await page.evaluate(() => performance.getEntriesByName('workshop:interactive')[0].startTime),
    dayIdle: await frames(page, 2200)
  };
  let total = 34;
  for (const [round, cards] of draws.entries()) {
    if (round === 8) {
      await page.locator('#btn-theme').click();
      await page.waitForTimeout(2500);
    }
    if (round === 16) {
      await page.locator('#btn-settings').click();
      await page.locator('#set-reduced-motion').check();
      await page.keyboard.press('Escape');
    }
    const started = Date.now();
    await setRolls(page, cards);
    await page.locator(cards.length === 1 ? '#btn-primary' : '#btn-triple').click();
    const skipped = round >= 5 && round !== 13 && round !== 15;
    if (skipped) await page.locator('#btn-skip').click();
    await whenReveal(page);
    const settledMs = Date.now() - started;
    assert.deepEqual((await readSave(page)).pendingReward.cardIds, cards.map(id));
    for (const [slot, n] of cards.entries()) {
      if (cards.length === 1) await page.locator('#cr-btn-flip').click();
      else await visibleCards(page).nth(slot).click();
      const shell = page.locator('.starlight-shell').nth(slot);
      if (n >= 49) {
        const identity = themes[n - 49];
        await page.locator(`.starlight-shell[data-collector-theme=${identity}]`).first().waitFor();
        assert.equal(await shell.getAttribute('data-collector-theme'), identity);
        await shell.locator('.collector-edge.matches-card').waitFor();
        assert.ok(await shell.locator(`.starlight-spark.spark-${motifs[n - 49]}`).count());
        assert.ok(await shell.locator(`.burst-themed.spark-${motifs[n - 49]}`).count());
        assert.equal(await shell.getAttribute('data-dream-theme'), null);
        if (cards.length === 1) await page.screenshot({ path: `${out}/${id(n)}-${identity}.png` });
      } else if (pools.basic.includes(n)) {
        assert.equal(await shell.getAttribute('data-collector-theme'), null);
        assert.equal(await shell.getAttribute('data-dream-theme'), null);
      }
    }
    if (round === 12) {
      await visibleCards(page).nth(1).hover();
      await page.locator('.starlight-shell.is-previewing').waitFor();
      await visibleCards(page).nth(1).click();
      await page.locator('#cr-btn-spread').waitFor();
      await page.locator('#cr-btn-flip').click();
      await page.locator('#cr-btn-flip').getByText('翻回正面').waitFor();
      await page.locator('#cr-btn-flip').click();
      await page.locator('#cr-btn-spread').click();
      await page.locator('#card-reveal-overlay.is-spread').waitFor();
    }
    if (round === 13) {
      performanceMetrics.nightMixedReveal = await frames(page, 2200);
      await page.screenshot({ path: `${out}/mixed-r-xr-ur.png` });
    }
    await page.locator('#cr-btn-collect').click();
    if (cards.length === 1 && cards[0] >= 49) {
      await page.locator(`.is-depositing[data-collector-flight="${themes[cards[0] - 49]}"]`).waitFor();
    }
    total += cards.length;
    await waitForWorkshop(page, total);
    results.push({ round: round + 1, cards, settledMs, skipped });
    console.log('draw', round + 1, cards, settledMs);
  }
  const full = await readSave(page);
  assert.equal(Object.keys(full.owned).length, 56);
  assert.equal(full.owned.card_01.count, 4);
  assert.equal(full.owned.card_01.firstObtainedAt, startDate + 1);
  assert.ok(full.owned.card_56.count > 1 && full.owned.card_56.firstObtainedAt > startDate);

  await page.locator('#btn-collection').click();
  assert.equal(await page.locator('#col-progress-text').textContent(), '56 / 56');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('capylulu_magic_factory_save_v1')).albumAchievements.includes('expanded-all'));
  assert.deepEqual((await readSave(page)).albumAchievements, [...historyMilestones, 'expanded-basic', 'expanded-collector', 'expanded-all']);
  await page.locator('#col-prev-page').waitFor();
  await page.locator('[data-album-tier=basic]').click();
  const albumPages = page.locator('#col-grid');
  const seenIds = new Set();
  for (let spread = 0; spread < 7; spread++) {
    await page.waitForFunction(target => document.querySelector('#collection-modal').dataset.page === String(target), spread * 2 + 1);
    const cards = await albumPages.locator('.album-pocket').evaluateAll(async pockets => {
      await Promise.all(pockets.map(el => el.querySelector('img').decode()));
      return pockets.map(el => el.dataset.cardId);
    });
    cards.forEach(n => seenIds.add(n));
    if ([2, 3, 5].includes(spread)) await page.screenshot({ path: `${out}/album-wave-two-${spread}.png` });
    if (spread < 6) await page.locator('#col-next-page').click();
  }
  assert.equal(seenIds.size, 56);
  await page.locator('#col-prev-page').click();
  for (const n of range(49, 56)) {
    await page.locator(`#col-grid [data-card-id=${id(n)}]`).click();
    await whenReveal(page);
    await page.locator(`[data-collector-theme=${themes[n - 49]}] .spark-${motifs[n - 49]}`).first().waitFor();
    await page.locator('#cr-btn-close').click();
    await page.locator('#collection-modal.is-open').waitFor();
  }
  await page.locator('#col-backup summary').click();
  const download = page.waitForEvent('download');
  await page.locator('#col-btn-export').click();
  const exported = await download;
  const exportPath = await exported.path();
  assert.equal(Object.keys(JSON.parse(await fs.readFile(exportPath, 'utf8')).owned).length, 56);
  await page.locator('#collection-modal input[type=file]').setInputFiles(exportPath);
  await page.locator('#col-toast').filter({ hasText: '收藏册已更新' }).waitFor();
  assert.equal(await page.locator('#col-progress-text').textContent(), '56 / 56');

  await page.evaluate((key) => {
    const save = JSON.parse(localStorage.getItem(key));
    save.pendingReward = { id: 'v55-pending', cardIds: ['card_01', 'card_17', 'card_32'], claimed: 1 };
    localStorage.setItem(key, JSON.stringify(save));
  }, saveKey);
  await page.reload();
  await whenReveal(page);
  const second = await context.newPage();
  monitor(second, errors);
  await ready(second);
  await whenReveal(second);
  async function uncover(p) {
    await visibleCards(p).nth(0).evaluate(button => button.click());
    await visibleCards(p).nth(1).evaluate(button => button.click());
    await p.locator('#cr-btn-collect').waitFor();
  }
  await Promise.all([uncover(page), uncover(second)]);
  const claim = p => p.locator('#cr-btn-collect').evaluate(button => button.click());
  await Promise.all([claim(page), claim(second)]);
  await page.waitForFunction((key) => !JSON.parse(localStorage.getItem(key)).pendingReward, saveKey);
  const resumed = await readSave(page);
  assert.equal(resumed.totalDraws, total + 2);
  assert.equal(resumed.owned.card_01.count, full.owned.card_01.count);
  assert.equal(resumed.owned.card_17.count, full.owned.card_17.count + 1);
  assert.equal(resumed.owned.card_32.count, full.owned.card_32.count + 1);
  assert.deepEqual(errors, []);
} catch (error) {
  errors.push(error.stack);
  if (page) await page.screenshot({ path: `${out}/last-failure.png` }).catch(() => {});
  throw error;
} finally {
  await fs.writeFile(`${out}/workshop.json`, JSON.stringify({ simulated, perCard, results, performanceMetrics, errors }, null, 2));
  await browser.close();
}
