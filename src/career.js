// Carreira do técnico, conquistas e sala de troféus.
// Usa as globais do jogo (s, e, teams, toast, news, render) só quando chamado.
// Tudo fica no save da carreira: e.xp, e.cstat, e.ach, e.troph.
//
// Licenças por experiência (XP): cada nível traz um benefício real no jogo.
// XP: vitória 3, empate 1, título 30, conquista 10, temporada completa 15.

const LICENSES = [
  { name: "Licença C", xp: 0, perk: "Comece a carreira" },
  { name: "Licença B", xp: 120, perk: "+1 de paciência na negociação salarial com atletas" },
  { name: "Licença A", xp: 300, perk: "Atletas aceitam 10% a menos de salário" },
  { name: "Licença Pro", xp: 600, perk: "+5 de reputação a cada temporada" },
  { name: "Lenda do banco", xp: 1000, perk: "Diretoria mais paciente: +10 de confiança a cada temporada" },
];
const TROPHIES = { liga: "Liga", copa: "Copa da Costa", st: "Estadual da Costa", cn: "Copa Continental" };
const ACH = [
  ["estreia", "🥇", "Primeira vitória", "Vença o primeiro jogo como técnico."],
  ["goleada", "💥", "Goleada", "Vença por 4 gols de diferença ou mais."],
  ["embalado", "🔥", "Embalado", "Vença 5 jogos seguidos."],
  ["invicto", "🛡️", "Invicto", "Fique 10 jogos sem perder."],
  ["muralha", "🧱", "Muralha", "Termine 5 jogos sem sofrer gol na mesma temporada."],
  ["liga", "🏆", "Campeão da liga", "Ganhe a liga nacional."],
  ["copa", "🏆", "Rei da Costa", "Ganhe a Copa da Costa."],
  ["st", "🏆", "Dono do estado", "Ganhe o Estadual da Costa."],
  ["cn", "🌎", "Campeão continental", "Ganhe a Copa Continental."],
  ["tri", "👑", "Tricampeão", "Some 3 títulos na carreira."],
  ["acesso", "📈", "Acesso", "Suba da Série B para a Série A."],
  ["artilheiro", "🎯", "Artilheiro", "Tenha um atleta com 15 gols na temporada."],
  ["reforco", "✍️", "Primeiro reforço", "Contrate um atleta de outro clube."],
  ["negociador", "🤝", "Negociador", "Compre um atleta pagando menos que o valor de mercado."],
  ["milhao", "💰", "Venda milionária", "Venda um atleta por 1 milhão ou mais."],
  ["base", "🌱", "Prata da casa", "Promova um garoto da base."],
  ["online", "📡", "No ranking", "Jogue um desafio valendo o ranking online."],
  ["veterano", "📅", "Veterano", "Complete 3 temporadas."],
];

function careerReady() {
  e.xp ??= 0;
  e.cstat ??= { j: 0, v: 0, d: 0, l: 0, run: 0, unb: 0, cs: 0, csY: s.year, seasons: 0 };
  e.ach ??= {};
  e.troph ??= { liga: [], copa: [], st: [], cn: [] };
}
function crLicense(xp = e.xp || 0) {
  let k = 0;
  while (k + 1 < LICENSES.length && xp >= LICENSES[k + 1].xp) k++;
  return k;
}
const crPerk = (k) => crLicense() >= k;
function crXP(n) {
  careerReady();
  let before = crLicense();
  e.xp += n;
  let after = crLicense();
  if (after > before) {
    news(`${coach()} conquista a ${LICENSES[after].name}: ${LICENSES[after].perk.toLowerCase()}.`);
    toast?.(`🎓 ${LICENSES[after].name}!`);
  }
}
function crUnlock(id) {
  careerReady();
  let a = ACH.find((x) => x[0] === id);
  if (!a || e.ach[id]) return;
  e.ach[id] = s.year;
  crXP(10);
  news(`Conquista desbloqueada: ${a[1]} ${a[2]}.`);
  setTimeout(() => toast?.(`${a[1]} Conquista: ${a[2]}`), 400);
}
function crTitle(kind) {
  careerReady();
  if (e.troph[kind].includes(s.year)) return;
  e.troph[kind].push(s.year);
  crXP(30);
  crUnlock(kind);
  if (Object.values(e.troph).reduce((t, a) => t + a.length, 0) >= 3) crUnlock("tri");
}

// Eventos do jogo. score = [seus gols, gols deles].
window.ODCCareer = {
  match(win, draw, score) {
    careerReady();
    let c = e.cstat;
    if (c.csY !== s.year) (c.cs = 0), (c.csY = s.year);
    c.j++;
    if (win) c.v++;
    else if (draw) c.d++;
    else c.l++;
    c.run = win ? c.run + 1 : 0;
    c.unb = win || draw ? c.unb + 1 : 0;
    if (score && score[1] === 0) c.cs++;
    crXP(win ? 3 : draw ? 1 : 0);
    if (win) crUnlock("estreia");
    if (win && score && score[0] - score[1] >= 4) crUnlock("goleada");
    if (c.run >= 5) crUnlock("embalado");
    if (c.unb >= 10) crUnlock("invicto");
    if (c.cs >= 5) crUnlock("muralha");
    if (s.squad.some((p) => p.goals >= 15)) crUnlock("artilheiro");
  },
  season(promoted) {
    careerReady();
    e.cstat.seasons++;
    crXP(15);
    if (promoted) crUnlock("acesso");
    if (e.cstat.seasons >= 3) crUnlock("veterano");
    if (crPerk(3)) e.rep = Math.min(100, e.rep + 5);
    if (crPerk(4)) e.board = Math.min(100, e.board + 10);
  },
  perk: (k) => (careerReady(), crPerk(k)),
  title: crTitle,
  unlock: crUnlock,
  ready: careerReady,
};

const achBox = ([id, ic, n, d]) =>
  `<div class="ach ${e.ach[id] ? "on" : ""}" title="${d}"><span aria-hidden="true">${e.ach[id] ? ic : "🔒"}</span><b>${n}</b><small>${e.ach[id] ? "Em " + e.ach[id] : d}</small></div>`;
function careerCard() {
  careerReady();
  let k = crLicense(),
    cur = LICENSES[k],
    nx = LICENSES[k + 1],
    pct = nx ? Math.round(((e.xp - cur.xp) / (nx.xp - cur.xp)) * 100) : 100,
    c = e.cstat,
    got = ACH.filter((a) => e.ach[a[0]]).length,
    shelf = Object.entries(TROPHIES)
      .map(([key, n]) => `<div class="trophy ${e.troph[key].length ? "on" : ""}"><b>${e.troph[key].length}</b><span>${n}</span><small>${e.troph[key].slice(-3).join(", ") || "—"}</small></div>`)
      .join("");
  return (
    `<section id="careerCard"><small>Carreira do técnico</small><h2>${coach()} · ${cur.name}</h2>` +
    `<div class="xpbar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso da licença"><span style="width:${pct}%"></span></div>` +
    `<p>${e.xp} XP${nx ? ` · faltam ${nx.xp - e.xp} para a ${nx.name}: ${nx.perk.toLowerCase()}` : " · nível máximo"}</p>` +
    `<p class="tip">${c.j} jogos · ${c.v} vitórias · ${c.d} empates · ${c.l} derrotas · ${c.seasons} temporada${c.seasons === 1 ? "" : "s"}</p>` +
    `<h3>Sala de troféus</h3><div class="shelf">${shelf}</div>` +
    `<h3>Conquistas · ${got} de ${ACH.length}</h3>` +
    (got ? `<div class="achs">${ACH.filter((a) => e.ach[a[0]]).map(achBox).join("")}</div>` : `<p class="tip">Vença o primeiro jogo para abrir a coleção.</p>`) +
    (got < ACH.length ? `<details class="achmore"><summary>Ver as ${ACH.length - got} que faltam</summary><div class="achs">${ACH.filter((a) => !e.ach[a[0]]).map(achBox).join("")}</div></details>` : "") +
    `</section>`
  );
}
