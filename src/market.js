// Mercado com negociação entre clubes.
// Carregado antes do jogo; usa as variáveis globais do jogo (s, e, teams, modal...) só
// quando chamado. Nada aqui é sorteado pela partida: o mercado usa Math.random.
//
// - Comprar: o clube pede um valor, você oferece, ele aceita, contrapropõe ou encerra
//   a conversa (paciência de 3 propostas). Depois vem o salário com o atleta.
// - Empréstimo: jovens e reservas de outros clubes até o fim da temporada.
// - Vender: propostas recebidas podem ser aceitas, recusadas ou respondidas com um valor maior.
// - Clubes negociam entre si e com o exterior: as movimentações aparecem no Mercado.

// Clubes do exterior (fictícios): nome, país, força média.
const ABROAD = [
  ["Vila Tejo", "POR", 79],
  ["Rio Prata Unidos", "ARG", 78],
  ["Costa Azul", "FRA", 83],
  ["Montanha Verde", "SUI", 76],
  ["Porto Sol", "ESP", 85],
  ["Lago Norte", "ITA", 84],
  ["Baía Leste", "JPN", 74],
  ["Areia Dourada", "KSA", 80],
];
const abroadName = (k) => `${ABROAD[k][0]} (${ABROAD[k][1]})`;
const isAbroad = (p) => p.club === -2;
function clubOf(p) {
  if (s.squad.includes(p)) return teams[0];
  return p.club >= 0 ? teams[p.club] : isAbroad(p) ? abroadName(p.abroad) : "Sem clube";
}
// Escudo simples para clubes do exterior: sigla do país sobre um brasão neutro.
function abroadCrest(k, w = 34) {
  return `<svg class="crest" width="${w}" viewBox="0 0 60 68" aria-hidden="true"><path fill="#33475f" stroke="white" stroke-width="2" d="M3 9 L30 2 57 9V34Q56 54 30 66Q4 54 3 34Z"/><text x="30" y="40" text-anchor="middle" font-size="16" font-weight="900" fill="white">${ABROAD[k][1]}</text></svg>`;
}
const roundTo = (v) => Math.max(10, Math.round(v / 10) * 10);

// Preço de reserva do clube vendedor (sigiloso) e pedida inicial.
function askFor(p) {
  let base = value(p) * (0.92 + Math.random() * 0.2);
  if (p.contract >= 3) base *= 1.08;
  if (isAbroad(p)) base *= 1.15;
  return roundTo(base);
}
function talkOf(p) {
  let r = s.history.length + "-" + s.year;
  e.talks ??= {};
  let t = e.talks[p.id];
  if (!t || t.r !== r) {
    let res = askFor(p);
    let pat = 3 + (window.ODCCareer?.perk(1) ? 1 : 0);
    t = e.talks[p.id] = { r, res, ask: roundTo(res * 1.25), first: roundTo(res * 1.25), pat, max: pat, log: [], stage: "fee" };
  }
  return t;
}
// Limpa conversas de rodadas passadas para o save não crescer.
function talksTidy() {
  let r = s.history.length + "-" + s.year;
  for (let k in e.talks || {}) if (e.talks[k].r !== r) delete e.talks[k];
}

function talk(id) {
  let p = s.market.find((q) => q.id === id);
  if (!p) return;
  let t = talkOf(p);
  modal.className = "";
  let seller = clubOf(p),
    lines = t.log.map((x) => `<p class="${x[0] === "eles" ? "t-fair" : ""}">${x[0] === "eles" ? seller : "Você"}: ${x[1]}</p>`).join(""),
    body;
  if (t.stage === "closed")
    body = `<p class="t-bad">${seller} encerrou a conversa. Tente de novo depois da próxima rodada.</p>`;
  else if (t.stage === "wage") {
    let w = t.wage;
    body =
      `<p>Valor acertado com ${seller}: <b>${short(t.fee)}</b>. Agora o salário com ${p.name}.</p>` +
      `<p>${p.name} pede <b>${short(w)}</b> por rodada${t.wageTry ? " e não aceita menos" : ""}. Contrato de 3 temporadas.</p>` +
      `<div class="actions"><button class="primary" onclick="talkWage('${p.id}',1)" ${s.cash < t.fee ? "disabled" : ""}>Fechar · ${short(t.fee)} + ${short(w)}/rodada</button>${t.wageTry ? "" : `<button onclick="talkWage('${p.id}',0.85)">Oferecer ${short(Math.max(1, Math.round(w * 0.85)))}/rodada</button>`}</div>`;
  } else {
    let sug = [roundTo(t.ask * 0.8), roundTo((t.ask + t.res * 0.9) / 2), t.ask].filter((v, i, a) => a.indexOf(v) === i);
    body =
      `<p>${seller} pede <b>${short(t.ask)}</b> por ${p.name} (valor de mercado ${short(value(p))}). Paciência: ${"●".repeat(Math.max(0, t.pat))}${"○".repeat((t.max || 3) - Math.max(0, t.pat))}</p>` +
      `<label class="tfield"><span>Sua proposta (mil)</span><input id="bid" type="number" inputmode="numeric" min="10" step="10" value="${sug[0]}" aria-label="Sua proposta"></label>` +
      `<div class="actions">${sug.map((v) => `<button class="sm" onclick="$('bid').value=${v}">${short(v)}</button>`).join("")}<button class="primary" onclick="talkBid('${p.id}')">Enviar proposta</button></div>` +
      `<p class="tip">Proposta muito baixa irrita o clube. Pagando a pedida, fecha na hora.</p>`;
  }
  modal.innerHTML =
    `<small>Negociação · ${seller}</small><h1>${p.name}</h1><p>${role[p.pos]} · ${p.skill} · ${p.age} anos · Caixa ${short(s.cash)}</p>` +
    (lines ? `<div class="talk">${lines}</div>` : "") +
    body +
    `<div class="actions"><button class="ghost" onclick="profile('${p.id}')">Voltar</button></div>`;
  if (!modal.open) modal.showModal();
}

// Pedida salarial; com a Licença A da carreira, atletas aceitam 10% a menos.
const askWage = (p) => Math.max(p.wage, Math.round(wageFor(p.skill) * (isAbroad(p) ? 1.25 : 1.1) * (window.ODCCareer?.perk(2) ? 0.9 : 1)));
function talkBid(id) {
  let p = s.market.find((q) => q.id === id),
    t = p && talkOf(p),
    bid = roundTo(+($("bid")?.value || 0));
  if (!t || t.stage !== "fee") return;
  if (bid > s.cash) return toast("Caixa insuficiente");
  t.log.push(["voce", short(bid)]);
  if (bid >= t.ask) {
    t.fee = bid;
    t.stage = "wage";
    t.wage = askWage(p);
    t.log.push(["eles", "Negócio fechado. Fale com o atleta."]);
  } else if (bid < t.res * 0.7) {
    t.pat -= 2;
    t.log.push(["eles", "Proposta ofensiva."]);
  } else {
    t.pat--;
    // Contraproposta: cede metade da diferença, sem descer da reserva.
    t.ask = Math.max(t.res, roundTo(t.ask - (t.ask - bid) * 0.5));
    if (bid >= t.res && Math.random() < 0.35) {
      t.fee = bid;
      t.stage = "wage";
      t.wage = askWage(p);
      t.log.push(["eles", "Aceitamos. Fale com o atleta."]);
    } else t.log.push(["eles", t.pat > 0 ? `Por ${short(t.ask)} a gente conversa.` : `Última palavra: ${short(t.ask)}.`]);
  }
  // Sem paciência, a conversa acaba; com paciência zerada vale a última palavra.
  if (t.stage === "fee" && t.pat < 0) {
    t.stage = "closed";
    p.refused = t.r;
    news(`${clubOf(p)} encerra a negociação por ${p.name}.`);
  }
  talk(id);
  render();
}
function talkWage(id, f) {
  let p = s.market.find((q) => q.id === id),
    t = p && talkOf(p);
  if (!t || t.stage !== "wage") return;
  if (f < 1) {
    t.wageTry = true;
    let offer = Math.max(1, Math.round(t.wage * f));
    if (Math.random() < 0.5) {
      t.wage = offer;
      t.log.push(["voce", `Salário ${short(offer)}`], ["eles", `${p.name} aceita.`]);
    } else t.log.push(["voce", `Salário ${short(offer)}`], ["eles", `${p.name} quer ${short(t.wage)}.`]);
    return talk(id);
  }
  if (s.cash < t.fee) return toast("Caixa insuficiente");
  delete e.talks[p.id];
  if (t.first && t.fee < t.first) window.ODCCareer?.unlock("negociador");
  closeDeal(p, t.fee, t.wage, "compra");
}

// Empréstimo até o fim da temporada: taxa de 10% do valor e salário integral.
const loanFee = (p) => roundTo(value(p) * 0.1);
const loanable = (p) => p.club > 0 && !s.world && (p.age <= 23 || p.skill < e.power[p.club] - 2);
function loanIn(id) {
  let p = s.market.find((q) => q.id === id);
  if (!p || !loanable(p) || s.cash < loanFee(p)) return;
  if (Math.random() < 0.25) {
    p.refused = s.history.length + "-" + s.year;
    toast(`${teams[p.club]} prefere não emprestar`);
    return profile(id), render();
  }
  let from = p.club;
  closeDeal(p, loanFee(p), p.wage, "empréstimo");
  p.loan = from;
}

// Movimentações entre os outros clubes, inclusive com o exterior.
function aiTransfers() {
  if (s.world || !windowOpen()) return;
  e.moves ??= [];
  let n = Math.random() < 0.4 ? 0 : Math.random() < 0.6 ? 1 : 2;
  for (let k = 0; k < n; k++) {
    let pool = s.market.filter((p) => p.club > 0 || isAbroad(p));
    if (!pool.length) return;
    let p = pool[Math.floor(Math.random() * pool.length)],
      from = clubOf(p),
      fee = roundTo(value(p) * (0.9 + Math.random() * 0.4)),
      toAbroad = Math.random() < (p.skill >= 78 ? 0.45 : 0.15),
      to;
    if (p.club > 0) e.power[p.club] -= 0.3;
    if (toAbroad && !isAbroad(p)) {
      p.club = -2;
      p.abroad = Math.floor(Math.random() * ABROAD.length);
      to = abroadName(p.abroad);
    } else {
      let c;
      do c = 1 + Math.floor(Math.random() * (NT - 1));
      while (c === p.club);
      p.club = c;
      delete p.abroad;
      e.power[c] += 0.3;
      to = teams[c];
    }
    p.listed = false;
    e.moves.unshift([s.year, s.history.length, p.name, p.pos, p.skill, from, to, fee]);
    if (fee >= 600) news(`${p.name} troca ${from} por ${to} (${short(fee)}).`);
  }
  e.moves = e.moves.slice(0, 12);
}
// Atletas do exterior no mercado (modo clássico).
function abroadPlayers(used) {
  let a = [];
  for (let n = 0; n < 6; n++) {
    let k = Math.floor(Math.random() * ABROAD.length),
      p = makePlayer("GDDMMMAA"[rnd(0, 7)], ABROAD[k][2] + rnd(-6, 4), rnd(20, 31), used);
    used.push(p.name);
    a.push({ ...p, club: -2, abroad: k });
  }
  return a;
}
// Resposta a uma proposta recebida: pedir mais. O clube cobre ou desiste.
function counter(i) {
  let o = e.offers[i],
    p = o && s.squad.find((q) => q.id === o.id);
  if (!p || o.countered) return;
  o.countered = true;
  let want = roundTo(o.fee * 1.2),
    chance = want <= value(p) * 1.25 ? 0.6 : want <= value(p) * 1.5 ? 0.3 : 0.08;
  if (Math.random() < chance) {
    o.fee = want;
    toast(`${o.abroad != null ? abroadName(o.abroad) : teams[o.club]} aceita pagar ${short(want)}`);
  } else {
    e.offers.splice(i, 1);
    toast("O clube desistiu da proposta");
    news(`${o.abroad != null ? abroadName(o.abroad) : teams[o.club]} desiste de ${p.name}.`);
  }
  render();
}
function movesHTML() {
  let a = (e.moves || []).filter((m) => m[0] === s.year);
  if (!a.length) return "";
  return `<section><div class="row"><h2>Movimentações do mercado</h2><small>Clubes e exterior</small></div><div class="list">${a
    .map(
      ([, r, name, pos, sk, from, to, fee]) =>
        `<div class="item" style="grid-template-columns:1fr auto"><span><span class="name">${name} · ${role[pos]} ${sk}</span><span class="meta">${from} → ${to} · rodada ${r}</span></span><span class="right">${short(fee)}</span></div>`,
    )
    .join("")}</div></section>`;
}
