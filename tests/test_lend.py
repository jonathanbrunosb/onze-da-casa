"""Empréstimo dos seus atletas: meia temporada e temporada completa (Playwright, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_lend.py
Verifica: botão Emprestar no perfil, escolha de duração e clube, taxa no caixa, atleta fora
do elenco e da folha, volta na metade da temporada, empréstimo de temporada completa que
atravessa a virada do ano, janela fechada, elenco mínimo, atleta emprestado por outro clube
não pode ser repassado e o save guarda os emprestados.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "index.html").as_uri()
fails = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FALHA"), name, "" if cond else detail)
    if not cond:
        fails.append(name)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    ctx = b.new_context(viewport={"width": 1280, "height": 900})
    ctx.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")
    p.evaluate("window.__rnd=Math.random;s.history=[];s.cash=1000;page=1;render()")
    half = p.evaluate("Math.floor(ROUNDS/2)")
    year = p.evaluate("s.year")

    # Meia temporada, no começo do ano: volta na metade.
    pid = p.evaluate("s.squad[12].id")
    p.evaluate(f"profile('{pid}')")
    p.click("dialog[open] button:has-text('Emprestar')")
    txt = p.inner_text("dialog[open]")
    check("diálogo oferece as duas durações", "Meia temporada" in txt and "Temporada completa" in txt, txt[:300])
    check("meia temporada volta na metade", f"rodada {half} de {year}" in txt, txt[:300])
    p.click("dialog[open] button:has-text('Temporada completa')")
    check("temporada completa volta no fim do ano", f"fim da temporada {year}" in p.inner_text("dialog[open]"))
    p.click("dialog[open] button:has-text('Meia temporada')")
    n_suit = p.locator("dialog[open] button:has-text('Emprestar ao')").count()
    check("há clubes interessados", n_suit >= 1, str(n_suit))
    p.evaluate(f"profile('{pid}');lendDialog('{pid}','meia')")
    check("lista de interessados não muda ao reabrir", p.locator("dialog[open] button:has-text('Emprestar ao')").count() == n_suit)
    cash0, wage0, n0 = p.evaluate("[s.cash, s.squad.reduce((t,q)=>t+q.wage,0), s.squad.length]")
    pw_wage = p.evaluate(f"s.squad.find(q=>q.id==='{pid}').wage")
    p.click("dialog[open] button:has-text('Emprestar ao')>>nth=0")
    check("atleta sai do elenco", p.evaluate(f"!s.squad.some(q=>q.id==='{pid}')") and p.evaluate("s.squad.length") == n0 - 1)
    check("taxa entra no caixa", p.evaluate("s.cash") > cash0, f"{cash0} → {p.evaluate('s.cash')}")
    check("salário sai da folha", wage0 - p.evaluate("s.squad.reduce((t,q)=>t+q.wage,0)") == pw_wage)
    check("prazo registrado", p.evaluate("e.lent[0].back") == {"y": year, "r": half}, str(p.evaluate("e.lent[0]")))
    check("elenco mostra emprestados", "emprestados a outros clubes" in p.inner_text("#app").lower())
    p.evaluate("page=2;render()")
    check("mercado mostra emprestados", "emprestados" in p.inner_text("#app").lower() and "volta na rodada" in p.inner_text("#app").lower())
    p.evaluate(f"profile('{pid}')")
    check("perfil do emprestado diz onde ele está", "Emprestado ao" in p.inner_text("dialog[open]"))
    p.evaluate("modal.close()")

    # Save guarda o empréstimo.
    p.evaluate("writeSave()")
    p.reload()
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")
    check("save guarda os emprestados", p.evaluate(f"e.lent?.[0]?.p.id==='{pid}'"))

    # Volta: antes da metade ainda está fora; na metade volta.
    p.evaluate(f"s.history=Array.from({{length:{half - 1}}},()=>[]);lendTick()")
    check("ainda fora antes do prazo", p.evaluate(f"!s.squad.some(q=>q.id==='{pid}')"))
    p.evaluate(f"s.history=Array.from({{length:{half}}},()=>[]);lendTick()")
    check("volta na metade da temporada", p.evaluate(f"s.squad.some(q=>q.id==='{pid}')") and p.evaluate("e.lent.length") == 0)
    check("notícia da volta", p.evaluate(f"e.news.some(n=>n.includes('volta do'))"))

    # Janela fechada.
    p.evaluate(f"s.history=Array.from({{length:{half + 3}}},()=>[]);lendDialog(s.squad[13].id)")
    check("janela fechada bloqueia", "Janela fechada" in p.inner_text("dialog[open]"))

    # Temporada completa a partir da metade: atravessa a virada do ano.
    p.evaluate(f"s.history=Array.from({{length:{half}}},()=>[]);modal.close()")
    young = p.evaluate("(()=>{let x=s.squad.slice(11).find(q=>q.age<=23&&q.pos!=='G')||s.squad.find((q,i)=>i>10&&q.pos!=='G');x.age=20;x.pot=Math.max(x.pot,x.skill+6);return x.id})()")
    age0, sk0 = p.evaluate(f"[s.squad.find(q=>q.id==='{young}').age, s.squad.find(q=>q.id==='{young}').skill]")
    p.evaluate("window.__rnd=Math.random;Math.random=(()=>0.01)")  # sorteio: interessado titular (fraco) primeiro
    p.evaluate(f"lendDialog('{young}','inteira')")
    check("temporada completa a partir da metade volta no meio do ano seguinte", f"rodada {half} de {year + 1}" in p.inner_text("dialog[open]"), p.inner_text("dialog[open]")[:400])
    k = p.evaluate(f"(lendSuitors(s.squad.find(q=>q.id==='{young}')).find(c=>c.role==='titular')||lendSuitors(s.squad.find(q=>q.id==='{young}'))[0]).k")
    role = p.evaluate(f"lendSuitors(s.squad.find(q=>q.id==='{young}')).find(c=>c.k==={k}).role")
    p.evaluate(f"lendOut('{young}','inteira',{k})")
    p.evaluate("e.ctSeen=s.year;e.cup=[0];s.history=Array.from({length:ROUNDS},()=>[]);next()")
    p.evaluate("modal.open&&modal.close()")
    check("segue fora depois da virada", p.evaluate(f"!s.squad.some(q=>q.id==='{young}')&&e.lent.length===1"))
    check("envelhece lá fora", p.evaluate("e.lent[0].p.age") == age0 + 1)
    p.evaluate(f"s.history=Array.from({{length:{half}}},()=>[]);lendTick()")
    back = p.evaluate(f"s.squad.find(q=>q.id==='{young}')")
    check("volta no meio do ano seguinte", bool(back))
    if back and role == "titular":
        check("jovem titular volta mais forte", back["skill"] > sk0, f"{sk0} → {back['skill']}")

    # Elenco mínimo e atleta que já veio emprestado.
    p.evaluate("Math.random=window.__rnd;s.history=[];s.squad.length=14;modal.open&&modal.close()")
    p.evaluate("lendDialog(s.squad[13].id)")
    check("elenco mínimo bloqueia", "Elenco mínimo" in p.inner_text("dialog[open]"))
    p.evaluate("(()=>{while(s.squad.length<18){let q=makePlayer('M',70,24,s.squad.map(x=>x.name));q.num=freeNum();s.squad.push(q)}})()")
    lid = p.evaluate("(()=>{let x=s.squad.find(q=>q.pos!=='G'&&s.squad.filter(z=>z.id===q.id).length===1);x.loan=3;return x.id})()")
    p.evaluate(f"profile('{lid}')")
    dlg = p.inner_text("dialog[open]")
    check("emprestado por outro clube não pode ser repassado", "Emprestado pelo" in dlg and p.locator("dialog[open] .actions button", has_text="Emprestar").count() == 0, dlg[-300:])
    p.evaluate("modal.close()")

    # Troca de clube: emprestados ficam com o clube antigo.
    p.evaluate("e.lent=[{p:makePlayer('M',70,22,[]),to:teams[2],role:'titular',len:'meia',back:{y:s.year,r:3}}];takeJob(3,false)")
    p.evaluate("modal.open&&modal.close()")
    check("troca de clube limpa os emprestados", p.evaluate("e.lent.length") == 0)
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
