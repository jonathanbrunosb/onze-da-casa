// Utilitários do agente jogador (UX). Rodar com Node + Playwright já instalados.
// Uso: BASE_URL=http://127.0.0.1:8765/index.html OUT=artifacts/ux/<pasta> node tests/ux/<roteiro>.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const OUT = process.env.OUT || path.join(__dirname, '..', '..', 'artifacts', 'ux', 'local');
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = {
  android360: { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true },
  iphone390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  paisagem844: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
  tablet768: { viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true },
  desktop1366: { viewport: { width: 1366, height: 768 } },
};

// Script injetado antes do jogo: contadores de rAF do jogo, simuladores de share/clipboard,
// observador de Event Timing e marcador de cliques.
const INIT = () => {
  const origRAF = window.requestAnimationFrame.bind(window);
  window.__ux = { raf: 0, events: [], shares: [], clip: [], alerts: [], origRAF, ticker: [] };
  window.requestAnimationFrame = (cb) => { window.__ux.raf++; return origRAF(cb); };
  try {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (d) => { window.__ux.shares.push({ t: performance.now(), d }); },
    });
  } catch (e) {}
  try {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (t) => { window.__ux.clip.push(t); } },
    });
  } catch (e) {}
  try {
    new PerformanceObserver((l) => {
      for (const en of l.getEntries())
        window.__ux.events.push({ name: en.name, dur: en.duration, start: en.startTime, id: en.interactionId });
    }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  } catch (e) {}
  // mede intervalos de quadro com o rAF original (não conta como rAF do jogo)
  window.__ux.frames = [];
  window.__ux.recording = false;
  let last = 0;
  const loop = (t) => {
    if (window.__ux.recording && last) window.__ux.frames.push(t - last);
    last = t;
    origRAF(loop);
  };
  origRAF(loop);
};

async function launch() {
  return chromium.launch({
    executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium',
    headless: true,
    args: ['--no-sandbox'],
  });
}

async function newPage(browser, vpName, opts = {}) {
  const vp = VIEWPORTS[vpName];
  const ctx = await browser.newContext({
    ...vp,
    deviceScaleFactor: 1,
    locale: 'pt-BR',
    timezoneId: 'America/Maceio',
    acceptDownloads: true,
    reducedMotion: opts.reducedMotion || 'no-preference',
  });
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  const log = { pageerror: [], console: [], external: [], dialogs: [] };
  page.on('pageerror', (e) => log.pageerror.push(String(e)));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) log.console.push(m.type() + ': ' + m.text());
  });
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('blob:')) log.external.push(u);
  });
  page.on('dialog', async (d) => {
    log.dialogs.push(d.type() + ': ' + d.message());
    await d.dismiss().catch(() => {});
  });
  const cdp = await ctx.newCDPSession(page);
  if (opts.cpu) await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.cpu });
  if (opts.slow4g) {
    await cdp.send('Network.enable');
    // "4G lento" no padrão do Lighthouse: RTT 150 ms, 1,6 Mbps de descida, 750 kbps de subida
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
  }
  return { ctx, page, log, cdp };
}

function stats(arr) {
  if (!arr.length) return { n: 0 };
  const a = [...arr].sort((x, y) => x - y);
  const q = (p) => a[Math.min(a.length - 1, Math.floor(p * (a.length - 1)))];
  const r = (x) => Math.round(x * 10) / 10;
  return { n: a.length, min: r(a[0]), p50: r(q(0.5)), p95: r(q(0.95)), max: r(a[a.length - 1]), media: r(a.reduce((s, x) => s + x, 0) / a.length) };
}

// Clica como pessoa e mede o tempo entre o clique (event.timeStamp) e o primeiro quadro
// em que `pred` (função serializada, roda na página) fica verdadeiro.
async function clickMeasure(page, locator, predSrc, timeout = 3000, tap = false) {
  await page.evaluate(([src, timeout]) => {
    const pred = new Function('return (' + src + ')()');
    window.__clk = { start: null, end: null, fail: false };
    document.addEventListener('click', (e) => { window.__clk.start = e.timeStamp; }, { capture: true, once: true });
    const t0 = performance.now();
    const loop = () => {
      let ok = false;
      try { ok = window.__clk.start !== null && pred(); } catch (e) {}
      if (ok) { window.__clk.end = performance.now(); return; }
      if (performance.now() - t0 > timeout) { window.__clk.fail = true; return; }
      window.__ux.origRAF(loop);
    };
    window.__ux.origRAF(loop);
  }, [predSrc, timeout]);
  if (tap) await locator.tap(); else await locator.click();
  await page.waitForFunction(() => window.__clk.end !== null || window.__clk.fail, null, { timeout: timeout + 2000 });
  const r = await page.evaluate(() => window.__clk);
  return r.fail || r.start === null ? null : Math.round((r.end - r.start) * 10) / 10;
}

const save = (name, data) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 1));
const state = (page) => page.evaluate(() => JSON.parse(localStorage.onzeCasa1 || 'null'));

module.exports = { launch, newPage, stats, clickMeasure, save, state, BASE, OUT, VIEWPORTS };
