// Tela inicial do Manda11: aparece ao abrir o site, antes do jogo.
// Continuar (com clube, temporada e próximo jogo do save), outra carreira salva, Novo jogo,
// Carreira mundial, Carregar, Continuar de outro aparelho, Jogar online e Configurações.
// Usa o estado global do jogo (s, e, teams, hadSave…) e as funções do index.html.
// Links diretos (?desafio=, ?duelo=, ?conectar=, #levar=) pulam a tela e vão direto ao ponto.
// Navegador automatizado (testes) também pula, salvo com localStorage "onze.inicio.forcar".
(() => {
  "use strict";
  const get = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const q = new URLSearchParams(location.search);
  let forced = false;
  try {
    forced = !!localStorage.getItem("onze.inicio.forcar");
  } catch {}
  const deepLink = ["desafio", "duelo", "conectar"].some((k) => q.has(k)) || location.hash.startsWith("#levar=");
  if (deepLink || (navigator.webdriver && !forced)) return;

  const icon = {
    play: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
    plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    globe: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    load: '<path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7 9.5 4.25 4.25 0 0 0 7 18z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4m-4 3h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    gear: '<circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    swap: '<path d="M5 8h12l-3-3M19 16H7l3 3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${icon[k]}</svg>`;
  const item = (id, ic, title, sub, cls = "") =>
    `<button class="hitem ${cls}" id="${id}"><span class="hico">${ic}</span><span class="htxt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span><span class="hchev" aria-hidden="true">›</span></button>`;

  function nextLine() {
    try {
      const r = s.history.length;
      if (r >= ROUNDS) return "Fim de temporada · " + myRank() + "º lugar";
      const g = myGame(r);
      if (!g) return "Rodada " + (r + 1) + "/" + ROUNDS + " · folga";
      const opp = g[0] || g[1];
      return "Próx.: " + (g[0] ? "fora" : "em casa") + " vs " + esc(teams[opp]) + " · rodada " + (r + 1) + "/" + ROUNDS;
    } catch {
      return "";
    }
  }
  // O Manda11 abre com a base completa (clubes, ligas e escudos reais): a carreira clássica,
  // com clubes genéricos, não aparece mais aqui.
  const playing = () => !!s.world && hadSave;
  function body() {
    let html = "";
    if (playing()) {
      const when = e.savedAt ? new Date(e.savedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
      html += `<button class="hitem hcont" id="hContinue"><span class="hico hcrest">${crest(0, 40)}</span><span class="htxt"><small class="hkick">Continuar</small><b>${esc(teams[0])}</b><small>Téc. ${esc(coach())} · ${esc(s.world.label || "Temporada " + s.year)}${when ? " · salvo " + when : ""}</small><small class="hnext">${nextLine()}</small></span><span class="hchev" aria-hidden="true">›</span></button>`;
    } else if (hasWorldSave()) {
      html += item("hResume", svg("play"), "Continuar", "Sua carreira salva", "hprimary");
    }
    const fresh = !playing() && !hasWorldSave();
    html += item("hNew", svg("plus"), "Novo jogo", "Escolha liga e clube reais, com escudos atualizados" + (fresh ? "" : " (a atual fica em cópia)"), fresh ? "hprimary" : "");
    html += item("hLoad", svg("load"), "Carregar jogo", "Código ou arquivo de save");
    html += item("hCloud", svg("cloud"), "Continuar de outro aparelho", window.ODCSync?.state?.().on ? "Sincronização ligada: buscar a última versão" : "Use o código do celular ou do computador");
    html += item("hOnline", svg("trophy"), "Desafio do dia e ranking", "Partida rápida e duelos online");
    if (playing()) html += item("hSettings", svg("gear"), "Configurações", "Técnico, som, save e instalar no celular");
    return html;
  }
  function render_() {
    let el = get("home");
    if (!el) {
      el = document.createElement("div");
      el.id = "home";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", "Manda11, tela inicial");
      document.body.appendChild(el);
    }
    el.innerHTML = `<div class="hwrap"><div class="hbrand"><img class="hword" src="public/brand/manda11-horizontal.png" alt="Manda11" width="240" height="60"><p>Escale. Negocie. Desafie.</p></div><div class="hmenu" role="group" aria-label="Menu inicial">${body()}</div><small class="hfoot">Clubes, ligas e atletas de fontes abertas · v${NEWS_VER}</small></div>`;
    const on = (id, fn) => get(id) && (get(id).onclick = fn);
    on("hContinue", () => close());
    on("hResume", () => switchMode("mundo"));
    on("hNew", () => {
      close();
      // Script do modo mundial de versão anterior (cache do navegador): usa a escolha de base.
      if (!window.ODCWorldUI?.openPublic) {
        if (window.ODCWorldUI?.open) {
          modal.addEventListener("close", () => setTimeout(() => !modal.open && render_(), 0), { once: true });
          return ODCWorldUI.open();
        }
        render_();
        return window.toast?.("O jogo ainda está atualizando. Recarregue a página e tente de novo.");
      }
      // Fechou sem criar a carreira (Voltar): a tela inicial volta.
      modal.addEventListener("close", () => setTimeout(() => !modal.open && render_(), 0), { once: true });
      ODCWorldUI.openPublic();
    });
    on("hLoad", () => {
      close();
      importDialog();
    });
    on("hCloud", () => {
      close();
      if (window.ODCSync?.state?.().on) ODCSync.now();
      else window.ODCSync?.claimDialog();
    });
    on("hOnline", () => {
      close();
      get("online")?.click();
    });
    on("hSettings", () => {
      close();
      page = TABS.indexOf("Clube");
      render();
      scrollTo(0, 0);
    });
    document.documentElement.classList.add("homeopen");
    (get("hContinue") || get("hResume") || get("hNew"))?.focus({ preventScroll: true });
  }
  function close() {
    get("home")?.remove();
    document.documentElement.classList.remove("homeopen");
  }
  // A tela inicial substitui o card "Bem-vindo de volta".
  resumeOpen = false;
  render();
  render_();
  // O aviso de novidades (se houver) abre por cima da tela inicial, como um diálogo.
  // Escudos oficiais chegam depois do primeiro desenho: redesenha o Continuar.
  addEventListener("odc-crests", () => get("home") && render_());
  window.ODCHome = { open: render_, close };
})();
