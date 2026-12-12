"""Tela inicial (src/home.js): Continuar, Novo jogo, Carregar e demais opções ao abrir o site.

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_home.py
Navegador automatizado pula a tela; aqui ela é forçada com localStorage "onze.inicio.forcar".
"""
import functools
import http.server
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

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    for width in (320, 430, 1280):
        ctx = b.new_context(viewport={"width": width, "height": 800})
        ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("https://") else r.continue_())
        ctx.add_init_script("localStorage.setItem('onze.inicio.forcar','1')")
        p = ctx.new_page()
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.set_default_timeout(5000)
        tag = f"{width}px:"

        p.goto(URL)
        p.wait_for_selector("#home")
        check(f"{tag} tela inicial ao abrir", p.is_visible("#home .hword"))
        check(f"{tag} sem save: sem Continuar, Novo jogo em destaque", not p.query_selector("#hContinue") and "hprimary" in p.get_attribute("#hNew", "class"))
        check(f"{tag} opções principais", all(p.query_selector(x) for x in ["#hNew", "#hWorld", "#hLoad", "#hCloud", "#hOnline", "#hSettings"]))
        check(f"{tag} sem rolagem lateral", p.evaluate("document.getElementById('home').scrollWidth <= innerWidth"))
        check(f"{tag} botões com área de toque", p.evaluate("[...document.querySelectorAll('#home .hitem')].every(b => b.getBoundingClientRect().height >= 44)"))
        p.click("#hNew")
        check(f"{tag} Novo jogo fecha a tela e pede o nome", not p.query_selector("#home") and p.evaluate("document.activeElement.id") == "coachNew")
        p.fill("#coachNew", "Rita Prado")
        p.press("#coachNew", "Enter")
        p.evaluate("play(false);$('skip').onclick();$('back').onclick()")

        p.reload()
        p.wait_for_selector("#home")
        p.evaluate("modal.open && modal.close()")
        txt = p.inner_text("#hContinue")
        check(f"{tag} Continuar mostra clube, técnico, temporada e próximo jogo", all(x in txt for x in ["Maré Alta", "Rita Prado", "Temporada", "Próx.:", "rodada 2/30"]), txt)
        check(f"{tag} sem card duplicado de boas-vindas", not p.query_selector("#resume"))
        p.click("#hContinue")
        check(f"{tag} Continuar abre o jogo", not p.query_selector("#home") and p.evaluate("s.extra.coach") == "Rita Prado")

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

        p.goto(URL + "?desafio=1234")
        p.wait_for_function("typeof s!=='undefined'")
        check(f"{tag} link de desafio pula a tela inicial", not p.query_selector("#home"))
        check(f"{tag} sem erros de página", not errors, "; ".join(errors))
        ctx.close()
    b.close()
srv.shutdown()
print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
