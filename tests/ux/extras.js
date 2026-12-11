// Extras: empate na copa (decisão por "pênaltis") e aba congelada/escondida no meio da partida.
const { launch, newPage, save, OUT, BASE } = require('./lib');
const path = require('path');

(async () => {
  const browser = await launch();
  const out = { copa: [], abaCongelada: null };
  // Copa: repete quartas até sair um empate (máx. 12 tentativas)
  for (let k = 0; k < 12; k++) {
    const { ctx, page } = await newPage(browser, 'android360');
    await page.goto(BASE);
    await page.locator('nav button', { hasText: 'Competições' }).tap();
    await page.locator('button.primary:has-text("Disputar")').tap();
    await page.locator('#skip').tap();
    const placar = await page.locator('#score').textContent();
    const linha = await page.locator('#ticker p').first().textContent();
    const empate = placar.split(' × ')[0] === placar.split(' × ')[1];
    out.copa.push({ placar, linha, empate, mencionaPenaltis: /pênaltis/.test(linha) });
    if (empate) {
      await page.screenshot({ path: path.join(OUT, '70-copa-empate-penaltis-360.png') });
      await page.locator('#back').tap();
      out.copaPainelAposEmpate = (await page.locator('aside section').first().textContent()).replace(/\s+/g, ' ').slice(0, 300);
      await ctx.close();
      break;
    }
    await ctx.close();
  }
  // Aba em segundo plano simulada com congelamento do ciclo de vida da página (CDP)
  {
    const { ctx, page, cdp } = await newPage(browser, 'android360');
    await page.goto(BASE);
    await page.locator('.fixture .primary').tap();
    await page.waitForTimeout(2000);
    const clock = () => page.evaluate(() => parseInt(document.getElementById('clock').textContent) || 0);
    const c0 = await clock();
    let ok = true;
    try {
      await cdp.send('Page.enable');
      await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
      await new Promise((r) => setTimeout(r, 5000));
      await cdp.send('Page.setWebLifecycleState', { state: 'active' });
    } catch (e) { ok = String(e); }
    await page.waitForTimeout(300);
    const c1 = await clock();
    await page.waitForTimeout(2000);
    const c2 = await clock();
    out.abaCongelada = { cdpOk: ok, minutoAntes: c0, minutoAoVoltar: c1, minutoAposMais2s: c2, retomouSozinha: c2 > c1 };
    await ctx.close();
  }
  save('extras.json', out);
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
