// Mercado com negociação entre clubes.
// Carregado antes do jogo; usa as variáveis globais do jogo (s, e, teams, modal...) só
// quando chamado. Nada aqui é sorteado pela partida: o mercado usa Math.random.
//
// - Comprar: o clube pede um valor, você oferece, ele aceita, contrapropõe ou encerra
//   a conversa (paciência de 3 propostas). Depois vem o salário com o atleta.
// - Empréstimo: jovens e reservas de outros clubes até o fim da temporada.
// - Emprestar: seus atletas por meia temporada ou temporada completa (taxa + salário pago fora).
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
  // Atleta de outra liga da base mundial (src/world/globe.js): clube e liga de origem.
  if (isAbroad(p) && p.ext) return `${p.ext.n} (${p.ext.l})`;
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

// ================= Emprestar atletas do seu elenco =================
// Meia temporada ou temporada completa. O clube que recebe paga o salário inteiro e uma
// taxa; o atleta volta na data combinada. Titular no clube de destino evolui mais.
// e.lent guarda [{ p, to, role, len, back: { y, r } }]; r 999 = fim da temporada y.
const LEND_END = 999;
const lendHalf = () => Math.floor(ROUNDS / 2);
function lendTerm(len) {
  let r = s.history.length,
    h = lendHalf();
  if (r >= ROUNDS) return { y: s.year + 1, r: len === "meia" ? h : LEND_END };
  let mid = r >= h;
  if (len === "meia") return mid ? { y: s.year, r: LEND_END } : { y: s.year, r: h };
  return mid ? { y: s.year + 1, r: h } : { y: s.year, r: LEND_END };
}
const lendWhen = (b) => (b.r === LEND_END ? `no fim da temporada ${b.y}` : `na rodada ${b.r} de ${b.y}`);
const lentOf = (p) => (e.lent || []).find((l) => l.p === p || l.p.id === p?.id);
const lendFee = (p, len, mult) => roundTo(value(p) * (len === "meia" ? 0.05 : 0.1) * mult);

// Clubes interessados, sorteados uma vez por rodada (reabrir o diálogo não muda a lista).
function lendSuitors(p) {
  let key = s.history.length + "-" + s.year;
  e.suitors ??= {};
  let c = e.suitors[p.id];
  if (c && c.r === key) return c.list;
  let clubs = [];
  for (let k = 1; k < NT; k++) clubs.push([Math.random(), k]);
  let n = p.age <= 23 ? 3 : p.age <= 30 ? 2 : 1,
    list = clubs
      .sort((a, b) => a[0] - b[0])
      .slice(0, n)
      .map(([, k]) => {
        let starter = p.skill >= e.power[k] - 3;
        // Clube mais forte paga mais, mas o atleta fica no rodízio.
        return { k, name: teams[k], role: starter ? "titular" : "rodizio", mult: starter ? 0.8 + Math.random() * 0.3 : 1.2 + Math.random() * 0.4 };
      });
  for (let id in e.suitors) if (e.suitors[id].r !== key) delete e.suitors[id];
  e.suitors[p.id] = { r: key, list };
  return list;
}
function lendDialog(id, len = "meia") {
  let p = s.squad.find((q) => q.id === id);
  if (!p) return;
  modal.className = "";
  let body;
  if (p.loan != null) body = `<p class="t-fair">${p.name} já está emprestado pelo ${teams[p.loan]}.</p>`;
  else if (!windowOpen())
    body = `<p class="t-fair">Janela fechada. Empréstimos só nas rodadas 1 a 3 e ${lendHalf() + 1} a ${lendHalf() + 2}, ou entre temporadas.</p>`;
  else if (!minOk(p)) body = `<p class="t-fair">Elenco mínimo: 14 atletas e 2 goleiros. Contrate alguém antes de emprestar.</p>`;
  else {
    let term = lendTerm(len),
      list = lendSuitors(p);
    body =
      `<div class="filters" role="group" aria-label="Duração">${[
        ["meia", "Meia temporada"],
        ["inteira", "Temporada completa"],
      ]
        .map(([k, t]) => `<button class="${len === k ? "on" : ""}" aria-pressed="${len === k}" onclick="lendDialog('${p.id}','${k}')">${t}</button>`)
        .join("")}</div>` +
      `<p>Volta ${lendWhen(term)}. Quem recebe paga o salário de ${short(p.wage)}/rodada enquanto ele estiver fora.</p>` +
      `<div class="list">${list
        .map(
          (c) =>
            `<div class="item" style="grid-template-columns:auto 1fr">${crest(c.k, 34)}<span><span class="name">${c.name} · ${short(lendFee(p, len, c.mult))}</span><span class="meta">${c.role === "titular" ? "Promete jogar como titular: evolui mais" : "Elenco forte: paga mais, mas ele entra no rodízio"}</span><span class="actions" style="margin-top:8px"><button class="primary sm" onclick="lendOut('${p.id}','${len}',${c.k})">Emprestar ao ${c.name}</button></span></span></div>`,
        )
        .join("")}</div>`;
  }
  modal.innerHTML =
    `<small>Empréstimo · ${teams[0]}</small><h1>${p.name}</h1><p>${role[p.pos]} · ${p.skill} · ${p.age} anos · contrato de ${p.contract} temporada${p.contract === 1 ? "" : "s"}</p>` +
    body +
    `<div class="actions"><button class="ghost" onclick="profile('${p.id}')">Voltar</button></div>`;
  if (!modal.open) modal.showModal();
}
function lendOut(id, len, k) {
  let p = s.squad.find((q) => q.id === id),
    c = p && lendSuitors(p).find((x) => x.k === k);
  if (!p || !c || p.loan != null || !windowOpen() || !minOk(p)) return;
  let fee = lendFee(p, len, c.mult),
    back = lendTerm(len);
  removeFromSquad(p);
  e.offers = (e.offers || []).filter((o) => o.id !== p.id);
  delete e.suitors[p.id];
  p.listed = false;
  cash("Empréstimo de " + p.name + " ao " + c.name, fee);
  (e.lent ??= []).push({ p, to: c.name, role: c.role, len, back });
  news(`${p.name} é emprestado ao ${c.name} e volta ${lendWhen(back)}.`);
  modal.close();
  toast(`${p.name} emprestado · +${short(fee)}`);
  render();
}
// Devolve quem já cumpriu o prazo. Chamada a cada rodada e na virada da temporada
// (depois de s.year++). Retorna os nomes que voltaram.
function lendTick() {
  if (!e.lent?.length) return [];
  let back = [];
  e.lent = e.lent.filter((l) => {
    let due = l.back.y < s.year || (l.back.y === s.year && l.back.r !== LEND_END && s.history.length >= l.back.r);
    if (due) back.push(lendReturn(l));
    return !due;
  });
  return back;
}
function lendReturn(l) {
  let p = l.p,
    span = l.len === "meia" ? 1 : 2,
    starter = l.role === "titular",
    g = 0;
  // Minutos fora de casa: jovens titulares evoluem; quem fica no rodízio volta frustrado.
  if (p.age <= 23) g = Math.min(Math.max(0, p.pot - p.skill), (starter ? rnd(1, 2) : rnd(0, 1)) * span);
  else if (starter && p.age <= 29 && Math.random() < 0.4) g = Math.min(Math.max(0, p.pot - p.skill), 1);
  p.skill += g;
  p.pot = Math.max(p.pot, p.skill);
  p.loanApps = Math.round((starter ? 0.8 : 0.35) * lendHalf() * span * (0.85 + Math.random() * 0.3));
  if (s.squad.some((q) => q.num === p.num)) p.num = freeNum();
  Object.assign(p, { energy: 100, listed: false, morale: clamp(starter ? 75 : 55, 0, 100) });
  s.squad.push(p);
  let txt = `${p.name} volta do ${l.to} com ${p.loanApps} jogos${g ? ` e evoluiu (+${g})` : ""}`;
  news(txt + ".");
  return txt;
}
// Na virada de temporada: quem segue emprestado envelhece e gasta um ano de contrato.
function lendSeason() {
  for (let l of e.lent || []) {
    l.p.age++;
    l.p.contract = Math.max(1, l.p.contract - 1);
  }
}
function lentHTML(title = "Emprestados") {
  let a = e.lent || [];
  if (!a.length) return "";
  return `<h3>${title}</h3><div class="list">${a.map((l) => playerRow(l.p, `<span class="chip">Emprestado ao ${l.to}</span><span>Volta ${lendWhen(l.back)}</span>`)).join("")}</div>`;
}
