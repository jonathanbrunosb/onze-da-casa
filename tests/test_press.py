"""Coletivas de imprensa interativas (Playwright, Chromium, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_press.py
Verifica: coletiva aparece antes do jogo, pergunta muda com o momento (crise, liderança,
diretoria), respostas mexem com torcida, diretoria e moral, uma coletiva por rodada,
e promessa não cumprida cobra a torcida.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "index.html").as_uri()
SEED = "(()=>{let x=99;Math.random=()=>(x=x*48271%2147483647)/2147483647})()"
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 1280, "height": 900})
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
    p = ctx.new_page()
    p.add_init_script(SEED)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close();e.namedSkip=1;page=0;render()")

    check("coletiva na tela do próximo jogo", p.is_visible(".fixture #pressCard"))
    check("primeira rodada usa a pergunta padrão", p.evaluate("ODCPress.current().id") == "rodada")
    q1 = p.evaluate("ODCPress.current().q")
    p.evaluate("render()")
    check("pergunta não muda ao redesenhar", p.evaluate("ODCPress.current().q") == q1)

    # Resposta: elogiar o elenco sobe a moral de todos.
    m0 = p.evaluate("s.squad.map(q=>q.morale)")
    f0 = p.evaluate("e.fans")
    p.locator("#pressCard button", has_text="Elogiar").click()
    m1 = p.evaluate("s.squad.map(q=>q.morale)")
    check("elogio sobe a moral do elenco", all(b2 >= a2 for a2, b2 in zip(m0, m1)) and sum(m1) > sum(m0))
    check("torcida reage", p.evaluate("e.fans") == min(100, f0 + 1))
    check("coletiva some depois de respondida", not p.is_visible("#pressCard"))
    check("manchete nas notícias", "elogia o elenco" in p.evaluate("e.news[0]"))
    check("sem promessa ativa", p.evaluate("e.bold") is False)

    # Crise: três jogos sem vencer.
    p.evaluate("""s.history=[0,1,2].map(r=>fixture(r).map(([a,b])=>[a,b,a?1:0,b?1:0]));e.interview=null;e.press=null;e.board=60""")
    check("três derrotas geram pergunta de crise", p.evaluate("ODCPress.current().id") == "crise", p.evaluate("ODCPress.current().id"))
    b0 = p.evaluate("e.board")
    p.evaluate("ODCPress.answer(1)")
    check("cobrar os atletas: diretoria sobe, moral cai", p.evaluate("e.board") == b0 + 4)

    # Diretoria insatisfeita (sem crise de resultados).
    p.evaluate("""s.history=[];e.interview=null;e.press=null;e.board=30;render()""")
    check("diretoria baixa gera pergunta da diretoria", p.evaluate("ODCPress.current().id") == "diretoria")
    p.evaluate("ODCPress.answer(2)")
    check("promessa registrada", p.evaluate("e.bold") is True)

    # Promessa não cumprida cobra a torcida (resultado forçado no fim do jogo).
    p.evaluate("e.fans=50;page=0;render()")
    p.click(".fixture .primary")
    p.wait_for_selector("#modal[open] #skip")
    p.click("#skip")
    won = p.evaluate("s.history.length&&(([a,b,x,y])=>a?y>x:x>y)(s.history[0][0])")
    p.click("#back")
    p.evaluate("modal.open&&modal.close()")
    fans = p.evaluate("e.fans")
    check("promessa cobra ou premia a torcida", fans == 55 if won else fans <= 38, f"venceu={won} torcida={fans}")
    check("promessa zerada após o jogo", p.evaluate("e.bold") is False)

    check("sem erros na página", not errors, str(errors))
    b.close()

if fails:
    print("\nFALHAS:", fails)
    sys.exit(1)
print("\nTUDO OK")
