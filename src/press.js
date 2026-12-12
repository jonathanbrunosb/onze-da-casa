// Coletiva de imprensa antes de cada rodada da liga.
// A pergunta depende do momento (sequência ruim, liderança, artilheiro, diretoria,
// adversário forte); cada resposta mexe com torcida, diretoria e moral do elenco.
// Promessas (e.bold) cobram 12 pontos de torcida se o time não vencer, como antes.
// Usa Math.random: nunca a semente da partida, então desafios não mudam.

(function () {
  const clampP = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const lastForm = (n) => (ranking().find((t) => !t.i)?.form || []).slice(-n);
  function nextOpp() {
    let g = fixture(s.history.length).find(([a, b]) => !a || !b);
    return g ? (g[0] || g[1]) : null;
  }
  function star() {
    let p = s.squad.slice().sort((a, b) => b.goals - a.goals)[0];
    return p && p.goals >= 3 ? p : null;
  }

  // Cada tema: quando vale, pergunta e respostas [texto, efeitos, manchete].
  // Efeitos: fans, board, morale (todo o elenco), star (moral do destaque), bold (promessa).
  const TOPICS = [
    {
      id: "crise",
      when: () => lastForm(3).length === 3 && !lastForm(3).includes("V"),
      q: () => `Três jogos sem vencer. ${coach()}, o cargo está em risco?`,
      a: [
        ["Confio neste grupo até o fim", { morale: 4, board: -2 }, "banca o elenco"],
        ["Os atletas precisam render mais", { morale: -5, board: 4, fans: 2 }, "cobra os atletas em público"],
        ["Vamos vencer o próximo jogo", { fans: 6, bold: true }, "promete vitória"],
      ],
    },
    {
      id: "diretoria",
      when: () => e.board < 40,
      q: () => "A diretoria está insatisfeita. Como responde à pressão?",
      a: [
        ["Assumo a responsabilidade", { board: 5, fans: -2 }, "assume a responsabilidade"],
        ["Faltam reforços para brigar lá em cima", { board: -4, fans: 3 }, "pede reforços"],
        ["Resultado vem já na próxima", { board: 3, bold: true }, "promete reação imediata"],
      ],
    },
    {
      id: "lider",
      when: () => s.history.length >= 3 && myRank() === 1,
      q: () => `${teams[0]} lidera a liga. Já dá para falar em título?`,
      a: [
        ["Pés no chão, um jogo por vez", { morale: 2, board: 2 }, "mantém os pés no chão"],
        ["Vamos ser campeões", { fans: 8, morale: 2, bold: true }, "fala em título"],
        ["A liderança é da torcida", { fans: 5 }, "divide a liderança com a torcida"],
      ],
    },
    {
      id: "craque",
      when: () => !!star() && Math.random() < 0.5,
      q: () => `${star().name} tem ${star().goals} gols. Ele fica no clube?`,
      a: [
        ["Daqui ele não sai", { star: 10, board: -2, fans: 3 }, "garante a permanência do artilheiro"],
        ["Depende da proposta", { star: -8, board: 3 }, "deixa a porta aberta para vender o artilheiro"],
        ["Ninguém é maior que o grupo", { star: -2, morale: 3 }, "valoriza o grupo"],
      ],
    },
    {
      id: "rival",
      when: () => {
        let o = nextOpp();
        return o != null && ranking().findIndex((t) => t.i === o) < 4 && s.history.length >= 2;
      },
      q: () => `O ${teams[nextOpp()]} chega como favorito. Qual o plano?`,
      a: [
        ["Respeito, mas vamos competir", { morale: 3 }, "promete competir contra o favorito"],
        ["Favorito só no papel", { fans: 5, bold: true }, "provoca o adversário"],
        ["Jogo de paciência e contra-ataque", { board: 2, morale: 1 }, "aposta em paciência"],
      ],
    },
    {
      id: "rodada",
      when: () => true,
      q: () => "O que esperar da próxima rodada?",
      a: [
        ["Vamos vencer!", { fans: 6, bold: true }, "promete vitória"],
        ["Um jogo por vez", { fans: 2 }, "pede respeito ao adversário"],
        ["Elogiar a dedicação do elenco", { morale: 3, fans: 1 }, "elogia o elenco"],
      ],
    },
  ];

  // Pergunta da rodada: sorteada uma vez e guardada, para não mudar a cada tela.
  function current() {
    let r = s.history.length;
    if (e.press?.r === r && e.press.y === s.year) return e.press;
    let t = TOPICS.find((x) => x.when()) || TOPICS[TOPICS.length - 1];
    e.press = { r, y: s.year, id: t.id, q: t.q() };
    return e.press;
  }
  function open() {
    return e.interview !== s.history.length && s.history.length < ROUNDS;
  }
  function card() {
    if (!open()) return "";
    let c = current(),
      t = TOPICS.find((x) => x.id === c.id);
    return (
      `<div id="pressCard" class="press"><p><b>Coletiva:</b> ${c.q}</p><div class="actions">` +
      t.a.map(([txt, fx], i) => `<button onclick="ODCPress.answer(${i})">${txt}${fx.bold ? " · promessa" : ""}</button>`).join("") +
      `</div><p class="tip">Promessa não cumprida custa 12 pontos de torcida.</p></div>`
    );
  }
  function answer(i) {
    if (!open()) return;
    let c = current(),
      t = TOPICS.find((x) => x.id === c.id),
      [txt, fx, head] = t.a[i],
      st = c.id === "craque" ? star() : null;
    e.interview = s.history.length;
    e.fans = clampP(e.fans + (fx.fans || 0));
    e.board = clampP(e.board + (fx.board || 0));
    if (fx.morale) s.squad.forEach((p) => (p.morale = clampP((p.morale ?? 70) + fx.morale)));
    if (fx.star && st) st.morale = clampP((st.morale ?? 70) + fx.star);
    e.bold = !!fx.bold;
    news(`“${txt}”: ${coach()} ${head}.`);
    let parts = [fx.fans && `torcida ${fx.fans > 0 ? "+" : ""}${fx.fans}`, fx.board && `diretoria ${fx.board > 0 ? "+" : ""}${fx.board}`, fx.morale && `moral do elenco ${fx.morale > 0 ? "+" : ""}${fx.morale}`, fx.star && st && `${st.name} ${fx.star > 0 ? "+" : ""}${fx.star}`].filter(Boolean);
    toast?.("Coletiva: " + (parts.join(" · ") || "sem efeito"));
    render();
  }
  window.ODCPress = { card, answer, current, TOPICS };
})();
