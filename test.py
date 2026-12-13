import os
from playwright.sync_api import sync_playwright
from pathlib import Path

URL = Path('index.html').resolve().as_uri()
# Math.random determinístico: a carreira não pode depender da sorte do teste
# (ex.: uma sequência de derrotas que demite o técnico no meio do roteiro).
SEED = "(()=>{let x=12345;Math.random=()=>(x=x*48271%2147483647)/2147483647})()"
TABS = ['Time', 'Elenco', 'Mercado', 'Torneios', 'Clube', 'Social']

with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('CHROME_PATH'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1280,'height':900})
 p.add_init_script(SEED)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.set_default_timeout(2000)
 p.goto(URL)
 p.screenshot(path='Escalacao.png',full_page=True)
 def nav(name): p.locator('nav button',has_text=name).click()
 def end():
  p.click('#skip')
  value=p.inner_text('#score')
  p.click('#back')
  return value
 # Nome do técnico: inválido é recusado, válido aparece no topo e nas notícias
 p.fill('#coachNew','1')
 p.get_by_text('Assumir o').click()
 assert p.evaluate('s.extra.coach')==None
 p.fill('#coachNew','  Jonas   Prado ')
 p.press('#coachNew','Enter')
 assert p.evaluate('s.extra.coach')=='Jonas Prado'
 assert 'JONAS PRADO' in p.inner_text('.club').upper() and not p.is_visible('#coachNew')
 # Painel tático: tudo salvo no save e refletido no campo
 p.select_option('select[aria-label="Estilo de jogo"]','4')
 p.select_option('select[aria-label="Marcação"]','2')
 p.select_option('select[aria-label="Concentrar ataques"]','1')
 fk=p.evaluate('s.squad[9].id'); cap=p.evaluate('s.squad[2].id')
 p.select_option('select[aria-label="Cobrança de faltas"]',fk)
 p.select_option('select[aria-label="Capitão"]',cap)
 p.get_by_text('Reserva',exact=True).click()
 tac=p.evaluate('s.tac')
 assert tac['style']==4 and tac['mark']==2 and tac['focus']==1 and tac['fk']==fk and tac['cap']==cap and tac['kit']==1,tac
 assert p.evaluate('roleIdx("fk")')==9 and p.evaluate('roleIdx("cap")')==2
 assert p.locator('.player').nth(2).locator('.badge').inner_text()=='C'
 # Seleção automática refaz o time antes do jogo
 p.select_option('select[aria-label="Seleção automática"]','1')
 p.evaluate('[s.squad[5],s.squad[14]]=[s.squad[14],s.squad[5]];render()')
 p.click('.fixture .primary')
 assert p.evaluate('s.squad.slice(0,11).map(q=>q.id).join()')==p.evaluate('(()=>{let a=s.squad.slice();autoPick();let r=s.squad.slice(0,11).map(q=>q.id).join();s.squad=a;return r})()')
 p.click('#speed')
 p.wait_for_timeout(2470)
 p.locator('dialog').screenshot(path='Partida.png')
 p.click('#flip')
 p.click('#pause')
 end()
 assert p.evaluate('s.squad.slice(0,11).every(q=>q.apps===1)'),'jogos dos titulares não contados'
 # Tática no meio do jogo: pausa, muda o estilo, substitui; desgaste proporcional aos minutos
 p.click('.fixture .primary')
 p.wait_for_function('parseInt(document.querySelector("#clock").textContent)>=2',timeout=8000)
 p.click('#tacbtn')
 assert p.is_visible('#midtac')
 clock=p.inner_text('#clock'); p.wait_for_timeout(1300)
 assert p.inner_text('#clock')==clock,'jogo não pausou com o painel aberto'
 p.select_option('select[aria-label="Estilo de jogo ao vivo"]','0')
 assert p.evaluate('s.tac.style')==0
 p.select_option('select[aria-label="Marcação ao vivo"]','0')
 out_id=p.evaluate('s.squad[5].id'); in_id=p.evaluate('s.squad[11].id')
 en=p.evaluate('Object.fromEntries(s.squad.map(q=>[q.id,q.energy]))')
 apps=p.evaluate('Object.fromEntries(s.squad.map(q=>[q.id,q.apps]))')
 p.select_option('#subOut','5'); p.select_option('#subIn','11'); p.click('#subGo')
 assert p.evaluate('s.squad[5].id')==in_id and p.evaluate('s.squad[11].id')==out_id
 assert '4 DE 5' in p.inner_text('#midtac').upper()
 assert in_id not in p.evaluate('[...document.querySelectorAll("#subIn option")].map(o=>s.squad[o.value].id)')
 p.screenshot(path='TaticaAoVivo.png')
 p.click('#tacback')
 assert not p.is_visible('#midtac') and p.inner_text('#pause')=='Pausar'
 tick_log=p.inner_text('#ticker')
 assert '🔁' in tick_log and '📋' in tick_log
 end()
 after=p.evaluate('Object.fromEntries(s.squad.map(q=>[q.id,[q.energy,q.apps]]))')
 assert after[out_id][1]==apps[out_id]+1 and after[in_id][1]==apps[in_id]+1,'entrou/saiu sem contar jogo'
 assert en[out_id]-after[out_id][0]<=1,'quem saiu cedo cansou como titular'
 assert en[in_id]-after[in_id][0]>=2,'quem entrou não cansou'
 # Gravar jogo: salvar explícito, exportar código e carregar de volta
 nav('Clube')
 p.get_by_text('Salvar jogo',exact=True).click()
 assert 'Jogo salvo' in p.inner_text('#toast')
 code=p.evaluate('exportCode()'); cash=p.evaluate('s.cash')
 assert code.startswith('ODC1.')
 p.evaluate('s.cash=1;render()')
 p.get_by_text('Carregar jogo',exact=True).click()
 p.fill('#saveCode','lixo'); p.click('#saveLoad')
 assert 'inválido' in p.inner_text('#saveHint')
 p.fill('#saveCode',code); p.click('#saveLoad')
 assert p.evaluate('s.cash')==cash and p.evaluate('JSON.parse(localStorage["onzeCasa2.bak"]).cash')==1
 nav('Time')

 # Escalação: dois toques trocam titular e reserva; "Escalar melhores" respeita o gol
 first=p.evaluate('s.squad[5].name'); bench=p.evaluate('s.squad[12].name')
 p.locator('.player').nth(5).click()
 p.locator('.bench .item').nth(1).click()
 assert p.evaluate('s.squad[5].name')==bench and p.evaluate('s.squad[12].name')==first
 p.get_by_text('Escalar melhores').first.click()
 assert p.evaluate('s.squad[0].pos')=='G'

 # Perfil do jogador e mercado
 p.set_viewport_size({'width':390,'height':844})
 for name in TABS:
  nav(name)
  width=p.evaluate('document.documentElement.scrollWidth')
  assert width<=390,f'aba {name} transborda: {width}px'
  if name=='Elenco':
   p.locator('.list button.item').first.click()
   assert p.locator('dialog .attr').count()==4
   p.screenshot(path='Perfil.png')
   p.get_by_text('Colocar à venda').click()
   p.get_by_text('Fechar').click()
   assert p.evaluate('s.squad.some(q=>q.listed)')
  if name=='Mercado':
   n=p.evaluate('s.squad.length'); cash=p.evaluate('s.cash')
   free=p.evaluate('s.market.findIndex(q=>q.club<0&&q.skill<=78+s.extra.rep/5)')
   p.locator('.list .item').filter(has_text='Livre').nth(0).click()
   p.get_by_text('Contratar agente livre').click()
   assert p.evaluate('s.squad.length')==n+1 and p.evaluate('s.cash')<cash,'agente livre não contratado'
   p.screenshot(path='Mercado.png',full_page=True)
  if name=='Clube':
   p.get_by_text('Promover',exact=False).first.click()
   p.locator('#pressCard button',has_text='promessa').first.click()
   assert 'Jonas Prado' in p.evaluate('s.extra.news[0]') and p.evaluate('s.extra.bold')
   p.get_by_text('Editar nome').click()
   p.fill('#coachEdit','Jonas')
   p.get_by_text('Salvar nome').click()
   assert p.evaluate('s.extra.coach')=='Jonas' and not p.is_visible('dialog[open]')
   p.get_by_text('CT ·').click()
  if name=='Torneios':
   for j in range(4):
    p.click('[onclick="cup()"]')
    if p.is_visible('#skip'):end()
    if not p.is_visible('[onclick="cup()"]'):break
   if p.is_visible('[onclick="cupAll()"]'):p.click('[onclick="cupAll()"]')
   assert p.evaluate('s.extra.cup.length')==1
  if name=='Social':
   p.get_by_text('Duelo de técnicos').last.click()
   p.select_option('#tac1','2')
   end()
   scores=[]
   for j in range(2):
    p.click('[onclick="challenge()"]')
    scores.append(end())
    with p.expect_download() as d: p.click("#poster") if p.is_visible("#poster") else p.evaluate("poster('Desafio','1 x 0')")
    assert d.value.suggested_filename=="placar.png"
   assert scores[0]==scores[1]
   # Pacote local: inválido é recusado; válido troca nome, cor e escudo só na tela
   # (fica fora do save) e some ao remover.
   import json, tempfile
   tmp=Path(tempfile.mkdtemp())
   png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
   (tmp/'ruim.json').write_text(json.dumps({'clubes':[{'nome':'<b>x</b>','escudo':'javascript:alert(1)'}]}))
   (tmp/'bom.json').write_text(json.dumps({'nome':'Teste','clubes':[None,{'nome':'Clube Teste','sigla':'ct','cor':'#123456','escudo':png}],'elenco':['Fulano Teste']}))
   with p.expect_download() as d: p.click('[onclick="packTemplate()"]')
   assert len(json.loads(Path(d.value.path()).read_text())['clubes'])==p.evaluate('TEAMS0.length')
   before=p.evaluate('teams.slice()')
   p.set_input_files('#packFile',str(tmp/'ruim.json'))
   p.wait_for_function('document.getElementById("packHint").textContent.includes("inválidos")')
   assert p.evaluate('teams.join()')==",".join(before) and p.evaluate('localStorage.getItem("onzeCasaPack")')==None
   p.set_input_files('#packFile',str(tmp/'bom.json'))
   p.wait_for_function('teams.includes("Clube Teste")')
   i=p.evaluate('e.perm.indexOf(1)')
   assert p.evaluate(f'colors[{i}]')=='#123456' and p.evaluate(f'badges[{i}]')=='CT'
   assert p.evaluate(f'crest({i})').startswith('<img') and 'Clube Teste' not in p.evaluate('JSON.stringify(s)')
   assert 'Ativo: Teste' in p.inner_text('#app')
   p.click('[onclick="applyRoster()"]')
   assert p.evaluate('s.squad[0].name')=='Fulano Teste'
   p.click('[onclick="dropPack()"]')
   assert p.evaluate('teams.join()')==",".join(before) and p.evaluate('localStorage.getItem("onzeCasaPack")')==None
 nav('Time')
 for i in range(28):
  p.click('[onclick="play(false)"]')
  if i==0:
   p.click('#flip')
   p.wait_for_timeout(500)
   p.screenshot(path='Mobile.png')
  end()
  if p.is_visible('dialog[open]'):  # demissão inesperada
   raise AssertionError('diálogo aberto após a partida: '+p.inner_text('dialog'))
  if i==2:
   offers=p.evaluate('s.extra.offers.length')
   if offers:
    nav('Mercado'); p.get_by_text('Recusar').first.click(); nav('Time')
 assert p.evaluate('s.squad.reduce((t,q)=>t+q.goals,0)')>=0
 p.reload()
 assert p.evaluate('new Set(s.history.flat().map(g=>g.slice(0,2).join("-"))).size')==240
 ages=p.evaluate('s.squad.map(q=>q.id+":"+q.age)')
 # Ao reabrir, a carreira salva aparece com resumo e botão de continuar
 assert 'BEM-VINDO DE VOLTA, JONAS' in p.inner_text('#resume').upper() and '30 DE 30' in p.inner_text('#resume').upper()
 p.screenshot(path='Continuar.png')
 p.get_by_text('Continuar carreira').click()
 assert not p.is_visible('#resume')
 p.click('.fixture .cta button')
 # Antes da virada, a lista de contratos no último ano
 if p.is_visible('#ctgo'):
  assert 'CONTRATOS' in p.inner_text('dialog').upper()
  p.click('#ctgo')
 assert 'TEMPORADA 2028' in p.inner_text('header').upper()
 assert p.is_visible('dialog[open]') and 'RESUMO DA TEMPORADA' in p.inner_text('dialog').upper()
 p.screenshot(path='Temporada.png')
 for pair in p.evaluate('s.squad.map(q=>q.id+":"+q.age)'):
  for old in ages:
   if old.split(':')[0]==pair.split(':')[0]:
    assert int(pair.split(':')[1])==int(old.split(':')[1])+1,'idade não avançou'
 assert p.evaluate('JSON.parse(localStorage.onzeCasa2).version')==8
 seasons=p.evaluate('s.extra.seasons')
 assert len(seasons)==1 and seasons[0]['year']==2027 and seasons[0]['rank']>=1,seasons
 assert 'Galeria' in p.evaluate('pageComps()') and '2027' in p.evaluate('seasonsTable()')
 assert p.evaluate('s.squad.every(q=>q.yel===0&&q.inj===0&&q.goals===0)'),'estatísticas não zeraram na virada'
 board=p.evaluate('s.extra.board')
 old=p.evaluate('teams[0]')
 p.locator('dialog .primary').click()

 # Demitido na virada (meta não cumprida) ou pedido de demissão: assume outro clube
 if board<=10:
  assert 'DEMITIDO' in p.inner_text('dialog').upper()
 else:
  nav('Clube')
  p.get_by_text('Pedir demissão').click()
 p.locator('dialog .choice').first.click()
 assert p.evaluate('teams[0]')!=old and old in p.evaluate('teams'),'troca de clube falhou'
 assert p.evaluate('s.squad.length')>=14 and p.evaluate('s.squad[0].pos')=='G'
 p.reload()
 assert p.evaluate('teams[0]')!=old,'troca de clube não salva'
 assert p.evaluate('s.extra.coach')=='Jonas','nome do técnico perdido na troca de clube'
 assert 'saída de Jonas' in ' '.join(p.evaluate('s.extra.news'))
 assert not errors,errors

 # Saves: migração da v1 e v2, backup de save corrompido e save de versão mais nova
 def boot(value):
  q=b.new_page()
  q.on('pageerror',lambda e:errors.append(str(e)))
  q.goto(URL)
  q.evaluate('v=>{localStorage.clear();if(v!==null)localStorage.onzeCasa1=v}',value)  # chave antiga: migra para onzeCasa2
  q.reload()
  return q
 v2='{"version":2,"year":2029,"cash":900,"plan":1,"mood":1,"history":[],"started":true,"squad":'+ \
  '['+','.join('{"name":"J%d","pos":"%s","num":%d,"skill":%d,"energy":90}'%(i,'GDDDDMMMAAAGDMAM'[i],i+1,70+i%9) for i in range(16))+'],'+ \
  '"bank":[{"name":"Livre","pos":"A","num":30,"skill":80,"energy":100}],'+ \
  '"extra":{"ct":1,"stadium":2,"fans":61,"kids":[{"name":"Zeca 29","num":22,"pos":"D","energy":100,"skill":70}],"news":["x"],"ledger":[],"cup":[0,3,2,5,1,6,4,7],"rounds":[],"titles":2}}'
 q=boot(v2)
 assert 'TEMPORADA 2029' in q.inner_text('header').upper(),'save v2 perdido'
 assert q.evaluate('localStorage.onzeCasa1')==v2,'chave antiga onzeCasa1 deve ficar intacta como reserva'
 d=q.evaluate('JSON.parse(localStorage.onzeCasa2)')
 assert d['version']==8 and d['extra']['div']==1 and len(d['extra']['other']['ids'])==16 and len(d['extra']['perm'])==16 and d['extra']['seasons']==[] and all(x['inj']==0 and x['ban']==0 and x['yel']==0 for x in d['squad']) and 'bank' not in d and d['tac']['style']==2 and 'mood' not in d
 assert all(x['foot'] in 'DEA' for x in d['squad'])
 assert all(k in d['squad'][0] for k in ('id','age','pot','wage','contract','att','morale'))
 assert any(m['name']=='Livre' and m['club']==-1 for m in d['market']),'banco v2 não virou agente livre'
 assert d['extra']['titles']==2 and d['extra']['stadium']==2
 assert 'PROFESSOR' in q.inner_text('.club').upper() and q.is_visible('#coachNew'),'save antigo sem nome padrão'
 q.close()
 q=boot(p.evaluate('(()=>{let d=JSON.parse(localStorage.onzeCasa2);delete d.version;return JSON.stringify(d)})()'))
 assert 'TEMPORADA 2028' in q.inner_text('header').upper(),'save v1 perdido'
 assert q.evaluate('JSON.parse(localStorage.onzeCasa2).version')==8
 q.close()
 # v6 → v7: liga de 8 vira 16, temporada da liga recomeça e o aviso de novidades aparece uma vez
 v6=p.evaluate('''(()=>{let d=JSON.parse(localStorage.onzeCasa2);d.version=6;let x=d.extra;
  x.perm=[0,1,2,3,4,5,6,7];x.power=x.power.slice(0,8);x.other={ids:[8,9,10,11,12,13,14,15],power:x.other.power.slice(0,8)};x.div=1;
  d.history=[[[0,7,1,0],[1,6,0,0],[2,5,2,1],[3,4,0,1]]];x.cup=[0,3,2,5,1,6,4,7];delete x.newsSeen;return JSON.stringify(d)})()''')
 q=boot(v6)
 d=q.evaluate('JSON.parse(localStorage.onzeCasa2)')
 assert d['version']==8 and len(d['extra']['perm'])==16 and len(d['extra']['other']['ids'])==16 and d['history']==[] and len(d['extra']['cup'])==16,d['extra']['perm']
 assert sorted(d['extra']['perm']+d['extra']['other']['ids'])==list(range(32))
 assert 'ampliada' in d['extra']['news'][0]
 assert q.is_visible('dialog[open]') and 'NOVIDADES' in q.inner_text('dialog').upper()
 q.click('#newsGo')
 assert not q.is_visible('dialog[open]') and q.evaluate('page')==3 and q.evaluate('s.extra.newsSeen')==q.evaluate('NEWS_VER')
 assert q.locator('table').first.locator('tr').count()==17
 q.reload()
 assert not q.is_visible('dialog[open]'),'novidades apareceu de novo'
 q.close()
 q=boot('{quebrado')
 assert q.evaluate('localStorage["onzeCasa2.bak"]')=='{quebrado'
 assert q.evaluate('JSON.parse(localStorage.onzeCasa2).year')==2027
 assert q.evaluate('localStorage.onzeCasa1')=='{quebrado','chave antiga foi alterada'
 q.close()
 q=boot('{"version":99,"year":2040}')
 assert q.evaluate('localStorage.onzeCasa1')=='{"version":99,"year":2040}' and q.evaluate('localStorage.onzeCasa2')=='{"version":99,"year":2040}'
 assert 'versão mais nova' in q.inner_text('footer')
 q.close()
 # Outro aparelho/endereço: navegador vazio carrega a carreira pelo código
 code=p.evaluate('exportCode()')
 q=boot(None)
 assert not q.is_visible('#resume')
 q.evaluate('page=4;render()')
 q.get_by_text('Carregar jogo',exact=True).click()
 q.fill('#saveCode',code); q.click('#saveLoad')
 assert q.evaluate('teams[0]')==p.evaluate('teams[0]') and q.evaluate('s.year')==p.evaluate('s.year')
 assert 'JONAS' in q.inner_text('.club').upper()
 q.close()
 # Link de desafio abre direto na aba Social com o código preenchido
 q=b.new_page(); q.goto(URL+'?desafio=4242')
 assert q.input_value('#seed')=='4242'
 q.close()
 # Efeitos no motor (estatísticos, com semente): marcação pesada gera mais cartões e
 # cansa mais; laterais geram mais finalizações; capitão segura a moral na derrota.
 q=b.new_page(); q.add_init_script(SEED); q.goto(URL); q.on('pageerror',lambda e:errors.append(str(e)))
 stats=q.evaluate('''(()=>{let snap=JSON.stringify(s),out={};
  for(let [k,tac] of [["leve",{mark:0}],["pesada",{mark:2}],["meio",{focus:0}],["lat",{focus:1}]]){
   let cards=0,shots=0,energy=0;
   for(let n=0;n<40;n++){s=JSON.parse(snap);e=s.extra;Object.assign(s.tac,tac);
    let me=fixture(0)[0].indexOf(0);play(false);$("skip").onclick();
    let t=$("stats").textContent.match(/[0-9]+ × [0-9]+/g).map(x=>x.split(" × ").map(Number));
    shots+=t[0][me];cards+=t[1][me]+t[2][me];energy+=s.squad[1].energy;modal.close();}
   out[k]={cards,shots,energy};}
  s=JSON.parse(snap);e=s.extra;return out})()''')
 assert stats['pesada']['cards']>stats['leve']['cards'],stats
 assert stats['pesada']['energy']<stats['leve']['energy'],stats
 assert stats['lat']['shots']>stats['meio']['shots'],stats
 # Lesões, suspensões e assistente: indisponível sai do onze; amarelos acumulam;
 # empate na copa vai para os pênaltis e o vencedor da disputa avança.
 avail=q.evaluate('''(()=>{let snap=JSON.stringify(s),r={};
  s.squad[3].inj=2;s.squad[5].ban=1;let a=s.squad[3].id,b=s.squad[5].id,lines=cover();
  r.cover=lines.length===2&&!s.squad.slice(0,11).some(out)&&s.squad.findIndex(q=>q.id===a)>=11;
  autoPick();r.pick=!s.squad.slice(0,11).some(out);
  play(false);$("skip").onclick();modal.close();
  r.served=findPlayer(b).ban===0&&findPlayer(a).inj===1;
  let yel=0,inj=0,ban=0,pens=0,ok=true;s=JSON.parse(snap);e=s.extra;s.tac.mark=2;
  for(let n=0;n<60;n++){s.squad.forEach(q=>{q.energy=100;q.inj=0;q.ban=0});
   play(false);$("skip").onclick();
   yel+=s.squad.reduce((t,q)=>t+q.yel,0);inj+=s.squad.filter(q=>q.inj>0).length;ban+=s.squad.filter(q=>q.ban>0).length;modal.close();}
  for(let n=0;n<80&&pens<3;n++){s=JSON.parse(snap);e=s.extra;play(false,"cup");$("skip").onclick();
   let v=document.querySelector(".verdict").textContent;
   if(/pênaltis/.test(v)){pens++;ok=ok&&(/Classificado/.test(v)===e.cup.includes(0))&&/×/.test(e.rounds[0]);}
   modal.close();}
  r.yel=yel;r.inj=inj;r.ban=ban;r.pens=pens;r.ok=ok;
  s=JSON.parse(snap);e=s.extra;return r})()''')
 assert avail['cover'] and avail['pick'] and avail['served'],avail
 assert avail['yel']>0 and avail['inj']>0 and avail['ban']>0,avail
 assert avail['pens']>0 and avail['ok'],avail
 # Acesso e rebaixamento: lanterna cai para a Série B com o vice-lanterna; campeão da
 # Série B volta. As 16 identidades seguem divididas entre as duas divisões.
 div=q.evaluate('''(()=>{let snap=JSON.stringify(s),r={};
  const season=(me)=>{s.history=[];for(let k=0;k<ROUNDS;k++){s.history.push(fixture(k).map(([a,b])=>[a,b,a===0?me[0]:b===0?me[1]:a,b===0?me[0]:a===0?me[1]:b]))}
   e.cup=[e.cup[1]];e.ctSeen=s.year;next();modal.close();};
  const part=()=>[...e.perm,...e.other.ids].sort((a,b)=>a-b).join()===Array.from({length:32},(_,i)=>i).join(),isB=k=>IDS_B.includes(k);
  let club=teams[0];
  season([0,5]);
  r.down=e.div===2&&teams[0]===club&&e.perm[0]===0&&e.perm.filter(isB).length===12&&e.perm.length===16&&part()&&/Série B/.test(table())&&e.seasons[0].div===1;
  r.text=document.querySelector("footer").textContent.includes("Série B");
  season([6,0]);
  r.up=e.div===1&&teams[0]===club&&part()&&e.perm.length===16&&e.other.ids.length===16;
  season([3,1]);
  r.stay=e.div===1&&part()&&e.perm[0]===0;
  s=JSON.parse(snap);e=s.extra;refreshTeams();return r})()''')
 assert all(div.values()),div
 q.close()
 assert not errors,errors
 print('ok')
