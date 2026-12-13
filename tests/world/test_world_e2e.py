"""Testes de ponta a ponta do modo mundial (Playwright, Chromium).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/world/test_world_e2e.py
Sem rede: abre index.html por file:// e bloqueia qualquer requisição http(s).
Com WORLD_DIST=dist/world/<versão>, também importa a base local real e joga
BRA-SA 2026 e ENG-PL (evidência local; nada disso entra no repositório).
"""
import gzip
import hashlib
import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
URL = (ROOT / "index.html").as_uri()
OUT = Path(os.getenv("WORLD_TEST_OUT", tempfile.mkdtemp(prefix="odc-world-")))
SEED = "(()=>{let x=777;Math.random=()=>(x=x*48271%2147483647)/2147483647})()"
results = []


def check(name, cond, detail=""):
    results.append({"teste": name, "ok": bool(cond), "detalhe": detail})
    print(("ok   " if cond else "FALHA"), name, detail if not cond else "")
    if not cond:
        raise AssertionError(f"{name}: {detail}")


def new_page(b, w=1280, h=900, mobile=False):
    ctx = b.new_context(viewport={"width": w, "height": h}, is_mobile=mobile, has_touch=mobile)
    p = ctx.new_page()
    p.add_init_script(SEED)
    p.errors, p.remote = [], []
    p.on("pageerror", lambda e: p.errors.append(str(e)))

    def route(r):
        if r.request.url.startswith("http"):
            p.remote.append(r.request.url)
            return r.abort()
        return r.continue_()

    ctx.route("**/*", route)
    p.set_default_timeout(5000)
    p.goto(URL)
    return p


def nav(p, name):
    p.locator("nav button", has_text=name).click()


def wizard_demo(p):
    nav(p, "Clube")
    p.locator("#modecard button", has_text="Nova carreira mundial").click()
    p.click("#wDemo")
    p.wait_for_selector("#wList")


def start_from_catalog(p, query, club_pos=0, optin=False):
    p.select_option("#wSit", "all")
    p.select_option("#wSeason", "")
    p.fill("#wQ", query)
    p.locator("#wList .wrow").first.click()
    p.wait_for_selector("#wClubs")
    if optin:
        check("complementos exigem aceite", p.locator("#wClubs .wclub").first.is_disabled())
        p.check("#wOpt")
    p.locator("#wClubs .wclub").nth(club_pos).click()
    p.wait_for_selector("#wStart")
    p.fill("#wCoach", "Teste Mundial")
    p.click("#wStart")
    p.wait_for_load_state("load")
    p.wait_for_function("typeof s!=='undefined' && !!s.world")


def calendar(p):
    return p.evaluate(
        """(()=>{let g=[...Array(ROUNDS)].map((_,r)=>fixture(r)),all=g.flat(),home=Array(NT).fill(0),byes=Array(NT).fill(0),pairs=new Set();
        g.forEach(r=>{let seen=new Set(r.flat());for(let i=0;i<NT;i++)if(!seen.has(i))byes[i]++;});
        all.forEach(([a,b])=>{home[a]++;pairs.add(a+'-'+b)});
        return {NT,R:ROUNDS,games:all.length,home:[...new Set(home)],byes:[...new Set(byes)],pairs:pairs.size}})()"""
    )


def play_round(p, mode="skip"):
    if p.evaluate("!myGame(s.history.length)"):
        p.evaluate("restRound()")
        return "folga"
    p.evaluate(f"play({'true' if mode == '2d' else 'false'})")
    if mode == "2d":
        p.wait_for_timeout(1200)
    elif mode == "text":
        p.wait_for_timeout(300)
    p.click("#skip")
    p.evaluate("modal.open&&modal.close()")
    if p.locator("dialog[open] .choice").count():
        p.locator("dialog[open] .choice").first.click()
    return "jogo"


def play_season(p):
    t = time.time()
    byes = 0
    while p.evaluate("s.history.length<ROUNDS"):
        byes += play_round(p) == "folga"
    return byes, time.time() - t


def demo_tests(b):
    # 1) Clássico intacto + entrada do modo mundial pelo Clube
    p = new_page(b)
    classic = p.evaluate("[teams[0], s.year, SAVE_KEY, NT, ROUNDS]")
    check("abre no modo clássico", classic[2] == "onzeCasa2" and classic[3] == 16 and classic[4] == 30, classic)
    t0 = time.time()
    wizard_demo(p)
    eds = p.locator("#wList .wrow").count()
    check("catálogo da demo lista as jogáveis", eds == 3, eds)
    p.select_option("#wSit", "all")
    check("filtro 'Todas' mostra consulta e bloqueada", p.locator("#wList .wrow").count() == 5)
    p.fill("#wQ", "taca")  # sem acento
    check("busca sem acento encontra 'Taça'", p.locator("#wList .wrow").count() == 1 and "Taça" in p.inner_text("#wList"))
    p.locator("#wList .wrow").first.click()
    check("copa aparece como somente consulta com motivo", "Por que não é jogável" in p.inner_text("dialog") and "mata-mata" in p.inner_text("dialog"))
    p.click("#wBack2")
    p.fill("#wQ", "austral")
    p.locator("#wList .wrow").first.click()
    check("edição bloqueada explica o motivo", "licença incerta" in p.inner_text("dialog"))
    p.click("#wBack2")
    # 2) Liga de 20: calendário, carreira, troca de modo
    start_from_catalog(p, "pindorama primeira", 0)
    open_ms = round((time.time() - t0) * 1000)
    c = calendar(p)
    check("liga de 20: 38 rodadas, 380 jogos, 19 em casa, sem folga", c == {"NT": 20, "R": 38, "games": 380, "home": [19], "byes": [0], "pairs": 380}, c)
    w = p.evaluate("[SAVE_KEY, s.world.label, e.div, UPDN, e.other.ids.length, s.squad.length, s.market.filter(x=>x.club>0).length]")
    check("carreira mundial grava em chave própria e tem divisão vizinha", w[0] == "onzeCasaMundo1" and w[2] == 1 and w[3] == 4 and w[4] == 19 and w[5] >= 18 and w[6] > 0, w)
    check("escudos e uniformes gerados em SVG, sem imagens remotas", p.locator(".club svg.crest").count() >= 1 and p.evaluate("[...document.images].filter(i=>/^http/.test(i.src)).length") == 0)
    # Determinismo: mesma rodada em 2D, por lances e direto ao fim dá o mesmo placar.
    snap = p.evaluate("localStorage.onzeCasaMundo1")
    outs = []
    for mode in ["2d", "text", "skip"]:
        p.evaluate("v=>localStorage.onzeCasaMundo1=v", snap)
        p.reload()
        play_round(p, mode)
        outs.append(p.evaluate("JSON.stringify(s.history.at(-1))"))
    check("2D, por lances e 'Até o fim' dão o mesmo resultado com a mesma semente", len(set(outs)) == 1, outs)
    # Troca de modo: clássico preservado, mundial preservado
    p.evaluate("v=>localStorage.onzeCasaMundo1=v", snap)
    p.reload()
    nav(p, "Clube")
    p.locator("#modecard button", has_text="Modo clássico").click()
    p.wait_for_load_state("load")
    back = p.evaluate("[teams[0], s.year, SAVE_KEY, !!s.world]")
    check("volta ao clássico com a carreira clássica intacta", back == [classic[0], classic[1], "onzeCasa2", False], back)
    nav(p, "Clube")
    p.locator("#modecard button", has_text="Continuar carreira mundial").click()
    p.wait_for_load_state("load")
    check("retoma a carreira mundial", p.evaluate("SAVE_KEY") == "onzeCasaMundo1" and p.evaluate("s.world.label").startswith("DEM-A1"))
    check("sem erros de página (liga de 20)", not p.errors, p.errors)
    check("nenhuma requisição de rede", not p.remote, p.remote)
    p.context.close()

    # 3) Liga de 19 (folgas) com complementos: aceite, temporada completa, duas viradas
    p = new_page(b)
    wizard_demo(p)
    start_from_catalog(p, "acesso", 0, optin=True)
    c = calendar(p)
    check("liga de 19: 38 rodadas, 342 jogos, 2 folgas por clube", c == {"NT": 19, "R": 38, "games": 342, "home": [18], "byes": [2], "pairs": 342}, c)
    w = p.evaluate("[e.div, UPDN, s.world.situation, s.world.generated, s.world.clubs[e.perm[0]].gen||0]")
    check("começa na 2ª divisão com acesso de 4 e atletas gerados sinalizados", w[0] == 2 and w[1] == 4 and w[2] == "complementos" and w[3] > 0, w)
    byes, secs = play_season(p)
    hist = p.evaluate("[s.history.length, s.history.flat().length, ranking().length]")
    check("temporada de 19 completa: 342 jogos e 2 folgas do seu clube", hist == [38, 342, 19] and byes == 2, [hist, byes])
    rank = p.evaluate("myRank()")
    year = p.evaluate("s.year")
    p.evaluate("e.ctSeen=s.year;next()")
    after = p.evaluate("[s.year, s.history.length, e.div, NT, ROUNDS, e.perm.length+e.other.ids.length]")
    check("1ª virada: ano avança, calendário zera, acesso respeitado", after[0] == year + 1 and after[1] == 0 and (after[2] == 1) == (rank <= 4) and after[5] == 39, [rank, after])
    check("calendário se ajusta à nova divisão", (after[3], after[4]) == ((20, 38) if after[2] == 1 else (19, 38)), after)
    p.evaluate("modal.open&&modal.close()")
    if p.locator("dialog[open] .choice").count():
        p.locator("dialog[open] .choice").first.click()
    p.reload()
    check("save recarrega na mesma temporada", p.evaluate("[s.year, SAVE_KEY]") == [year + 1, "onzeCasaMundo1"])
    play_season(p)
    p.evaluate("e.ctSeen=s.year;next()")
    p.evaluate("modal.open&&modal.close()")
    if p.locator("dialog[open] .choice").count():
        p.locator("dialog[open] .choice").first.click()
    check("2ª virada de temporada", p.evaluate("s.year") == year + 2 and p.evaluate("s.extra.seasons.length") == 2)
    check("rivais envelhecem a partir do corte", p.evaluate("Object.values(s.world.rosters).flat().every(r=>r[3]>=17)"))
    check("sem erros de página (liga de 19)", not p.errors, p.errors)
    check("nenhuma requisição de rede", not p.remote, p.remote)
    p.context.close()

    # 4) Celular: catálogo e prévia cabem na tela
    p = new_page(b, 390, 844, mobile=True)
    wizard_demo(p)
    p.screenshot(path=str(OUT / "mundial-catalogo-celular.png"))
    over = p.evaluate("document.querySelector('dialog').scrollWidth - document.querySelector('dialog').clientWidth")
    check("catálogo no celular sem rolagem horizontal", over <= 1, over)
    p.locator("#wList .wrow").first.click()
    p.wait_for_selector("#wClubs")
    p.locator("#wClubs .wclub").first.click()
    p.wait_for_selector("#wStart")
    p.screenshot(path=str(OUT / "mundial-clube-celular.png"))
    over = p.evaluate("document.querySelector('dialog').scrollWidth - document.querySelector('dialog').clientWidth")
    check("prévia do clube no celular sem rolagem horizontal", over <= 1, over)
    p.click("#wStart")
    p.wait_for_load_state("load")
    p.wait_for_function("typeof s!=='undefined' && !!s.world")
    p.screenshot(path=str(OUT / "mundial-time-celular.png"))
    over = p.evaluate("document.documentElement.scrollWidth - innerWidth")
    check("tela do time no celular sem rolagem horizontal", over <= 1, over)
    check("sem erros de página (celular)", not p.errors, p.errors)
    p.context.close()

    # 5) Save mundial corrompido volta ao clássico sem apagar nada
    p = new_page(b)
    p.evaluate("localStorage.onzeCasaMundo1='{quebrado';localStorage.onzeCasaModo='mundo'")
    p.reload()
    check("save mundial ilegível: abre o clássico e guarda a cópia", p.evaluate("[SAVE_KEY, localStorage['onzeCasaMundo1.bak'], localStorage.onzeCasaModo]") == ["onzeCasa2", "{quebrado", "classico"])
    p.context.close()
    return open_ms


def make_base(dirpath: Path, tamper=False, extra_missing=False):
    """Base local sintética no formato real (manifest + index + pacote .gz) a partir da demo."""
    js = (ROOT / "public/world/demo-pack.js").read_text(encoding="utf-8")
    demo = json.loads(js[js.index("{"): js.rindex("}") + 1])
    pack = json.dumps(demo["packs"]["2026"], ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    blob = gzip.compress(pack, mtime=0)
    (dirpath / "packs").mkdir(parents=True, exist_ok=True)
    index = dict(demo["index"], packs={"2026": "packs/2026.odcpack.json.gz"})
    if extra_missing:
        index["packs"]["2025"] = "packs/2025.odcpack.json.gz"
    ib = json.dumps(index, ensure_ascii=False).encode()
    packs = [{"path": "packs/2026.odcpack.json.gz", "season": "2026", "bytes": len(blob), "sha256": hashlib.sha256(blob).hexdigest()}]
    if extra_missing:
        packs.append({"path": "packs/2025.odcpack.json.gz", "season": "2025", "bytes": 10, "sha256": "0" * 64})
    man = dict(demo["manifest"], dataVersion=demo["index"]["dataVersion"], index={"path": "index.json", "bytes": len(ib), "sha256": hashlib.sha256(ib).hexdigest()}, packs=packs, distribution="local")
    (dirpath / "index.json").write_bytes(ib)
    (dirpath / "manifest.json").write_text(json.dumps(man), encoding="utf-8")
    if tamper:
        blob = blob[:-5] + bytes([blob[-5] ^ 1]) + blob[-4:]
    (dirpath / "packs/2026.odcpack.json.gz").write_bytes(blob)
    return [dirpath / "manifest.json", dirpath / "index.json", dirpath / "packs/2026.odcpack.json.gz"]


def import_tests(b):
    p = new_page(b)
    nav(p, "Clube")
    p.locator("#modecard button", has_text="Nova carreira mundial").click()
    tmp = Path(tempfile.mkdtemp())
    p.set_input_files("#wFiles", [str(x) for x in make_base(tmp / "ok", extra_missing=True)])
    p.wait_for_selector("#wUseLocal")
    msg = p.inner_text("dialog")
    check("importa base local verificada por SHA-256 e lista o que faltou", "Base instalada: 1 temporadas" in msg and "Faltaram: 2025" in msg, msg[:300])
    p.set_input_files("#wFiles", [str(x) for x in make_base(tmp / "bad", tamper=True)])
    p.wait_for_selector("#wHint.t-bad")
    check("pacote adulterado é recusado", "não confere" in p.inner_text("#wHint"))
    p.reload()
    nav(p, "Clube")
    p.locator("#modecard button", has_text="Nova carreira mundial").click()
    p.wait_for_selector("#wUseLocal")
    check("recusa não apaga a base já instalada (gravação atômica)", "Base local instalada" in p.inner_text("dialog"))
    p.click("#wUseLocal")
    start_from_catalog(p, "insular", 0)
    c = calendar(p)
    check("carreira a partir da base importada (IndexedDB)", p.evaluate("s.world.source") == "local" and c["NT"] == 18 and c["R"] == 34 and c["games"] == 306, c)
    check("sem vizinha: sem acesso nem rebaixamento", p.evaluate("[UPDN, e.other.ids.length]") == [0, 0])
    check("sem erros (importação)", not p.errors, p.errors)
    p.context.close()


def real_tests(b, dist: Path):
    files = [dist / "manifest.json", dist / "index.json", *sorted((dist / "packs").glob("*.gz"))]
    p = new_page(b)
    nav(p, "Clube")
    p.locator("#modecard button", has_text="Nova carreira mundial").click()
    t = time.time()
    p.set_input_files("#wFiles", [str(x) for x in files])
    p.wait_for_selector("#wUseLocal", timeout=120000)
    imp = round(time.time() - t, 1)
    check("importa a base real completa", "Base instalada: %d temporadas" % (len(files) - 2) in p.inner_text("dialog"), p.inner_text("dialog")[:200])
    out = {"importSeconds": imp, "packFiles": len(files) - 2}
    for code, query, n, rounds in [("BRA-SA", "brasileiro serie a", 20, 38), ("ENG-PL", "premier league", 20, 38)]:
        p.click("#wUseLocal")
        p.select_option("#wSit", "real")
        p.fill("#wQ", query)
        p.locator("#wList .wrow").first.click()
        p.wait_for_selector("#wClubs", timeout=60000)
        p.locator("#wClubs .wclub").first.click()
        p.click("#wStart")
        p.wait_for_load_state("load")
        p.wait_for_function("typeof s!=='undefined' && !!s.world")
        c = calendar(p)
        info = p.evaluate("[s.world.competition, s.world.situation, s.squad.length, e.other.ids.length, s.squad.filter(x=>x.src&&x.src.includes('g')).length]")
        check(f"{code}: carreira com dados reais, {n} clubes e {rounds} rodadas", info[0] == code and info[1] == "real" and c["NT"] == n and c["R"] == rounds and info[4] == 0, [info, c])
        t = time.time()
        for _ in range(3):
            play_round(p)
        out[code] = {"edition": p.evaluate("s.world.label"), "squad": info[2], "neighbourClubs": info[3], "secondsFor3Rounds": round(time.time() - t, 2), "savedBytes": p.evaluate("localStorage.onzeCasaMundo1.length")}
        check(f"{code}: 3 rodadas jogadas e salvas", p.evaluate("s.history.length") == 3)
        p.reload()
        check(f"{code}: retoma após recarregar", p.evaluate("[s.history.length, s.world.competition]") == [3, code])
        nav(p, "Clube")
        p.locator("#modecard button", has_text="Nova carreira mundial").click()
        p.wait_for_selector("#wUseLocal")
    # Edição com complementos (exemplo brasileiro): exige aceite
    p.click("#wUseLocal")
    p.select_option("#wSit", "complementos")
    p.select_option("#wSeason", "")
    p.fill("#wQ", "brasileiro serie b")
    if p.locator("#wList .wrow").count():
        p.locator("#wList .wrow").first.click()
        p.wait_for_selector("#wClubs", timeout=60000)
        check("BRA-SB: complementos exigem aceite", p.locator("#wClubs .wclub").first.is_disabled())
    out["memoryMB"] = round(p.evaluate("performance.memory ? performance.memory.usedJSHeapSize/1048576 : 0"), 1)
    check("sem erros (base real)", not p.errors, p.errors)
    check("nenhuma requisição de rede (base real)", not p.remote, p.remote)
    p.context.close()
    return out


if __name__ == "__main__":
    t0 = time.time()
    with sync_playwright() as w:
        b = w.chromium.launch(executable_path=os.getenv("CHROME_PATH"), args=["--no-sandbox"])
        open_ms = demo_tests(b)
        import_tests(b)
        real = None
        if os.getenv("WORLD_DIST"):
            real = real_tests(b, Path(os.getenv("WORLD_DIST")))
        b.close()
    summary = {"ok": sum(r["ok"] for r in results), "total": len(results), "seconds": round(time.time() - t0, 1), "catalogToCareerMs": open_ms, "real": real, "screenshots": str(OUT)}
    (OUT / "world-e2e.json").write_text(json.dumps({"summary": summary, "results": results}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False))
