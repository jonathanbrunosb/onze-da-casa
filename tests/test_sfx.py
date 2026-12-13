"""Sons da partida assistida (Playwright, Chromium, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_sfx.py
Verifica: torcida no gol, apito no intervalo, apito final, botão de som e que
"Até o fim" não toca o apito do intervalo nem a torcida.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "index.html").as_uri()
SEED = "(()=>{let x=777;Math.random=()=>(x=x*48271%2147483647)/2147483647})()"
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None, args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900})
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
    p = ctx.new_page()
    p.add_init_script(SEED)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")
    check("módulo de som carregado", p.evaluate("!!window.ODCSfx"))
    played = lambda: p.evaluate("ODCSfx.played.slice()")

    # Partida assistida em 2D, 4×: intervalo com apito; gols com torcida; fim com apito.
    p.evaluate("play(true)")
    check("botão de som visível", p.locator("#sound").is_visible() and "🔊" in p.inner_text("#sound"))
    p.click("#speed")
    p.click("#speed")
    p.wait_for_function("ODCSfx.played.includes('apito-intervalo')", timeout=40000)
    check("apito no intervalo", "apito-intervalo" in played())
    p.wait_for_function("ODCSfx.played.includes('apito-fim')", timeout=40000)
    seq = played()
    check("apito no fim de jogo", seq[-1] == "apito-fim", str(seq))
    goals = p.evaluate("document.getElementById('score').textContent.split('×').reduce((a,v)=>a+ +v,0)")
    crowds = sum(1 for x in seq if x.startswith("torcida"))
    check("torcida em cada gol", crowds == goals, f"gols={goals} torcida={crowds} {seq}")
    check("contexto de áudio criado", p.evaluate("ODCSfx.unlock()?.state") in ("running", "suspended"))
    p.click("#back")
    p.evaluate("modal.open&&modal.close()")
    if p.locator("dialog[open] .choice").count():
        p.locator("dialog[open] .choice").first.click()

    # "Até o fim": só o apito final.
    p.evaluate("ODCSfx.played.length=0")
    p.evaluate("play(false)")
    p.click("#skip")
    check("até o fim toca só o apito final", played() == ["apito-fim"], str(played()))
    p.click("#back")
    p.evaluate("modal.open&&modal.close()")

    # Botão de som: desliga, persiste fora do save e religa.
    p.evaluate("play(false)")
    p.click("#sound")
    check("som desligado", p.evaluate("localStorage.getItem('onzeCasaSom')") == "0" and "🔇" in p.inner_text("#sound"))
    check("save não guarda o som", "onzeCasaSom" not in p.evaluate("JSON.stringify(s)"))
    p.click("#skip")
    p.click("#back")
    p.evaluate("modal.open&&modal.close()")
    p.reload()
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")
    check("preferência mantida após recarregar", p.evaluate("ODCSfx.on()") is False)
    p.evaluate("play(false)")
    p.click("#sound")
    check("som religado", p.evaluate("ODCSfx.on()") is True and "🔊" in p.inner_text("#sound"))
    p.click("#skip")
    p.click("#back")
    p.evaluate("modal.open&&modal.close()")

    # iPhone: o sistema deixa o contexto "interrupted" (tela bloqueada, outro app).
    # O próximo toque precisa retomá-lo, e o apito seguinte tem que soar.
    p.evaluate("""(()=>{let c=ODCSfx.unlock();window.__rs=0;let st='interrupted';
      Object.defineProperty(c,'state',{configurable:true,get:()=>st});
      c.resume=()=>{window.__rs++;st='running';return Promise.resolve()};})()""")
    p.click("body", position={"x": 5, "y": 5})
    check("toque retoma o áudio interrompido", p.evaluate("window.__rs") >= 1 and p.evaluate("ODCSfx.unlock().state") == "running")
    p.evaluate("""(()=>{let c=ODCSfx.unlock();window.__rs=0;let st='interrupted';
      Object.defineProperty(c,'state',{configurable:true,get:()=>st});
      c.resume=()=>{window.__rs++;st='running';return Promise.resolve()};})()""")
    p.evaluate("ODCSfx.whistle('fim')")
    check("apito retoma o áudio interrompido", p.evaluate("window.__rs") >= 1)
    p.evaluate("ODCSfx.unlock().close()")
    p.wait_for_timeout(100)
    check("contexto fechado é recriado", p.evaluate("ODCSfx.unlock()?.state") in ("running", "suspended"))
    check("sem erros de página", not errors, str(errors))
    b.close()

print("FALHAS:", fails if fails else "nenhuma")
sys.exit(1 if fails else 0)
