import assert from 'node:assert/strict';

export const saveKey = 'capylulu_magic_factory_save_v1';
export const visibleCards = (page) => page.locator('.reward-card-hit:visible');
export const whenState = (page, state) => page.waitForFunction((name) => window.CapyluluMagicFactory?.getState() === name, state);
export const whenReady = (page) => page.waitForFunction(() => window.CapyluluMagicFactory?.isLuluLoaded());
export const whenReveal = (page) => page.waitForFunction(() => window.CapyluluMagicFactory?.isRevealVisible() &&
  CapyluluMagicFactory.isRenderPaused() && document.querySelector('#card-reveal-overlay').classList.contains('is-settled'));
export const readSave = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), saveKey);

// Fix one draw's roll values inside the actual save lock, leaving the game and the browser RNG unchanged.
export async function setRolls(page, cardNumbers, frozenV54 = false) {
  await page.evaluate(({ cards, frozenV54 }) => {
    const lock = navigator.locks.request.bind(navigator.locks);
    const rolls = cards.map((n) => {
      if (n <= 16) return (n - 0.5) / 16 * 0.60;
      if (n <= 24) return 0.60 + (n - 16.5) / 8 * 0.28;
      if (frozenV54) {
        const formerUr = [25, 27, 28, 29, 31].indexOf(n);
        return formerUr >= 0
          ? .88 + (formerUr + .5) / 5 * .09
          : .97 + ([26, 30, 32].indexOf(n) + .5) / 3 * .03;
      }
      if (n <= 32) return 0.88 + (n - 24.5) / 8 * 0.12;
      return 0.5;
    });
    navigator.locks.request = function (name, invoke) {
      if (name !== 'capylulu-collection-save') return lock(name, invoke);
      navigator.locks.request = lock;
      return lock(name, (...args) => {
        const original = Math.random;
        Math.random = () => rolls.shift() ?? original();
        try { return invoke(...args); } finally { Math.random = original; }
      });
    };
  }, { cards: cardNumbers, frozenV54 });
}

export async function waitForWorkshop(page, total) {
  await page.waitForFunction((n) => window.CapyluluMagicFactory?.getState() === 'IDLE' &&
    !CapyluluMagicFactory.isRevealVisible() && !CapyluluMagicFactory.isRenderPaused() &&
    CapyluluMagicFactory.getCollectionState().totalDraws === n && !document.querySelector('#btn-primary').disabled, total);
  assert.equal(await page.locator('.starlight-shell').count(), 0);
  assert.equal(await page.locator('canvas').count(), 2);
}

export async function restoreContext(page, canvasSelector) {
  await page.evaluate(async (selector) => {
    const canvas = document.querySelector(selector);
    const gl = canvas.getContext(selector === '#holo-reveal-canvas' ? 'webgl' : 'webgl2');
    const ext = gl.getExtension('WEBGL_lose_context');
    const event = (name) => new Promise((resolve) => canvas.addEventListener(name, resolve, { once: true }));
    const lost = event('webglcontextlost');
    ext.loseContext();
    await lost;
    await new Promise((resolve) => setTimeout(resolve, 550));
    const restored = event('webglcontextrestored');
    ext.restoreContext();
    await restored;
  }, canvasSelector);
}

export function monitor(page, errors) {
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', (response) => {
    if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) errors.push(response.url());
  });
}
