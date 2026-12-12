"""Tela inicial (src/home.js): Continuar, Novo jogo, Carregar e demais opções ao abrir o site.

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_home.py
Navegador automatizado pula a tela; aqui ela é forçada com localStorage "onze.inicio.forcar".
"""
import functools
import http.server
import json
import os
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_address[1]}/index.html"
index = json.loads((ROOT / "public/world/base/index.json").read_text())
real = sorted((x for x in index["editions"] if x["situation"] == "real"), key=lambda x: -x["startYear"])[0]
target = real["competition"] + " " + real["label"]

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    for width in (320, 430, 1280):
        ctx = b.new_context(viewport={"width": width, "height": 800}, service_workers="block")
        ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith("http://127.0.0.1") else r.abort())
        ctx.add_init_script("localStorage.setItem('onze.inicio.forcar','1')")
        p = ctx.new_page()
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.set_default_timeout(15000)
        tag = f"{width}px:"

        p.goto(URL)
        p.wait_for_selector("#home")
        check(f"{tag} tela inicial ao abrir", p.is_visible("#home .hword"))
        check(f"{tag} sem save: sem Continuar, Novo jogo em destaque", not p.query_selector("#hContinue") and "hprimary" in p.get_attribute("#hNew", "class"))
        check(f"{tag} opções principais", all(p.query_selector(x) for x in ["#hNew", "#hLoad", "#hCloud", "#hOnline"]))
        check(f"{tag} sem carreira genérica na tela", "Maré Alta" not in p.inner_text("#home") and not p.query_selector("#hOther"))
        check(f"{tag} sem rolagem lateral", p.evaluate("document.getElementById('home').scrollWidth <= innerWidth"))
        check(f"{tag} botões com área de toque", p.evaluate("[...document.querySelectorAll('#home .hitem')].every(b => b.getBoundingClientRect().height >= 44)"))
        p.click("#hNew")
        p.wait_for_selector("#wList")
        head = p.locator("dialog[open] .row small").first.inner_text().lower()
        check(f"{tag} Novo jogo abre direto a base completa", "base completa" in head and not p.query_selector("#home"), head)
        comps = p.eval_on_selector_all("#wList .wrow .name", "e => e.map(x => x.textContent.split(' · ')[0])")
        check(f"{tag} só a temporada vigente de cada liga", len(comps) == len(set(comps)), str(comps))
        p.click("#wBrazil")
        br = p.eval_on_selector_all("#wList .wrow .name", "e => e.map(x => x.textContent)")
        check(f"{tag} Brasil sem temporadas antigas", any("Série A · 2026" in x for x in br) and not any("Série A · 2025" in x for x in br), str(br))
        p.evaluate("modal.close()")
        p.wait_for_selector("#home")
        check(f"{tag} fechar sem escolher volta à tela inicial", p.is_visible("#hNew"))
        p.click("#hNew")
        p.wait_for_selector("#wList")
        p.select_option("#wSit", "all")
        p.select_option("#wSeason", "")
        p.fill("#wQ", target)
        p.locator("#wList .wrow").first.click()
        p.wait_for_selector("#wClubs")
        club = p.locator("#wClubs .wclub").first.inner_text().split("\n")[0].strip()
        p.locator("#wClubs .wclub").first.click()
        p.wait_for_selector("#wStart")
        p.fill("#wCoach", "Rita Prado")
        p.click("#wStart")
        p.wait_for_load_state("load")
        p.wait_for_selector("#home")
        p.evaluate("modal.open && modal.close()")
        txt = p.inner_text("#hContinue")
        check(f"{tag} Continuar mostra clube real, técnico e próximo jogo", all(x in txt for x in ["Rita Prado", "Próx.:"]) and p.evaluate("teams[0]") in txt, txt)
        check(f"{tag} sem card duplicado de boas-vindas", not p.query_selector("#resume"))
        p.click("#hContinue")
        check(f"{tag} Continuar abre a carreira com a base completa", not p.query_selector("#home") and p.evaluate("s.world.source") == "public")

        p.reload()
        p.wait_for_selector("#home")
        p.evaluate("modal.open && modal.close()")
        p.click("#hLoad")
        check(f"{tag} Carregar abre o diálogo do save", p.evaluate("modal.open") and p.is_visible("#saveCode"))
        p.evaluate("modal.close()")

        p.reload()
        p.wait_for_selector("#home")
        p.evaluate("modal.open && modal.close()")
        p.click("#hSettings")
        check(f"{tag} Configurações abre Clube", p.evaluate("TABS[page]") == "Clube")

        # Script do modo mundial antigo no cache do navegador (sem openPublic): Novo jogo ainda abre.
        old = (ROOT / "src/world/world.js").read_text(encoding="utf-8").replace("{ open, openPublic,", "{ open,")
        if True:  # noqa
            p.route("**/src/world/world.js", lambda r: r.fulfill(body=old, content_type="text/javascript"))
            p.evaluate("localStorage.clear(); localStorage.setItem('onze.inicio.forcar','1')")
            p.reload()
            p.wait_for_selector("#home")
            p.evaluate("modal.open && modal.close()")
            p.click("#hNew")
            try:
                p.wait_for_selector("dialog[open] #wPublic", timeout=5000)
                ok = True
            except Exception:
                ok = False
            check(f"{tag} Novo jogo funciona com script mundial antigo", ok, p.evaluate("String(typeof ODCWorldUI.openPublic)+' '+modal.open+' '+!!document.getElementById('home')"))
            p.unroute("**/src/world/world.js")

        p.goto(URL + "?desafio=1234")
        p.wait_for_function("typeof s!=='undefined'")
        check(f"{tag} link de desafio pula a tela inicial", not p.query_selector("#home"))
        check(f"{tag} sem erros de página", not errors, "; ".join(errors))
        ctx.close()
    b.close()
srv.shutdown()
print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
