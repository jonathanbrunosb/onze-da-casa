// Motor de competições do modo mundial do Onze da Casa.
// Funções puras e determinísticas: calendário (com folga para número ímpar),
// classificação com critérios ordenados, simulação em lote com semente e
// mata-mata com folgas. Funciona no navegador (window.ODCWorld) e no Node.
(function (root) {
  "use strict";
  // PRNG com semente (mulberry32): mesma semente, mesma sequência.
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(text) {
    let h = 2166136261;
    for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return h >>> 0;
  }
  // Rodadas no método do círculo. O índice 0 fica fixo e, quando joga, o jogo dele é o primeiro.
  // n ímpar: entra um "fantasma" (índice n); quem enfrenta o fantasma folga.
  function rounds(n, legs) {
    legs = legs || 2;
    const m = n % 2 ? n + 1 : n,
      h = m - 1;
    return h * legs;
  }
  function fixture(n, r, legs) {
    legs = legs || 2;
    const m = n % 2 ? n + 1 : n,
      h = m - 1,
      k = r % h;
    const a = Array.from({ length: m }, (_, i) => i);
    for (let j = 0; j < k; j++) a.splice(1, 0, a.pop());
    return a
      .slice(0, m / 2)
      .map((t, i) => ((k + i + (r >= h ? 1 : 0)) % 2 ? [a[h - i], t] : [t, a[h - i]]))
      .filter(([x, y]) => x < n && y < n);
  }
  function schedule(n, legs) {
    return Array.from({ length: rounds(n, legs) }, (_, r) => fixture(n, r, legs));
  }
  // Placar simulado pela força (gols de Poisson), com cartões para critérios disciplinares.
  function poisson(rand, lambda) {
    let L = Math.exp(-lambda),
      k = 0,
      p = 1;
    do {
      k++;
      p *= rand();
    } while (p > L && k < 12);
    return k - 1;
  }
  function simMatch(rand, home, away, homeAdv) {
    const d = (home + (homeAdv ?? 2) - away) / 10;
    const lh = Math.max(0.25, 1.35 + d * 0.55),
      la = Math.max(0.2, 1.05 - d * 0.45);
    const x = poisson(rand, lh),
      y = poisson(rand, la);
    const yc = [poisson(rand, 2.1), poisson(rand, 2.2)],
      rc = [rand() < 0.06 ? 1 : 0, rand() < 0.07 ? 1 : 0];
    return { x, y, yc, rc };
  }
  // Classificação com critérios ordenados. games: [h, a, gh, ga] (cada jogo conta uma vez).
  // cards: índice → [amarelos, vermelhos]. Critérios: points, wins, gd, gf, away_gf,
  // h2h_points, h2h_gd, h2h_gf, h2h_away_gf, fewer_red, fewer_yellow, fair_play,
  // decision_match (jogo-desempate simulado com semente), lot (sorteio com semente).
  function standings(n, games, tiebreak, opts) {
    opts = opts || {};
    const t = Array.from({ length: n }, (_, i) => ({ i, p: 0, j: 0, v: 0, e: 0, d: 0, gf: 0, ga: 0, gd: 0, agf: 0, form: [] }));
    for (const [h, a, x, y] of games) {
      const H = t[h],
        A = t[a];
      H.j++;
      A.j++;
      H.gf += x;
      H.ga += y;
      A.gf += y;
      A.ga += x;
      A.agf += y;
      if (x > y) (H.v++, (H.p += 3), A.d++, H.form.push("V"), A.form.push("D"));
      else if (x < y) (A.v++, (A.p += 3), H.d++, H.form.push("D"), A.form.push("V"));
      else (H.e++, A.e++, H.p++, A.p++, H.form.push("E"), A.form.push("E"));
    }
    t.forEach((r) => (r.gd = r.gf - r.ga));
    const cards = opts.cards || {};
    const crit = tiebreak && tiebreak.length ? tiebreak : ["points", "gd", "gf", "lot"];
    const lotKey = (i) => hash((opts.seed || 0) + ":" + i);
    function h2h(group) {
      const set = new Set(group.map((r) => r.i)),
        o = {};
      group.forEach((r) => (o[r.i] = { p: 0, gd: 0, gf: 0, agf: 0 }));
      for (const [h, a, x, y] of games) {
        if (!set.has(h) || !set.has(a)) continue;
        o[h].gf += x;
        o[a].gf += y;
        o[a].agf += y;
        o[h].gd += x - y;
        o[a].gd += y - x;
        if (x > y) o[h].p += 3;
        else if (x < y) o[a].p += 3;
        else (o[h].p++, o[a].p++);
      }
      return o;
    }
    const val = {
      points: (r) => r.p,
      wins: (r) => r.v,
      gd: (r) => r.gd,
      gf: (r) => r.gf,
      away_gf: (r) => r.agf,
      fewer_red: (r) => -((cards[r.i] || [0, 0])[1]),
      fewer_yellow: (r) => -((cards[r.i] || [0, 0])[0]),
      fair_play: (r) => -((cards[r.i] || [0, 0])[0] + 3 * (cards[r.i] || [0, 0])[1]),
    };
    // Ordena aplicando os critérios em sequência; critérios de confronto direto
    // são calculados só entre os empatados naquele ponto.
    function sortGroup(group, level) {
      if (group.length < 2 || level >= crit.length) return group;
      const c = crit[level];
      let key;
      if (c.startsWith("h2h_")) {
        const o = h2h(group),
          f = c.slice(4);
        key = (r) => (f === "points" ? o[r.i].p : f === "gd" ? o[r.i].gd : f === "gf" ? o[r.i].gf : o[r.i].agf);
      } else if (c === "decision_match" || c === "lot") {
        const rand = rng(hash((opts.seed || 0) + ":" + c + ":" + group.map((r) => r.i).sort((a, b) => a - b).join(",")));
        const k = {};
        group.forEach((r) => (k[r.i] = c === "lot" ? rand() : (opts.power ? opts.power[r.i] || 70 : 70) / 100 + rand()));
        key = (r) => k[r.i];
      } else key = val[c] || (() => 0);
      const sorted = group.slice().sort((a, b) => key(b) - key(a));
      const out = [];
      for (let i = 0; i < sorted.length; ) {
        let j = i + 1;
        while (j < sorted.length && key(sorted[j]) === key(sorted[i])) j++;
        out.push(...sortGroup(sorted.slice(i, j), level + 1));
        i = j;
      }
      return out;
    }
    let ordered = sortGroup(t, 0);
    // Garantia de ordem total e estável mesmo sem "lot" na lista: índice como último recurso
    // não é usado se a lista tem lot; aqui só quebra empates exatos restantes.
    if (!crit.includes("lot")) {
      const pos = new Map(ordered.map((r, k) => [r.i, k]));
      ordered = ordered.slice().sort((a, b) => pos.get(a.i) - pos.get(b.i) || lotKey(a.i) - lotKey(b.i));
    }
    return ordered;
  }
  // Mata-mata de jogo único com folgas: chave de potência de 2; quem não tem adversário avança.
  // Cabeças de chave (ordem de entrada) recebem as folgas.
  function knockout(teams, rand, strength, opts) {
    opts = opts || {};
    let size = 1;
    while (size < teams.length) size *= 2;
    const byes = size - teams.length;
    let alive = teams.slice();
    const log = [];
    let round = 0;
    // Primeira fase: os `byes` primeiros folgam.
    let first = true;
    while (alive.length > 1) {
      const next = [],
        games = [];
      let list = alive;
      if (first && byes) {
        next.push(...alive.slice(0, byes));
        list = alive.slice(byes);
        log.push({ round, byes: alive.slice(0, byes) });
      }
      for (let i = 0; i < list.length; i += 2) {
        const a = list[i],
          b = list[i + 1];
        const m = simMatch(rand, strength(a), strength(b), opts.neutral ? 0 : 2);
        let w = m.x > m.y ? a : m.y > m.x ? b : null,
          pens = null;
        if (w == null) {
          pens = [Math.floor(rand() * 3) + 3, Math.floor(rand() * 3) + 3];
          if (pens[0] === pens[1]) pens[rand() < 0.5 ? 0 : 1]++;
          w = pens[0] > pens[1] ? a : b;
        }
        games.push({ a, b, x: m.x, y: m.y, pens, w });
        next.push(w);
      }
      log.push({ round, games });
      alive = next;
      first = false;
      round++;
    }
    return { champion: alive[0], log, matches: log.reduce((t, r) => t + (r.games ? r.games.length : 0), 0) };
  }
  const api = { rng, hash, rounds, fixture, schedule, simMatch, standings, knockout, poisson };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ODCWorld = api;
})(typeof window !== "undefined" ? window : globalThis);
