// Testes dos uniformes e escudos gerados (dados sintéticos).
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const K = createRequire(import.meta.url)("../../src/world/kits.js");
let n = 0;
const t = (name, fn) => (fn(), n++, console.log("ok -", name));
const clubs = Array.from({ length: 300 }, (_, i) => ({ id: "c" + i, name: "Clube Sintético " + i, colors: [["#ff0000", "#00aa00", "#ffffff", "#0000ff", "#ffff00", "#000000"][i % 6], ["#ffffff", "#000000", "#ff0000", "#ffff00", "#0000ff", "#00aa00"][(i * 7) % 6]].slice(0, i % 3) }));
t("quatro uniformes por clube, número legível (contraste ≥ 3:1, texto grande WCAG)", () => {
  for (const c of clubs) {
    const k = K.kitsFor(c);
    for (const key of ["home", "away", "third", "gk"]) {
      assert.ok(k[key].generated);
      assert.ok(K.contrast(k[key].shirt, k[key].number) >= 3, key);
    }
  }
});
t("todos os seis padrões são usados", () => {
  const seen = new Set(clubs.map((c) => K.kitsFor(c).home.pattern));
  K.PATTERNS.forEach((p) => assert.ok(seen.has(p), p));
});
t("confronto: goleiros diferentes das camisas de linha; legível também com daltonismo", () => {
  let bad = 0;
  for (let i = 0; i < clubs.length - 1; i++) {
    const m = K.pickMatch(clubs[i], clubs[i + 1]);
    assert.notEqual(m.gkHome.shirt, m.home.shirt);
    assert.notEqual(m.gkAway.shirt, m.away.shirt);
    assert.notEqual(m.gkHome.shirt, m.gkAway.shirt);
    if (!m.legible) bad++;
  }
  assert.ok(bad / clubs.length < 0.05, "confrontos ilegíveis: " + bad);
});
t("clube sem cores ganha cores e escudo gerados", () => {
  const svg = K.crestSVG({ id: "x", name: "Sem Cor" }, 30);
  assert.match(svg, /^<svg/);
  assert.match(svg, />SC</);
});
t("SVG externo: scripts, eventos e referências remotas são rejeitados", () => {
  assert.equal(K.sanitizeSVG('<svg><script>alert(1)</script></svg>'), null);
  assert.equal(K.sanitizeSVG('<svg onload="x()"></svg>'), null);
  assert.equal(K.sanitizeSVG('<svg><image href="https://x.y/a.png"/></svg>'), null);
  assert.equal(K.sanitizeSVG("arquivo corrompido"), null);
  assert.ok(K.sanitizeSVG('<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="#f00"/></svg>'));
});
console.log(`\n${n} testes de uniformes passaram`);
