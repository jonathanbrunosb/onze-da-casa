"""Ranking online e duelos (Playwright, sem rede: o servidor é simulado aqui).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_online.py
O falso servidor segue o contrato de supabase/functions/onze e recalcula o placar com
src/sim.js (via Node), como o servidor real. Verifica: entrada com apelido, desafio do
dia com semente do servidor, envio só das posturas, placar conferido exibido, uma
tentativa por desafio, criação de duelo, convite por link e ranking.
"""
import json
import os
import subprocess
import sys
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


def simulate(seed, line):
    out = subprocess.run(
        ["node", "-e", f"const s=require({json.dumps(str(ROOT / 'src' / 'sim.js'))});console.log(JSON.stringify(s.simulate({seed},{json.dumps(line)}).score))"],
        capture_output=True, text=True, check=True,
    )
    return json.loads(out.stdout)


state = {"players": {}, "attempts": {}, "duels": set(), "calls": []}
TOKEN = "ab" * 32


def server(route):
    req = json.loads(route.request.post_data or "{}")
    state["calls"].append(req)
    op = req.get("op")

    def reply(body, status=200):
        route.fulfill(status=status, content_type="application/json", body=json.dumps(body), headers={"Access-Control-Allow-Origin": "*"})

    if op == "register":
        state["players"][TOKEN] = req["nick"]
        return reply({"token": TOKEN, "nick": req["nick"]})
    nick = state["players"].get(req.get("token"))
    if op == "create":
        state["duels"].add("A123456")
        return reply({"code": "A123456"})
    if op == "start":
        code = req.get("code") or "D20261212"
        key = (nick, code)
        if key in state["attempts"]:
            a = state["attempts"][key]
            return reply({"error": "Você já jogou este desafio", "done": {"finished_at": "x", "gf": a["gf"], "ga": a["ga"]}}, 409)
        seed = 1201129215 if code[0] == "D" else 987654321
        state["attempts"][key] = {"seed": seed}
        return reply({"code": code, "seed": seed})
    if op == "submit":
        a = state["attempts"][(nick, req["code"])]
        gf, ga = simulate(a["seed"], req["line"])
        a.update(gf=gf, ga=ga, line=req["line"])
        return reply({"code": req["code"], "gf": gf, "ga": ga, "pos": 1, "total": 1})
    if op == "ranking":
        code = req.get("code") or "D20261212"
        lista = [{"nick": n, "gf": a["gf"], "ga": a["ga"]} for (n, c), a in state["attempts"].items() if c == code and "gf" in a]
        return reply({"code": code, "today": "D20261212", "lista": lista, "geral": [{"nick": "Fulano", "jogos": 1, "pontos": 3, "saldo": 1, "gols": 2}]})
    reply({"error": "?"}, 400)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 1280, "height": 900})
    ctx.route("**/*", lambda r: server(r) if r.request.url.startswith(API) else (r.abort() if r.request.url.startswith("http") else r.continue_()))
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")
    p.evaluate("window.scrollTo(0,0)")

    p.click("#online")
    p.fill("#nick", "x")
    p.click("#joinGo")
    check("valida apelido", "3 a 16" in p.inner_text("#hubStatus"))
    p.fill("#nick", "Técnico Teste")
    p.click("#joinGo")
    p.wait_for_selector("#goDaily")
    check("entra no ranking", p.evaluate("ODCOnline.me().nick") == "Técnico Teste")

    p.click("#goDaily")
    p.wait_for_selector("#modal[open] #speed")
    check("partida valendo ranking", "valendo ranking" in p.inner_text("#modal").lower())
    p.click("#speed")
    p.click("#speed")
    p.wait_for_timeout(2500)
    p.select_option("#tac0", "4")
    p.wait_for_selector("text=Placar conferido pelo servidor", timeout=60000)
    sub = [c for c in state["calls"] if c["op"] == "submit"][-1]
    check("envia só posturas, sem placar", set(sub) == {"op", "token", "code", "line"} and len(sub["line"]) >= 2, str(sub))
    shown = p.inner_text("#score").replace(" ", "")
    a = state["attempts"][("Técnico Teste", "D20261212")]
    check("placar do jogo = placar conferido", shown == f"{a['gf']}×{a['ga']}" and f"{a['gf']} × {a['ga']}" in p.inner_text(".online-note"), f"{shown} {a}")

    p.click("text=Ver ranking")
    p.wait_for_selector("#hub[open] .board")
    check("ranking do dia e geral", "técnico teste" in p.inner_text("#hub").lower() and "ranking geral" in p.inner_text("#hub").lower())
    p.click("#goDaily")
    p.wait_for_function("document.getElementById('hubStatus').textContent.includes('já jogou')")
    check("uma tentativa por desafio", True)

    p.click("#goDuel")
    p.wait_for_selector("#duelShare")
    check("cria duelo", p.input_value("#duelCode") == "A123456")
    p.evaluate("modal.open&&modal.close();document.getElementById('hub')?.close()")

    # Convite por link: abre o duelo.
    p2 = ctx.new_page()
    p2.on("pageerror", lambda e: errors.append(str(e)))
    p2.goto(URL + "?duelo=A123456")
    p2.wait_for_selector("#hub[open]")
    check("link de duelo abre o convite", "Ranking online" in p2.inner_text("#hub"))
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
