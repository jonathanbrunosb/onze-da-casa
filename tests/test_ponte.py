"""Troca de endereço: a carreira vai do endereço antigo para o novo pela página-ponte.

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_ponte.py
Dois servidores locais fazem o papel dos dois endereços (127.0.0.1 = antigo, localhost = novo;
o navegador separa o armazenamento por endereço, como no site). No antigo, cria uma carreira e
abre a página-ponte (com o destino trocado para o servidor local). Confere: carreira e conta
chegam ao novo, o ?desafio= segue junto, o #levar some da barra, a ponte não sobrescreve
uma carreira diferente sem confirmação e nunca manda dados a outro destino.
"""
import functools
import http.server
import os
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


def serve(directory):
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(directory)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


bridge_src = (ROOT / "tools/ponte/index.html").read_text(encoding="utf-8")
check("destino fixo no código da ponte", 'const TARGET = "https://manda11.jonathanbezerra.com.br/";' in bridge_src)
check("404 igual à ponte", (ROOT / "tools/ponte/404.html").read_text(encoding="utf-8") == bridge_src)
check("CNAME da ponte é o endereço antigo", (ROOT / "tools/ponte/CNAME").read_text().strip() == "onze-da-casa.jonathanbezerra.com.br")
check("CNAME do jogo é o endereço novo", (ROOT / "CNAME").read_text().strip() == "manda11.jonathanbezerra.com.br")

new = serve(ROOT)
NEW = f"http://localhost:{new.server_address[1]}/"
old_dir = Path(tempfile.mkdtemp())
# Endereço antigo: o jogo (para criar a carreira) e a ponte, com o destino apontando para o servidor local.
old_dir.joinpath("ponte.html").write_text(bridge_src.replace("https://manda11.jonathanbezerra.com.br/", NEW), encoding="utf-8")
for f in ["index.html", "manifest.webmanifest", "sw.js"]:
    os.symlink(ROOT / f, old_dir / f)
for d in ["src", "public"]:
    os.symlink(ROOT / d, old_dir / d)
old = serve(old_dir)
OLD = f"http://127.0.0.1:{old.server_address[1]}/"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844})
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("https://") else r.continue_())
    ctx.add_init_script("navigator.serviceWorker && (navigator.serviceWorker.register = () => new Promise(() => {}))")
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(5000)

    # 1) Carreira no endereço antigo.
    p.goto(OLD + "index.html")
    p.fill("#coachNew", "Rita Antiga")
    p.press("#coachNew", "Enter")
    p.evaluate("play(false);$('skip').onclick();$('back').onclick()")
    p.evaluate("localStorage.setItem('onze.online.v1', JSON.stringify({token:'ab'.repeat(32), nick:'Rita'}))")
    old_save = p.evaluate("localStorage.getItem(SAVE_KEY)")
    check("carreira criada no endereço antigo", bool(old_save) and "Rita Antiga" in old_save)

    # 2) Link antigo de desafio passa pela ponte.
    p.goto(OLD + "ponte.html?desafio=1234")
    p.wait_for_url(NEW + "?desafio=1234", timeout=15000)
    p.wait_for_function("typeof s!=='undefined'")
    p.wait_for_timeout(300)
    check("#levar sai da barra de endereço", "#" not in p.url and p.url.endswith("?desafio=1234"), p.url)
    check("save do endereço antigo gravado", "Rita Antiga" in (p.evaluate("localStorage.getItem('onzeCasa2')") or ""))
    check("conta online veio junto", "Rita" in (p.evaluate("localStorage.getItem('onze.online.v1')") or ""))
    check("jogo abre a carreira trazida", p.evaluate("s.extra.coach") == "Rita Antiga")
    p.wait_for_function("document.getElementById('toast').textContent.includes('trazida')")
    check("aviso de carreira trazida", True)
    check("marca nova no topo", p.evaluate("document.querySelector('.brand img').alt") == "Manda11" and p.evaluate("document.querySelector('.brand img').naturalWidth") > 0)
    check("título da aba", p.title().startswith("Manda11"))

    # 2b) Abrir de novo um link antigo, já com a carreira trazida (e regravada pelo jogo): nada de pergunta.
    asked = []
    answer = {"ok": False}

    def note(d):
        asked.append(1)
        d.accept() if answer["ok"] else d.dismiss()

    p.on("dialog", note)
    p.evaluate("play(false);$('skip').onclick();$('back').onclick()")
    p.goto(OLD + "ponte.html")
    p.wait_for_url(NEW, timeout=15000)
    p.wait_for_function("typeof s!=='undefined'")
    p.wait_for_timeout(300)
    check("link antigo repetido não pergunta", not asked and p.evaluate("s.extra.coach") == "Rita Antiga")

    # 3) Carreira diferente já existia no endereço novo (antes da ponte): pergunta; cancelar mantém a atual.
    p.evaluate("const v=JSON.parse(localStorage.getItem('onzeCasa2')); v.extra.coach='Nova Carreira'; localStorage.setItem('onzeCasa2', JSON.stringify(v))")
    asked.clear()
    p.evaluate("localStorage.removeItem('onze.ponte.v1')")  # carreira criada no endereço novo antes da ponte
    p.goto(OLD + "ponte.html")
    p.wait_for_url(NEW, timeout=15000)
    p.wait_for_function("typeof s!=='undefined'")
    p.wait_for_timeout(300)
    check("cancelar mantém a carreira do endereço novo", asked and p.evaluate("s.extra.coach") == "Nova Carreira")

    # 4) A escolha fica lembrada; esquecendo-a, aceitar traz a antiga e guarda cópia da atual.
    p.goto(OLD + "ponte.html")
    p.wait_for_url(NEW, timeout=15000)
    p.wait_for_function("typeof s!=='undefined'")
    check("escolha de manter fica lembrada", p.evaluate("s.extra.coach") == "Nova Carreira")
    p.evaluate("localStorage.removeItem('onze.ponte.v1')")
    answer["ok"] = True
    p.goto(OLD + "ponte.html")
    p.wait_for_url(NEW, timeout=15000)
    p.wait_for_function("typeof s!=='undefined'")
    p.wait_for_timeout(300)
    check("aceitar traz a carreira antiga", p.evaluate("s.extra.coach") == "Rita Antiga")
    check("cópia da carreira substituída", "Nova Carreira" in (p.evaluate("localStorage.getItem('onzeCasaAntesPonte')") or ""))

    # 5) Dados inválidos não quebram o jogo.
    p.goto(NEW + "?x=1#levar=z.lixo")
    p.wait_for_url(NEW + "?x=1", timeout=15000)
    p.wait_for_function("typeof s!=='undefined'")
    check("dados inválidos: jogo abre normalmente", p.evaluate("s.extra.coach") == "Rita Antiga")

    # 6) Navegador sem nada no endereço antigo: só redireciona.
    ctx2 = b.new_context()
    ctx2.route("**/*", lambda r: r.abort() if r.request.url.startswith("https://") else r.continue_())
    q = ctx2.new_page()
    q.goto(OLD + "ponte.html?duelo=ABC")
    q.wait_for_url(NEW + "?duelo=ABC", timeout=15000)
    check("sem save: redireciona sem #levar", "#" not in q.url)
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()
new.shutdown()
old.shutdown()
print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
