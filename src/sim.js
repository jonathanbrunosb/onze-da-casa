// Simulação pura do desafio (forças iguais, 76 × 76), idêntica à partida do jogo em modo
// desafio. Roda no navegador e no servidor (Supabase Edge Function), que recalcula o
// placar a partir da semente e da sequência de posturas do técnico: o placar informado
// pelo aparelho nunca é usado.
//
// line: lista de [minuto, postura] em ordem; a postura (0 a 4) vale a partir daquele minuto.
// Qualquer mudança nesta função muda os placares: tests/test_sim.py compara com o jogo.
(function (root) {
  "use strict";
  const POSTURAS = 5;
  function lcg(seed) {
    seed = seed >>> 0;
    return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  }
  // Valida e normaliza a sequência: minutos 1 a 90 crescentes, posturas inteiras 0 a 4.
  function cleanLine(line) {
    if (!Array.isArray(line) || line.length > 91) return null;
    let out = [],
      last = 0;
    for (let x of line) {
      if (!Array.isArray(x) || x.length !== 2) return null;
      let [m, t] = x;
      if (!Number.isInteger(m) || !Number.isInteger(t) || m < 1 || m > 90 || m < last || t < 0 || t >= POSTURAS) return null;
      if (m === last && out.length) out[out.length - 1] = [m, t];
      else out.push([m, t]);
      last = m;
    }
    return out;
  }
  function simulate(seed, line) {
    line = cleanLine(line);
    if (!line) throw new Error("sequência de posturas inválida");
    let rand = lcg(seed),
      score = [0, 0],
      shots = [0, 0],
      cards = [{}, {}],
      red = [[], []],
      tactics = [2, 2],
      side = 0,
      owner = 6,
      k = 0,
      mine = 2;
    const me = 0,
      ai = 1,
      mark = [1, 1],
      focus = [2, 2],
      strength = [76, 76],
      lvl = (i) => tactics[i] / 2;
    function alive(i, min = 1) {
      let a = Array.from({ length: 11 - min }, (_, j) => j + min).filter((j) => !red[i].includes(j));
      if (!a.length) return alive(i);
      return a[Math.floor(rand() * a.length)];
    }
    for (let m = 1; m <= 90; m++) {
      while (k < line.length && line[k][0] <= m) mine = line[k++][1];
      tactics[me] = mine;
      if (m % 10 === 0) tactics[ai] = score[ai] < score[me] ? (m >= 70 ? 4 : 3) : score[ai] > score[me] && m >= 60 ? 1 : POSTURAS - 1 - tactics[me];
      let power = strength.map((v, i) => v - 6 * red[i].length + (i ? 0 : 2));
      if (rand() < 0.39 || red[side].includes(owner)) side = rand() < 0.5 + (power[0] - power[1]) * 0.007 + 0.04 * (mark[0] - mark[1]) ? 0 : 1;
      let other = 1 - side,
        roll = rand(),
        foul = roll < 0.1 + 0.05 * mark[other],
        pen = foul && rand() < 0.055,
        free = foul && !pen && rand() < 0.12,
        shot = pen || free || (!foul && roll < 0.34 + 0.03 * (lvl(side) + lvl(other) - 2) + [-0.02, 0.03, 0][focus[side]]);
      owner = alive(side, shot ? 8 : 1);
      if (foul) {
        let j = alive(other),
          card = rand();
        if (card < 0.32 * [0.6, 1, 1.2][mark[other]] && red[other].length < 4) {
          if (card < 0.025 || cards[other][j]) {
            if (card >= 0.025) cards[other][j]++;
            red[other].push(j);
          } else cards[other][j] = 1;
        }
      }
      let goal = false;
      if (shot) {
        shots[side]++;
        goal =
          rand() <
          (pen
            ? 0.77
            : free
              ? 0.08
              : Math.max(
                  0.055,
                  0.155 +
                    (power[side] - power[other]) * 0.003 +
                    [0.02 - (mark[other] === 2 ? 0.015 : 0), -0.015, 0][focus[side]] +
                    (lvl(side) > 1 ? 0.015 * (lvl(side) - 1) : 0) +
                    (lvl(other) > 1 ? 0.015 * (lvl(other) - 1) : -0.02 * (1 - lvl(other))),
                ));
        if (goal) score[side]++;
      } else if (!foul && m % 4 === 0) rand();
      // Sorteios só do desenho, mantidos para seguir a mesma sequência do jogo.
      if (shot) {
        if (!pen) rand();
        if (goal) rand();
      }
    }
    return { score, shots, red: red.map((a) => a.length) };
  }
  const api = { simulate, cleanLine, lcg, POSTURAS };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ODCSim = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
