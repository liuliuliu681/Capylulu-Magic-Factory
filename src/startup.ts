import { StartupProgress } from './core/StartupProgress';

const overlay = document.getElementById('workshop-startup')!;
const workshop = document.getElementById('app')!;

async function start(): Promise<void> {
  window.dispatchEvent(new Event('workshop:entry'));
  if (overlay.dataset.state === 'error') return;
  const lifetime = new AbortController();
  const abandoned = new Promise<never>((_, reject) => {
    lifetime.signal.addEventListener('abort', () => reject(lifetime.signal.reason), { once: true });
  });
  const meter = document.querySelector<HTMLProgressElement>('#startup-meter')!;
  const percentText = document.getElementById('startup-percent')!;
  const message = document.getElementById('startup-message')!;
  const startup = new StartupProgress(lifetime.signal, (percent, nextMessage) => {
    meter.value = percent;
    percentText.textContent = `${percent}%`;
    if (message.textContent !== nextMessage) message.textContent = nextMessage;
  });
  const deadline = window.setTimeout(() => lifetime.abort(new Error(`工坊启动超过 120 秒，等待：${startup.pending()}`)), 120_000);
  let app: import('./core/MagicFactoryApp').MagicFactoryApp | undefined;

  try {
    const { MagicFactoryApp } = await Promise.race([import('./workshop'), abandoned]);
    startup.done('code');
    if (!__WORKSHOP_RELEASE__) {
      const params = new URLSearchParams(window.location.search);
      if (params.get('cardtest') === '1') {
        const { mountIsolatedCardTest } = await Promise.race([import('./main'), abandoned]);
        await Promise.race([mountIsolatedCardTest(params.get('card') || 'card_01'), abandoned]);
        overlay.remove();
        return;
      }
    }

    app = new MagicFactoryApp(document.getElementById('canvas-root')!, startup);
    await Promise.race([app.prepareFirstFrame(startup), abandoned]);
    performance.mark('workshop:first-frame');
    clearTimeout(deadline);

    const reduced = workshop.classList.contains('reduced-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) {
      const duration = performance.now() < 1_000 ? 160 : 480;
      await overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-out', fill: 'forwards' }).finished;
    }
    overlay.remove();
    workshop.inert = false;
    workshop.removeAttribute('aria-busy');
    app.activate();
    performance.mark('workshop:interactive');
    const running = app;
    window.addEventListener('pagehide', (event) => { if (!event.persisted) running.dispose(); });
  } catch (error) {
    console.error('[工坊启动] 初始化失败', error);
    lifetime.abort(error);
    overlay.dataset.state = 'error';
    document.getElementById('startup-error')!.textContent = /webgl|shader/i.test(String(error))
      ? '工坊的画面暂时无法启动，请重新加载。'
      : '工坊暂时打不开，请重新加载。';
    overlay.querySelector('button')?.focus();
    app?.dispose();
  } finally {
    clearTimeout(deadline);
  }
}

void start();
