// Ponte de endereço: recebe a carreira vinda do endereço antigo (onze-da-casa.jonathanbezerra.com.br).
// O save fica no armazenamento do navegador, que é separado por endereço. A página-ponte no endereço
// antigo (tools/ponte/index.html) lê as chaves "onze*" de lá e abre este site com #levar=<dados>.
// Aqui as chaves são gravadas antes do jogo usar o save, e a página recarrega sem o #levar.
// Roda antes de todos os outros scripts: o retrato do que já existia é feito de forma síncrona.
(function () {
  const PREFIX = "#levar=";
  const SAVES = ["onzeCasa2", "onzeCasa1", "onzeCasaMundo1"];
  const MSG = "onze.ponte.msg";
  // Aviso depois do recarregamento.
  try {
    const msg = sessionStorage.getItem(MSG);
    if (msg) {
      sessionStorage.removeItem(MSG);
      addEventListener("load", () => setTimeout(() => window.toast?.(msg), 600));
    }
  } catch {}
  if (!location.hash.startsWith(PREFIX)) return;
  const raw = location.hash.slice(PREFIX.length);
  const clean = location.pathname + location.search;
  let before = {};
  try {
    for (const k of SAVES) before[k] = localStorage.getItem(k);
  } catch {
    history.replaceState(null, "", clean);
    return;
  }
  // Esconde o jogo enquanto decodifica (a gravação termina com um recarregamento).
  document.documentElement.classList.add("levando");
  const css = document.createElement("style");
  css.textContent = "html.levando body{visibility:hidden}";
  document.head.appendChild(css);

  const fromB64 = (s) => {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(s + "===".slice((s.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  async function decode(str) {
    const kind = str.slice(0, 2);
    const bytes = fromB64(str.slice(2));
    if (kind === "j.") return JSON.parse(new TextDecoder().decode(bytes));
    if (kind === "z." && window.DecompressionStream) {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      return JSON.parse(await new Response(stream).text());
    }
    throw new Error("formato desconhecido");
  }
  function finish(msg) {
    try {
      if (msg) sessionStorage.setItem(MSG, msg);
    } catch {}
    location.replace(clean);
  }
  decode(raw)
    .then((data) => {
      const keys = data && data.v === 1 && data.keys && typeof data.keys === "object" ? data.keys : null;
      if (!keys) return finish("");
      // Só chaves do jogo, sempre texto.
      const entries = Object.entries(keys).filter(([k, v]) => /^onze/.test(k) && typeof v === "string");
      const hadSave = SAVES.some((k) => before[k]);
      const bringsSave = entries.some(([k]) => SAVES.includes(k));
      const differs = SAVES.some((k) => keys[k] != null && keys[k] !== before[k]);
      // A carreira do endereço antigo não muda depois da mudança (lá só existe a ponte). Se é a
      // mesma que já foi trazida, um link antigo aberto de novo não pergunta nada.
      let sig = 2166136261;
      for (const ch of SAVES.map((k) => keys[k] || "").join("\u0001")) sig = Math.imul(sig ^ ch.charCodeAt(0), 16777619) >>> 0;
      let last = null;
      try {
        last = JSON.parse(localStorage.getItem("onze.ponte.v1"));
      } catch {}
      if (hadSave && last && last.sig === sig) return finish("");
      if (hadSave && bringsSave && differs) {
        const ok = confirm(
          "Encontramos a carreira que você tinha no endereço antigo do jogo.\n\nOK: trazer a carreira antiga (a atual deste endereço fica guardada como cópia).\nCancelar: manter a carreira atual.",
        );
        if (!ok) {
          localStorage.setItem("onze.ponte.v1", JSON.stringify({ at: Date.now(), from: data.from || "", n: 0, sig }));
          return finish("Carreira atual mantida.");
        }
        const copy = {};
        for (const k of SAVES) if (before[k]) copy[k] = before[k];
        localStorage.setItem("onzeCasaAntesPonte", JSON.stringify({ at: Date.now(), keys: copy }));
      } else if (hadSave && !differs) {
        return finish("");
      }
      for (const [k, v] of entries) localStorage.setItem(k, v);
      localStorage.setItem("onze.ponte.v1", JSON.stringify({ at: Date.now(), from: data.from || "", n: entries.length, sig }));
      finish(bringsSave ? "Carreira trazida do endereço antigo. Bem-vindo ao Manda11!" : "");
    })
    .catch(() => finish("Não deu para trazer a carreira do endereço antigo. Use Clube → Carregar jogo com o código."));
})();
