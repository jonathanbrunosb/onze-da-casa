// Testes de unidade do motor de competições (node tests/world/test_engine.mjs).
// Cenários sintéticos identificados: nenhum dado real.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const W = require("../../src/world/engine.js");
let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("ok -", name);
}
function checkLeague(n, legs, expRounds, expGames, expByesPerClub) {
  const sch = W.schedule(n, legs);
  assert.equal(sch.length, expRounds, `rodadas n=${n}`);
  const games = sch.flat();
  assert.equal(games.length, expGames, `partidas n=${n}`);
  const home = Array(n).fill(0),
    byes = Array(n).fill(0),
    pairs = new Map();
  sch.forEach((r) => {
    const seen = new Set();
    r.forEach(([h, a]) => {
      assert.ok(!seen.has(h) && !seen.has(a), "clube duas vezes na rodada");
      seen.add(h);
      seen.add(a);
      home[h]++;
      const k = h + "-" + a;
      pairs.set(k, (pairs.get(k) || 0) + 1);
    });
    for (let i = 0; i < n; i++) if (!seen.has(i)) byes[i]++;
  });
  if (legs === 2) {
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) assert.equal(pairs.get(i + "-" + j), 1, `mando ${i}x${j}`);
    home.forEach((h) => assert.equal(h, n - 1, "mandos por clube"));
  }
  byes.forEach((b) => assert.equal(b, expByesPerClub, "folgas por clube"));
  return { sch, home };
}
test("liga clássica de 8: 14 rodadas e 56 partidas", () => checkLeague(8, 2, 14, 56, 0));
test("liga de 16 (clássica atual): 30 rodadas e 240 partidas", () => checkLeague(16, 2, 30, 240, 0));
test("liga de 20 ida e volta: 38 rodadas, 380 partidas, 19 mandos", () => checkLeague(20, 2, 38, 380, 0));
test("liga de 19 ida e volta: 38 rodadas, 342 partidas, 2 folgas por clube", () => checkLeague(19, 2, 38, 342, 2));
test("liga de 24 (segunda divisão inglesa): 46 rodadas e 552 partidas", () => checkLeague(24, 2, 46, 552, 0));
test("turno único com 9: 9 rodadas, 36 partidas, 1 folga por clube", () => checkLeague(9, 1, 9, 36, 1));
test("índice 0 joga primeiro quando não folga", () => {
  for (const n of [8, 16, 19, 20])
    W.schedule(n, 2).forEach((r) => {
      const k = r.findIndex((g) => g.includes(0));
      if (k >= 0) assert.equal(k, 0);
    });
});
test("calendário par idêntico ao fixture() clássico do index.html", () => {
  // Cópia literal do algoritmo clássico (NT=16) para garantir que saves antigos não mudam.
  const NT = 16;
  function classic(r) {
    let a = Array.from({ length: NT }, (_, i) => i),
      h = NT - 1,
      k = r % h;
    for (let j = 0; j < k; j++) a.splice(1, 0, a.pop());
    return a.slice(0, NT / 2).map((t, i) => ((k + i + (r >= h ? 1 : 0)) % 2 ? [a[h - i], t] : [t, a[h - i]]));
  }
  for (let r = 0; r < 30; r++) assert.deepEqual(W.fixture(16, r, 2), classic(r));
});
test("copa simples com 13: 12 confrontos, 3 folgas na 1ª fase e campeão único", () => {
  const teams = Array.from({ length: 13 }, (_, i) => i);
  const k = W.knockout(teams, W.rng(7), (i) => 70 + i);
  assert.equal(k.matches, 12);
  assert.deepEqual(k.log[0].byes, [0, 1, 2]);
  assert.ok(teams.includes(k.champion));
  const winners = k.log.filter((r) => r.games).map((r) => r.games.map((g) => g.w));
  assert.equal(winners.at(-1).length, 1);
});
test("classificação: cada jogo conta uma vez e gols pró e contra se equilibram", () => {
  const n = 20,
    rand = W.rng(42),
    power = Array.from({ length: n }, (_, i) => 65 + i);
  const games = W.schedule(n, 2)
    .flat()
    .map(([h, a]) => {
      const m = W.simMatch(rand, power[h], power[a]);
      return [h, a, m.x, m.y];
    });
  const t = W.standings(n, games, ["points", "wins", "gd", "gf", "h2h_points", "lot"], { seed: 1 });
  assert.equal(t.reduce((s, r) => s + r.j, 0), 2 * games.length);
  assert.equal(t.reduce((s, r) => s + r.gf, 0), t.reduce((s, r) => s + r.ga, 0));
  assert.equal(t.reduce((s, r) => s + r.gd, 0), 0);
  assert.equal(new Set(t.map((r) => r.i)).size, n);
  const pts = t.reduce((s, r) => s + r.p, 0),
    draws = games.filter((g) => g[2] === g[3]).length;
  assert.equal(pts, 3 * (games.length - draws) + 2 * draws);
});
test("critérios: confronto direto decide antes do saldo quando configurado", () => {
  // A e B empatam em pontos; B tem saldo maior, A venceu o confronto direto.
  const games = [
    [0, 1, 1, 0],
    [1, 2, 5, 0],
    [0, 2, 0, 0],
    [2, 1, 0, 0],
  ];
  const byGd = W.standings(3, games, ["points", "gd"]).map((r) => r.i);
  const byH2h = W.standings(3, games, ["points", "h2h_points", "gd"]).map((r) => r.i);
  assert.deepEqual(byGd.slice(0, 2), [1, 0]);
  assert.deepEqual(byH2h.slice(0, 2), [0, 1]);
});
test("sorteio com semente é reprodutível e não depende da ordem de entrada", () => {
  const games = [[0, 1, 1, 1], [1, 0, 1, 1]];
  const a = W.standings(2, games, ["points", "lot"], { seed: 99 }).map((r) => r.i);
  const b = W.standings(2, games.slice().reverse(), ["points", "lot"], { seed: 99 }).map((r) => r.i);
  assert.deepEqual(a, b);
});
test("simulação com a mesma semente dá o mesmo placar", () => {
  const a = W.simMatch(W.rng(5), 75, 72),
    b = W.simMatch(W.rng(5), 75, 72);
  assert.deepEqual(a, b);
});
console.log(`\n${passed} testes do motor passaram`);
