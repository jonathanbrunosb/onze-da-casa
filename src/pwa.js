// Aplicativo instalável (PWA): registra o service worker e oferece a instalação.
// No Android/Chrome usa o convite do navegador; no iPhone explica o caminho no Safari.
(() => {
  "use strict";
  let prompt = null;
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol))
    addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  addEventListener("beforeinstallprompt", (ev) => {
    ev.preventDefault();
    prompt = ev;
    window.render?.();
  });
  addEventListener("appinstalled", () => {
    prompt = null;
    window.toast?.("Onze da Casa instalado!");
    window.render?.();
  });
  const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  async function install() {
    if (!prompt) return;
    prompt.prompt();
    await prompt.userChoice.catch(() => null);
    prompt = null;
    window.render?.();
  }
  function card() {
    if (installed()) return "";
    let body = prompt
      ? '<div class="actions"><button class="primary" onclick="ODCPwa.install()">Instalar o app</button></div>'
      : ios()
        ? "<p>No Safari, toque em Compartilhar e depois em <b>Adicionar à Tela de Início</b>.</p>"
        : "<p>No Chrome do celular, abra o menu ⋮ e toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</p>";
    return `<section id="pwaCard"><h2>Onze da Casa no celular</h2><p>Instale como aplicativo: abre em tela cheia, direto do ícone, e funciona sem internet depois da primeira visita. O ranking online continua precisando de conexão.</p>${body}</section>`;
  }
  window.ODCPwa = { install, card, installed, ready: () => !!prompt };
})();
