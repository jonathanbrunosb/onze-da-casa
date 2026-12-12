// Competições estaduais e continentais (modo clássico, clubes fictícios).
// Usa as globais do jogo (s, e, teams, colors, badges, play...) só quando chamado.
//
// Estadual: 6 clubes da região (você, 2 da sua divisão e 3 clubes pequenos inventados),
// turno único em 5 rodadas e final em jogo único entre os 2 primeiros.
// Continental: vaga para quem termina entre os 4 da Série A ou ganha a Copa da Costa.
// Grupo de 4 com clubes do exterior (turno único), semifinal e final em jogo único.
// Os jogos podem ser disputados a qualquer momento da temporada, como a copa. Na virada
// do ano, o que faltar é simulado.

const SMALL_CLUBS = [
  ["Unidos da Ribeira", "UR", "#3f8f6b"],
  ["Serrano do Agreste", "SA", "#b0653a"],
  ["Vale Verde", "VV", "#5aa83e"],
  ["Tropeiros", "TR", "#8a5bb8"],
  ["Maré Mansa", "MM", "#3a7fc4"],
  ["Aliança do Cerrado", "AC", "#c9a227"],
];
const STATE_NAME = "Estadual da Costa",
  CONT_NAME = "Copa Continental";

// Placar rápido para jogos simulados (sem o seu time em campo).
function quickScore(pa, pb) {
  const goals = (l) => {
    let k = 0,
      t = Math.exp(-l),
      p = Math.random();
    while (p > t && k < 7) {
      k++;
      p *= Math.random();
    }
    return k;
  };
  let d = (pa - pb) * 0.045;
  return [goals(Math.max(0.3, 1.35 + d)), goals(Math.max(0.3, 1.15 - d))];
}
// Rodízio (método do círculo) para n par: lista de rodadas com pares de índices.
function roundRobin(n) {
  let a = Array.from({ length: n }, (_, i) => i),
    out = [];
  for (let r = 0; r < n - 1; r++) {
    let games = [];
    for (let i = 0; i < n / 2; i++) games.push(r % 2 ? [a[n - 1 - i], a[i]] : [a[i], a[n - 1 - i]]);
    out.push(games);
    a.splice(1, 0, a.pop());
  }
  return out;
}
const teamOf = (c, k) => c.t[k];
function cpPower(c, k) {
  return k === 0 ? teamStrength() : c.t[k].p;
}
function newTable(n) {
  return { pts: Array(n).fill(0), gf: Array(n).fill(0), ga: Array(n).fill(0), j: Array(n).fill(0) };
}
function cpRecord(c, a, b, x, y) {
  let T = c.tb;
  T.gf[a] += x;
  T.ga[a] += y;
  T.gf[b] += y;
  T.ga[b] += x;
  T.j[a]++;
  T.j[b]++;
  if (x > y) T.pts[a] += 3;
  else if (x < y) T.pts[b] += 3;
  else (T.pts[a]++, T.pts[b]++);
}
function cpOrder(c) {
  let T = c.tb;
  return c.t.map((_, i) => i).sort((a, b) => T.pts[b] - T.pts[a] || T.gf[b] - T.ga[b] - (T.gf[a] - T.ga[a]) || T.gf[b] - T.gf[a] || cpPower(c, b) - cpPower(c, a));
}

function newState() {
  let league = Array.from({ length: NT - 1 }, (_, i) => i + 1)
      .sort(() => Math.random() - 0.5)
      .slice(0, 2),
    small = SMALL_CLUBS.map((x, i) => i)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3),
    base = e.div === 2 ? 64 : 66;
  let t = [{ lg: 0 }, ...league.map((k) => ({ lg: k, p: Math.round(e.power[k]) })), ...small.map((k) => ({ sm: k, p: base + Math.floor(Math.random() * 5) }))];
  return { y: s.year, kind: "st", t, rounds: roundRobin(6), r: 0, tb: newTable(6), fin: null, res: null, log: [] };
}
function newCont() {
  let pick = ABROAD.map((x, i) => i)
    .sort(() => Math.random() - 0.5)
    .slice(0, 5);
  let t = [{ lg: 0 }, ...pick.slice(0, 3).map((k) => ({ ab: k, p: ABROAD[k][2] + Math.floor(Math.random() * 3) - 1 }))];
  return { y: s.year, kind: "cn", t, rounds: roundRobin(4), r: 0, tb: newTable(4), ko: pick.slice(3), stage: "grupo", res: null, log: [] };
}
function nameOf(c, k) {
  let x = c.t[k];
  return x.lg != null ? teams[x.lg] : x.sm != null ? SMALL_CLUBS[x.sm][0] : abroadName(x.ab);
}
function crestOf(c, k, w = 22) {
  let x = c.t[k];
  if (x.lg != null) return crest(x.lg, w);
  if (x.ab != null) return abroadCrest(x.ab, w);
  let [, b, col] = SMALL_CLUBS[x.sm];
  return `<svg class="crest" width="${w}" viewBox="0 0 60 68" aria-hidden="true"><path fill="${col}" stroke="white" stroke-width="2" d="M3 9 L30 2 57 9V34Q56 54 30 66Q4 54 3 34Z"/><text x="30" y="40" text-anchor="middle" font-size="18" font-weight="900" fill="white">${b}</text></svg>`;
}
function vsOf(c, k) {
  let x = c.t[k];
  return {
    name: nameOf(c, k),
    power: cpPower(c, k),
    color: x.lg != null ? colors[x.lg] : x.sm != null ? SMALL_CLUBS[x.sm][2] : "#33475f",
    crest: crestOf(c, k, 38),
  };
}
// Garante as competições da temporada atual (saves antigos e temporada nova).
function compsReady() {
  if (s.world) return;
  if (!e.st || e.st.y !== s.year) e.st = newState();
  if (e.cnQual && (!e.cn || e.cn.y !== s.year)) e.cn = newCont();
  if (e.cn && e.cn.y !== s.year) e.cn = null;
}

// Próximo jogo do seu clube na competição: [adversário, mandante?] ou null.
function nextGame(c) {
  if (c.res) return null;
  if (c.kind === "st" && c.r >= c.rounds.length) return c.fin && c.fin.includes(0) ? [c.fin[0] === 0 ? c.fin[1] : c.fin[0], c.fin[0] === 0, "Final"] : null;
  if (c.kind === "cn" && c.stage !== "grupo") return [c.t.length - 1, c.stage === "final", c.stage === "semi" ? "Semifinal" : "Final"];
  let g = c.rounds[c.r].find(([a, b]) => a === 0 || b === 0);
  return [g[0] === 0 ? g[1] : g[0], g[0] === 0, (c.r + 1) + "ª rodada"];
}
function compName(c) {
  return c.kind === "st" ? STATE_NAME : CONT_NAME;
}
// Joga (visual) ou simula o próximo jogo do seu clube.
function compPlay(kind, visual) {
  let c = kind === "st" ? e.st : e.cn,
    g = c && nextGame(c);
  if (!g) return;
  let [opp, home, phase] = g,
    knockout = phase === "Final" || phase === "Semifinal";
  const done = (score, pens) => compResult(c, opp, home, score, pens, knockout);
  if (visual === null) {
    // Simulação rápida do seu jogo, pela força do elenco.
    let [x, y] = quickScore(cpPower(c, 0) + (home ? 2 : 0), cpPower(c, opp) + (home ? 0 : 2)),
      pens = null;
    if (knockout && x === y) pens = Math.random() < 0.5 ? [5, 4] : [4, 5];
    done([x, y], pens);
    return render();
  }
  play(visual, "extra", "", { label: compName(c) + " • " + phase, vs: vsOf(c, opp), knockout, onResult: ({ score, pens }) => done(score, pens) });
}
function compResult(c, opp, home, score, pens, knockout) {
  let [x, y] = score,
    line = `${teams[0]} ${x} × ${y} ${nameOf(c, opp)}` + (pens ? ` (pênaltis ${pens[0]} × ${pens[1]})` : "");
  c.log.unshift(line);
  let won = x > y || (x === y && pens && pens[0] > pens[1]);
  if (!knockout) {
    // Rodada de grupo: o seu jogo e os outros, simulados.
    cpRecord(c, 0, opp, x, y);
    for (let [a, b] of c.rounds[c.r]) {
      if (a === 0 || b === 0) continue;
      let [u, v] = quickScore(cpPower(c, a) + 2, cpPower(c, b));
      cpRecord(c, a, b, u, v);
    }
    c.r++;
    cash(compName(c) + " · bilheteria", income(c.kind === "st" ? 60 : 120) * (home ? 1 : 0.5));
    if (c.r >= c.rounds.length) closeGroup(c);
  } else finishKnockout(c, won);
  news(compName(c) + ": " + line);
}
function closeGroup(c) {
  let o = cpOrder(c);
  if (c.kind === "st") {
    c.fin = [o[0], o[1]];
    if (!c.fin.includes(0)) {
      // Final sem você: simulada.
      let [u, v] = quickScore(cpPower(c, o[0]) + 2, cpPower(c, o[1]));
      c.res = `${o.indexOf(0) + 1}º lugar`;
      c.log.unshift(`Final: ${nameOf(c, o[0])} ${u} × ${v} ${nameOf(c, o[1])}${u === v ? " · " + nameOf(c, o[Math.random() < 0.5 ? 0 : 1]) + " nos pênaltis" : ""}`);
    }
  } else if (o.indexOf(0) < 2) {
    // Classificado: a semifinal é contra um clube do outro grupo.
    c.stage = "semi";
    c.t.push({ ab: c.ko[0], p: ABROAD[c.ko[0]][2] + 1 });
    cash(CONT_NAME + " · classificação", income(200));
  } else c.res = "Fase de grupos";
}
function finishKnockout(c, won) {
  if (c.kind === "st") {
    c.res = won ? "Campeão 🏆" : "Vice-campeão";
    if (won) {
      cash(STATE_NAME + " · título", income(250));
      e.titles++;
      window.ODCCareer?.title("st");
      e.rep = Math.min(100, e.rep + 4);
      e.fans = Math.min(100, e.fans + 6);
    }
    return;
  }
  if (c.stage === "semi") {
    if (!won) return (c.res = "Semifinal");
    c.stage = "final";
    c.t.push({ ab: c.ko[1], p: ABROAD[c.ko[1]][2] + 2 });
    return;
  }
  c.res = won ? "Campeão 🏆" : "Vice-campeão";
  if (won) {
    cash(CONT_NAME + " · título", income(900));
    e.titles++;
    window.ODCCareer?.title("cn");
    e.rep = Math.min(100, e.rep + 12);
    e.board = Math.min(100, e.board + 12);
    news(`${teams[0]} é campeão da ${CONT_NAME}!`);
  } else cash(CONT_NAME + " · vice", income(300));
}
// Simula o que falta (botão ou virada da temporada).
function compFinish(kind) {
  let c = kind === "st" ? e.st : e.cn,
    n = 0;
  while (c && nextGame(c) && n++ < 12) compPlay(kind, null);
  if (c && !c.res && c.kind === "st" && c.r >= c.rounds.length) closeGroup(c);
}

function compCard(kind) {
  compsReady();
  let c = kind === "st" ? e.st : e.cn;
  if (!c)
    return kind === "cn"
      ? `<section><small>Torneio internacional</small><h2>${CONT_NAME}</h2><p>Termine entre os 4 primeiros da Série A ou ganhe a Copa da Costa para disputar a ${CONT_NAME} da próxima temporada contra clubes do exterior.</p></section>`
      : "";
  let o = cpOrder(c),
    g = nextGame(c),
    rows = o
      .slice(0, c.kind === "cn" ? 4 : 6)
      .map((k, i) => `<tr class="${k === 0 ? "me" : ""}"><td>${i + 1}</td><td>${crestOf(c, k, 18)} ${nameOf(c, k)}</td><td>${c.tb.j[k]}</td><td><b>${c.tb.pts[k]}</b></td><td>${c.tb.gf[k] - c.tb.ga[k]}</td></tr>`)
      .join("");
  return (
    `<section class="comp"><small>${c.kind === "st" ? "Torneio regional" : "Torneio internacional"} · ${c.res ? "encerrado" : c.kind === "cn" && c.stage !== "grupo" ? (c.stage === "semi" ? "semifinal" : "final") : c.r < c.rounds.length ? "rodada " + (c.r + 1) + " de " + c.rounds.length : "final"}</small><h2>${compName(c)}</h2>` +
    (c.res ? `<p><b class="${c.res.startsWith("Campeão") ? "t-top" : ""}">${c.res}</b></p>` : "") +
    `<table><tr><th></th><th>Clube</th><th>J</th><th>P</th><th>SG</th></tr>${rows}</table>` +
    (g
      ? `<p>Próximo: <b>${g[2]}</b> contra ${crestOf(c, g[0], 18)} ${nameOf(c, g[0])} · força ${Math.round(cpPower(c, g[0]))}${g[1] ? " · em casa" : " · fora"}</p><div class="actions"><button class="primary" onclick="compPlay('${kind}',true)">Jogar</button><button onclick="compPlay('${kind}',false)">Por lances</button><button class="ghost" onclick="compFinish('${kind}');render()">Simular o restante</button></div>`
      : "") +
    (c.log.length ? `<details><summary>Resultados</summary><p>${c.log.slice(0, 8).join("<br>")}</p></details>` : "") +
    `</section>`
  );
}
// Virada de temporada: completa as competições e define a vaga continental.
function compsSeasonEnd(rank) {
  if (s.world) return {};
  compsReady();
  compFinish("st");
  if (e.cn) compFinish("cn");
  let out = { st: e.st?.res || "—", cn: e.cn?.res || null };
  e.cnQual = (e.div === 1 && rank <= 4) || e.cupRes === "Campeão 🏆";
  if (e.cnQual) news(`Vaga garantida na ${CONT_NAME} de ${s.year + 1}!`);
  return out;
}
