"""Mercado com negociação entre clubes (Playwright, Chromium, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_market.py
Verifica: atletas do exterior no mercado, busca em todos os clubes, propostas de compra e
empréstimo respondidas na rodada seguinte (aceite, contraproposta, recusa, prazo), salário
negociado com o atleta antes da assinatura, volta do emprestado, contraproposta em proposta
recebida, venda ao exterior e movimentações entre clubes.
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

    # Busca em todos os clubes: nome, clube e "Todos os clubes".
    q = p.evaluate("(()=>{let x=s.market.find(q=>q.club>0);return {id:x.id,name:x.name,club:teams[x.club]}})()")
    p.fill("#mkq", q["name"].split()[-1])
    p.wait_for_timeout(300)
    check("busca pelo nome acha o atleta", q["name"] in p.inner_text("#mkres"), p.inner_text("#mkres")[:200])
    p.fill("#mkq", q["club"])
    p.wait_for_timeout(300)
    rows = p.eval_on_selector_all("#mkres .item .meta", "e=>e.map(x=>x.textContent)")
    check("busca pelo clube lista só ele", rows and all(q["club"] in r for r in rows), str(rows[:3]))
    check("campo de busca mantém o foco", p.evaluate("document.activeElement.id") == "mkq")
    p.fill("#mkq", "")
    p.wait_for_timeout(200)
    p.locator(".filters button", has_text="Todos os clubes").click()
    n_all = p.evaluate("s.market.length")
    check("Todos os clubes lista o mercado inteiro", str(n_all) in p.inner_text("#mkn"), p.inner_text("#mkn"))
    p.evaluate("orig='';render()")

    # Proposta de compra: o clube responde na rodada seguinte; depois, o salário.
    pid = p.evaluate("(()=>{let x=s.market.find(q=>q.club>0&&q.skill<=78);return x.id})()")
    p.evaluate(f"profile('{pid}')")
    p.click("dialog[open] button:has-text('Proposta de compra')")
    val = p.evaluate(f"value(s.market.find(q=>q.id==='{pid}'))")
    p.fill("#bdfee", str(val * 2))
    p.click("#bdsend")
    check("proposta fica aguardando", p.evaluate("e.bids[0].st") == "wait" and p.evaluate(f"!s.squad.some(x=>x.id==='{pid}')"))
    check("proposta aparece em Suas propostas", "Aguardando resposta" in p.inner_text("#bids"))
    p.evaluate(f"profile('{pid}')")
    check("perfil mostra a negociação em andamento", "Ver negociação" in p.inner_text("dialog[open]"))
    p.evaluate("modal.close()")
    # Uma rodada de verdade: o clube responde depois da partida.
    p.evaluate("page=0;render()")
    p.evaluate("play(true)")
    p.wait_for_selector("dialog[open] #skip")
    p.click("#skip")
    p.click("#back")
    p.evaluate("modal.open&&modal.close()")
    check("clube aceita depois da rodada", p.evaluate("e.bids[0].st") == "wage", str(p.evaluate("e.bids[0].st")))
    check("resposta vira notícia", p.evaluate("e.news.some(n=>n.includes('aceita'))"))
    p.evaluate("ODCBids.open(0)")
    ask = p.evaluate("e.bids[0].wask")
    p.click("dialog[open] .filters button:has-text('4 anos')")
    p.fill("#bdwage", str(p.evaluate("e.bids[0].wask")))
    p.click("dialog[open] button:has-text('Oferecer salário')")
    check("salário pedido fecha com o atleta", p.evaluate("e.bids[0].st") == "sign")
    cash0 = p.evaluate("s.cash")
    p.click("#bdsign")
    check("contratado após assinar", p.evaluate(f"s.squad.some(x=>x.id==='{pid}')"))
    check("caixa debitado pelo valor acertado", cash0 - p.evaluate("s.cash") == val * 2, f"{cash0} → {p.evaluate('s.cash')}")
    check("contrato com a duração escolhida", p.evaluate(f"s.squad.find(x=>x.id==='{pid}').contract") == 4)
    check("salário acertado na folha", p.evaluate(f"s.squad.find(x=>x.id==='{pid}').wage") == p.evaluate("e.bids[0].wage") and ask > 0)

    # Proposta baixa: recusa. Proposta perto do valor: contraproposta aceita.
    p.evaluate("s.history=[]")
    low = p.evaluate("(()=>{let x=s.market.find(q=>q.club>0&&q.skill<=78&&!ODCBids.has(q.id));profile(x.id);return x.id})()")
    p.click("dialog[open] button:has-text('Proposta de compra')")
    p.fill("#bdfee", "10")
    p.click("#bdsend")
    mid = p.evaluate(f"(()=>{{let x=s.market.find(q=>q.club>0&&q.skill<=78&&!ODCBids.has(q.id)&&q.id!=='{low}');profile(x.id);return x.id}})()")
    p.click("dialog[open] button:has-text('Proposta de compra')")
    p.evaluate(f"(()=>{{$('bdfee').value=value(findPlayer('{mid}'))}})()")
    p.click("#bdsend")
    p.evaluate(f"e.bids.find(b=>b.id==='{mid}').res=Math.round(value(findPlayer('{mid}'))*1.1/10)*10")
    p.evaluate("ODCBids.tick();page=2;render()")
    check("proposta ofensiva é recusada", p.evaluate(f"e.bids.find(b=>b.id==='{low}').st") == "no")
    bd = p.evaluate(f"e.bids.find(b=>b.id==='{mid}')")
    check("proposta perto do valor recebe contraproposta", bd["st"] == "counter" and bd["ask"] > bd["fee"], str(bd["st"]))
    check("contraproposta aparece no Mercado", "Responder" in p.inner_text("#bids"))
    p.evaluate(f"ODCBids.accept(e.bids.findIndex(b=>b.id==='{mid}'))")
    check("aceitar a contraproposta leva ao salário", p.evaluate(f"e.bids.find(b=>b.id==='{mid}').st") == "wage")
    # Atleta sem paciência recusa o clube (pedida fixa: com salário de R$ 1 mil, oferecer 1 fecharia).
    p.evaluate(f"(()=>{{let b=e.bids.find(b=>b.id==='{mid}');b.wask=10;b.wmin=8;ODCBids.open(e.bids.indexOf(b))}})()")
    for _ in range(4):
        if p.evaluate(f"e.bids.find(b=>b.id==='{mid}').st") == "wage":
            p.fill("#bdwage", "1")
            p.click("dialog[open] button:has-text('Oferecer salário')")
    check("salário ofensivo esgota a paciência", p.evaluate(f"e.bids.find(b=>b.id==='{mid}').st") == "fail")
    p.evaluate("modal.close()")
    # Acordo não assinado vence na rodada seguinte.
    p.evaluate(f"e.bids.find(b=>b.id==='{mid}').st='sign';ODCBids.tick()")
    check("acordo vence se não assinar até a partida seguinte", p.evaluate(f"e.bids.find(b=>b.id==='{mid}').st") == "late")

    # Empréstimo: reserva jovem sai por taxa; volta ao clube no prazo.
    lid = p.evaluate("(()=>{let x=s.market.find(q=>q.club>0&&!ODCBids.has(q.id)&&!s.squad.includes(q));x.age=21;x.skill=Math.round(e.power[x.club])-6;return x.id})()")
    p.evaluate("s.history=[]")
    p.evaluate(f"profile('{lid}')")
    p.click("dialog[open] button:has-text('Proposta de empréstimo')")
    p.click("dialog[open] .filters button:has-text('Meia temporada')")
    p.fill("#bdfee", "990")
    p.click("#bdsend")
    p.evaluate("ODCBids.tick()")
    check("clube aceita emprestar o reserva", p.evaluate(f"e.bids.find(b=>b.id==='{lid}').st") == "wage")
    p.evaluate(f"(()=>{{let i=e.bids.findIndex(b=>b.id==='{lid}');ODCBids.open(i);$('bdwage').value=e.bids[i].wask;ODCBids.wage(i);ODCBids.sign(i)}})()")
    check("empréstimo traz o atleta", p.evaluate(f"s.squad.find(x=>x.id==='{lid}')?.loan!=null"))
    p.evaluate(f"profile('{lid}')")
    check("emprestado não pode ser posto à venda", "Emprestado pelo" in p.inner_text("dialog[open]") and "Colocar à venda" not in p.inner_text("dialog[open]"))
    p.evaluate("modal.close()")
    half = p.evaluate("Math.floor(ROUNDS/2)")
    p.evaluate(f"s.history=Array.from({{length:{half - 1}}},()=>[]);ODCBids.loanTick()")
    check("emprestado fica até o prazo", p.evaluate(f"s.squad.some(x=>x.id==='{lid}')"))
    p.evaluate(f"s.history=Array.from({{length:{half}}},()=>[]);ODCBids.loanTick()")
    check("emprestado volta ao clube na metade da temporada", p.evaluate(f"!s.squad.some(x=>x.id==='{lid}')&&s.market.some(x=>x.id==='{lid}'&&x.club>0)"))
    p.evaluate("e.ctSeen=s.year;e.cup=[0];s.history=Array.from({length:ROUNDS},()=>[]);next()")
    p.evaluate("modal.open&&modal.close()")
    check("virada da temporada sem erro", not errors, "; ".join(errors))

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
