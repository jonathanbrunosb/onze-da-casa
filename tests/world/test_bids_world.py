"""Propostas no modo mundial: busca em todos os clubes de todas as ligas da base, compra de
atleta da divisão vizinha, empréstimo de clube da sua liga com volta ao elenco de origem,
resposta na virada da temporada e save (Playwright, HTTP local, base completa do site).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/world/test_bids_world.py
"""
import functools
import http.server
import json
import os
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
SEED = "(()=>{let x=4242;Math.random=()=>(x=x*48271%2147483647)/2147483647})()"
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


index = json.loads((ROOT / "public/world/base/index.json").read_text())
real = sorted((x for x in index["editions"] if x["situation"] == "real"), key=lambda x: -x["startYear"])
target = next((x for x in real if x["competition"].startswith("BRA")), real[0])

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_port}/index.html"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 430, "height": 932}, is_mobile=True, has_touch=True, service_workers="block")
    ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith("http://127.0.0.1") else r.abort())
    p = ctx.new_page()
    p.add_init_script(SEED)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(30000)
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined' && !!window.ODCWorldUI && !!window.ODCGlobe")
    p.evaluate("modal.open&&modal.close()")
    p.evaluate(f"""async () => {{ const d = await ODCWorldUI.quickStart({{demo:'public', edition:{json.dumps(target['id'])}, coach:'Teste Propostas'}});
      d.extra.rep = 100; d.extra.newsSeen = 99; localStorage.setItem('onze.novidades', '99'); ODCWorldUI.commit(d); }}""")
    p.wait_for_load_state("load")
    p.wait_for_function("typeof s!=='undefined' && !!s.world && !!window.ODCGlobe")
    p.wait_for_function("s.market.some(p=>p.ext)")
    p.evaluate("modal.open&&modal.close();s.cash=999999;s.history=[];page=2;render()")

    # Busca em todos os clubes.
    p.locator(".filters button", has_text="Todos os clubes").click()
    n_all = int(p.inner_text("#mkn").split()[0].replace(".", ""))
    n_exp = p.evaluate("""(()=>{let R=s.world.rosters,n=0;for(let k in R)n+=R[k].length;
      for(let c of ODCGlobe.state.clubs)n+=ODCGlobe.roster(c).length;return n})()""")
    check("Todos os clubes cobre a base inteira", n_all >= n_exp * 0.95 and n_all > 5000, f"{n_all} de {n_exp}")
    check("lista limitada aos mais fortes", p.locator("#mkres .item").count() <= 60)
    far = p.evaluate("""(()=>{let c=ODCGlobe.state.clubs.find(c=>ODCGlobe.roster(c).length>5&&c.league!==leagueName());
      let r=ODCGlobe.roster(c).find(r=>r[1].split(' ').length>1);return {name:r[1],club:c.name,league:c.league}})()""")
    t0 = time.time()
    p.fill("#mkq", far["name"])
    p.wait_for_function(f"document.querySelector('#mkres').textContent.includes({json.dumps(far['name'])})")
    ms = (time.time() - t0) * 1000
    check("acha atleta de outra liga pelo nome", True)
    check("busca responde rápido", ms < 1500, f"{ms:.0f} ms")
    meta = p.locator("#mkres .item", has_text=far["name"]).first.inner_text()
    check("resultado mostra clube e liga", far["club"] in meta and far["league"] in meta, meta)
    p.fill("#mkq", far["club"])
    p.wait_for_timeout(400)
    rows = p.eval_on_selector_all("#mkres .item .meta", "e=>e.map(x=>x.textContent)")
    check("busca pelo clube de outra liga", len(rows) >= 5 and all(far["club"] in r for r in rows), str(rows[:2]))
    check("sem rolagem lateral no celular", p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))

    # Compra de atleta da divisão vizinha, achado pela busca.
    other = p.evaluate("(()=>{let k=e.other.ids[0];return k==null?null:{k,name:s.world.clubs[k].name}})()")
    if other:
        p.fill("#mkq", other["name"])
        p.wait_for_timeout(400)
        p.locator("#mkres .item").first.click()
        pid = p.evaluate("(()=>{let t=document.querySelector('dialog[open] h1').textContent;return Object.values(s.world.rosters).flat().find(r=>r[1]===t)[0]})()")
        k = other["k"]
        pw0 = p.evaluate(f"e.other.power[e.other.ids.indexOf({json.dumps(k)})]")
        p.click("dialog[open] button:has-text('Proposta de compra')")
        p.evaluate(f"$('bdfee').value=value(findPlayer('{pid}'))*3")
        p.click("#bdsend")
        check("proposta à divisão vizinha registrada", p.evaluate(f"e.bids[0].id==='{pid}'&&e.bids[0].src.t==='w'"))
        p.evaluate("ODCBids.tick();ODCBids.open(0)")
        check("clube da divisão vizinha aceita", p.evaluate("e.bids[0].st") == "wage", p.evaluate("e.bids[0].why"))
        p.fill("#bdwage", str(p.evaluate("e.bids[0].wask")))
        p.click("dialog[open] button:has-text('Oferecer salário')")
        p.click("#bdsign")
        check("atleta da divisão vizinha contratado", p.evaluate(f"s.squad.some(q=>q.id==='{pid}')"))
        check("sai do elenco de origem", p.evaluate(f"!s.world.rosters[{json.dumps(k)}].some(r=>r[0]==='{pid}')"))
        check("força do clube de origem recalculada", p.evaluate(f"e.other.power[e.other.ids.indexOf({json.dumps(k)})]") <= pw0)
        p.evaluate("orig='todos';render()")
        p.fill("#mkq", p.evaluate(f"s.squad.find(q=>q.id==='{pid}').name"))
        p.wait_for_timeout(400)
        check("contratado some da busca", p.evaluate(f"!ODCBids.search(s.squad.find(q=>q.id==='{pid}').name).list.some(q=>q.id==='{pid}')"))
    else:
        check("há divisão vizinha nesta edição", False)

    # Empréstimo de um jovem de clube da sua liga, na janela do meio do ano: temporada
    # completa vai até a metade da próxima; depois ele volta ao elenco de origem.
    p.evaluate("s.history=Array.from({length:Math.floor(ROUNDS/2)},()=>[]);modal.open&&modal.close()")
    loan = p.evaluate("""(()=>{let k=e.perm[3],r=s.world.rosters[k].find(r=>r[3]<=23&&r[2]!=='G')||s.world.rosters[k][0];r[3]=21;return {id:r[0],k}})()""")
    p.evaluate(f"(()=>{{let r=s.world.rosters[{json.dumps(loan['k'])}].find(r=>r[0]==='{loan['id']}');ODCBids.search(r[1])}})()")
    p.evaluate(f"ODCBids.dialog('{loan['id']}','emprestimo','inteira')")
    p.evaluate(f"$('bdfee').value=value(findPlayer('{loan['id']}'))")
    p.click("#bdsend")
    p.evaluate("ODCBids.tick()")
    st = p.evaluate(f"e.bids.find(b=>b.id==='{loan['id']}').st")
    check("clube da liga empresta o jovem", st == "wage", st)
    p.evaluate(f"(()=>{{let i=e.bids.findIndex(b=>b.id==='{loan['id']}');ODCBids.open(i);$('bdwage').value=e.bids[i].wask;ODCBids.wage(i);ODCBids.sign(i)}})()")
    check("emprestado chega ao elenco", p.evaluate(f"s.squad.find(q=>q.id==='{loan['id']}')?.loanSrc?.t==='w'"))
    check("prazo até a metade da próxima temporada", p.evaluate(f"s.squad.find(q=>q.id==='{loan['id']}').loanBack") == {"y": p.evaluate("s.year+1"), "r": p.evaluate("Math.floor(ROUNDS/2)")})
    p.evaluate("writeSave()")
    p.reload()
    p.wait_for_function("typeof s!=='undefined' && !!s.world")
    p.evaluate("modal.open&&modal.close()")
    check("save guarda emprestado e propostas", p.evaluate(f"s.squad.some(q=>q.id==='{loan['id']}'&&q.loanSrc)&&e.bids.length>0"))
    # Proposta pendente na última rodada é respondida na virada da temporada.
    p.wait_for_function("s.market.some(p=>p.ext)")
    p.evaluate("s.history=Array.from({length:ROUNDS},()=>[]);s.cash=999999")
    pend = p.evaluate("(()=>{let q=s.market.find(x=>x.ext&&!ODCBids.has(x.id));ODCBids.dialog(q.id,'compra');$('bdfee').value=value(q)*3;ODCBids.send(q.id,'compra','inteira');return q.id})()")
    p.evaluate("e.ctSeen=s.year;e.cup=[];next()")
    p.evaluate("modal.open&&modal.close()")
    check("resposta chega na virada da temporada", p.evaluate(f"e.bids.find(b=>b.id==='{pend}')?.st") in ("wage", "counter", "no"), str(p.evaluate(f"e.bids.find(b=>b.id==='{pend}')")))
    check("emprestado da temporada completa segue no elenco", p.evaluate(f"s.squad.some(q=>q.id==='{loan['id']}')"))
    p.evaluate("s.history=Array.from({length:Math.floor(ROUNDS/2)-1},()=>[]);ODCBids.loanTick()")
    check("ainda no elenco antes do prazo", p.evaluate(f"s.squad.some(q=>q.id==='{loan['id']}')"))
    p.evaluate("s.history=Array.from({length:Math.floor(ROUNDS/2)},()=>[]);ODCBids.loanTick()")
    check("volta ao clube de origem no prazo", p.evaluate(f"!s.squad.some(q=>q.id==='{loan['id']}')&&s.world.rosters[{json.dumps(loan['k'])}].some(r=>r[0]==='{loan['id']}')"), str(p.evaluate(f"[s.squad.find(q=>q.id==='{loan['id']}')?.loanBack, s.year, s.history.length, !!s.world.rosters[{json.dumps(loan['k'])}]]")))
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
