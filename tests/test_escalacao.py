"""Escalação manual antes do jogo e painel de substituições (Playwright, Chromium, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_escalacao.py
Verifica: troca feita à mão antes do jogo entra em campo mesmo com seleção automática;
a marca de troca manual some depois do jogo; o painel de tática e substituições tem a
mesma altura no modo por lances e no 2D (celular de 430 px).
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


def leave(p):
    p.click("#skip")
    p.click("#back")
    p.evaluate("modal.open&&modal.close()")
    if p.locator("dialog[open] .choice").count():
        p.locator("dialog[open] .choice").first.click()


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 430, "height": 860}, is_mobile=True, has_touch=True)
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
    p = ctx.new_page()
    p.add_init_script(SEED)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")

    for auto in (0, 1, 2):
        p.evaluate(f"s.tac.auto={auto};autoPick();render()")
        # Troca à mão: o 1º reserva entra no lugar do camisa da posição 2.
        bench = p.evaluate("s.squad.findIndex((q,j)=>j>=11&&q.pos!=='G'&&!(q.inj>0||q.ban>0))")
        want = p.evaluate(f"s.squad[{bench}].id")
        p.evaluate(f"pick(1);pick({bench})")
        check(f"auto={auto}: troca registrada na escalação", p.evaluate("s.squad[1].id") == want)
        p.evaluate("play(false)")
        check(f"auto={auto}: jogo começa com a troca feita antes", p.evaluate("s.squad[1].id") == want, p.evaluate("s.squad[1].name"))
        leave(p)
        check(f"auto={auto}: marca de troca manual limpa após o jogo", p.evaluate("!s.tac.hand"))

    # Sem troca manual, a seleção automática continua escalando sozinha.
    p.evaluate("s.tac.auto=1;s.squad.push(...s.squad.splice(1,1));render()")
    p.evaluate("play(false)")
    best = p.evaluate("(()=>{let a=s.squad.slice();autoPick();let ok=s.squad.slice(0,11).every((q,j)=>q.id===a[j].id);s.squad=a;return ok})()")
    check("seleção automática segue valendo sem troca manual", best)
    leave(p)
    p.evaluate("s.tac.auto=0;render()")

    # Painel de tática e substituições: mesma janela nos dois modos.
    h = {}
    for visual in (True, False):
        p.evaluate(f"play({'true' if visual else 'false'})")
        p.click("#tacbtn")
        h[visual] = p.evaluate("(()=>{let m=document.getElementById('midtac');return [m.getBoundingClientRect().height,m.scrollHeight]})()")
        check(f"painel inteiro visível ({'2D' if visual else 'por lances'})", h[visual][1] <= h[visual][0] + 1, str(h[visual]))
        p.click("#tacback")
        check(f"altura do painel volta ao normal ({'2D' if visual else 'por lances'})", not p.evaluate("document.getElementById('desk').classList.contains('tacon')"))
        leave(p)
    check("mesma altura do painel no 2D e por lances", abs(h[True][0] - h[False][0]) < 2, str(h))
    # Desfalques: cartão vermelho para suspenso e cruz médica para lesionado.
    p.evaluate("s.squad[3].ban=2;s.squad[9].inj=3;s.squad[12].inj=1;s.squad[13].ban=1;page=0;sel=-1;render()")
    check("campo: cartão vermelho no suspenso", p.locator(".pitch .player").nth(3).locator(".flag .oi.red").count() == 1)
    check("campo: lesão no lesionado", p.locator(".pitch .player").nth(9).locator(".flag .oi.inj").count() == 1)
    check("campo: sem sinal em quem está apto", p.locator(".pitch .player").nth(1).locator(".oi").count() == 0)
    check("banco: ícones de lesão e suspensão", p.locator(".bench .item").nth(1).locator(".oi.inj").count() == 1 and p.locator(".bench .item").nth(2).locator(".oi.red").count() == 1)
    p.evaluate("page=1;render()")
    check("elenco: ícones nos desfalcados", p.locator(".oi.red").count() >= 2 and p.locator(".oi.inj").count() >= 2)
    p.evaluate("page=0;render();play(false)")
    p.click("#tacbtn")
    opts = p.eval_on_selector_all("#subIn option", "e=>e.map(x=>x.textContent)")
    check("substituições: marcas no banco", any(o.startswith("✚") for o in opts) and any(o.startswith("🟥") for o in opts), str(opts))
    leave(p)
    check("sem erros de página", not errors, str(errors))
    b.close()

print("FALHAS:", fails if fails else "nenhuma")
sys.exit(1 if fails else 0)
