// Contratos: avisos de fim de contrato, renovação em lote e elenco mínimo na virada.
// Carregado antes do jogo; usa as variáveis globais (s, e, modal, ROUNDS...) só quando
// chamado. Nada aqui usa o sorteio da partida: códigos de desafio mantêm o placar.
//
// - p.contract é o número de temporadas restantes, contando a atual. 1 = último ano:
//   o atleta sai na virada se não renovar.
// - Avisos na caixa de notícias e em toast a 10, 5 e 1 rodada do fim (e.ctWarn guarda o último).
// - Antes da virada, "Próxima temporada" abre a lista de quem vai sair (e.ctSeen = ano visto).
// - Na virada, o elenco é completado até o mínimo por posição com reposições da base.

const CT_WARN = [10, 5, 1];
// Mínimo por posição e total depois da virada.
const CT_MIN = { G: 2, D: 5, M: 5, A: 3 };
const CT_TOTAL = 18;

function ctEnding() {
  return s.squad.filter((p) => p.contract <= 1 && p.loan == null);
}
function ctCost(p) {
  return p.wage * 6;
}
function ctYears(p) {
  return p.age >= 33 ? 1 : 3;
}
// Renova sem reabrir telas. Devolve false se faltar caixa.
function ctRenew(p) {
  let cost = ctCost(p);
  if (s.cash < cost) return false;
  cash("Renovação de " + p.name, -cost);
  // Soma as temporadas ao que falta (antes trocava: veterano no último ano, +1, ficava em 1
  // e saía na virada mesmo "renovado").
  p.contract = Math.max(1, p.contract) + ctYears(p);
  p.wage = Math.max(p.wage, Math.round(wageFor(p.skill) * 1.15));
  p.morale = Math.min(100, p.morale + 12);
  p.renewed = s.year;
  news(`${p.name} renova até o fim de ${s.year + p.contract - 1}.`);
  return true;
}
// Ordem de importância: titulares primeiro, depois os mais fortes.
function ctSorted(list) {
  return list.slice().sort((a, b) => (s.squad.indexOf(a) < 11 ? 0 : 1) - (s.squad.indexOf(b) < 11 ? 0 : 1) || b.skill - a.skill);
}
function ctRenewAll(onlyStarters) {
  let n = 0,
    miss = 0;
  for (let p of ctSorted(ctEnding())) {
    if (onlyStarters && s.squad.indexOf(p) >= 11) continue;
    if (ctRenew(p)) n++;
    else miss++;
  }
  toast(n ? `${n} contrato${n > 1 ? "s renovados" : " renovado"}${miss ? ` · faltou caixa para ${miss}` : ""}` : miss ? "Caixa insuficiente" : "Nada a renovar");
  return n;
}
function ctLeft() {
  return ROUNDS - s.history.length;
}
// Depois de cada rodada: avisa a 10, 5 e 1 rodada do fim.
function ctTick() {
  let left = ctLeft(),
    list = ctEnding();
  if (!list.length || !CT_WARN.includes(left) || e.ctWarn === s.year + ":" + left) return;
  e.ctWarn = s.year + ":" + left;
  let names = ctSorted(list)
    .slice(0, 4)
    .map((p) => p.name)
    .join(", ");
  news(`📝 ${list.length} contrato${list.length > 1 ? "s terminam" : " termina"} em ${left} rodada${left > 1 ? "s" : ""}: ${names}${list.length > 4 ? "…" : ""}. Renove em Elenco.`);
  toast(`${list.length} contrato${list.length > 1 ? "s" : ""} no fim · renove em Elenco`);
}
function ctRow(p, compact) {
  let cost = ctCost(p),
    i = s.squad.indexOf(p);
  return `<div class="item ct">${posTag(p.pos)}<span><span class="name">${p.name}</span><span class="meta">${p.age} anos · ${p.skill} · ${i < 11 ? "Titular" : "Reserva"} · salário ${short(p.wage)}</span></span><span class="right"><button class="sm" onclick="ctRenewOne('${p.id}',${compact ? 1 : 0})" ${s.cash < cost ? "disabled" : ""}>Renovar +${ctYears(p)} · ${short(cost)}</button></span></div>`;
}
function ctRenewOne(id, inGate) {
  let p = s.squad.find((q) => q.id === id);
  if (!p) return;
  if (!ctRenew(p)) return toast("Caixa insuficiente");
  toast(p.name + " renovado");
  if (inGate) ctGate();
  else render();
}
function ctTotals(list) {
  return list.reduce((t, p) => t + ctCost(p), 0);
}
// Cartão na aba Elenco.
function ctCard() {
  let list = ctSorted(ctEnding());
  if (!list.length) return "";
  let left = ctLeft(),
    urgent = left <= 10,
    starters = list.filter((p) => s.squad.indexOf(p) < 11);
  return `<div class="ctcard ${urgent ? "urgent" : ""}" id="contratos"><div class="row"><h2>Contratos no último ano · ${list.length}</h2><small>${left > 0 ? `faltam ${left} rodada${left > 1 ? "s" : ""}` : "fim da temporada"}</small></div><p>Sem renovar, eles saem de graça na virada da temporada. A renovação custa luvas (6 salários) e o salário sobe 15%.</p><div class="list">${list.map((p) => ctRow(p)).join("")}</div><div class="actions">${starters.length ? `<button onclick="ctRenewAll(true);render()">Renovar titulares · ${short(ctTotals(starters))}</button>` : ""}<button class="primary" onclick="ctRenewAll(false);render()">Renovar todos · ${short(ctTotals(list))}</button></div></div>`;
}
// Aviso compacto no cartão da próxima partida (últimas 10 rodadas).
function ctHint() {
  let n = ctEnding().length,
    left = ctLeft();
  if (!n || left > 10) return "";
  return `<p class="hint ctwarn" style="margin-top:12px"><span>📝 ${n} contrato${n > 1 ? "s acabam" : " acaba"} em ${left} rodada${left > 1 ? "s" : ""}. Sem renovar, ${n > 1 ? "eles saem" : "ele sai"} na virada.</span><button class="sm" onclick="page=1;render();setTimeout(()=>document.getElementById('contratos')?.scrollIntoView({block:'start'}),50)">Renovar</button></p>`;
}
// Antes da virada: mostra quem vai sair e quanto o elenco fica. Devolve true se abriu.
function ctGate() {
  let list = ctSorted(ctEnding());
  if (e.ctSeen === s.year) return false;
  if (!list.length && !modal.open) return false;
  let stay = s.squad.length - list.length,
    cheap = list.length ? Math.min(...list.map(ctCost)) : 0;
  modal.className = "";
  modal.innerHTML =
    `<small>Fim da temporada ${s.year}</small><h1>${list.length ? "Contratos terminando" : "Contratos em dia"}</h1>` +
    (list.length
      ? `<p>${list.length} atleta${list.length > 1 ? "s saem" : " sai"} de graça se você não renovar. O elenco ficaria com <b>${stay}</b>${stay < CT_TOTAL ? `; o clube completa até ${CT_TOTAL} com jovens da base` : ""}.</p><p>Caixa: <b>${short(s.cash)}</b></p><div class="list">${list.map((p) => ctRow(p, true)).join("")}</div>`
      : `<p>Todos os contratos que terminavam foram renovados. Caixa: <b>${short(s.cash)}</b></p>`) +
    `<div class="actions">${list.length ? `<button onclick="ctRenewAll(false);ctGate()" ${s.cash < cheap ? "disabled" : ""}>Renovar todos · ${short(ctTotals(list))}</button>` : ""}<button class="primary" id="ctgo" onclick="e.ctSeen=s.year;modal.close();next()">Seguir para ${s.year + 1}</button></div>`;
  if (!modal.open) modal.showModal();
  return true;
}
// Na virada: completa o elenco até o mínimo por posição e o total, com jovens da base
// num nível próximo ao do elenco (não mais os garotos de 64–69 de antes).
function ctRefill(gone) {
  let avg = s.squad.length ? s.squad.reduce((t, p) => t + p.skill, 0) / s.squad.length : 68,
    lvl = clamp(Math.round(avg) - 6, 60, 78),
    count = (k) => s.squad.filter((p) => p.pos === k).length,
    max = squadMax(),
    added = [];
  const add = (pos) => {
    let p = makePlayer(pos, rnd(lvl - 2, lvl + 2), rnd(18, 22), s.squad.map((q) => q.name));
    Object.assign(p, { num: freeNum(), contract: 2 });
    s.squad.push(p);
    added.push(p);
  };
  for (let k of Object.keys(CT_MIN)) while (count(k) < CT_MIN[k] && s.squad.length < max) add(k);
  while (s.squad.length < Math.min(CT_TOTAL, max)) {
    // Posição mais carente em relação ao mínimo.
    let k = Object.keys(CT_MIN).sort((a, b) => count(a) / CT_MIN[a] - count(b) / CT_MIN[b])[0];
    add(k);
  }
  if (added.length) {
    let txt = `${added.length} jovem${added.length > 1 ? "ns sobem" : " sobe"} da base para completar o elenco (${added.map((p) => p.pos + " " + p.name).join(", ")})`;
    gone.push(txt);
    news(txt + ".");
  }
  return added;
}
window.ODCContracts = { ending: ctEnding, renew: ctRenew, renewAll: ctRenewAll, tick: ctTick, gate: ctGate, refill: ctRefill, card: ctCard };
