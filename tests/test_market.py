"""Mercado com negociação entre clubes (Playwright, Chromium, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_market.py
Verifica: atletas do exterior no mercado, negociação (pedida, contraproposta, recusa por
proposta ofensiva, salário), empréstimo com volta na virada da temporada, contraproposta
em proposta recebida, compra de clube do exterior e movimentações entre clubes.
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
    p.evaluate("s.cash=50000;s.squad.length>18&&(s.squad.length=18);page=2;render()")

    n_abroad = p.evaluate("s.market.filter(x=>x.club===-2).length")
    check("atletas do exterior no mercado", n_abroad >= 4, str(n_abroad))
    check("lista mostra o clube do exterior", "(POR)" in p.inner_text("#app") or "(ARG)" in p.inner_text("#app") or "(ESP)" in p.inner_text("#app") or "(ITA)" in p.inner_text("#app") or "(FRA)" in p.inner_text("#app") or "(SUI)" in p.inner_text("#app") or "(JPN)" in p.inner_text("#app") or "(KSA)" in p.inner_text("#app"))

    # Negociação: pagar a pedida fecha o valor; depois o salário.
    pid = p.evaluate("(()=>{let x=s.market.find(q=>q.club>0&&q.skill<=78);return x.id})()")
    p.evaluate(f"profile('{pid}')")
    p.click("text=Negociar com")
    ask = p.evaluate(f"e.talks['{pid}'].ask")
    p.fill("#bid", str(ask))
    p.click("text=Enviar proposta")
    check("pedida aceita leva ao salário", p.evaluate(f"e.talks['{pid}'].stage") == "wage")
    cash0 = p.evaluate("s.cash")
    p.click("dialog[open] button.primary:has-text('Fechar ·')")
    check("contratado após acertar salário", p.evaluate(f"s.squad.some(x=>x.id==='{pid}')"))
    check("caixa debitado pelo valor acertado", cash0 - p.evaluate("s.cash") == ask, f"{cash0} → {p.evaluate('s.cash')} pedida {ask}")

    # Contraproposta: oferta entre reserva e pedida reduz a pedida.
    pid = p.evaluate("(()=>{let x=s.market.find(q=>q.club>0&&q.skill<=78);return x.id})()")
    p.evaluate("Math.random=(()=>0.99)")
    p.evaluate(f"talk('{pid}')")
    t = p.evaluate(f"e.talks['{pid}']")
    bid = (t["res"] // 10) * 10
    p.fill("#bid", str(max(bid, int(t["res"] * 0.75))))
    p.click("text=Enviar proposta")
    t2 = p.evaluate(f"e.talks['{pid}']")
    check("contraproposta baixa a pedida", t2["stage"] == "fee" and t2["ask"] < t["ask"] and t2["pat"] == 2, str(t2))
    # Propostas ofensivas esgotam a paciência e encerram.
    for _ in range(2):
        if p.evaluate(f"e.talks['{pid}'].stage") == "fee":
            p.fill("#bid", "10")
            p.click("text=Enviar proposta")
    check("propostas ofensivas encerram a conversa", p.evaluate(f"e.talks['{pid}'].stage") == "closed")
    check("clube não negocia até a próxima rodada", "não quer negociar" in (p.evaluate(f"profile('{pid}')") or p.inner_text("dialog[open]")))
    p.evaluate("modal.close()")

    # Empréstimo.
    lid = p.evaluate("(()=>{let x=s.market.find(q=>q.club>0&&(q.age<=23||q.skill<e.power[q.club]-2));return x&&x.id})()")
    if lid:
        p.evaluate(f"loanIn('{lid}')")
        check("empréstimo traz o atleta", p.evaluate(f"s.squad.find(x=>x.id==='{lid}')?.loan>0"))
        p.evaluate(f"profile('{lid}')")
        check("emprestado não pode ser posto à venda", "Emprestado pelo" in p.inner_text("dialog[open]"))
        p.evaluate("modal.close()")
        p.evaluate("e.ctSeen=s.year;e.cup=[0];s.history=Array.from({length:ROUNDS},()=>[]);next()")
        p.evaluate("modal.open&&modal.close()")
        check("emprestado volta na virada da temporada", p.evaluate(f"!s.squad.some(x=>x.id==='{lid}')&&!s.squad.some(x=>x.loan!=null)"))
    else:
        check("há candidato a empréstimo", False)

    # Contraproposta em proposta recebida.
    p.evaluate("Math.random=(()=>0.1)")
    p.evaluate("(()=>{let x=s.squad[5];e.offers=[{id:x.id,club:3,fee:Math.round(value(x)/10)*10}];page=2;render()})()")
    fee0 = p.evaluate("e.offers[0].fee")
    p.click("text=Pedir ")
    check("clube cobre a contraproposta", p.evaluate("e.offers[0]?.fee") == round(fee0 * 1.2 / 10) * 10, str(p.evaluate("e.offers")))
    p.evaluate("Math.random=(()=>0.99)")
    p.evaluate("e.offers[0].countered=false;render()")
    p.click("text=Pedir ")
    check("ou desiste", p.evaluate("e.offers.length") == 0)

    # Venda ao exterior.
    p.evaluate("(()=>{while(s.squad.length<17){let q=makePlayer('M',70,24,[]);q.num=freeNum();s.squad.push(q)}let x=s.squad.at(-1);e.offers=[{id:x.id,club:0,abroad:2,fee:500}];render()})()")
    check("proposta do exterior aparece", "Costa Azul (FRA)" in p.inner_text("#app"))
    p.click("#app button:has-text('Aceitar')")
    check("vendido ao exterior vai para o mercado do exterior", p.evaluate("s.market.some(x=>x.club===-2&&x.abroad===2&&!s.squad.includes(x))"))

    # Movimentações entre clubes.
    p.evaluate("(()=>{let k=0;Math.random=()=>[0.9,0.1,0.5,0.3,0.7,0.2,0.6,0.4][k++%8]})()")
    p.evaluate("s.history=[];e.moves=[];for(let k=0;k<6;k++)aiTransfers();page=2;render()")
    check("clubes negociam entre si", p.evaluate("e.moves.length") > 0)
    check("movimentações aparecem no Mercado", "Movimentações do mercado" in p.inner_text("#app"))
    check("save recarrega", p.evaluate("writeSave()&&JSON.parse(JSON.stringify(s)).extra.moves.length>0"))
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
