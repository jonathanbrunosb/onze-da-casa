"""Movimento da partida em 2D (Playwright, Chromium, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_motion.py
Verifica: o desenho não muda o placar (mesmo código de desafio dá o mesmo resultado
em 2D e em "Até o fim"), atletas se movem sem saltos, a bola fica no pé de alguém na
maior parte do tempo e só "teletransporta" na saída depois do gol ou em bola parada.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "index.html").as_uri()
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


SAMPLE = """(ms) => new Promise((done) => {
  let out = [], t0 = performance.now();
  function f(now) {
    let m = ODCMotion.last, st = m._state();
    out.push({ t: now, b: { ...st.ball }, P: st.P.map((tm) => tm.map((p) => [p.x, p.y])), held: !!st.holder, hold: !!(ODCMotion.inHold && ODCMotion.inHold()),
      clock: document.getElementById('clock').textContent });
    if (now - t0 < ms) requestAnimationFrame(f); else done(out);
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
    check("módulo de movimento carregado", p.evaluate("!!window.ODCMotion"))
    # Primeiro quadro com tempo negativo ou zero não pode gerar NaN (bug visto no celular:
    # atletas e bola sumiam da partida assistida).
    nan = p.evaluate("""(()=>{let sh=[0,1].map(i=>Array.from({length:11},(_,j)=>[i?900-j*40:60+j*40,280])),
      m=ODCMotion.create(sh);m.step(0,-0.0002);m.step(0,0);m.minute({side:0,owner:6,shot:false,goal:false,lvl:[1,1],red:[[],[]]});
      for(let k=0;k<60;k++)m.step(k/60,0.015);return m._state().P.flat().some(q=>!Number.isFinite(q.x)||!Number.isFinite(q.y))})()""")
    check("tempo negativo no primeiro quadro não gera NaN", not nan)

    # 1) O desenho não muda o placar.
    fast = {}
    for code in ["4242", "1", "777"]:
        p.evaluate(f"play(false,'challenge','{code}');$('skip').onclick()")
        fast[code] = p.inner_text("#score")
        p.evaluate("modal.close()")
    for code in ["4242", "1"]:
        p.evaluate(f"play(true,'challenge','{code}')")
        p.click("#speed")
        p.click("#speed")
        p.wait_for_function("document.getElementById('clock').textContent==='Fim de jogo'", timeout=60000)
        check(f"desafio {code}: 2D dá o mesmo placar", p.inner_text("#score") == fast[code], f"{p.inner_text('#score')} × {fast[code]}")
        p.evaluate("modal.close()")

    # 2) Movimento contínuo a 1×.
    p.evaluate("play(true,'challenge','777')")
    frames = p.evaluate(SAMPLE, 12000)
    check("quadros suficientes", len(frames) > 200, str(len(frames)))
    jumps = 0
    worst = 0
    for a, c in zip(frames, frames[1:]):
        dt = max(1, c["t"] - a["t"])
        for i in (0, 1):
            for j in range(11):
                d = ((c["P"][i][j][0] - a["P"][i][j][0]) ** 2 + (c["P"][i][j][1] - a["P"][i][j][1]) ** 2) ** 0.5
                worst = max(worst, d / dt * 16.7)
    check("atletas sem saltos (≤ 8 px por quadro a 60 fps)", worst <= 8, f"pior {worst:.1f}")
    # Passe e chute são rápidos; salto é a bola andar mais de 120 px num quadro de 60 fps.
    teleports = sum(
        1
        for a, c in zip(frames, frames[1:])
        if ((c["b"]["x"] - a["b"]["x"]) ** 2 + (c["b"]["y"] - a["b"]["y"]) ** 2) ** 0.5 / max(1, c["t"] - a["t"]) * 16.7 > 120
    )
    print("     fps", round(len(frames) / 12, 1))
    goals = sum(int(x) for x in p.inner_text("#score").split("×"))
    check("bola só reaparece na saída de gol ou bola parada", teleports <= goals + 3, f"saltos={teleports} gols={goals}")
    # Durante a comemoração e o replay o relógio para e a bola fica na rede.
    live = [f for f in frames if not f["hold"]]
    print("     quadros em comemoração/replay", len(frames) - len(live))
    near = 0
    for f in live:
        bx, by = f["b"]["x"], f["b"]["y"]
        dmin = min(((x - bx) ** 2 + (y - by) ** 2) ** 0.5 for tm in f["P"] for x, y in tm)
        near += dmin < 30
    check("bola perto de um atleta na maior parte do tempo", near / len(live) > 0.6, f"{near}/{len(live)}")
    moving = sum(1 for a, c in zip(live, live[1:]) if a["b"] != c["b"])
    check("bola em movimento", moving > len(live) * 0.4, f"{moving}/{len(live)}")
    spread = max(x for x, y in frames[-1]["P"][0]) - min(x for x, y in frames[-1]["P"][0])
    check("time mantém forma (não embola)", spread > 250, f"largura {spread:.0f}")
    p.screenshot(path=str(ROOT / "artifacts" / "motion.png"))
    p.evaluate("$('skip').onclick()")
    p.evaluate("modal.close()")
    check("sem erros de página", not errors, "; ".join(errors))

    b.close()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
