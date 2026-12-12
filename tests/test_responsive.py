"""Regressão de layout responsivo (Playwright, Chromium).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_responsive.py
Abre index.html por file:// em larguras de celular, tablet e computador e verifica:
- nenhuma tela do modo clássico nem do modo mundial (demo fictícia) gera rolagem lateral;
- o cabeçalho da partida (competição, relógio, som e modo) fica em uma única linha;
- os botões de uniforme não quebram o texto no meio da palavra.
"""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parents[1] / "index.html").as_uri()
SEED = "(()=>{let x=777;Math.random=()=>(x=x*48271%2147483647)/2147483647})()"
TABS = ["Elenco", "Mercado", "Torneios", "Clube", "Social"]
# (nome, largura, altura, celular)
SIZES = [("320", 320, 568, True), ("360", 360, 740, True), ("390", 390, 844, True),
         ("768", 768, 1024, True), ("1024", 1024, 768, False), ("1366", 1366, 800, False)]
# Elementos que passam da borda da tela sem estarem dentro de uma área com rolagem própria.
OVERFLOW = """() => {
  const W = document.documentElement.clientWidth, out = [];
  if (document.documentElement.scrollWidth > W) out.push('scrollWidth ' + document.documentElement.scrollWidth);
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || (r.right <= W + 1 && r.left >= -1)) continue;
    let p = el.parentElement, clipped = false;
    for (; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).overflowX !== 'visible') {
        const q = p.getBoundingClientRect();
        if (q.right <= W + 1 && q.left >= -1) { clipped = true; break; }
      }
    }
    if (!clipped) out.push((el.id ? '#' + el.id : el.tagName + '.' + el.className) + ' ' + Math.round(r.left) + '-' + Math.round(r.right));
  }
  return out.slice(0, 5);
}"""
failures = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        failures.append(f"{name}: {detail}")


def no_overflow(p, where):
    bad = p.evaluate(OVERFLOW)
    check(f"{where}: sem rolagem lateral", not bad, bad)


def match_header(p, where):
    p.click(".fixture:has(.vs) .cta .primary")
    p.wait_for_selector("#flip")
    p.wait_for_timeout(300)
    tops = p.evaluate("['#clock','#sound','#flip'].map(q=>document.querySelector(q).getBoundingClientRect()).map(r=>[r.top,r.bottom])")
    mid = [(a + b) / 2 for a, b in tops]
    check(f"{where}: cabeçalho da partida em uma linha", max(mid) - min(mid) < 6, tops)
    no_overflow(p, where + " partida")
    p.click("#skip")
    p.wait_for_selector("#back")
    no_overflow(p, where + " fim de jogo")
    p.click("#back")
    p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")


with sync_playwright() as w:
    b = w.chromium.launch(executable_path=os.getenv("CHROME_PATH"), args=["--no-sandbox"])
    for name, width, height, mobile in SIZES:
        ctx = b.new_context(viewport={"width": width, "height": height}, is_mobile=mobile, has_touch=mobile)
        ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
        p = ctx.new_page()
        p.add_init_script(SEED)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on("dialog", lambda d: d.accept())
        p.set_default_timeout(5000)
        p.goto(URL)
        nav = lambda t: p.locator("nav button", has_text=t).click()
        no_overflow(p, f"{name} início")
        p.fill("#coachNew", "Jonas")
        p.press("#coachNew", "Enter")
        no_overflow(p, f"{name} Time")
        kits = p.evaluate("[...document.querySelectorAll('.kit')].map(k=>k.getBoundingClientRect().height)")
        check(f"{name}: botões de uniforme sem quebra de linha", kits and max(kits) <= 52, kits)
        for t in TABS:
            nav(t)
            no_overflow(p, f"{name} {t}")
        nav("Time")
        match_header(p, f"{name} clássico")
        # Modo mundial com a base fictícia de demonstração
        nav("Clube")
        p.locator("#modecard button", has_text="Nova carreira mundial").click()
        p.click("#wDemo")
        p.wait_for_selector("#wList")
        no_overflow(p, f"{name} catálogo mundial")
        p.select_option("#wSit", "all")
        p.select_option("#wSeason", "")
        p.fill("#wQ", "pindorama primeira")
        p.locator("#wList .wrow").first.click()
        p.locator("#wClubs .wclub").first.click()
        p.fill("#wCoach", "Teste")
        p.click("#wStart")
        p.wait_for_load_state("load")
        p.wait_for_function("typeof s!=='undefined' && !!s.world")
        p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
        no_overflow(p, f"{name} mundial Time")
        for t in TABS:
            nav(t)
            no_overflow(p, f"{name} mundial {t}")
        nav("Time")
        match_header(p, f"{name} mundial")
        check(f"{name}: sem erros de JavaScript", not errors, errors)
        ctx.close()
    b.close()

if failures:
    raise SystemExit("\n".join(["Falhas de layout:"] + failures))
print("layout responsivo ok")
