"""Escudos oficiais do modo mundial (public/world/crests).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/world/test_crests.py
Verifica: cada arquivo do índice existe, pertence a um clube da base publicada e passa no
filtro de segurança (SVG sem script, evento ou referência externa; PNG válido); no jogo,
servido por HTTP local, a carreira com a base completa mostra o escudo oficial e o escudo
gerado continua para quem não tem.
"""
import functools
import gzip
import http.server
import json
import os
import re
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
CRESTS = ROOT / "public/world/crests"
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


# ---------- arquivos ----------
index = json.loads((CRESTS / "index.json").read_text())
ids = set()
for f in (ROOT / "public/world/base/packs").glob("*.gz"):
    for ed in json.load(gzip.open(f))["editions"].values():
        ids.update(c["id"] for c in ed["clubs"])
check("índice tem escudos", len(index) > 1000, len(index))
check("todo escudo é de um clube da base", set(index) <= ids, sorted(set(index) - ids)[:5])
check("nome do arquivo é o id do clube", all(re.fullmatch(r"[a-z0-9]{6,24}\.(svg|png)", v) and v.split(".")[0] == k for k, v in index.items()))
missing = [v for v in index.values() if not (CRESTS / v).is_file()]
check("todos os arquivos existem", not missing, missing[:5])
extra = sorted(p.name for p in CRESTS.iterdir() if p.name != "index.json" and p.name not in set(index.values()))
check("nenhum arquivo solto", not extra, extra[:5])
BAD = re.compile(r"<script|<foreignObject|javascript:|on[a-z]+\s*=|<iframe|<embed|<object", re.I)
REMOTE = re.compile(r"(href|src)\s*=\s*[\"'](?!#|data:image/(png|jpeg|webp);base64,)", re.I)
unsafe = []
for v in index.values():
    b = (CRESTS / v).read_bytes()
    if v.endswith(".png"):
        ok = b[:8] == b"\x89PNG\r\n\x1a\n"
    else:
        t = b.decode("utf-8", "ignore")
        ok = len(b) <= 200000 and not BAD.search(t) and not REMOTE.search(t) and not re.search(r"url\(\s*[\"']?(?!#)", t)
    if not ok:
        unsafe.append(v)
check("SVG e PNG passam no filtro de segurança", not unsafe, unsafe[:5])

# ---------- jogo ----------
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


handler = functools.partial(Quiet, directory=str(ROOT))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_address[1]}/index.html"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 1280, "height": 900}, service_workers="block")
    remote = []
    ctx.route("**/*", lambda r: (remote.append(r.request.url), r.abort()) if not r.request.url.startswith(URL.rsplit("/", 1)[0]) else r.continue_())
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(20000)
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")
    p.locator("nav button", has_text="Clube").click()
    p.locator("#modecard button", has_text="Nova carreira mundial").click()
    p.click("#wPublic")
    p.wait_for_selector("#wList", timeout=60000)
    p.select_option("#wSit", "real")
    p.fill("#wQ", "premier league")
    p.locator("#wList .wrow").first.click()
    p.wait_for_selector("#wClubs", timeout=60000)
    p.locator("#wClubs .wclub").first.click()
    p.wait_for_selector("#wStart")
    p.fill("#wCoach", "Teste Escudos")
    p.click("#wStart")
    p.wait_for_load_state("load")
    p.wait_for_function("typeof s!=='undefined' && !!s.world")
    p.evaluate("modal.open&&modal.close()")
    if os.getenv("SHOT"):
        p.wait_for_timeout(1500)
        p.locator("nav button", has_text="Torneios").click()
        p.wait_for_timeout(1500)
        p.screenshot(path=os.getenv("SHOT"))
    p.wait_for_function("document.querySelectorAll('img.crest[src*=\"world/crests/\"]').length>0", timeout=20000)
    imgs = p.evaluate("[...document.querySelectorAll('img.crest[src*=\"world/crests/\"]')].map(i=>i.getAttribute('src'))")
    check("carreira mostra escudo oficial", len(imgs) > 0, imgs[:3])
    with_crest = p.evaluate(f"Object.values(s.world.clubs).filter(c=>({json.dumps(index)})[c.id]).length")
    check("clubes da Premier League com escudo", with_crest >= 15, with_crest)
    p.wait_for_function("[...document.querySelectorAll('img.crest[src*=\"world/crests/\"]')].every(i=>i.complete)")
    broken = p.evaluate("[...document.querySelectorAll('img.crest[src*=\"world/crests/\"]')].filter(i=>!i.naturalWidth).map(i=>i.src)")
    check("escudos carregam", not broken, broken[:3])
    # Celular (iPhone 430 px): escudo acima do nome no confronto e com respiro nas tabelas.
    p.set_viewport_size({"width": 430, "height": 932})
    p.evaluate("resumeOpen=false;page=0;render()")
    p.wait_for_function("[...document.querySelectorAll('.vs img.crest')].every(i=>i.complete)")
    GEO = """(sel)=>[...document.querySelectorAll(sel)].map(el=>{
      let c=el.querySelector('.crest').getBoundingClientRect(), out=[];
      let w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      while(w.nextNode()){ if(!w.currentNode.textContent.trim()) continue; let r=document.createRange(); r.selectNodeContents(w.currentNode);
        for(let q of r.getClientRects()) out.push([q.left,q.top,q.right,q.bottom]); }
      return {c:[c.left,c.top,c.right,c.bottom], t:out}; })"""
    vs = p.evaluate(GEO, ".vs > div")
    check("celular: escudo acima do nome no confronto", len(vs) == 2 and all(all(r[1] >= x["c"][3] - 1 for r in x["t"]) for x in vs), vs)
    p.evaluate("page=3;render()")
    rows = p.evaluate(GEO, "td:has(> .crest)")
    check("celular: nome não encosta no escudo na tabela", rows and all(all(r[0] >= x["c"][2] + 4 or r[3] <= x["c"][1] or r[1] >= x["c"][3] for r in x["t"]) for x in rows), rows[:2])
    cal = p.evaluate(GEO, ".cal > .h")
    check("celular: escudo na mesma linha do nome no calendário", cal and all(any(abs((r[1] + r[3]) / 2 - (x["c"][1] + x["c"][3]) / 2) < 14 for r in x["t"]) for x in cal), cal[:2])
    fallback = p.evaluate("ODCKits.crestSVG({id:'semescudo',name:'Clube Sem Escudo'},30)")
    check("sem escudo oficial, vale o gerado", fallback.startswith("<svg") and "Escudo gerado" in fallback)
    check("sem erros de página", not errors, errors)
    check("nenhuma requisição externa", not remote, remote[:3])
    b.close()
srv.shutdown()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
