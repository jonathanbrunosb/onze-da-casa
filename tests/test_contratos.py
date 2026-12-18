"""Contratos: avisos de fim de contrato, renovação em lote e elenco mínimo na virada.

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_contratos.py
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "index.html").as_uri()
OUT = ROOT / "artifacts"
OUT.mkdir(exist_ok=True)
SEED = "(()=>{let x=777;Math.random=()=>(x=x*48271%2147483647)/2147483647})()"
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 430, "height": 900}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
    p = ctx.new_page()
    p.add_init_script(SEED)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined' && !!window.ODCContracts")
    p.evaluate("modal.open&&modal.close()")

    # Cinco atletas no último ano: dois titulares, três reservas. O resto com contrato longo.
    p.evaluate("s.cash=5000;s.squad=s.squad.slice(0,15);s.squad.forEach((q,k)=>q.contract=[2,7,12,13,14].includes(k)?1:3);render()")
    ending = p.evaluate("ctEnding().length")
    check("cinco contratos no último ano", ending == 5, str(ending))

    # Avisos a 10, 5 e 1 rodada do fim, uma vez cada.
    p.evaluate("s.history=Array.from({length:ROUNDS-11},()=>[]);ctTick()")
    check("sem aviso antes da reta final", not any("📝" in n for n in p.evaluate("e.news")))
    p.evaluate("s.history.push([]);ctTick();ctTick()")
    warns = [n for n in p.evaluate("e.news") if "📝" in n]
    check("aviso a 10 rodadas do fim, sem repetir", len(warns) == 1 and "10 rodadas" in warns[0], str(warns))
    p.evaluate("render()")
    hint = p.locator(".fixture .ctwarn")
    check("cartão da próxima partida avisa", hint.count() == 1 and "5 contratos" in hint.inner_text(), hint.inner_text() if hint.count() else "")
    p.screenshot(path=str(OUT / "contratos-aviso.png"), full_page=False)

    # Aba Elenco: cartão com a lista e renovação em lote dos titulares.
    hint.locator("button").click()
    p.wait_for_timeout(200)
    card = p.locator("#contratos")
    check("Elenco mostra os contratos no último ano", card.is_visible() and card.locator(".item").count() == 5)
    card.screenshot(path=str(OUT / "contratos-elenco.png"))
    cash0 = p.evaluate("s.cash")
    card.get_by_text("Renovar titulares").click()
    left = p.evaluate("ctEnding().map(q=>s.squad.indexOf(q))")
    check("titulares renovados", all(k >= 11 for k in left) and len(left) == 3, str(left))
    check("renovação cobra luvas", p.evaluate("s.cash") < cash0)
    check("titular renovado ganha as temporadas da renovação", p.evaluate("s.squad[2].contract===1+ctYears(s.squad[2])"), str(p.evaluate("[s.squad[2].contract,s.squad[2].age]")))
    # Goleiro veterano no último ano: +1 temporada precisa sair da lista e passar pela virada.
    vet = p.evaluate("(()=>{let g=s.squad.find(q=>q.pos==='G');g.age=35;g.contract=1;s.cash=5000;renew(g.id);modal.open&&modal.close();return {id:g.id,c:g.contract}})()")
    check("goleiro veterano renovado ganha +1 temporada", vet["c"] == 2, str(vet))
    check("goleiro renovado sai da lista de fim de contrato", p.evaluate(f"!ctEnding().some(q=>q.id==='{vet['id']}')"))

    # Virada: a lista aparece antes; quem não renovou sai; o elenco é completado.
    p.evaluate("e.cup=[0];s.history=Array.from({length:ROUNDS},()=>[]);next()")
    dlg = p.locator("dialog[open]")
    check("virada abre a lista de contratos", dlg.is_visible() and "CONTRATOS TERMINANDO" in dlg.inner_text().upper())
    p.screenshot(path=str(OUT / "contratos-virada.png"))
    keep = p.evaluate("ctSorted(ctEnding())[0].id")
    dlg.locator(".item.ct button").first.click()
    check("renovar na lista atualiza a lista", dlg.locator(".item.ct").count() == 2)
    gone = p.evaluate("ctEnding().map(q=>q.id)")
    year = p.evaluate("s.year")
    p.click("#ctgo")
    check("segue para o resumo da temporada", "RESUMO DA TEMPORADA" in p.inner_text("dialog[open]").upper() and p.evaluate("s.year") == year + 1)
    ids = p.evaluate("s.squad.map(q=>q.id)")
    check("renovado na lista fica", keep in ids)
    check("goleiro veterano renovado continua após a virada", vet["id"] in ids and p.evaluate(f"s.squad.find(q=>q.id==='{vet['id']}').contract") == 1)
    check("quem não renovou sai", not any(g in ids for g in gone), str(gone))
    counts = p.evaluate("['G','D','M','A'].map(k=>s.squad.filter(q=>q.pos===k).length)")
    check("elenco completo: mínimo por posição", counts[0] >= 2 and counts[1] >= 5 and counts[2] >= 5 and counts[3] >= 3, str(counts))
    check("elenco com pelo menos 18", p.evaluate("s.squad.length") >= 18, str(p.evaluate("s.squad.length")))
    lvl = p.evaluate("(()=>{let n=s.squad.filter(q=>q.age<=19&&q.contract===2);return [n.length, Math.min(...n.map(q=>q.skill))]})()")
    check("reposições no nível do elenco (≥ 60)", lvl[0] == 0 or lvl[1] >= 60, str(lvl))
    check("aviso de reposição no resumo", "sobe" in p.inner_text("dialog[open]") or lvl[0] == 0)
    p.evaluate("modal.close()")
    check("gate não reabre no mesmo ano", p.evaluate("e.ctSeen") == year)
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
