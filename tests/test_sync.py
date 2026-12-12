"""Carreira entre aparelhos (Playwright, sem rede: o servidor é simulado aqui).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_sync.py
O falso servidor segue o contrato de supabase/functions/onze (register, link_create,
link_claim, sync_meta, sync_pull, sync_push com revisão e 409 em conflito). Dois
navegadores independentes fazem o papel de celular e computador e verificam:
ativar, conectar por link, continuar no outro aparelho, voltar ao primeiro, conflito
quando os dois jogam sem sincronizar e ausência de troca infinita entre aparelhos abertos.
"""
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "index.html").as_uri()
API = "https://ejuvydxcgbyfzmyfutbc.supabase.co/functions/v1/onze"
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


db = {"tokens": {}, "codes": {}, "saves": {}, "n": 0, "pushes": 0}
offline = set()  # aparelhos sem rede


def server(device):
    def handle(route):
        if device in offline:
            return route.abort()
        req = json.loads(route.request.post_data or "{}")
        op = req.get("op")

        def reply(body, status=200):
            route.fulfill(status=status, content_type="application/json", body=json.dumps(body), headers={"Access-Control-Allow-Origin": "*"})

        if op == "register":
            db["n"] += 1
            tok = f"{db['n']:02x}" * 32
            db["tokens"][tok] = {"id": db["n"], "nick": req["nick"]}
            return reply({"token": tok, "nick": req["nick"]})
        if op == "link_claim":
            pid = db["codes"].pop(req.get("code"), None)
            if pid is None:
                return reply({"error": "Código inválido ou vencido."}, 404)
            db["n"] += 1
            tok = f"{db['n']:02x}" * 32
            db["tokens"][tok] = pid
            return reply({"token": tok, "nick": pid["nick"]})
        me = db["tokens"].get(req.get("token"))
        if not me:
            return reply({"error": "Ative a sincronização primeiro"}, 401)
        mine = db["saves"].setdefault(me["id"], {})
        if op == "link_create":
            code = "%08d" % (12345678 + len(db["codes"]))
            db["codes"][code] = me
            return reply({"code": code, "expires": "x", "nick": me["nick"]})
        if op == "sync_meta":
            return reply({"nick": me["nick"], "slots": {k: {x: v[x] for x in ("rev", "summary", "device", "updated_at")} for k, v in mine.items()}})
        if op == "sync_pull":
            if req["slot"] not in mine:
                return reply({"error": "Nada salvo"}, 404)
            return reply(mine[req["slot"]])
        if op == "sync_push":
            cur = mine.get(req["slot"])
            if cur and not req.get("force") and req.get("base") != cur["rev"]:
                return reply({"error": "Outro aparelho salvou depois", "conflict": {x: cur[x] for x in ("rev", "summary", "device", "updated_at")}}, 409)
            db["pushes"] += 1
            rev = cur["rev"] + 1 if cur else 1
            mine[req["slot"]] = {"data": req["data"], "rev": rev, "summary": req.get("summary"), "device": device, "updated_at": "2026-12-12T21:%02d:00Z" % rev}
            return reply({"rev": rev, "updated_at": mine[req["slot"]]["updated_at"]})
        return reply({"error": "op"}, 400)

    return handle


def open_device(b, name, url=URL, **kw):
    ctx = b.new_context(**kw)
    ctx.route(API, server(name))
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") and not r.request.url.startswith(API) else r.fallback())
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(8000)
    p.goto(url)
    return p, errors


def close_dialogs(p):
    p.evaluate("document.querySelectorAll('dialog[open]:not(#syncConflict)').forEach(d=>d.close())")


def play(p):
    close_dialogs(p)
    p.evaluate("page=0;render()")
    p.click(".fixture:has(.vs) .cta .primary")
    p.click("#skip")
    p.click("#back")
    close_dialogs(p)


def rounds(p):
    return p.evaluate("s.history.length")


def cloud(slot="classico"):
    for saves in db["saves"].values():
        if slot in saves:
            return saves[slot]
    return None


with sync_playwright() as w:
    b = w.chromium.launch(executable_path=os.getenv("CHROME_PATH"), args=["--no-sandbox"])
    phone, err1 = open_device(b, "iPhone", **w.devices["iPhone 13"])
    phone.fill("#coachNew", "Jonas")
    phone.press("#coachNew", "Enter")
    play(phone)
    play(phone)
    check("celular jogou 2 rodadas", rounds(phone) == 2, rounds(phone))

    # Ativar: cria a conta e envia a carreira
    phone.evaluate("page=4;render()")
    phone.get_by_text("Ativar sincronização").click()
    check("apelido sugerido é o nome do técnico", phone.input_value("#syncNick") == "Jonas")
    phone.click("#syncGo")
    phone.wait_for_function("ODCSync.state().rev.classico===1")
    check("carreira enviada à nuvem", cloud() and len(cloud()["data"]["history"]) == 2)
    check("card mostra a conta", "Jonas" in phone.inner_text("#syncBox"))

    # Conectar outro aparelho: código e link
    phone.get_by_text("Conectar outro aparelho").click()
    phone.wait_for_selector("#syncCode")
    code = phone.inner_text("#syncCode").replace(" ", "")
    check("código de 8 números", code.isdigit() and len(code) == 8, code)
    phone.screenshot(path="/tmp/sync-codigo.png")
    phone.click("#syncClose")

    # Computador abre pelo link e continua a mesma carreira
    pc, err2 = open_device(b, "Computador", URL + "?conectar=" + code, viewport={"width": 1280, "height": 860})
    pc.wait_for_selector("#syncClaim")
    check("link preenche o código", pc.input_value("#syncClaim").replace(" ", "") == code)
    pc.click("#syncClaimGo")
    pc.wait_for_function("typeof s!=='undefined' && s.history.length===2", timeout=10000)
    check("computador continua a carreira do celular", rounds(pc) == 2 and pc.evaluate("s.extra.coach") == "Jonas")
    pc.wait_for_timeout(1600)
    check("aviso de carreira atualizada", "atualizada" in pc.inner_text("#toast"), pc.inner_text("#toast"))
    pushes = db["pushes"]
    pc.wait_for_timeout(3500)
    check("abrir a carreira recebida não reenvia nada", db["pushes"] == pushes, db["pushes"] - pushes)

    # Joga no computador; sobe sozinho; o celular recebe ao voltar para a aba
    before = cloud()["rev"]
    play(pc)
    pc.wait_for_function(f"ODCSync.state().rev.classico==={before + 1}", timeout=8000)
    check("rodada do computador na nuvem", len(cloud()["data"]["history"]) == 3, (len(cloud()["data"]["history"]), rounds(pc), cloud()["rev"], cloud()["device"]))
    phone.evaluate("ODCSync.check()")
    phone.wait_for_function("typeof s!=='undefined' && s.history.length===3", timeout=10000)
    check("celular continua do computador", rounds(phone) == 3)

    # Sem troca infinita: os dois abertos, conferindo, nada muda na nuvem
    phone.wait_for_timeout(1600)
    rev = cloud()["rev"]
    for _ in range(2):
        phone.evaluate("ODCSync.check()")
        pc.evaluate("ODCSync.check()")
        pc.wait_for_timeout(3500)
    check("aparelhos abertos não ficam trocando a carreira", cloud()["rev"] == rev, (rev, cloud()["rev"]))

    # Conflito: celular joga sem internet, computador joga e sobe; celular volta e escolhe
    offline.add("iPhone")
    play(phone)
    phone.wait_for_timeout(3500)
    play(pc)
    pc.wait_for_function(f"ODCSync.state().rev.classico==={rev + 1}", timeout=8000)
    offline.discard("iPhone")
    phone.evaluate("ODCSync.check()")
    phone.wait_for_selector("#syncConflict")
    txt = phone.inner_text("#syncConflict")
    check("conflito mostra os dois aparelhos", "Computador" in txt and "4 de" in txt, txt)
    phone.screenshot(path="/tmp/sync-conflito.png")
    mine = phone.evaluate("s.history.map(r=>r[0].join()).join('|')")
    phone.click("#syncMine")
    phone.wait_for_function(f"ODCSync.state().rev.classico==={rev + 2}", timeout=8000)
    check("mantém a do celular na nuvem", "|".join(",".join(map(str, r[0])) for r in cloud()["data"]["history"]) == mine)
    pc.evaluate("ODCSync.check()")
    pc.wait_for_function(f"ODCSync.state().rev.classico==={rev + 2}", timeout=10000)
    pc.wait_for_function("typeof s!=='undefined'")
    check("computador recebe a escolha", pc.evaluate("s.history.map(r=>r[0].join()).join('|')") == mine)

    # Código errado é recusado
    t3, err3 = open_device(b, "Tablet")
    t3.click("#useCode")
    t3.fill("#syncClaim", "0000 0000")
    t3.click("#syncClaimGo")
    t3.wait_for_function("(t=>t.length>0&&!/Conectando/.test(t))(document.querySelector('#syncMsg').textContent)")
    check("código inválido recusado", "inválido" in t3.inner_text("#syncMsg"), t3.inner_text("#syncMsg"))

    check("sem erros de JavaScript", not (err1 + err2 + err3), err1 + err2 + err3)
    b.close()

if fails:
    raise SystemExit("FALHAS: " + ", ".join(fails))
print("TUDO OK")
