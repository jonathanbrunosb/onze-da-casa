"""Mundo além da sua liga: mercado com atletas de outras ligas, propostas de emprego de
outras ligas e quadro de novidades (Playwright, HTTP local, base completa do site).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/world/test_globe.py
"""
import functools
import http.server
import json
import os
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
SEED = "(()=>{let x=777;Math.random=()=>(x=x*48271%2147483647)/2147483647})()"
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


index = json.loads((ROOT / "public/world/base/index.json").read_text())
real = sorted((x for x in index["editions"] if x["situation"] == "real"), key=lambda x: -x["startYear"])
target = real[0]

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
    p.evaluate(f"""async () => {{ const d = await ODCWorldUI.quickStart({{demo:'public', edition:{json.dumps(target['id'])}, coach:'Teste Mundo'}});
      d.extra.rep = 60; d.extra.xp = 222; d.extra.newsSeen = 15; localStorage.removeItem('onze.novidades'); ODCWorldUI.commit(d); }}""")
    p.wait_for_load_state("load")
    p.wait_for_function("typeof s!=='undefined' && !!s.world && !!window.ODCGlobe")
    comp = p.evaluate("s.world.competition")

    # Quadro de novidades: save de antes desta versão vê só o que é novo.
    p.wait_for_selector("dialog[open] #newsOk")
    txt = p.inner_text("dialog[open]").lower()
    check("quadro de novidades aparece para quem já jogava", "mercado com atletas do mundo todo" in txt)
    check("quadro mostra só o que mudou", "nova marca: manda11" not in txt)
    p.click("#newsOk")
    check("novidade marcada no aparelho", p.evaluate("+localStorage.getItem('onze.novidades')") == p.evaluate("NEWS_VER"))
    p.reload()
    p.wait_for_function("typeof s!=='undefined' && !!s.world")
    p.wait_for_timeout(300)
    check("quadro não repete depois de visto", not p.is_visible("dialog[open] #newsOk"))
    p.evaluate("modal.open&&modal.close()")

    # Mercado: atletas de outras ligas.
    p.wait_for_function("s.market.some(p=>p.ext)")
    info = p.evaluate("(()=>{let a=s.market.filter(p=>p.ext);return {n:a.length,leagues:[...new Set(a.map(p=>p.ext.l))].length}})()")
    check("mercado com atletas de outras ligas", info["n"] >= 20, str(info))
    check("atletas de várias ligas", info["leagues"] >= 8, str(info))
    p.locator("nav button", has_text="Mercado").click()
    p.locator(".filters button", has_text="Outras ligas").click()
    rows = p.eval_on_selector_all(".list .item .meta", "e=>e.map(x=>x.textContent)")
    check("filtro Outras ligas mostra clube e liga", len(rows) >= 20 and all("(" in r for r in rows[:5]), str(rows[:3]))
    # Compra de um atleta de outra liga.
    p.evaluate("""(()=>{let p=s.market.find(q=>q.ext&&q.skill<=74);s.cash=99999;s.history=[];e.rep=100;window.__ext=p.id;
      ODCBids.dialog(p.id,'compra');$('bdfee').value=value(p)*2;ODCBids.send(p.id,'compra','inteira');ODCBids.tick();
      ODCBids.open(0);$('bdwage').value=e.bids[0].wask;ODCBids.wage(0);ODCBids.sign(0)})()""")
    check("atleta de outra liga contratado", p.evaluate("s.squad.some(p=>p.id===window.__ext&&!p.ext)"))
    check("não volta ao mercado", p.evaluate("s.world.gone.includes(window.__ext) && !ODCGlobe.players(99).some(p=>p.id===window.__ext)"))
    p.evaluate("modal.open&&modal.close();orig='';render()")

    # Proposta que chega sozinha.
    p.evaluate("s.history=[[],[],[],[]];e.rep=60;Math.random=()=>0.01;ODCGlobe.tick();render()")
    check("proposta de emprego registrada", p.evaluate("!!e.jobOffer"))
    p.locator("nav button", has_text="Clube").click()
    check("proposta aparece em Clube", p.locator("#jobOffer").count() == 1)
    p.click("#jobOffer button")
    p.click("#jobNo")
    check("recusar remove a proposta", p.evaluate("!e.jobOffer") and p.locator("#jobOffer").count() == 0)

    # Pedir demissão: clubes de outras ligas e troca de liga levando a carreira.
    p.evaluate("jobs(false)")
    p.wait_for_selector("#globeJobs ~ button.choice")
    n = p.locator("#globeJobs ~ button.choice").count()
    check("demissão mostra clubes de outras ligas", n >= 1, str(n))
    name = p.locator("#globeJobs ~ button.choice .name").first.inner_text()
    p.locator("#globeJobs ~ button.choice").first.click()
    p.wait_for_load_state("load")
    p.wait_for_function("typeof s!=='undefined' && !!s.world")
    p.evaluate("modal.open&&modal.close()")
    after = p.evaluate("({comp:s.world.competition,club:teams[0],xp:e.xp,coach:e.coach,rep:e.rep,jobs:e.jobs})")
    check("assume clube de outra liga", after["comp"] != comp and after["club"] == name, str(after))
    check("técnico leva a carreira", after["xp"] >= 222 and after["coach"] == "Teste Mundo" and after["rep"] >= 55, str(after))
    check("histórico de clubes do técnico", bool(after["jobs"]), str(after))
    check("sem erros de página", not errors, str(errors))
    b.close()
srv.shutdown()
print("FALHAS:", fails if fails else "nenhuma")
sys.exit(1 if fails else 0)
