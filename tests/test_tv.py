"""Visão TV (2,5D) da partida (Playwright, Chromium, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_tv.py
Verifica: a visão TV abre por padrão, o botão alterna TV/2D e guarda a escolha, a projeção
mantém o campo dentro da tela, o placar final em TV, em 2D e em "Até o fim" é o mesmo
(o desenho não usa o sorteio da partida) e não há erros. Gera PNGs em artifacts/.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "index.html").as_uri()
OUT = ROOT / "artifacts"
OUT.mkdir(exist_ok=True)
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 430, "height": 932}, device_scale_factor=1, is_mobile=True, has_touch=True)
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")

    p.evaluate("play(false,'challenge','7');$('skip').onclick()")
    final = p.inner_text("#score")
    p.evaluate("modal.close()")

    # Projeção: cantos do campo e gols dentro da tela com a câmera nos dois extremos.
    pts = p.evaluate("""() => {
      let t = ODCTV.create(), out = [];
      for (let x of [0, 480, 960]) {
        for (let n = 0; n < 200; n++) t.follow(x, 280, 1, 0.2);
        out.push([[25,24],[935,24],[25,536],[935,536],[480,280]].map(([a,b]) => t.project(a,b,0)));
      }
      return out;
    }""")
    center = pts[1][4]
    check("centro do campo no meio da tela", abs(center[0] - 480) < 2 and 200 < center[1] < 360, str(center))
    check("lateral de cima acima da de baixo", all(c[0][1] < c[2][1] for c in pts))
    check("escala maior perto da câmera", all(c[2][2] > c[0][2] for c in pts))
    check("gol da esquerda visível com a câmera na esquerda", 0 <= pts[0][0][0] <= 960, str(pts[0][0]))
    check("gol da direita visível com a câmera na direita", 0 <= pts[2][1][0] <= 960, str(pts[2][1]))

    p.evaluate("play(true,'challenge','7')")
    check("TV por padrão", p.inner_text("#view") == "2D")
    p.wait_for_timeout(2500)
    p.locator("#desk").screenshot(path=str(OUT / "tv-campo.png"))
    p.click("#view")
    check("botão alterna para 2D", p.inner_text("#view") == "TV" and p.evaluate("localStorage.getItem('onze.visao')") == "2d")
    p.wait_for_timeout(600)
    p.locator("#desk").screenshot(path=str(OUT / "tv-2d-campo.png"))
    p.click("#view")
    check("botão volta para TV", p.evaluate("localStorage.getItem('onze.visao')") == "tv")
    p.click("#flip")
    check("botão some no modo por lances", not p.is_visible("#view"))
    p.click("#flip")
    p.click("#speed")
    p.click("#speed")
    p.wait_for_function("document.getElementById('clock').textContent==='Fim de jogo'", timeout=120000)
    check("placar em TV igual ao de 'Até o fim'", p.inner_text("#score") == final, f"{p.inner_text('#score')} × {final}")
    p.evaluate("modal.close()")
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
