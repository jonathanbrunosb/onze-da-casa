"""Simulação pura do desafio (src/sim.js) × partida do jogo (Playwright, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_sim.py
O servidor do ranking usa src/sim.js para recalcular o placar. Este teste joga desafios
de verdade no jogo, mudando a postura durante a partida, e confere que a simulação pura
dá exatamente o mesmo placar com a semente e as posturas gravadas. Também confere que a
cópia do servidor é idêntica a src/sim.js.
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


server = ROOT / "supabase" / "functions" / "onze" / "sim.js"
check("cópia do servidor igual a src/sim.js", server.exists() and server.read_bytes() == (ROOT / "src" / "sim.js").read_bytes())

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    p = b.new_page()
    p.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")

    # Sem mudar a postura: 300 códigos em "Até o fim".
    bad = p.evaluate("""(() => { let bad = [];
      for (let c = 1; c <= 300; c++) {
        let code = String(c * 7919 % 99999999), got;
        play(false, 'challenge', code, { onEnd: (r) => (got = r) });
        $('skip').onclick();
        modal.close();
        let sim = ODCSim.simulate(Number(code), got.line).score;
        if (sim.join() !== got.score.join()) bad.push([code, got.score, sim]);
      }
      return bad; })()""")
    check("300 desafios: simulação = jogo", not bad, str(bad[:3]))

    # Mudando a postura durante a partida (por lances, 4×).
    for code in ["4242", "20261212", "31337"]:
        p.evaluate(f"window.__r=null;play(false,'challenge','{code}',{{onEnd:(r)=>window.__r=r}})")
        p.click("#speed")
        p.click("#speed")
        for t in ["4", "0", "3", "1"]:
            p.wait_for_timeout(1700)
            p.select_option("#tac0", t)
        p.wait_for_function("window.__r", timeout=60000)
        r = p.evaluate("window.__r")
        sim = p.evaluate("(r)=>ODCSim.simulate(Number(r.code), r.line).score", r)
        check(f"desafio {code} com {len(r['line'])} posturas: simulação = jogo", sim == r["score"] and len(r["line"]) >= 3, f"{r} sim={sim}")
        p.evaluate("modal.close()")

    check("rejeita sequência inválida", p.evaluate("ODCSim.cleanLine([[0,9]])===null&&ODCSim.cleanLine([[5,1],[3,2]])===null&&ODCSim.cleanLine('x')===null"))
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
