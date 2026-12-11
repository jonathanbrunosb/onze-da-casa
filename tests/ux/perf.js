// UX-02 (carregamento), UX-04 (fluidez) e UX-05 (ritmo), com e sem limitação de CPU 4x.
const { launch, newPage, stats, clickMeasure, save, BASE } = require('./lib');

(async () => {
  const browser = await launch();
  const out = { carregamento: [], partidas: [], ateOFim: [], erros: [] };

  // UX-02: 3 execuções por condição
  for (const cond of [{ nome: 'sem limitação' }, { nome: 'CPU 4x + 4G lento', cpu: 4, slow4g: true }]) {
    for (let k = 0; k < 3; k++) {
      const { ctx, page, log } = await newPage(browser, 'android360', cond);
      const t0 = Date.now();
      await page.goto(BASE, { waitUntil: 'commit' });
      await page.locator('.fixture .primary').waitFor({ state: 'visible' });
      const wall = Date.now() - t0;
      const m = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const fcp = performance.getEntriesByName('first-contentful-paint')[0];
        return { fcp: fcp ? Math.round(fcp.startTime) : null, dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), agora: Math.round(performance.now()), bytes: nav.transferSize };
      });
      out.carregamento.push({ condicao: cond.nome, execucao: k + 1, botaoVisivelMsRelogio: wall, ...m });
      out.erros.push(...log.pageerror, ...log.console);
      await ctx.close();
    }
  }
  save('perf-parcial.json', out);

  // UX-04/05: partida 2D inteira em 1x, 2x, 4x, sem e com CPU 4x
  for (const cpu of [1, 4]) {
    for (const rate of [1, 2, 4]) {
      const { ctx, page, log } = await newPage(browser, 'android360', cpu > 1 ? { cpu } : {});
      await page.goto(BASE);
      await page.evaluate(() => {
        window.__ev = [];
        window.__ux.recording = false;
      });
      const tClick = Date.now();
      await page.locator('.fixture .primary').tap();
      await page.locator('#ticker').waitFor();
      await page.evaluate(() => {
        window.__start = performance.now();
        window.__ux.frames = [];
        window.__ux.recording = true;
        new MutationObserver(() => {
          const p = document.querySelector('#ticker p');
          if (p) window.__ev.push([performance.now() - window.__start, p.textContent]);
        }).observe(document.getElementById('ticker'), { childList: true });
      });
      for (let i = 1; i < rate; i *= 2) await page.locator('#speed').tap();
      const first = Date.now();
      await page.waitForFunction(() => document.getElementById('clock').textContent === '1′', null, { timeout: 10000 });
      const primeiroMinuto = Date.now() - first;
      await page.waitForFunction(() => document.getElementById('clock').textContent === 'Fim de jogo', null, { timeout: 200000, polling: 250 });
      const r = await page.evaluate(() => ({ dur: performance.now() - window.__start, frames: window.__ux.frames, ev: window.__ev, score: document.getElementById('score').textContent }));
      await page.evaluate(() => (window.__ux.recording = false));
      const rel = r.ev.filter(([, t]) => /GOL|Defesa|PÊNALTI|Cartão|Vermelho|amarelo|Intervalo|Fim de jogo/.test(t)).map(([t]) => t / 1000);
      const gaps = [];
      let prev = 0;
      for (const t of rel) { gaps.push(t - prev); prev = t; }
      gaps.push(r.dur / 1000 - prev);
      const fr = stats(r.frames);
      out.partidas.push({
        cpu, rate, duracaoS: Math.round(r.dur / 100) / 10, cliqueAteFimMs: Date.now() - tClick, primeiroMinutoMs: primeiroMinuto,
        placar: r.score, quadros: fr, quadrosAcima33ms: r.frames.filter((x) => x > 33.4).length,
        lancesRelevantes: rel.length, maiorJanelaSemLanceS: Math.round(Math.max(...gaps) * 10) / 10,
        janelasSemLanceAcima10s: gaps.filter((g) => g > 10).length,
      });
      console.log(JSON.stringify(out.partidas.at(-1)));
      out.erros.push(...log.pageerror, ...log.console);
      // Até o fim: clique até placar final
      await page.locator('#back').tap();
      await page.locator('.fixture .primary').tap();
      const ms = await clickMeasure(page, page.locator('#skip'), "() => document.getElementById('clock').textContent === 'Fim de jogo'", 5000, true);
      out.ateOFim.push({ cpu, ms });
      await ctx.close();
      save('perf-parcial.json', out);
    }
  }
  save('perf.json', out);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
