"""App instalável (PWA): manifesto, ícones, service worker e jogo sem internet.

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_pwa.py
Sobe um servidor HTTP local (service worker não roda em file://), abre o jogo, espera o
service worker controlar a página, desliga a rede e recarrega: o jogo precisa abrir.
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


man = json.loads((ROOT / "manifest.webmanifest").read_text(encoding="utf-8"))
check("manifesto com nome, início e modo app", man["name"] and man["start_url"] and man["display"] == "standalone")
check("ícones 192, 512 e maskable existem", all((ROOT / i["src"]).exists() for i in man["icons"]) and {i["sizes"] for i in man["icons"]} >= {"192x192", "512x512"} and any(i.get("purpose") == "maskable" for i in man["icons"]))
sw = (ROOT / "sw.js").read_text(encoding="utf-8")
shell = [x for x in sw.split("SHELL = [")[1].split("]")[0].replace('"', "").replace(",", "").split() if x != "./"]
missing = [x for x in shell if not (ROOT / x).exists()]
check("todos os arquivos do cache existem", not missing, str(missing))
html = (ROOT / "index.html").read_text(encoding="utf-8")
scripts = [x.split('"')[0] for x in html.split('<script src="')[1:]]
check("todo script do jogo está no cache offline", all(x in shell for x in scripts), str([x for x in scripts if x not in shell]))

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_address[1]}/"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844})
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("https://") else r.continue_())
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.wait_for_function("navigator.serviceWorker.controller || (location.reload(), false)", timeout=20000, polling=2000)
    check("service worker controla a página", p.evaluate("!!navigator.serviceWorker.controller"))
    check("manifesto ligado no HTML", p.evaluate("document.querySelector('link[rel=manifest]').href.endsWith('manifest.webmanifest')"))
    p.evaluate("modal.open&&modal.close();page=4;render()")
    check("card de instalação em Clube", "no celular" in p.inner_text("#app").lower())
    ctx.set_offline(True)
    p.reload()
    p.wait_for_function("typeof s!=='undefined'", timeout=15000)
    check("abre sem internet", p.evaluate("!!document.querySelector('#app').children.length"))
    p.evaluate("modal.open&&modal.close()")
    p.evaluate("play(false);$('skip').onclick()")
    check("partida funciona sem internet", "Fim de jogo" in p.inner_text("#clock"))
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()
srv.shutdown()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
