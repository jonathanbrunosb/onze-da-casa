// Propostas por atletas de qualquer clube, respondidas na rodada seguinte.
// Carregado antes do jogo; usa as globais (s, e, teams, modal, render...) só quando chamado.
// Nada aqui usa o rand() da partida: decisões de clube e atleta usam Math.random.
//
// - Busca: todos os atletas de todos os clubes. No modo mundial, a sua liga, a divisão
//   vizinha e todas as outras ligas da base (temporada vigente); no clássico, o Mercado.
// - Proposta de compra (valor) ou de empréstimo (meia temporada ou temporada completa,
//   com taxa). O clube analisa e responde depois da próxima rodada: aceita, contrapropõe
//   ou recusa. Resposta vale até a partida seguinte.
// - Com o clube de acordo, o salário é negociado com o atleta antes da assinatura.
//
// e.bids: [{ id, p, src, kind, len, fee, res, t0, ta, st, ask, why, wage, wask, wmin, pat, max, years, log }]
//   st: wait (com o clube) → counter (clube pediu outro valor) | wage (acordo; falta o salário)
//       → sign (salário acertado) → done. Fins: no (recusa), late (prazo), fail (atleta recusou), off (cancelada).
// e.bdT: relógio das propostas (sobe a cada rodada e na virada da temporada).
// Atleta emprestado a você: p.loanSrc (origem), p.loanBack { y, r } e p.loan (marca de emprestado).

const BD_MAX = 5;
const BD_LIVE = ["wait", "counter", "wage", "sign"];
let bdQ = "";
const bdSeen = {};
let bdIdx = null;
const bdEsc = (v) => String(v ?? "").replace(/[&<>"'`]/g, (c) => "&#" + c.charCodeAt(0) + ";");
const bdNorm = (v) =>
  String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const bdRound = (v) => Math.max(10, Math.round(v / 10) * 10);
const bdLive = (b) => BD_LIVE.includes(b.st);
const bdOf = (id) => (e.bids || []).find((b) => b.id === id && bdLive(b));

// ---------- origem do atleta ----------
// src: { t: "w", k } elenco de clube da base mundial (sua liga ou divisão vizinha)
//      { t: "x", c, n, l } clube de outra liga da base mundial
//      { t: "m", c, a } atleta do Mercado no modo clássico (clube c, exterior a)
function bdSrc(p) {
  if (s.world) {
    if (p.club > 0) return { t: "w", k: e.perm[p.club] };
    if (p.ext?.k != null) return { t: "w", k: p.ext.k };
    if (p.ext) return { t: "x", c: p.ext.c, n: p.ext.n, l: p.ext.l };
  }
  return { t: "m", c: p.club, a: p.abroad };
}
function bdClub(src) {
  if (src.t === "w") {
    let i = e.perm.indexOf(src.k);
    return i > 0 ? teams[i] : s.world.clubs[src.k]?.name || "Clube";
  }
  if (src.t === "x") return `${src.n} (${src.l})`;
  return src.c > 0 ? teams[src.c] : src.c === -2 && src.a != null ? abroadName(src.a) : "Clube";
}
// Força do elenco do clube de origem (para saber se o atleta é titular lá).
function bdClubPower(src, p) {
  if (src.t === "w") return rosterPower(s.world.rosters[src.k]);
  if (src.t === "m") return src.c > 0 ? e.power[src.c] : src.a != null ? ABROAD[src.a][2] : p.skill;
  return p.skill - 1;
}
// O atleta ainda está no clube de origem?
function bdAlive(b) {
  let src = b.src;
  if (src.t === "w") return !!(s.world.rosters[src.k] || []).some((r) => r[0] === b.id);
  if (src.t === "x") return !(s.world.gone || []).includes(b.id) && !s.squad.some((q) => q.id === b.id);
  let q = s.market.find((x) => x.id === b.id);
  return !!q && q.club === src.c && q.abroad === src.a;
}
// Atleta atualizado (elencos da base mudam na virada da temporada).
function bdFresh(b) {
  if (b.src.t === "w") {
    let r = (s.world.rosters[b.src.k] || []).find((x) => x[0] === b.id);
    if (r) {
      let i = e.perm.indexOf(b.src.k);
      return Object.assign(fromPack(r), i > 0 ? { club: i } : { club: -2, ext: { n: bdClub(b.src), l: divLabel(3 - e.div), k: b.src.k } });
    }
  }
  if (b.src.t === "m") return s.market.find((x) => x.id === b.id) || b.p;
  return b.p;
}

// ---------- busca em todos os clubes ----------
// Índice leve: [nome normalizado, linha ou atleta, origem, clube, liga, grupo].
// grupo: "liga" (sua liga), "fora" (divisão vizinha e outras ligas), "livre".
function bdIndex() {
  let key = `${s.year}:${e.bdT || 0}:${s.squad.length}:${s.market.length}:${(s.world?.gone || []).length}:${window.ODCGlobe?.state?.clubs?.length || 0}`;
  if (bdIdx && bdIdx.key === key) return bdIdx.list;
  let list = [],
    seen = new Set(s.squad.map((p) => p.id));
  (e.lent || []).forEach((l) => seen.add(l.p.id));
  const add = (name, row, src, club, league, group) => {
    let id = Array.isArray(row) ? row[0] : row.id;
    if (seen.has(id)) return;
    seen.add(id);
    list.push([bdNorm(name + " " + club + " " + league), row, src, club, league, group]);
  };
  if (s.world) {
    let R = s.world.rosters;
    for (let i = 1; i < NT; i++) {
      let k = e.perm[i];
      for (let r of R[k] || []) add(r[1], r, { t: "w", k }, teams[i], leagueName(), "liga");
    }
    for (let k of e.other?.ids || []) {
      let n = s.world.clubs[k]?.name || "Clube";
      for (let r of R[k] || []) add(r[1], r, { t: "w", k }, n, divLabel(3 - e.div), "fora");
    }
    let gone = new Set(s.world.gone || []);
    let G = window.ODCGlobe;
    for (let c of G?.state?.clubs || []) for (let r of G.roster(c)) if (!gone.has(r[0])) add(r[1], r, { t: "x", c: c.id, n: c.name, l: c.league }, c.name, c.league, "fora");
    for (let p of s.market) if (p.club === -1) add(p.name, p, { t: "m", c: -1 }, "Sem clube", "", "livre");
  } else {
    for (let p of s.market) {
      let src = { t: "m", c: p.club, a: p.abroad };
      add(p.name, p, src, p.club === -1 ? "Sem clube" : bdClub(src), p.club === -2 ? "Exterior" : p.club === -1 ? "" : leagueName(), p.club === -1 ? "livre" : p.club === -2 ? "fora" : "liga");
    }
  }
  bdIdx = { key, list };
  return list;
}
// Objeto de atleta para a lista e o perfil (o mesmo objeto enquanto a página estiver aberta).
function bdMake(x) {
  let [, row, src] = x;
  if (!Array.isArray(row)) return row;
  let id = row[0];
  if (bdSeen[id]) return bdSeen[id];
  let p = fromPack(row);
  if (src.t === "w") {
    let i = e.perm.indexOf(src.k);
    Object.assign(p, i > 0 ? { club: i } : { club: -2, ext: { n: x[3], l: x[4], k: src.k } });
  } else Object.assign(p, { club: -2, ext: { n: src.n, l: src.l, c: src.c } });
  return (bdSeen[id] = p);
}
function bdFind(id) {
  return bdSeen[id] || (e.bids || []).find((b) => b.id === id && bdLive(b))?.p;
}
// Resultado da busca: texto (2+ letras) ou "Todos os clubes"; respeita posição, origem e ordem.
function bdSearch(q = bdQ, cap = 60) {
  let words = bdNorm(q).split(/\s+/).filter(Boolean),
    all = orig === "todos" || orig === "",
    out = [];
  for (let x of bdIndex()) {
    if (!all && x[5] !== orig) continue;
    if (words.length && !words.every((w) => x[0].includes(w))) continue;
    let pos = Array.isArray(x[1]) ? x[1][2] : x[1].pos;
    if (filt && pos !== filt) continue;
    out.push(x);
  }
  let total = out.length;
  // Ordena pela força bruta antes de montar os objetos (só os primeiros viram atleta).
  out.sort((a, b) => (Array.isArray(b[1]) ? b[1][4] : b[1].skill) - (Array.isArray(a[1]) ? a[1][4] : a[1].skill));
  return { total, list: sortList(out.slice(0, cap * 3).map(bdMake)).slice(0, cap) };
}
function bdRow(p) {
  let b = bdOf(p.id),
    chip = b ? ` <span class="chip ${b.st === "wait" ? "" : "ok"}">${bdStatus(b, true)}</span>` : "";
  return playerRow(p, ` · ${p.club === -1 ? '<span class="chip ok">Livre</span>' : clubOf(p)} · ${short(p.club === -1 ? signFee(p) : value(p))}${chip}`);
}
// Lista do Mercado: sem busca, a amostra de sempre; com busca ou "Todos os clubes", todos.
function bdListHTML() {
  let q = bdNorm(bdQ).trim();
  if (q.length < 2 && orig !== "todos") {
    let pool = sortList(s.market.filter((p) => !orig || (orig === "fora" ? !!p.ext || p.club === -2 : orig === "livre" ? p.club === -1 : !p.ext && p.club > 0)));
    return { n: pool.length, html: join(pool.map(bdRow)) || '<p class="empty">Ninguém com esse filtro.</p>' };
  }
  let r = bdSearch(q.length >= 2 ? q : "");
  return {
    n: r.total,
    html:
      (join(r.list.map(bdRow)) || `<p class="empty">Nenhum atleta encontrado${q ? ` para “${bdEsc(bdQ)}”` : ""}.</p>`) +
      (r.total > r.list.length ? `<p class="tip">Mostrando os ${r.list.length} mais fortes de ${r.total.toLocaleString("pt-BR")}. Refine pelo nome, clube, liga ou posição.</p>` : ""),
  };
}
function bdSearchBox() {
  return `<label class="tfield bdsearch"><span>Buscar em todos os clubes</span><input id="mkq" type="search" autocomplete="off" placeholder="Nome do atleta, clube ou liga" value="${bdEsc(bdQ)}" oninput="ODCBids.type(this.value)" aria-label="Buscar atleta em todos os clubes"></label>`;
}
// Digitação: atualiza só a lista (o campo não perde o foco).
let bdTimer = 0;
function bdType(v) {
  bdQ = v;
  clearTimeout(bdTimer);
  bdTimer = setTimeout(() => {
    let r = bdListHTML(),
      box = $("mkres"),
      n = $("mkn");
    if (box) box.innerHTML = r.html;
    if (n) n.textContent = r.n.toLocaleString("pt-BR") + " nomes";
  }, 120);
}

// ---------- proposta ao clube ----------
function bdDialog(id, kind = "compra", len = "inteira") {
  let p = findPlayer(id);
  if (!p) return;
  let b = bdOf(id);
  if (b) return bdOpen(e.bids.indexOf(b));
  let src = bdSrc(p),
    club = bdClub(src),
    pend = (e.bids || []).filter((x) => x.st === "wait").length,
    v = value(p),
    body;
  modal.className = "";
  if (!windowOpen()) body = `<p class="t-fair">Janela fechada. Propostas a clubes só nas rodadas 1 a 3 e ${Math.floor(ROUNDS / 2) + 1} a ${Math.floor(ROUNDS / 2) + 2}, ou entre temporadas.</p>`;
  else if (pend >= BD_MAX) body = `<p class="t-fair">Você já tem ${BD_MAX} propostas aguardando resposta. Espere a próxima rodada ou cancele uma em Mercado.</p>`;
  else {
    let sug =
      kind === "compra"
        ? [bdRound(v * 0.85), bdRound(v), bdRound(v * 1.15)]
        : [bdRound(v * (len === "meia" ? 0.04 : 0.08)), bdRound(v * (len === "meia" ? 0.06 : 0.12)), bdRound(v * (len === "meia" ? 0.09 : 0.18))];
    sug = sug.filter((x, i, a) => a.indexOf(x) === i);
    let term = lendTerm(len);
    body =
      `<div class="filters" role="group" aria-label="Tipo de proposta">${[
        ["compra", "Compra"],
        ["emprestimo", "Empréstimo"],
      ]
        .map(([k, t]) => `<button class="${kind === k ? "on" : ""}" aria-pressed="${kind === k}" onclick="ODCBids.dialog('${p.id}','${k}','${len}')">${t}</button>`)
        .join("")}</div>` +
      (kind === "emprestimo"
        ? `<div class="filters" role="group" aria-label="Duração">${[
            ["meia", "Meia temporada"],
            ["inteira", "Temporada completa"],
          ]
            .map(([k, t]) => `<button class="${len === k ? "on" : ""}" aria-pressed="${len === k}" onclick="ODCBids.dialog('${p.id}','emprestimo','${k}')">${t}</button>`)
            .join("")}</div><p>Ele volta ao ${bdEsc(club)} ${lendWhen(term)}. Você paga a taxa ao clube e o salário enquanto ele estiver aqui.</p>`
        : `<p>Valor de mercado: <b>${short(v)}</b>. Contrato de ${p.contract} temporada${p.contract === 1 ? "" : "s"} com o ${bdEsc(club)}.</p>`) +
      `<label class="tfield"><span>${kind === "compra" ? "Valor da compra" : "Taxa do empréstimo"} (mil)</span><input id="bdfee" type="number" inputmode="numeric" min="10" step="10" value="${sug[1] || sug[0]}" aria-label="Valor da proposta"></label>` +
      `<div class="actions">${sug.map((x) => `<button class="sm" onclick="$('bdfee').value=${x}">${short(x)}</button>`).join("")}<button class="primary" id="bdsend" onclick="ODCBids.send('${p.id}','${kind}','${len}')">Enviar proposta</button></div>` +
      `<p class="tip">O ${bdEsc(club)} analisa e responde depois da próxima rodada. Se aceitar, você negocia o salário com ${bdEsc(p.name)} antes de assinar. Caixa ${short(s.cash)}.</p>`;
  }
  modal.innerHTML =
    `<small>Proposta · ${bdEsc(club)}</small><h1>${bdEsc(p.name)}</h1><p>${role[p.pos]} · ${p.skill} · ${p.age} anos</p>` +
    body +
    `<div class="actions"><button class="ghost" onclick="profile('${p.id}')">Voltar</button></div>`;
  if (!modal.open) modal.showModal();
}
function bdSend(id, kind, len) {
  let p = findPlayer(id),
    fee = bdRound(+($("bdfee")?.value || 0));
  if (!p || bdOf(id) || !windowOpen()) return;
  if ((e.bids || []).filter((x) => x.st === "wait").length >= BD_MAX) return toast(`Limite de ${BD_MAX} propostas aguardando`);
  if (fee > s.cash) return toast("Caixa insuficiente para essa proposta");
  let src = bdSrc(p),
    loan = kind === "emprestimo",
    base = loan ? value(p) * (len === "meia" ? 0.05 : 0.1) : value(p),
    key = p.skill >= bdClubPower(src, p) + 3,
    res = base * (0.92 + Math.random() * 0.22) * (key && !loan ? 1.25 : 1) * (!loan && p.contract >= 3 ? 1.06 : 1) * (src.t !== "m" || src.c === -2 ? 1.08 : 1);
  e.bdT ??= 0;
  (e.bids ??= []).unshift({
    id,
    p: JSON.parse(JSON.stringify(p)),
    src,
    kind: loan ? "emprestimo" : "compra",
    len: loan ? len : undefined,
    fee,
    res: bdRound(res),
    key,
    t0: e.bdT,
    st: "wait",
    log: [["voce", (loan ? "Empréstimo · " : "Compra · ") + short(fee)]],
  });
  e.bids = e.bids.slice(0, 20);
  news(`${teams[0]} faz proposta de ${loan ? "empréstimo" : "compra"} por ${p.name} (${bdClub(src)}).`);
  modal.close();
  toast("Proposta enviada · resposta depois da próxima rodada");
  render();
}
// Decisão do clube. Compra: compara com o preço de reserva (sigiloso). Empréstimo: titular
// quase nunca sai; reserva e jovem saem por uma taxa justa.
function bdDecide(b) {
  let p = bdFresh(b),
    club = bdClub(b.src);
  if (b.kind === "emprestimo") {
    let starter = p.skill >= bdClubPower(b.src, p) - 1 && p.age > 23;
    if (starter && Math.random() < 0.75) return ["no", `${club}: ${p.name} é titular, não emprestamos.`];
    if (b.fee >= b.res) return ["wage", `${club} aceita emprestar ${p.name}.`];
    if (b.fee >= b.res * 0.6) return ["counter", `${club} empresta por ${short(b.res)}.`, b.res];
    return ["no", `${club} recusa: taxa baixa demais pelo empréstimo de ${p.name}.`];
  }
  let r = b.fee / b.res;
  if (r >= 1) return ["wage", `${club} aceita ${short(b.fee)} por ${p.name}.`];
  if (r >= 0.85) return ["counter", `${club} pede ${short(b.res)} por ${p.name}.`, b.res];
  if (r >= 0.7 && Math.random() < 0.5) return ["counter", `${club} pede ${short(bdRound(b.res * 1.05))} por ${p.name}.`, bdRound(b.res * 1.05)];
  return ["no", `${club} recusa ${short(b.fee)} por ${p.name}${r < 0.7 ? ": proposta muito abaixo do valor" : ""}.`];
}
// A cada rodada (e na virada da temporada): respostas chegam, acordos antigos vencem.
function bdTick() {
  e.bdT = (e.bdT || 0) + 1;
  let lines = [];
  for (let b of e.bids || []) {
    if (["counter", "wage", "sign"].includes(b.st) && e.bdT > b.ta) {
      b.st = "late";
      b.why = "Prazo vencido: a resposta valia até a partida seguinte.";
      news(`Acordo por ${b.p.name} expira sem assinatura.`);
      continue;
    }
    if (b.st !== "wait" || e.bdT <= b.t0) continue;
    b.ta = e.bdT;
    if (!bdAlive(b)) {
      b.st = "no";
      b.why = `${b.p.name} não está mais no ${bdClub(b.src)}.`;
    } else {
      let [st, why, ask] = bdDecide(b);
      b.st = st;
      b.why = why;
      if (ask) b.ask = ask;
    }
    b.log.push(["eles", b.why]);
    news(b.why);
    lines.push(b.why);
  }
  // Fins de conversa saem da lista depois de algumas rodadas.
  e.bids = (e.bids || []).filter((b) => bdLive(b) || e.bdT - (b.ta ?? b.t0) <= 2);
  return lines;
}
function bdCancel(i) {
  let b = e.bids[i];
  if (!b || !bdLive(b)) return;
  b.st = "off";
  b.ta = e.bdT || 0;
  b.why = "Proposta cancelada por você.";
  if (modal.open) modal.close();
  render();
}
function bdAccept(i) {
  let b = e.bids[i];
  if (!b || b.st !== "counter") return;
  b.fee = b.ask;
  b.log.push(["voce", `Aceito ${short(b.ask)}`]);
  b.st = "wage";
  bdOpen(i);
  render();
}

// ---------- salário com o atleta ----------
function bdWageStart(b) {
  if (b.wask) return;
  let p = bdFresh(b);
  // Comprado: pede pela força (Licença A: 10% a menos). Emprestado: pelo menos o salário atual.
  let ask = b.kind === "emprestimo" ? Math.max(p.wage, wageFor(p.skill)) : askWage(p);
  b.wask = Math.max(1, ask);
  b.wmin = Math.max(1, Math.round(b.wask * (0.78 + Math.random() * 0.12)));
  b.pat = b.max = 3 + (window.ODCCareer?.perk(1) ? 1 : 0);
  b.years = b.kind === "emprestimo" ? 1 : p.age >= 33 ? 1 : 3;
  b.wlog = [];
}
function bdOpen(i) {
  let b = e.bids[i];
  if (!b) return;
  let p = bdFresh(b),
    club = bdClub(b.src),
    lines = b.log.map((x) => `<p class="${x[0] === "eles" ? "t-fair" : ""}">${x[0] === "eles" ? "" : "Você: "}${bdEsc(x[1])}</p>`).join(""),
    body = "";
  modal.className = "";
  if (b.st === "wait") body = `<p>${bdEsc(club)} vai responder depois da próxima rodada.</p><div class="actions"><button class="danger" onclick="ODCBids.cancel(${i})">Cancelar proposta</button></div>`;
  else if (b.st === "counter")
    body = `<p>${bdEsc(club)} pede <b>${short(b.ask)}</b>${b.kind === "emprestimo" ? " pelo empréstimo" : ""}. Vale até a próxima partida.</p><div class="actions"><button class="primary" onclick="ODCBids.accept(${i})" ${s.cash < b.ask ? "disabled" : ""}>Aceitar ${short(b.ask)}</button><button class="ghost" onclick="ODCBids.cancel(${i})">Desistir</button></div>`;
  else if (b.st === "wage") {
    bdWageStart(b);
    let wl = b.wlog.map((x) => `<p class="${x[0] === "eles" ? "t-fair" : ""}">${x[0] === "eles" ? bdEsc(p.name) + ": " : "Você: "}${bdEsc(x[1])}</p>`).join(""),
      sug = [Math.max(1, Math.round(b.wask * 0.8)), Math.max(1, Math.round(b.wask * 0.9)), b.wask].filter((v, k, a) => a.indexOf(v) === k);
    body =
      `<p><b>Acordo com o ${bdEsc(club)}: ${short(b.fee)}</b>${b.kind === "emprestimo" ? ` · empréstimo ${bdUntil(lendTerm(b.len))}` : ""}. Agora o salário com ${bdEsc(p.name)}.</p>` +
      (wl ? `<div class="talk">${wl}</div>` : "") +
      `<p>${bdEsc(p.name)} pede <b>${short(b.wask)}</b> por rodada. Paciência: ${"●".repeat(Math.max(0, b.pat))}${"○".repeat(b.max - Math.max(0, b.pat))}</p>` +
      (b.kind === "compra"
        ? `<div class="filters" role="group" aria-label="Duração do contrato">${[1, 2, 3, 4, 5]
            .map((y) => `<button class="${b.years === y ? "on" : ""}" aria-pressed="${b.years === y}" onclick="ODCBids.years(${i},${y})">${y} ano${y > 1 ? "s" : ""}</button>`)
            .join("")}</div>`
        : "") +
      `<label class="tfield"><span>Salário por rodada (mil)</span><input id="bdwage" type="number" inputmode="numeric" min="1" step="1" value="${sug[0]}" aria-label="Salário oferecido"></label>` +
      `<div class="actions">${sug.map((v) => `<button class="sm" onclick="$('bdwage').value=${v}">${short(v)}</button>`).join("")}<button class="primary" onclick="ODCBids.wage(${i})">Oferecer salário</button></div>` +
      `<p class="tip">Abaixo do que ele aceita, o atleta contrapropõe; proposta ofensiva gasta mais paciência. Sem paciência, ele recusa o clube.</p>`;
  } else if (b.st === "sign") {
    let full = s.squad.length >= squadMax();
    body =
      `<p class="t-good">${bdEsc(p.name)} aceita <b>${short(b.wage)}</b> por rodada${b.kind === "compra" ? ` e contrato de ${b.years} temporada${b.years > 1 ? "s" : ""}` : ` ${bdUntil(lendTerm(b.len))}`}.</p>` +
      (full ? `<p class="t-fair">Elenco cheio (${squadMax()}). Venda, empreste ou dispense alguém antes de assinar.</p>` : "") +
      `<div class="actions"><button class="primary" id="bdsign" onclick="ODCBids.sign(${i})" ${s.cash < b.fee || full ? "disabled" : ""}>Assinar · ${short(b.fee)} + ${short(b.wage)}/rodada</button><button class="ghost" onclick="ODCBids.cancel(${i})">Desistir</button></div><p class="tip">Caixa ${short(s.cash)}. O acordo vale até a próxima partida.</p>`;
  } else body = `<p class="t-fair">${bdEsc(b.why || "Negociação encerrada.")}</p>`;
  modal.innerHTML =
    `<small>${b.kind === "emprestimo" ? "Empréstimo" : "Compra"} · ${bdEsc(club)}</small><h1>${bdEsc(p.name)}</h1><p>${role[p.pos]} · ${p.skill} · ${p.age} anos · valor ${short(value(p))}</p>` +
    (lines ? `<div class="talk">${lines}</div>` : "") +
    body +
    `<div class="actions"><button class="ghost" onclick="modal.close()">Fechar</button></div>`;
  if (!modal.open) modal.showModal();
}
function bdYears(i, y) {
  let b = e.bids[i];
  if (!b || b.st !== "wage" || b.kind !== "compra") return;
  // Contrato mais longo para veterano custa mais; para jovem, um pouco menos.
  let p = bdFresh(b),
    f = (yy) => (p.age >= 30 ? 1 + (yy - 2) * 0.05 : p.age <= 23 ? 1 - (yy - 3) * 0.03 : 1);
  b.wask = Math.max(1, Math.round((b.wask * f(y)) / f(b.years)));
  b.wmin = Math.max(1, Math.round((b.wmin * f(y)) / f(b.years)));
  b.years = y;
  bdOpen(i);
}
function bdWage(i) {
  let b = e.bids[i],
    offer = Math.max(1, Math.round(+($("bdwage")?.value || 0)));
  if (!b || b.st !== "wage") return;
  let p = bdFresh(b);
  b.wlog.push(["voce", `${short(offer)}/rodada`]);
  if (offer >= b.wask || (offer >= b.wmin && Math.random() < 0.5)) {
    b.wage = offer;
    b.st = "sign";
    b.wlog.push(["eles", "Fechado."]);
    b.log.push(["eles", `${p.name} aceita ${short(offer)} por rodada.`]);
  } else if (offer < b.wmin * 0.8) {
    b.pat -= 2;
    b.wlog.push(["eles", "Isso é desrespeito."]);
  } else {
    b.pat--;
    b.wask = Math.max(b.wmin, Math.round(b.wask - (b.wask - offer) * 0.5));
    b.wlog.push(["eles", b.pat > 0 ? `Por ${short(b.wask)} eu assino.` : `Última palavra: ${short(b.wask)}.`]);
  }
  if (b.st === "wage" && b.pat < 0) {
    b.st = "fail";
    b.why = `${p.name} não aceitou o salário e segue no ${bdClub(b.src)}.`;
    b.log.push(["eles", b.why]);
    news(b.why);
  }
  bdOpen(i);
  render();
}
function bdSign(i) {
  let b = e.bids[i];
  if (!b || b.st !== "sign") return;
  if (s.squad.length >= squadMax()) return toast("Elenco cheio");
  if (s.cash < b.fee) return toast("Caixa insuficiente");
  if (!bdAlive(b)) {
    b.st = "no";
    b.why = `${b.p.name} não está mais no ${bdClub(b.src)}.`;
    return bdOpen(i), render();
  }
  let p = bdFresh(b),
    src = b.src,
    loan = b.kind === "emprestimo";
  // Tira o atleta do clube de origem.
  if (src.t === "w") {
    let R = s.world.rosters;
    R[src.k] = (R[src.k] || []).filter((r) => r[0] !== b.id);
    let ci = e.perm.indexOf(src.k),
      oi = (e.other?.ids || []).indexOf(src.k);
    if (ci > 0) e.power[ci] = rosterPower(R[src.k]);
    if (oi >= 0) e.other.power[oi] = rosterPower(R[src.k]);
    p = { ...p, club: -3 };
  } else if (src.t === "x") {
    (s.world.gone ??= []).push(b.id);
    p = { ...p, club: -3 };
  }
  delete p.ext;
  s.market = s.market.filter((q) => q.id !== b.id || q === p);
  if (!s.market.includes(p)) s.market.push(p);
  window.ODCCareer?.unlock("reforco");
  if (!loan && b.fee < value(p)) window.ODCCareer?.unlock("negociador");
  closeDeal(p, b.fee, b.wage, loan ? "empréstimo" : "compra");
  if (!s.squad.includes(p)) return;
  b.st = "done";
  b.ta = e.bdT || 0;
  b.why = `${p.name} assinou.`;
  delete bdSeen[b.id];
  bdIdx = null;
  if (loan) Object.assign(p, { loan: -1, loanSrc: src, loanBack: lendTerm(b.len), contract: 1, loanWas: b.p.contract, loanYear: s.year });
  else p.contract = b.years;
}

// ---------- atletas que chegaram por empréstimo ----------
const bdLoanName = (p) => bdClub(p.loanSrc);
const bdUntil = (b) => (b.r === LEND_END ? `até o fim da temporada ${b.y}` : `até a rodada ${b.r} de ${b.y}`);
// O prazo é sempre a metade (r) ou o fim da temporada; se a liga mudou de tamanho na
// virada (acesso ou queda), vale a metade da liga atual.
const bdLoanDue = (b) => b.y < s.year || (b.y === s.year && b.r !== LEND_END && s.history.length >= Math.min(b.r, Math.floor(ROUNDS / 2)));
// Devolve quem cumpriu o prazo. Chamada a cada rodada e na virada (depois de s.year++).
function bdLoanTick() {
  let back = [];
  for (let p of s.squad.filter((q) => q.loanSrc && bdLoanDue(q.loanBack))) {
    let src = p.loanSrc;
    removeFromSquad(p);
    let q = { ...p, listed: false, energy: 100, contract: Math.max(1, (p.loanWas || 2) - (s.year - (p.loanYear || s.year))) };
    delete q.loan;
    delete q.loanSrc;
    delete q.loanBack;
    delete q.loanWas;
    delete q.loanYear;
    if (src.t === "w" && s.world) {
      (s.world.rosters[src.k] ??= []).push(toPack(q));
      let ci = e.perm.indexOf(src.k),
        oi = (e.other?.ids || []).indexOf(src.k);
      if (ci > 0) e.power[ci] = rosterPower(s.world.rosters[src.k]);
      if (oi >= 0) e.other.power[oi] = rosterPower(s.world.rosters[src.k]);
    } else if (src.t === "x" && s.world) s.world.gone = (s.world.gone || []).filter((id) => id !== p.id);
    else s.market.push({ ...q, club: src.c, abroad: src.a });
    let txt = `${p.name} volta ao ${bdClub(src)} (fim do empréstimo)`;
    news(txt + ".");
    back.push(txt);
  }
  bdIdx = null;
  return back;
}

// ---------- telas ----------
function bdStatus(b, brief) {
  return {
    wait: brief ? "Proposta enviada" : "Aguardando resposta · chega depois da próxima rodada",
    counter: brief ? "Contraproposta" : `Clube pede ${short(b.ask)}`,
    wage: brief ? "Acordo com o clube" : "Clube aceitou · negocie o salário",
    sign: brief ? "Pronto para assinar" : `Salário acertado · ${short(b.wage)}/rodada`,
    done: "Contratado",
    no: "Recusada",
    late: "Prazo vencido",
    fail: "Atleta recusou",
    off: "Cancelada",
  }[b.st];
}
function bdCard() {
  let a = e.bids || [];
  if (!a.length)
    return `<section id="bids"><div class="row"><h2>Suas propostas</h2><small>Respostas na rodada seguinte</small></div><p class="empty">Busque um atleta de qualquer clube e faça uma proposta de compra ou empréstimo pelo perfil dele.</p></section>`;
  return `<section id="bids"><div class="row"><h2>Suas propostas</h2><small>Respostas na rodada seguinte</small></div><div class="list">${a
    .map((b, i) => {
      let act =
        b.st === "wait"
          ? `<button class="sm" onclick="ODCBids.cancel(${i})">Cancelar</button>`
          : b.st === "counter"
            ? `<button class="primary sm" onclick="ODCBids.open(${i})">Responder</button>`
            : b.st === "wage"
              ? `<button class="primary sm" onclick="ODCBids.open(${i})">Negociar salário</button>`
              : b.st === "sign"
                ? `<button class="primary sm" onclick="ODCBids.open(${i})">Assinar</button>`
                : "";
      let tone = ["counter", "wage", "sign", "done"].includes(b.st) ? "ok" : ["no", "late", "fail"].includes(b.st) ? "warn" : "";
      return `<div class="item" style="grid-template-columns:1fr"><span><span class="name">${bdEsc(b.p.name)} · ${role[b.p.pos]} ${b.p.skill}</span><span class="meta">${b.kind === "emprestimo" ? "Empréstimo" : "Compra"} · ${bdEsc(bdClub(b.src))} · ${short(b.st === "counter" ? b.ask : b.fee)} <span class="chip ${tone}">${bdStatus(b)}</span>${bdLive(b) || !b.why ? "" : `<br>${bdEsc(b.why)}`}</span>${act ? `<span class="actions" style="margin-top:8px">${act}</span>` : ""}</span></div>`;
    })
    .join("")}</div></section>`;
}
// Botões no perfil de um atleta de outro clube.
function bdActions(p) {
  let b = bdOf(p.id);
  if (b) return `<p class="t-fair">${bdStatus(b)}.</p><button class="primary" onclick="ODCBids.open(${e.bids.indexOf(b)})">Ver negociação</button>`;
  if (!windowOpen())
    return `<p class="t-fair">Janela fechada. Propostas a clubes só nas rodadas 1 a 3 e ${Math.floor(ROUNDS / 2) + 1} a ${Math.floor(ROUNDS / 2) + 2}, ou entre temporadas.</p>`;
  return `<button class="primary" onclick="ODCBids.dialog('${p.id}','compra')">Proposta de compra</button><button onclick="ODCBids.dialog('${p.id}','emprestimo')">Proposta de empréstimo</button>`;
}

window.ODCBids = {
  dialog: bdDialog,
  send: bdSend,
  tick: bdTick,
  open: bdOpen,
  cancel: bdCancel,
  accept: bdAccept,
  wage: bdWage,
  years: bdYears,
  sign: bdSign,
  loanTick: bdLoanTick,
  loanName: bdLoanName,
  until: bdUntil,
  find: bdFind,
  search: bdSearch,
  list: bdListHTML,
  box: bdSearchBox,
  type: bdType,
  card: bdCard,
  actions: bdActions,
  has: (id) => !!bdOf(id),
};
