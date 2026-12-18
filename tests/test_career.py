"""Carreira do técnico, conquistas e sala de troféus (Playwright, Chromium, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_career.py
Verifica: XP e estatísticas após jogo da liga, conquista de primeira vitória, licenças e
benefícios (paciência na negociação salarial, salário menor), títulos na sala de troféus, conquistas
por evento (base), virada de temporada, card em Clube e carreira salva no save.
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
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 1280, "height": 900})
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
    p = ctx.new_page()
    p.add_init_script(SEED)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")

    # Jogo da liga até o fim, por lances.
    p.evaluate("e.namedSkip=1;page=0;render()")
    p.click(".fixture .primary")
    p.wait_for_selector("#modal[open] #skip")
    p.click("#skip")
    p.click("#back")
    p.evaluate("modal.open&&modal.close()")
    st = p.evaluate("e.cstat")
    check("jogo contado na carreira", st["j"] == 1 and st["v"] + st["d"] + st["l"] == 1, str(st))
    won = st["v"] == 1
    check("XP coerente com o resultado", p.evaluate("e.xp") >= (3 if won else 0), str(p.evaluate("e.xp")))
    check("primeira vitória vira conquista só se venceu", bool(p.evaluate("e.ach.estreia")) == won)

    # Licenças e benefícios.
    p.evaluate("e.xp=0")
    pat0 = p.evaluate('(()=>{let q=s.market.find(x=>x.club>0);e.bids=[{id:q.id,p:q,src:{t:"m",c:q.club},kind:"compra",fee:10,t0:0,ta:e.bdT||0,st:"wage",log:[]}];ODCBids.open(0);modal.close();return e.bids[0].pat})()')
    w0 = p.evaluate("(()=>{let q=s.market.find(x=>x.club>0);return askWage(q)})()")
    p.evaluate("ODCCareer.ready();e.xp=299;crXP(1)")
    check("Licença A alcançada com 300 XP", p.evaluate("crLicense()") == 2)
    check("aviso de nova licença", "Licença A" in p.evaluate("e.news[0]"))
    pat1 = p.evaluate('(()=>{let q=s.market.find(x=>x.club>0);e.bids=[{id:q.id,p:q,src:{t:"m",c:q.club},kind:"compra",fee:10,t0:0,ta:e.bdT||0,st:"wage",log:[]}];ODCBids.open(0);modal.close();return e.bids[0].pat})()')
    w1 = p.evaluate("(()=>{let q=s.market.find(x=>x.club>0);return askWage(q)})()")
    check("Licença B dá +1 de paciência", pat1 == pat0 + 1, f"{pat0} → {pat1}")
    check("Licença A reduz a pedida salarial", w1 <= w0, f"{w0} → {w1}")

    # Títulos e conquistas por evento.
    p.evaluate("ODCCareer.title('liga');ODCCareer.title('copa');ODCCareer.title('st')")
    check("títulos na sala de troféus", p.evaluate("e.troph.liga.length===1&&e.troph.copa.length===1&&e.troph.st[0]===s.year"))
    check("tricampeão com 3 títulos", bool(p.evaluate("e.ach.tri")))
    p.evaluate("ODCCareer.title('liga')")
    check("título repetido no mesmo ano não duplica", p.evaluate("e.troph.liga.length") == 1)
    n = p.evaluate("Object.keys(e.ach).length")
    p.evaluate("s.cash=500;render();promote(0)")
    check("promover da base desbloqueia conquista", bool(p.evaluate("e.ach.base")))
    p.evaluate("ODCCareer.unlock('base')")
    check("conquista não repete", p.evaluate("Object.keys(e.ach).length") == n + 1)

    # Card em Clube.
    p.evaluate("page=4;render()")
    card = p.inner_text("#careerCard").lower()
    check("card da carreira em Clube", "sala de troféus" in card and "conquistas" in card and "xp" in card)
    check("conquista desbloqueada aparece com o ano", f"em {p.evaluate('s.year')}" in card)

    # Virada de temporada conta a temporada.
    p.evaluate("ODCCareer.season(true)")
    check("temporada e acesso contados", p.evaluate("e.cstat.seasons===1&&!!e.ach.acesso"))

    # Save salvo e recarregado mantém a carreira.
    p.evaluate("writeSave()")
    xp = p.evaluate("e.xp")
    p.reload()
    p.wait_for_function("typeof s!=='undefined'")
    check("carreira persiste no save", p.evaluate("e.xp") == xp and p.evaluate("e.troph.liga.length") == 1)
    check("sem erros na página", not errors, str(errors))
    b.close()

if fails:
    print("\nFALHAS:", fails)
    sys.exit(1)
print("\nTUDO OK")
