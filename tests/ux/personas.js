// Personas do agente jogador: novato, técnico, dupla, desafiante, impaciente, acessibilidade.
// PERSONA=novato,tecnico,... para rodar só algumas.
const { launch, newPage, stats, clickMeasure, save, state, BASE, OUT } = require('./lib');
const path = require('path');
const fs = require('fs');

const only = (process.env.PERSONA || 'novato,tecnico,dupla,desafiante,impaciente,acessibilidade').split(',');
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, name), ...opts });

async function novato(browser, out) {
  const r = { timeline: [], perguntas: {} };
  for (const cond of [{ nome: 'sem limitação' }, { nome: 'CPU 4x + 4G lento', cpu: 4, slow4g: true }]) {
    const { ctx, page, log } = await newPage(browser, 'android360', cond);
    const t0 = Date.now();
    let toques = 0;
    await page.goto(BASE);
    const btn = page.locator('.fixture .primary');
    await btn.waitFor();
    const box = await btn.boundingBox();
    if (cond.cpu === undefined) await shot(page, '01-novato-primeira-tela-360.png');
    await btn.tap(); toques++;
    await page.locator('#ticker p').waitFor();
    const apito = Date.now() - t0;
    r.timeline.push({ condicao: cond.nome, botaoPrincipalNaPrimeiraDobra: box.y + box.height <= 740, posicaoYBotao: Math.round(box.y), toquesAteApito: toques, msAteApito: apito });
    if (cond.cpu === undefined) {
      await page.waitForTimeout(4000);
      await shot(page, '02-novato-partida-2d-360.png');
      // o novato assiste ~10 s e depois pula
      await page.waitForTimeout(6000);
      await page.locator('#skip').tap();
      await page.locator('#back').waitFor();
      await shot(page, '03-novato-fim-de-jogo-360.png');
      // UX-06: perguntas respondidas só pela tela
      const q = await page.evaluate(() => {
        const tick = [...document.querySelectorAll('#ticker p')].map((p) => p.textContent);
        const sc = document.getElementById('score').textContent.split(' × ').map(Number);
        const golsNarrados = tick.filter((t) => t.includes('GOL')).length;
        const vis = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.top < innerHeight && b.bottom > 0; };
        return {
          placarVisivel: vis(document.getElementById('score')), placar: sc.join('x'),
          relogio: document.getElementById('clock').textContent,
          golsNarradosIgualPlacar: golsNarrados === sc[0] + sc[1], golsNarrados,
          autoresDosGols: tick.filter((t) => t.includes('GOL')),
          cartoesNoPainel: document.getElementById('stats').textContent,
          intervaloNarrado: tick.some((t) => t.includes('Intervalo')),
          linhasNoTicker: tick.length,
          tickerAlturaPx: document.getElementById('ticker').clientHeight,
          resultadoDizQuemVenceu: /venc|vitória|derrota|empate/i.test(document.getElementById('modal').textContent),
          botaoVoltarVisivelSemRolar: vis(document.getElementById('back')),
          dialogRolavel: modal.scrollHeight > modal.clientHeight + 2,
        };
      });
      r.perguntas = q;
      // compartilhar
      const tS = Date.now();
      await page.locator('#send').tap();
      await page.waitForFunction(() => window.__ux.shares.length > 0);
      r.compartilhar = { msAteShare: Date.now() - tS, textoCompartilhado: await page.evaluate(() => window.__ux.shares[0].d), toquesDoResultadoAteShare: 1 };
      r.compartilhar.temLink = /https?:\/\//.test(JSON.stringify(r.compartilhar.textoCompartilhado));
      const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#poster').tap()]);
      const dest = path.join(OUT, 'evidencia-placar.png');
      await d.saveAs(dest);
      r.card = { arquivo: d.suggestedFilename(), bytes: fs.statSync(dest).size };
      // retorno: toques do resultado até a próxima partida
      await page.locator('#back').tap();
      await page.locator('.fixture .primary').tap();
      r.toquesResultadoAteProximoJogo = 2;
      await page.locator('#skip').tap();
      await page.locator('#back').tap();
      const st = await state(page);
      r.estadoAposDuasPartidas = { rodadas: st.history.length, caixa: st.cash, torcida: st.extra.fans, noticias: st.extra.news.slice(0, 3) };
    }
    r.erros = (r.erros || []).concat(log.pageerror, log.console, log.external.map((u) => 'externo: ' + u), log.dialogs);
    await ctx.close();
  }
  out.novato = r;
}

async function tecnico(browser, out) {
  const r = { passos: [], cliques: 0, partidas: [] };
  const { ctx, page, log } = await newPage(browser, 'desktop1366');
  await page.goto(BASE);
  const click = async (loc) => { await loc.click(); r.cliques++; };
  const passo = async (nome, fn, check) => {
    const t = Date.now();
    try { await fn(); const ok = await check(); r.passos.push({ nome, ok, ms: Date.now() - t }); }
    catch (e) { r.passos.push({ nome, ok: false, erro: String(e).slice(0, 200) }); }
  };
  const nav = (n) => page.locator('nav button', { hasText: n });
  await passo('Formação 4-4-2', () => page.locator('select[aria-label="Formação"]').selectOption('1'), async () => (await state(page)).plan === 1);
  await passo('Postura ofensiva', () => page.locator('select[aria-label="Postura"]').selectOption('2'), async () => (await state(page)).mood === 2);
  await passo('Postura equilibrada', () => page.locator('select[aria-label="Postura"]').selectOption('1'), async () => (await state(page)).mood === 1);
  const before = (await state(page)).squad[9].name;
  await passo('Trocar atacante pela camisa', async () => { await click(page.locator('.player').nth(9)); await click(page.locator('.choice').last()); }, async () => (await state(page)).squad[9].name !== before);
  await shot(page, '10-tecnico-escalacao-1366.png');
  await click(nav('Mercado'));
  let s0 = await state(page);
  await passo('Comprar no mercado', () => click(page.locator('button:has-text("Comprar"):not([disabled])').first()), async () => { const s = await state(page); return s.cash < s0.cash && s.bank.length === s0.bank.length - 1; });
  s0 = await state(page);
  await passo('Vender reserva', () => click(page.locator('button:has-text("Vender"):not([disabled])').first()), async () => { const s = await state(page); return s.cash > s0.cash && s.squad.length === s0.squad.length - 1; });
  await shot(page, '11-tecnico-mercado-1366.png');
  await click(nav('Clube'));
  s0 = await state(page);
  await passo('Investir no CT', () => click(page.locator('button:has-text("CT ·")')), async () => (await state(page)).extra.ct === 1);
  await passo('Entrevista: Vamos vencer!', () => click(page.locator('button:has-text("Vamos vencer!")')), async () => (await state(page)).extra.fans === s0.extra.fans + 6);
  await passo('Promover jovem', () => click(page.locator('button:has-text("Promover")').first()), async () => (await state(page)).squad.length === s0.squad.length + 1);
  await shot(page, '12-tecnico-clube-1366.png');
  // Temporada: liga + copa intercaladas
  for (let rodada = 0; rodada < 14; rodada++) {
    await click(nav('Escalação'));
    const t = Date.now();
    await click(page.locator('.fixture button').nth(1));
    await click(page.locator('#skip'));
    const placar = await page.locator('#score').textContent();
    await click(page.locator('#back'));
    r.partidas.push({ tipo: 'liga', rodada: rodada + 1, placar, ms: Date.now() - t });
    if (rodada % 4 === 1) {
      await click(nav('Competições'));
      const b = page.locator('button.primary:has-text("Disputar"), button.primary:has-text("Simular")');
      if (await b.count()) {
        const txt = await b.textContent();
        await click(b);
        if (await page.locator('#skip').isVisible().catch(() => false)) {
          await click(page.locator('#skip'));
          const fim = await page.locator('#ticker p').first().textContent();
          await click(page.locator('#back'));
          r.partidas.push({ tipo: 'copa', botao: txt, linhaFinal: fim });
        } else r.partidas.push({ tipo: 'copa simulada', botao: txt });
      }
    }
  }
  await click(nav('Competições'));
  while (await page.locator('button.primary:has-text("Disputar"), button.primary:has-text("Simular")').count()) {
    const b = page.locator('button.primary:has-text("Disputar"), button.primary:has-text("Simular")');
    const txt = await b.textContent();
    await click(b);
    if (await page.locator('#skip').isVisible().catch(() => false)) { await click(page.locator('#skip')); await click(page.locator('#back')); }
    r.partidas.push({ tipo: 'copa (resto)', botao: txt });
  }
  await shot(page, '13-tecnico-competicoes-1366.png', { fullPage: true });
  await click(nav('Escalação'));
  await shot(page, '14-tecnico-fim-temporada-1366.png');
  const fimTxt = await page.locator('.fixture').textContent();
  r.telaFimDeTemporada = fimTxt.replace(/\s+/g, ' ').trim();
  s0 = await state(page);
  r.antesDeVirar = { ano: s0.year, caixa: s0.cash, titulos: s0.extra.titles, posicao: fimTxt.match(/(\d+)º/)?.[1] };
  await passo('Virar a temporada', () => click(page.locator('button:has-text("Próxima temporada")')), async () => { const s = await state(page); return s.year === 2028 && s.history.length === 0; });
  const s1 = await state(page);
  r.depoisDeVirar = { ano: s1.year, caixa: s1.cash, energiaTitulares: s1.squad.slice(0, 11).map((p) => p.energy) };
  r.erros = [...log.pageerror, ...log.console, ...log.external.map((u) => 'externo: ' + u), ...log.dialogs];
  await ctx.close();
  out.tecnico = r;
}

async function dupla(browser, out) {
  const r = {};
  const { ctx, page, log } = await newPage(browser, 'tablet768');
  await page.goto(BASE);
  const s0 = await state(page);
  await page.locator('nav button', { hasText: 'Comunidade' }).tap();
  await page.locator('button:has-text("Duelo de técnicos")').tap();
  await page.locator('#tac1').waitFor();
  r.rotulos = await page.locator('#controls label').allTextContents();
  r.rotulos = r.rotulos.map((t) => t.replace(/\s+/g, ' ').slice(0, 40));
  r.placarCabecalho = (await page.locator('#board').textContent()).replace(/\s+/g, ' ').trim();
  await page.locator('#tac0').selectOption('2');
  r.p1MudouSemAfetarP2 = (await page.locator('#tac1').inputValue()) === '1';
  await page.locator('#tac1').selectOption('0');
  r.p2MudouSemAfetarP1 = (await page.locator('#tac0').inputValue()) === '2';
  await page.locator('#speed').tap(); await page.locator('#speed').tap();
  await page.waitForTimeout(3000);
  r.posturasMantidasApos3s = (await page.locator('#tac0').inputValue()) === '2' && (await page.locator('#tac1').inputValue()) === '0';
  r.coach = await page.locator('#coach').textContent();
  await shot(page, '20-dupla-duelo-768.png');
  await page.locator('#skip').tap();
  r.textoFinal = (await page.locator('#ticker p').first().textContent());
  r.placar = await page.locator('#score').textContent();
  r.indicaVencedor = /venc|vitória|empate|P1|P2/i.test(await page.locator('#modal').textContent());
  await shot(page, '21-dupla-fim-768.png');
  await page.locator('#back').tap();
  const s1 = await state(page);
  r.carreiraIntacta = s1.history.length === s0.history.length && s1.cash === s0.cash;
  r.erros = [...log.pageerror, ...log.console, ...log.dialogs];
  await ctx.close();
  out.dupla = r;
}

async function desafio(browser, code, opts = {}) {
  const { ctx, page, log } = await newPage(browser, opts.vp || 'iphone390');
  const t0 = Date.now();
  let toques = 0;
  await page.goto(BASE);
  await page.locator('nav button', { hasText: 'Comunidade' }).tap(); toques++;
  await page.locator('#seed').fill(code); toques++;
  await page.locator('button:has-text("Jogar desafio")').tap(); toques++;
  await page.locator('#ticker p').waitFor();
  const ateJogar = Date.now() - t0;
  if (opts.tac) await page.locator('#tac0').selectOption(String(opts.tac));
  if (opts.assistir) {
    await page.locator('#speed').tap(); await page.locator('#speed').tap();
    await page.waitForFunction(() => document.getElementById('clock').textContent === 'Fim de jogo', null, { timeout: 60000 });
  } else await page.locator('#skip').tap();
  const res = await page.evaluate(() => ({ placar: document.getElementById('score').textContent, narr: [...document.querySelectorAll('#ticker p')].map((p) => p.textContent).reverse() }));
  await page.locator('#send').tap();
  const shareTxt = await page.evaluate(() => window.__ux.shares.at(-1)?.d?.text);
  await page.locator('#back').tap();
  await page.locator('button:has-text("Compartilhar código")').tap();
  const codeTxt = await page.evaluate(() => window.__ux.shares.at(-1)?.d?.text);
  const erros = [...log.pageerror, ...log.console, ...log.dialogs];
  if (opts.shot) await shot(page, opts.shot);
  await ctx.close();
  return { ateJogarMs: ateJogar, toques, ...res, shareTxt, codeTxt, erros };
}

async function desafiante(browser, out) {
  const r = { rodadas: [] };
  for (let k = 0; k < 3; k++) {
    const code = String(20261211 + k * 7);
    const a = await desafio(browser, code, { shot: k === 0 ? '30-desafiante-comunidade-390.png' : undefined });
    const codigoRecebido = (a.codeTxt || '').match(/(\d{1,8})\s*$/)?.[1];
    const b = await desafio(browser, codigoRecebido || code, { vp: 'android360' });
    r.rodadas.push({
      code, codigoRecebido, placarA: a.placar, placarB: b.placar, mesmoPlacar: a.placar === b.placar,
      mesmaNarracao: JSON.stringify(a.narr) === JSON.stringify(b.narr), amigoAteJogarMs: b.ateJogarMs, toquesAmigo: b.toques,
      textoCompartilhadoCodigo: a.codeTxt, textoCompartilhadoPlacar: a.shareTxt, erros: [...a.erros, ...b.erros],
    });
  }
  // mesmo código assistindo (4x) x pulando: devem dar o mesmo jogo
  const v = await desafio(browser, '20261211', { assistir: true });
  r.assistidoIgualPulado = { placarAssistido: v.placar, placarPulado: r.rodadas[0].placarA, igual: v.placar === r.rodadas[0].placarA && JSON.stringify(v.narr) === JSON.stringify((await desafio(browser, '20261211')).narr) };
  // postura diferente muda o jogo? (esperado: sim, é decisão do jogador)
  const o = await desafio(browser, '20261211', { tac: 2 });
  r.posturaOfensivaMudaResultado = { placar: o.placar, mudouNarracao: JSON.stringify(o.narr) !== JSON.stringify(v.narr) };
  out.desafiante = r;
}

async function impaciente(browser, out) {
  const r = {};
  const { ctx, page, log, cdp } = await newPage(browser, 'android360');
  await page.goto(BASE);
  const clock = () => page.evaluate(() => parseInt(document.getElementById('clock').textContent) || 0);
  await page.locator('.fixture .primary').tap();
  await page.waitForTimeout(2000);
  await page.locator('#pause').tap();
  const c0 = await clock();
  await page.waitForTimeout(3000);
  const c1 = await clock();
  r.pausaCongela = c0 === c1;
  await page.locator('#pause').tap();
  // velocidade efetiva em 4x
  await page.locator('#speed').tap(); await page.locator('#speed').tap();
  const v0 = await clock(); await page.waitForTimeout(4000); const v1 = await clock();
  r.minutosEm4sA4x = v1 - v0;
  // ciclo de velocidade com 10 toques rápidos (começa em 4x)
  for (let i = 0; i < 10; i++) await page.locator('#speed').tap({ delay: 0 });
  r.velocidadeApos10Toques = await page.locator('#speed').textContent();
  r.velocidadeEsperada = ['4×', '1×', '2×'][10 % 3];
  // alternar texto/2D
  await page.locator('#flip').tap();
  r.modoTextoEscondeCanvas = await page.evaluate(() => getComputedStyle(document.getElementById('field')).display === 'none');
  await shot(page, '40-impaciente-modo-texto-360.png');
  await page.locator('#flip').tap();
  // troca de aba: outra página da mesma sessão em primeiro plano
  const other = await ctx.newPage();
  await other.goto('about:blank');
  await other.bringToFront();
  const vis = await page.evaluate(() => document.visibilityState);
  const h0 = await clock(); await page.waitForTimeout(5000); const h1 = await clock();
  await page.bringToFront();
  r.trocaDeAba = { visibilidadeDuranteTroca: vis, minutosQueAndaramEscondido: h1 - h0 };
  // Esc durante a partida
  await page.keyboard.press('Escape');
  r.escNaoFechaDuranteJogo = await page.evaluate(() => modal.open);
  // "Até o fim" com duplo toque
  await page.locator('#skip').dblclick().catch(() => page.locator('#skip').tap());
  r.ateOFimDuplo = { relogio: await page.locator('#clock').textContent() };
  await page.keyboard.press('Escape');
  r.escFechaAposFim = !(await page.evaluate(() => modal.open));
  // laço de animação após fechar
  const raf0 = await page.evaluate(() => window.__ux.raf); await page.waitForTimeout(2000); const raf1 = await page.evaluate(() => window.__ux.raf);
  r.rafDoJogoEm2sAposFechar = raf1 - raf0;
  // duplo toque em "Assistir em 2D": abre duas simulações?
  await page.locator('.fixture .primary').dblclick();
  await page.waitForTimeout(500);
  const d0 = await clock(); await page.waitForTimeout(4500); const d1 = await clock();
  r.duploToqueAssistir = { minutosEm4_5sA1x: d1 - d0, esperado: '~5' };
  await page.locator('#skip').tap(); await page.locator('#back').tap();
  // 20 partidas seguidas (2D + Até o fim): memória e laços remanescentes
  await cdp.send('Performance.enable');
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage').catch(() => {}); const m = await cdp.send('Performance.getMetrics'); const g = (n) => m.metrics.find((x) => x.name === n)?.value; return { heapMB: Math.round(g('JSHeapUsedSize') / 1e5) / 10, nos: g('Nodes'), ouvintes: g('JSEventListeners') }; };
  await cdp.send('HeapProfiler.enable').catch(() => {});
  const m0 = await heap();
  let jogadas = 0; const tempos = [];
  while (jogadas < 20) {
    const t = Date.now();
    if (await page.locator('.fixture .primary:has-text("Assistir")').count()) {
      await page.locator('.fixture .primary').tap();
    } else {
      await page.locator('nav button', { hasText: 'Comunidade' }).tap();
      await page.locator('button:has-text("Jogar desafio")').tap();
    }
    await page.waitForTimeout(300);
    await page.locator('#skip').tap();
    await page.locator('#back').tap();
    tempos.push(Date.now() - t);
    jogadas++;
  }
  await page.waitForTimeout(500);
  const m1 = await heap();
  const q0 = await page.evaluate(() => window.__ux.raf); await page.waitForTimeout(2000); const q1 = await page.evaluate(() => window.__ux.raf);
  r.vintePartidas = { antes: m0, depois: m1, rafDoJogoEm2sDepois: q1 - q0, msPorPartida: stats(tempos), rodadasNoSave: (await state(page)).history.length };
  r.erros = [...log.pageerror, ...log.console, ...log.dialogs];
  await ctx.close();
  out.impaciente = r;
}

async function acessibilidade(browser, out) {
  const r = {};
  {
    const { ctx, page, log } = await newPage(browser, 'desktop1366');
    await page.goto(BASE);
    const seq = [];
    let tabsAteAssistir = null;
    let semFoco = 0;
    for (let i = 1; i <= 60; i++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return { t: (a.textContent || a.getAttribute('aria-label') || a.tagName).trim().slice(0, 30), contorno: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0, focusVisible: a.matches(':focus-visible') }; });
      seq.push(f.t);
      if (!f.contorno) semFoco++;
      if (f.t === 'Assistir em 2D') { tabsAteAssistir = i; break; }
    }
    r.teclado = { tabsAteAssistir, ordem: seq, elementosSemContornoDeFoco: semFoco };
    await shot(page, '50-a11y-foco-teclado-1366.png');
    await page.keyboard.press('Enter');
    r.teclado.enterAbrePartida = await page.evaluate(() => modal.open);
    r.teclado.focoDentroDoModal = await page.evaluate(() => modal.contains(document.activeElement));
    r.teclado.focoInicialNoModal = await page.evaluate(() => document.activeElement.textContent?.slice(0, 30) || document.activeElement.tagName);
    let ok = false;
    for (let i = 0; i < 10 && !ok; i++) { await page.keyboard.press('Tab'); ok = await page.evaluate(() => document.activeElement.id === 'skip'); }
    r.teclado.alcancaAteOFim = ok;
    await page.keyboard.press('Enter');
    r.teclado.enterTerminaPartida = (await page.locator('#clock').textContent()) === 'Fim de jogo';
    let okb = false;
    for (let i = 0; i < 10 && !okb; i++) { await page.keyboard.press('Shift+Tab'); okb = await page.evaluate(() => document.activeElement.id === 'back'); }
    if (okb) await page.keyboard.press('Enter');
    r.teclado.voltaPeloTeclado = okb && !(await page.evaluate(() => modal.open));
    r.teclado.focoAposFechar = await page.evaluate(() => document.activeElement.textContent?.trim().slice(0, 30) || document.activeElement.tagName);
    // árvore de acessibilidade
    r.arvorePrincipal = (await page.locator('body').ariaSnapshot()).split('\n').slice(0, 60).join('\n');
    await page.locator('.fixture .primary').click();
    r.arvorePartida = (await page.locator('dialog').ariaSnapshot()).split('\n').slice(0, 40).join('\n');
    r.canvasTemNome = await page.evaluate(() => !!(document.getElementById('field').getAttribute('aria-label') || document.getElementById('field').textContent.trim()));
    r.placarAoVivo = await page.evaluate(() => !!document.getElementById('score').closest('[aria-live]'));
    r.erros = [...log.pageerror, ...log.console];
    await ctx.close();
  }
  {
    // zoom 200% em 1366x768 = área CSS de 683x384
    const browserCtx = await browser.newContext({ viewport: { width: 683, height: 384 }, deviceScaleFactor: 1 });
    const page = await browserCtx.newPage();
    await page.goto(BASE);
    r.zoom200 = await page.evaluate(() => ({ rolagemHorizontal: document.documentElement.scrollWidth > innerWidth, larguraDoc: document.documentElement.scrollWidth }));
    await page.screenshot({ path: path.join(OUT, '51-a11y-zoom200-inicio.png') });
    await page.locator('.fixture .primary').click();
    await page.waitForTimeout(800);
    r.zoom200.modal = await page.evaluate(() => { const b = document.getElementById('skip').getBoundingClientRect(); return { modalRola: modal.scrollHeight > modal.clientHeight + 2, ateOFimVisivelSemRolar: b.bottom <= innerHeight && b.top >= 0, ateOFimBottom: Math.round(b.bottom), alturaJanela: innerHeight }; });
    await page.screenshot({ path: path.join(OUT, '52-a11y-zoom200-partida.png') });
    await page.locator('#skip').click();
    r.zoom200.terminouComClique = (await page.locator('#clock').textContent()) === 'Fim de jogo';
    await browserCtx.close();
  }
  {
    const { ctx, page } = await newPage(browser, 'android360', { reducedMotion: 'reduce' });
    await page.goto(BASE);
    r.reducedMotion = { midiaAtiva: await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches) };
    await page.locator('.fixture .primary').tap();
    await page.waitForTimeout(500);
    const h = () => page.evaluate(() => document.getElementById('field').toDataURL().length + ':' + document.getElementById('field').toDataURL().slice(-200));
    const a = await h(); await page.waitForTimeout(300); const b = await h();
    r.reducedMotion.campoContinuaAnimando = a !== b;
    r.reducedMotion.codigoConsultaPreferencia = /prefers-reduced-motion/.test(await page.content());
    await ctx.close();
  }
  out.acessibilidade = r;
}

(async () => {
  const browser = await launch();
  const out = {};
  const run = { novato, tecnico, dupla, desafiante, impaciente, acessibilidade };
  for (const p of only) {
    const t = Date.now();
    try { await run[p](browser, out); out[p].duracaoS = Math.round((Date.now() - t) / 1000); }
    catch (e) { out[p] = { ...(out[p] || {}), BLOQUEADO: String(e).slice(0, 500) }; }
    save('personas-' + only.join('_') + '.json', out);
    console.log(p, 'ok');
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
