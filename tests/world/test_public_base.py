"""Base completa servida pelo site (public/world/base), por HTTP local.

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/world/test_public_base.py
Sobe um servidor HTTP só em 127.0.0.1 (o site real também serve por HTTP) e bloqueia
qualquer outro host. Joga uma rodada de uma edição com dados reais e confere que
nenhum texto de "demonstração" aparece na carreira.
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
BASE = ROOT / "public" / "world" / "base"
SEED = "(()=>{let x=777;Math.random=()=>(x=x*48271%2147483647)/2147483647})()"
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


if not (BASE / "manifest.json").exists():
    sys.exit("public/world/base ausente: rode python -m tools.world export-public")

manifest = json.loads((BASE / "manifest.json").read_text())
index = json.loads((BASE / "index.json").read_text())
check("manifesto marcado como público", manifest.get("distribution") == "public")
check("créditos com licença CC BY-SA", any("CC BY-SA" in (c.get("license") or "") for c in manifest.get("credits", [])))
real = sorted((x for x in index["editions"] if x["situation"] == "real"), key=lambda x: -x["startYear"])
check("há edições com dados reais", len(real) > 0)
target = real[0]

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_port}/index.html"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    remote = []

    def route(r):
        if r.request.url.startswith("http://127.0.0.1"):
            return r.continue_()
        remote.append(r.request.url)
        return r.abort()

    ctx.route("**/*", route)
    p = ctx.new_page()
    p.add_init_script(SEED)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(15000)
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")

    # Fluxo da tela: Clube → Nova carreira mundial → Usar base completa.
    p.locator("nav button", has_text="Clube").click()
    p.locator("#modecard button", has_text="Nova carreira mundial").click()
    check("base completa é a primeira opção", p.locator("dialog[open] section").first.inner_text().startswith("Base completa"))
    p.click("#wPublic")
    p.wait_for_selector("#wList")
    head = p.locator("dialog[open] .row small").first.inner_text().lower()
    check("catálogo indica base completa", "base completa" in head and "demonstra" not in head, head)
    p.select_option("#wSit", "all")
    p.select_option("#wSeason", "")
    p.fill("#wQ", target["competition"] + " " + target["label"])
    p.locator("#wList .wrow").first.click()
    p.wait_for_selector("#wClubs")
    p.locator("#wClubs .wclub").first.click()
    p.wait_for_selector("#wStart")
    p.fill("#wCoach", "Teste Base Completa")
    p.click("#wStart")
    p.wait_for_load_state("load")
    p.wait_for_function("typeof s!=='undefined' && !!s.world")
    p.evaluate("modal.open&&modal.close()")
    w = p.evaluate("({source:s.world.source,sit:s.world.situationLabel,ver:s.world.dataVersion,clubs:Object.keys(s.world.clubs).length})")
    check("carreira criada com a base completa", w["source"] == "public" and w["ver"] == manifest["dataVersion"], str(w))
    check("edição com dados reais", w["sit"] == "Jogável com dados reais", str(w))

    # Uma rodada jogada e nenhum texto de demonstração na carreira.
    if p.evaluate("!myGame(s.history.length)"):
        p.evaluate("restRound()")
    else:
        p.evaluate("play(false)")
        p.click("#skip")
        p.click("#back")
    p.evaluate("modal.open&&modal.close()")
    check("rodada registrada", p.evaluate("s.history.length") >= 1)
    for tab in ["Time", "Elenco", "Torneios", "Clube"]:
        p.locator("nav button", has_text=tab).click()
        txt = p.inner_text("body").lower()
        check(f"sem aviso de demo em {tab}", "demonstra" not in txt and "fictíci" not in txt, tab)

    # Pacote adulterado é recusado.
    bad = p.evaluate(
        """async () => { const src = await ODCWorldUI.loadPublic();
        const fake = {...src, manifest: {...src.manifest, packs: src.manifest.packs.map(x => ({...x, sha256: '0'.repeat(64)}))}};
        try { await ODCWorldUI.packFor({...fake, kind: 'public'}, Object.keys(src.index.packs)[0]); return 'aceitou' } catch (e) { return e.message } }"""
    )
    check("pacote que não confere é recusado", "não confere" in bad, bad)
    check("nenhuma requisição externa", not remote, str(remote[:3]))
    check("sem erros de página", not errors, str(errors))
    b.close()
srv.shutdown()
print("FALHAS:", fails if fails else "nenhuma")
sys.exit(1 if fails else 0)
