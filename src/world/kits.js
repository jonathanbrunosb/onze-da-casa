// Escudos e uniformes originais do modo mundial, gerados a partir das cores do clube.
// Nada aqui copia escudo, camisa ou arte de terceiros: formas geométricas, iniciais
// e padrões genéricos (liso, listras verticais, horizontais, faixa diagonal, metade e xadrez).
(function (root) {
  "use strict";
  const PATTERNS = ["liso", "listras verticais", "listras horizontais", "faixa diagonal", "metade", "xadrez"];
  function hash(t) {
    let h = 2166136261;
    for (const c of String(t)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return h >>> 0;
  }
  const hex = (c) => /^#[0-9a-f]{6}$/i.test(c || "");
  function rgb(c) {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function lum(c) {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const [r, g, b] = rgb(c);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function contrast(a, b) {
    const x = lum(a),
      y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // Simulação simples de deuteranopia (Machado et al., severidade 1) para medir distância percebida.
  function deutan([r, g, b]) {
    return [0.367 * r + 0.861 * g - 0.228 * b, 0.28 * r + 0.673 * g + 0.047 * b, -0.012 * r + 0.043 * g + 0.969 * b];
  }
  function dist(a, b, cb) {
    let x = rgb(a),
      y = rgb(b);
    if (cb) (x = deutan(x), (y = deutan(y)));
    return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
  }
  const ink = (bg) => (contrast(bg, "#ffffff") >= contrast(bg, "#101d31") ? "#ffffff" : "#101d31");
  function mix(a, b, t) {
    const x = rgb(a),
      y = rgb(b);
    return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
  }
  // Conjunto de uniformes do clube. Cada uniforme: camisa (base, detalhe, padrão), mangas, calção, meião.
  function kitsFor(club) {
    const cols = (club.colors || []).filter(hex);
    const h = hash(club.id || club.name);
    const a = cols[0] || ["#1bbcc9", "#dc8736", "#477bee", "#20a476", "#e04880", "#dfb52b"][h % 6];
    let b = cols[1] && cols[1].toLowerCase() !== a.toLowerCase() ? cols[1] : contrast(a, "#ffffff") > 2.2 ? "#ffffff" : "#101d31";
    const pattern = cols.length >= 2 ? PATTERNS[h % PATTERNS.length] : "liso";
    const home = { name: "Titular", shirt: a, detail: b, pattern, sleeves: pattern === "metade" ? b : a, shorts: (h >> 3) % 2 ? b : a, socks: a };
    const away = { name: "Visitante", shirt: b, detail: a, pattern: "liso", sleeves: b, shorts: b, socks: b };
    const third = { name: "Terceiro", shirt: cols[2] && hex(cols[2]) ? cols[2] : mix(a, "#101d31", 0.55), detail: b, pattern: "faixa diagonal", sleeves: mix(a, "#101d31", 0.55), shorts: "#101d31", socks: "#101d31" };
    const gk = { name: "Goleiro", shirt: ["#2ecc40", "#ff851b", "#b10dc9", "#ffdc00", "#39cccc"][h % 5], detail: "#101d31", pattern: "liso", sleeves: "#101d31", shorts: "#101d31", socks: "#101d31" };
    [home, away, third, gk].forEach((k) => {
      k.number = ink(k.shirt);
      k.generated = true;
    });
    return { home, away, third, gk };
  }
  // Escolhe os uniformes dos dois times e dos goleiros antes do jogo: maior distância
  // percebida (também com daltonismo simulado) e goleiros diferentes de todos.
  function pickMatch(homeClub, awayClub) {
    const H = kitsFor(homeClub),
      A = kitsFor(awayClub);
    let best = null;
    for (const hk of ["home"]) // mandante joga com o titular
      for (const ak of ["home", "away", "third"]) {
        const a = H[hk],
          b = A[ak];
        const score = Math.min(dist(a.shirt, b.shirt), dist(a.shirt, b.shirt, true)) + (a.pattern !== b.pattern ? 25 : 0) - (ak === "home" ? 0 : ak === "away" ? 4 : 10);
        if (!best || score > best.score) best = { home: a, away: b, awayKey: ak, score };
      }
    const field = [best.home.shirt, best.away.shirt];
    const gks = ["#2ecc40", "#ff851b", "#b10dc9", "#ffdc00", "#39cccc", "#111111", "#f012be"];
    const far = (c) => Math.min(...field.map((f) => Math.min(dist(c, f), dist(c, f, true))));
    const g1 = [H.gk.shirt, ...gks].sort((x, y) => far(y) - far(x))[0];
    const g2 = [A.gk.shirt, ...gks].filter((c) => c !== g1).sort((x, y) => Math.min(far(y), dist(y, g1)) - Math.min(far(x), dist(x, g1)))[0];
    return { home: best.home, away: best.away, awayKey: best.awayKey, gkHome: { ...H.gk, shirt: g1, number: ink(g1) }, gkAway: { ...A.gk, shirt: g2, number: ink(g2) }, legible: Math.min(dist(best.home.shirt, best.away.shirt, true), 999) > 60 || best.home.pattern !== best.away.pattern };
  }
  function patternDefs(id, k) {
    const d = k.detail;
    switch (k.pattern) {
      case "listras verticais":
        return `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="${k.shirt}"/><rect width="4" height="10" fill="${d}"/></pattern>`;
      case "listras horizontais":
        return `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="${k.shirt}"/><rect width="10" height="4" fill="${d}"/></pattern>`;
      case "xadrez":
        return `<pattern id="${id}" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="${k.shirt}"/><rect width="6" height="6" fill="${d}"/><rect x="6" y="6" width="6" height="6" fill="${d}"/></pattern>`;
      default:
        return "";
    }
  }
  let seq = 0;
  // SVG de uniforme completo: camisa, mangas, calção, meião e número.
  function kitSVG(k, num, w) {
    const id = "kp" + ++seq;
    const defs = patternDefs(id, k);
    const fill = defs ? `url(#${id})` : k.shirt;
    const extra =
      k.pattern === "faixa diagonal"
        ? `<path d="M14 16 L50 52 L50 60 L14 24Z" fill="${k.detail}"/>`
        : k.pattern === "metade"
          ? `<path d="M32 10 H50 V62 H32Z" fill="${k.detail}"/>`
          : "";
    return `<svg class="kitsvg" width="${w || 44}" viewBox="0 0 64 100" role="img" aria-label="Uniforme ${k.name || ""}${k.generated ? " (gerado)" : ""}: ${k.pattern}"><defs>${defs}<clipPath id="c${id}"><path d="M14 10 L24 4 H40 L50 10 V62 H14Z"/></clipPath></defs><path d="M4 18 L24 4 L14 30Z" fill="${k.sleeves}" stroke="#0006"/><path d="M60 18 L40 4 L50 30Z" fill="${k.sleeves}" stroke="#0006"/><g clip-path="url(#c${id})"><rect x="10" y="0" width="44" height="64" fill="${fill}"/>${extra}</g><path d="M14 10 L24 4 H40 L50 10 V62 H14Z" fill="none" stroke="#0007"/><text x="32" y="44" text-anchor="middle" font-size="18" font-weight="900" fill="${k.number}" stroke="${k.number === "#ffffff" ? "#0008" : "#fff8"}" stroke-width=".6">${num ?? ""}</text><path d="M16 64 H48 L46 80 H34 L32 74 L30 80 H18Z" fill="${k.shorts}" stroke="#0006"/><rect x="19" y="82" width="9" height="16" rx="2" fill="${k.socks}" stroke="#0006"/><rect x="36" y="82" width="9" height="16" rx="2" fill="${k.socks}" stroke="#0006"/></svg>`;
  }
  // Escudo original: forma por hash, iniciais e as cores do clube.
  function initials(name) {
    const w = String(name || "?").split(/[\s\-]+/).filter((x) => x && !/^(de|do|da|dos|das|fc|cf|sc|ec|ac|club|clube|the|f\.c\.)$/i.test(x));
    return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || "?").slice(0, 2)).toUpperCase();
  }
  // Escudos oficiais publicados com a base (public/world/crests), por id do clube.
  // O índice chega depois do primeiro desenho; até lá (ou sem escudo) vale o gerado.
  const CREST_DIR = "public/world/crests/";
  let official = null;
  function loadCrests() {
    if (official || typeof fetch !== "function") return;
    official = {};
    fetch(CREST_DIR + "index.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : {}))
      .then((m) => {
        official = m && typeof m === "object" ? m : {};
        if (typeof window !== "undefined") window.dispatchEvent(new Event("odc-crests"));
      })
      .catch(() => {});
  }
  function officialCrest(club) {
    loadCrests();
    const f = club && official && official[club.id];
    return typeof f === "string" && /^[a-z0-9]{6,24}\.(svg|png)$/.test(f) ? CREST_DIR + f : null;
  }
  function crestSVG(club, w) {
    const src = officialCrest(club);
    if (src) {
      const name = String(club.name || "").replace(/[<>"&]/g, "");
      return `<img class="crest" src="${src}" width="${w || 24}" height="${Math.round(((w || 24) * 68) / 60)}" alt="Escudo ${name}" loading="lazy" decoding="async" style="object-fit:contain">`;
    }
    const k = kitsFor(club).home,
      h = hash(club.id || club.name),
      a = k.shirt,
      b = k.detail;
    const shapes = [
      "M3 9 L30 2 57 9V34Q56 54 30 66Q4 54 3 34Z",
      "M30 2 A28 28 0 1 1 29.9 2Z",
      "M6 4 H54 V40 Q54 56 30 66 Q6 56 6 40Z",
      "M30 2 L58 20 L50 60 H10 L2 20Z",
    ];
    const shape = shapes[h % shapes.length];
    const band = [
      "",
      `<path d="M0 30 L60 18 V28 L0 40Z" fill="${b}" opacity=".9"/>`,
      `<path d="M24 0 H36 V68 H24Z" fill="${b}" opacity=".85"/>`,
      `<path d="M30 0 V68 H60 V0Z" fill="${b}" opacity=".85"/>`,
    ][(h >> 4) % 4];
    const id = "cr" + ++seq;
    const ini = initials(club.name),
      tc = ink(a);
    return `<svg class="crest" width="${w || 24}" viewBox="0 0 60 68" role="img" aria-label="Escudo gerado ${ini}"><defs><clipPath id="${id}"><path d="${shape}"/></clipPath></defs><path d="${shape}" fill="${a}"/><g clip-path="url(#${id})">${band}</g><path d="${shape}" fill="none" stroke="white" stroke-width="2.5"/><text x="30" y="${ini.length > 2 ? 40 : 42}" text-anchor="middle" font-size="${ini.length > 2 ? 16 : 20}" font-weight="900" fill="${tc}" stroke="${tc === "#ffffff" ? "#0009" : "#fff9"}" stroke-width=".8">${ini}</text></svg>`;
  }
  // Sanitiza SVG externo (pacote local): remove scripts, eventos e referências remotas.
  function sanitizeSVG(text) {
    if (typeof text !== "string" || text.length > 200000 || !/^\s*<svg[\s>]/i.test(text)) return null;
    if (/<script|<foreignObject|javascript:|on[a-z]+\s*=|<iframe|<embed|<object/i.test(text)) return null;
    if (/(href|src)\s*=\s*["'](?!#|data:image\/(png|jpeg|webp);base64,)/i.test(text)) return null;
    if (/url\(\s*["']?(?!#)/i.test(text)) return null;
    return text;
  }
  const api = { PATTERNS, kitsFor, pickMatch, kitSVG, crestSVG, officialCrest, contrast, dist, ink, sanitizeSVG, initials };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ODCKits = api;
})(typeof window !== "undefined" ? window : globalThis);
