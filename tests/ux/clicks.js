// UX-03: tempo do toque até a mudança visível, por botão principal, sem e com CPU 4x (360x740, toque).
const { launch, newPage, stats, clickMeasure, save, BASE } = require('./lib');

const navTo = (name) => `() => document.querySelector('nav button.on')?.textContent === '${name}'`;

(async () => {
  const browser = await launch();
  const out = { medidas: [], eventTiming: {}, erros: [], semMudanca: [] };
  for (const cpu of [1, 4]) {
    const { ctx, page, log } = await newPage(browser, 'android360', cpu > 1 ? { cpu } : {});
    await page.goto(BASE);
    await page.locator('.fixture .primary').waitFor();
    const m = async (nome, loc, pred, timeout) => {
      let ms = null;
      try { ms = await clickMeasure(page, loc, pred, timeout || 3000, true); } catch (e) { ms = null; }
      out.medidas.push({ cpu, botao: nome, ms });
      if (ms === null) out.semMudanca.push({ cpu, botao: nome });
    };
    const nav = (n) => page.locator('nav button', { hasText: n });
    for (let k = 0; k < 3; k++) {
      for (const n of ['Mercado', 'Competições', 'Clube', 'Comunidade', 'Escalação']) await m('Menu ' + n, nav(n), navTo(n));
    }
    // Camisa -> modal de troca -> troca
    await m('Camisa (abrir troca)', page.locator('.player').nth(5), "() => modal.open && !modal.classList.contains('live')");
    await m('Escolher substituto', page.locator('.choice').first(), '() => !modal.open');
    // Partida 2D
    await m('Assistir em 2D', page.locator('.fixture .primary'), "() => !!document.querySelector('#ticker p')");
    await m('Pausar', page.locator('#pause'), "() => document.getElementById('pause').textContent === 'Continuar'");
    await m('Continuar', page.locator('#pause'), "() => document.getElementById('pause').textContent === 'Pausar'");
    await m('Velocidade 1x->2x', page.locator('#speed'), "() => document.getElementById('speed').textContent === '2×'");
    await m('Velocidade 2x->4x', page.locator('#speed'), "() => document.getElementById('speed').textContent === '4×'");
    await m('Alternar p/ lances', page.locator('#flip'), "() => modal.classList.contains('text')");
    await m('Alternar p/ 2D', page.locator('#flip'), "() => !modal.classList.contains('text')");
    await m('Até o fim', page.locator('#skip'), "() => document.getElementById('clock').textContent === 'Fim de jogo'", 8000);
    await m('Compartilhar placar', page.locator('#send'), '() => window.__ux.shares.length > 0');
    {
      const t = Date.now();
      const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#poster').tap()]);
      out.medidas.push({ cpu, botao: 'Baixar card (até o download, relógio externo)', ms: Date.now() - t });
      await d.path();
    }
    await m('Voltar', page.locator('#back'), '() => !modal.open');
    await m('Jogar por lances', page.locator('.fixture button').nth(1), "() => modal.open && modal.classList.contains('text')");
    await page.locator('#skip').tap();
    await page.locator('#back').tap();
    // Mercado
    await page.locator('nav button', { hasText: 'Mercado' }).tap();
    const cash0 = await page.locator('.stat b').textContent();
    await m('Comprar atleta', page.locator('button:has-text("Comprar"):not([disabled])').first(), `() => document.querySelector('.stat b').textContent !== ${JSON.stringify(cash0)}`);
    const cash1 = await page.locator('.stat b').textContent();
    await m('Vender atleta', page.locator('button:has-text("Vender"):not([disabled])').first(), `() => document.querySelector('.stat b').textContent !== ${JSON.stringify(cash1)}`);
    // Clube
    await page.locator('nav button', { hasText: 'Clube' }).tap();
    const cash2 = await page.locator('.stat b').textContent();
    await m('Investir no estádio', page.locator('button:has-text("Estádio")'), `() => document.querySelector('.stat b').textContent !== ${JSON.stringify(cash2)}`);
    await m('Entrevista "Vamos vencer!"', page.locator('button:has-text("Vamos vencer!")'), "() => !document.body.textContent.includes('Vamos vencer!') || document.body.textContent.includes('promete o técnico')");
    const cash3 = await page.locator('.stat b').textContent();
    await m('Promover jovem', page.locator('button:has-text("Promover")').first(), `() => document.querySelector('.stat b').textContent !== ${JSON.stringify(cash3)}`);
    // Comunidade
    await page.locator('nav button', { hasText: 'Comunidade' }).tap();
    await m('Duelo de técnicos', page.locator('button:has-text("Duelo de técnicos")'), "() => modal.open && !!document.getElementById('tac1')");
    await page.locator('#skip').tap();
    await page.locator('#back').tap();
    await m('Jogar desafio', page.locator('button:has-text("Jogar desafio")'), "() => modal.open && !!document.querySelector('#ticker p')");
    await page.locator('#skip').tap();
    await page.locator('#back').tap();
    const n0 = await page.evaluate(() => window.__ux.shares.length);
    await m('Compartilhar código', page.locator('button:has-text("Compartilhar código")'), `() => window.__ux.shares.length > ${n0}`);
    await m('Aplicar nomes', page.locator('button:has-text("Aplicar nomes")'), "() => document.getElementById('hint')?.textContent === 'Liga atualizada.'");
    // Event Timing (INP aproximado): maior duração por interação
    const ev = await page.evaluate(() => window.__ux.events);
    const byId = {};
    for (const e of ev) if (e.id) byId[e.id] = Math.max(byId[e.id] || 0, e.dur);
    out.eventTiming['cpu' + cpu] = { interacoes: Object.keys(byId).length, ...stats(Object.values(byId)), maiores: ev.sort((a, b) => b.dur - a.dur).slice(0, 5) };
    out.erros.push(...log.pageerror, ...log.console, ...log.external.map((u) => 'externo: ' + u));
    await ctx.close();
  }
  for (const cpu of [1, 4]) out['resumoCpu' + cpu] = stats(out.medidas.filter((x) => x.cpu === cpu && x.ms !== null).map((x) => x.ms));
  save('clicks.json', out);
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
