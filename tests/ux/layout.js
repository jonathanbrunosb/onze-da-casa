// UX-07: alvos de toque < 44 px, elementos cortados/sobrepostos e rolagem, em 5 tamanhos de tela.
const { launch, newPage, save, OUT, VIEWPORTS, BASE } = require('./lib');
const path = require('path');

const AUDIT = () => {
  const vw = innerWidth, vh = innerHeight;
  const els = [...document.querySelectorAll('button, select, input, textarea, a[href]')].filter((el) => {
    const cs = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0 && (!modal.open || modal.contains(el));
  });
  const name = (el) => (el.textContent || el.getAttribute('aria-label') || el.id || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 32);
  const pequenos = [], cortados = [], cobertos = [];
  for (const el of els) {
    const b = el.getBoundingClientRect();
    if (b.width < 44 || b.height < 44) pequenos.push(`${name(el)} (${Math.round(b.width)}x${Math.round(b.height)})`);
    if (b.right > vw + 1 || b.left < -1) cortados.push(`${name(el)} (x ${Math.round(b.left)}..${Math.round(b.right)})`);
    const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    if (cx > 0 && cx < vw && cy > 0 && cy < vh) {
      const hit = document.elementFromPoint(cx, cy);
      if (hit && hit !== el && !el.contains(hit)) cobertos.push(`${name(el)} coberto por ${hit.tagName}.${hit.className || ''} ${name(hit)}`.slice(0, 90));
    }
  }
  const pequenosUnicos = [...new Set(pequenos.map((x) => x.replace(/\(.*\)/, '').trim()))];
  return {
    interativos: els.length, pequenos: pequenos.length, pequenosExemplos: pequenos.slice(0, 12), pequenosUnicos: pequenosUnicos.slice(0, 30),
    cortados, cobertos: cobertos.slice(0, 10),
    rolagemHorizontal: document.documentElement.scrollWidth > vw + 1, larguraDoc: document.documentElement.scrollWidth,
    modal: modal.open ? { rola: modal.scrollHeight > modal.clientHeight + 2, altura: Math.round(modal.getBoundingClientRect().height), alturaConteudo: modal.scrollHeight } : null,
  };
};

(async () => {
  const browser = await launch();
  const out = {};
  for (const vp of Object.keys(VIEWPORTS)) {
    const { ctx, page, log } = await newPage(browser, vp);
    await page.goto(BASE);
    const r = (out[vp] = { telas: {} });
    const tap = (loc) => (VIEWPORTS[vp].hasTouch ? loc.tap() : loc.click());
    for (const n of ['Escalação', 'Mercado', 'Competições', 'Clube', 'Comunidade']) {
      await tap(page.locator('nav button', { hasText: n }));
      r.telas[n] = await page.evaluate(AUDIT);
      if (vp === 'android360') await page.screenshot({ path: path.join(OUT, `60-layout-360-${n.normalize('NFD').replace(/[^\w]/g, '')}.png`), fullPage: true });
    }
    await tap(page.locator('nav button', { hasText: 'Escalação' }));
    if (['android360', 'paisagem844', 'desktop1366'].includes(vp)) await page.screenshot({ path: path.join(OUT, `61-layout-${vp}-inicio.png`) });
    await tap(page.locator('.fixture .primary'));
    await page.waitForTimeout(1500);
    r.telas['Partida 2D'] = await page.evaluate(AUDIT);
    if (vp !== 'tablet768') await page.screenshot({ path: path.join(OUT, `62-layout-${vp}-partida2d.png`) });
    await tap(page.locator('#flip'));
    r.telas['Partida lances'] = await page.evaluate(AUDIT);
    await tap(page.locator('#flip'));
    await tap(page.locator('#skip'));
    r.telas['Fim de jogo'] = await page.evaluate(AUDIT);
    if (vp === 'paisagem844') await page.screenshot({ path: path.join(OUT, `63-layout-paisagem-fim.png`) });
    await tap(page.locator('#back'));
    await tap(page.locator('.player').nth(3));
    r.telas['Troca de titular'] = await page.evaluate(AUDIT);
    r.erros = [...log.pageerror, ...log.console];
    await ctx.close();
  }
  save('layout.json', out);
  for (const [vp, r] of Object.entries(out)) for (const [t, a] of Object.entries(r.telas)) console.log(vp, t, 'peq', a.pequenos + '/' + a.interativos, 'cort', a.cortados.length, 'cob', a.cobertos.length, 'hscroll', a.rolagemHorizontal, a.modal ? JSON.stringify(a.modal) : '');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
