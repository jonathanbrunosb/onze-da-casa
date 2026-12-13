"""Lance de gol na partida 2D (Playwright, Chromium, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_lance_gol.py
Verifica: o placar só muda quando a bola entra na rede (não no começo do minuto), o relógio
para na comemoração e no replay, tocar no campo pula o replay, e o placar final é o mesmo
de "Até o fim" (o desenho não usa o sorteio da partida). Gera PNGs em artifacts/.
"""
import os
import re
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


WATCH = """(ms) => new Promise((done) => {
  let out = [], t0 = performance.now();
  function f(now) {
    let st = ODCMotion.last._state();
    out.push({ t: now - t0, b: { ...st.ball }, score: document.getElementById('score').textContent,
      clock: document.getElementById('clock').textContent, hold: ODCMotion.inHold(),
      replay: !!document.querySelector('#desk .goal') });
    if (now - t0 < ms && document.getElementById('clock').textContent !== 'Fim de jogo') requestAnimationFrame(f); else done(out);
  }
  requestAnimationFrame(f);
})"""

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 1280, "height": 900})
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")

    # Código com gol cedo: procura em "Até o fim" pelo primeiro gol até o minuto 12.
    code, final = None, None
    for c in range(1, 400):
        p.evaluate(f"play(false,'challenge','{c}');$('skip').onclick()")
        tick = p.inner_text("#ticker")
        mins = [int(x) for x in re.findall(r"(\d+)′\s+⚽ GOL", tick)]
        if mins and min(mins) <= 12:
            code, final = str(c), p.inner_text("#score")
            p.evaluate("modal.close()")
            break
        p.evaluate("modal.close()")
    check("achou desafio com gol cedo", code is not None)

    p.evaluate(f"play(true,'challenge','{code}')")
    frames = p.evaluate(WATCH, 22000)
    change = next((k for k, f in enumerate(frames) if f["score"] != "0 × 0"), None)
    check("gol aparece no 2D", change is not None)
    if change is not None:
        f = frames[change]
        # Bola dentro do gol (linha em x=25 ou x=935) no quadro em que o placar muda.
        check("placar muda com a bola na rede", f["b"]["x"] < 40 or f["b"]["x"] > 920, f"bola em {f['b']}")
        before = frames[max(0, change - 3)]
        check("placar não muda antes do chute", before["score"] == "0 × 0")
        held = [x for x in frames[change:] if x["hold"]]
        check("relógio para na comemoração", len(held) > 10, str(len(held)))
        if held:
            clocks = {x["clock"] for x in held}
            check("minuto parado durante a pausa", len(clocks) == 1, str(clocks))
            dur = held[-1]["t"] - held[0]["t"]
            check("comemoração + replay entre 2,5 e 8 s", 2500 <= dur <= 8000, f"{dur:.0f} ms")

    # Fotos: comemoração e replay de outro gol.
    p.evaluate("$('skip').onclick();modal.close()")
    p.evaluate(f"play(true,'challenge','{code}')")
    p.wait_for_function("ODCMotion.inHold()", timeout=30000)
    p.wait_for_timeout(500)
    p.screenshot(path=str(OUT / "gol-comemoracao.png"))
    p.wait_for_function("ODCMotion.inHold() && !document.querySelector('#desk .goal')", timeout=10000)
    p.wait_for_timeout(700)
    p.screenshot(path=str(OUT / "gol-replay.png"))
    # Tocar no campo pula o replay.
    p.click("#field")
    p.wait_for_timeout(120)
    check("toque no campo pula o replay", not p.evaluate("ODCMotion.inHold()"))
    # Termina a 4× e confere o placar.
    p.click("#speed")
    p.click("#speed")
    p.wait_for_function("document.getElementById('clock').textContent==='Fim de jogo'", timeout=90000)
    check("placar final igual ao de 'Até o fim'", p.inner_text("#score") == final, f"{p.inner_text('#score')} × {final}")
    gols = p.inner_text("#ticker").count("⚽ GOL")
    check("narração tem todos os gols", gols == sum(int(x) for x in final.split("×")), f"{gols} × {final}")
    p.evaluate("modal.close()")

    # "Até o fim" com gol pendente não perde o gol.
    p.evaluate(f"play(true,'challenge','{code}')")
    p.wait_for_function("ODCMotion.inHold()", timeout=30000)
    p.evaluate("$('skip').onclick()")
    check("'Até o fim' no meio da comemoração mantém o placar", p.inner_text("#score") == final, p.inner_text("#score"))
    p.evaluate("modal.close()")

    # Celular: foto da comemoração em 430 px.
    m = b.new_context(viewport={"width": 430, "height": 900}, device_scale_factor=2, is_mobile=True, has_touch=True)
    m.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
    q = m.new_page()
    q.goto(URL)
    q.wait_for_function("typeof s!=='undefined'")
    q.evaluate("modal.open&&modal.close()")
    q.evaluate(f"play(true,'challenge','{code}')")
    q.wait_for_function("ODCMotion.inHold()", timeout=30000)
    q.wait_for_timeout(400)
    q.screenshot(path=str(OUT / "gol-celular.png"))
    q.wait_for_function("ODCMotion.inHold() && !document.querySelector('#desk .goal')", timeout=10000)
    q.wait_for_timeout(600)
    q.screenshot(path=str(OUT / "gol-celular-replay.png"))
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
