"""Estadual e Copa Continental (Playwright, Chromium, sem rede).

Uso: CHROME_PATH=/opt/pw-browsers/chromium python3 tests/test_comps.py
Verifica: estadual com 6 clubes e 5 rodadas, jogo assistido e por lances contra clube
fora da liga, final em jogo único com pênaltis, vaga continental pela Série A, grupo
com clubes do exterior, mata-mata, virada de temporada completando tudo e histórico.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "index.html").as_uri()
SEED = "(()=>{let x=4242;Math.random=()=>(x=x*48271%2147483647)/2147483647})()"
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
    p.add_init_script(SEED)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(URL)
    p.wait_for_function("typeof s!=='undefined'")
    p.evaluate("modal.open&&modal.close()")
    p.evaluate("page=3;render()")
    txt = p.inner_text("#app")
    check("estadual aparece em Torneios", "Estadual da Costa" in txt)
    check("convite à continental sem vaga", "Copa Continental" in txt and "Termine entre os 4" in txt)
    check("estadual com 6 clubes e 5 rodadas", p.evaluate("e.st.t.length===6&&e.st.rounds.length===5&&e.st.y===s.year"))

    # Jogo assistido contra clube pequeno (fora da liga), até o fim.
    e0 = p.evaluate("s.squad[1].energy")
    p.click("text=Por lances")
    p.wait_for_selector("#modal[open] #skip")
    check("rótulo do estadual na partida", "estadual da costa" in p.inner_text("#modal").lower())
    opp = p.evaluate("nameOf(e.st,nextGame(e.st)[0])")
    check("adversário nomeado no placar", opp in p.inner_text("#board"), opp)
    p.click("#skip")
    p.click("#back")
    p.evaluate("modal.open&&modal.close()")
    check("rodada registrada", p.evaluate("e.st.r===1&&e.st.log.length===1&&e.st.tb.j.every(v=>v===1)"))
    check("partida do estadual cansa o elenco", p.evaluate("s.squad[1].energy") <= e0)

    # Resto simulado: final definida e resultado.
    p.evaluate("compFinish('st');render()")
    res = p.evaluate("e.st.res")
    check("estadual termina com resultado", bool(res), str(p.evaluate("e.st")))
    check("pontos e jogos consistentes", p.evaluate("e.st.tb.j.every(v=>v===5)&&e.st.tb.gf.reduce((a,b)=>a+b)===e.st.tb.ga.reduce((a,b)=>a+b)"))

    # Final com empate vai aos pênaltis.
    p.evaluate("e.st=newState();e.st.r=5;e.st.fin=[0,3];compResult(e.st,3,true,[1,1],[5,3],true)")
    check("final empatada decidida nos pênaltis", p.evaluate("e.st.res")=="Campeão 🏆")

    # Continental: com vaga, grupo de 4 com clubes do exterior.
    p.evaluate("e.cnQual=true;e.cn=null;page=3;render()")
    check("continental com 3 clubes do exterior", p.evaluate("e.cn.t.length===4&&e.cn.t.slice(1).every(x=>x.ab!=null)"))
    check("card da continental", "torneio internacional" in p.inner_text("#app").lower())
    p.click("section.comp:has-text('Copa Continental') >> text=Jogar")
    p.wait_for_selector("#modal[open] #skip")
    p.click("#skip")
    p.click("#back")
    p.evaluate("modal.open&&modal.close()")
    check("jogo continental registrado", p.evaluate("e.cn.r===1"))
    # Força a classificação e testa o mata-mata.
    p.evaluate("e.cn.tb.pts[0]=99;e.cn.r=2;compResult(e.cn,nextGame(e.cn)[0],true,[2,0],null,false)")
    check("classificado para a semifinal", p.evaluate("e.cn.stage")=="semi" and p.evaluate("e.cn.t.length")==5)
    p.evaluate("compResult(e.cn,4,false,[1,0],null,true)")
    check("semifinal vencida leva à final", p.evaluate("e.cn.stage")=="final")
    titles = p.evaluate("e.titles")
    p.evaluate("compResult(e.cn,5,true,[0,0],[4,2],true)")
    check("título continental", p.evaluate("e.cn.res")=="Campeão 🏆" and p.evaluate("e.titles")==titles+1)

    # Virada de temporada: completa e grava no histórico; vaga pela Série A.
    p.evaluate("e.ctSeen=s.year;e.st=newState();e.cn=null;e.cnQual=false;e.cup=[0];s.history=Array.from({length:ROUNDS},()=>fixture(0).map(([a,b])=>[a,b,a===0?3:0,0]));next()")
    p.evaluate("modal.open&&modal.close()")
    check("histórico com o estadual", p.evaluate("!!e.seasons[0].st&&e.seasons[0].st!=='—'"), str(p.evaluate("e.seasons[0]")))
    check("nova temporada com estadual novo", p.evaluate("(compsReady(),e.st.y===s.year&&e.st.r===0)"))
    check("vaga continental definida pela posição", p.evaluate("e.cnQual") == p.evaluate("e.seasons[0].rank<=4&&e.seasons[0].div===1||e.seasons[0].cup==='Campeão 🏆'"))
    p.evaluate("page=3;render()")
    check("sem erros de página", not errors, "; ".join(errors))
    b.close()

print("\n" + ("TUDO OK" if not fails else f"{len(fails)} falha(s): {fails}"))
sys.exit(1 if fails else 0)
