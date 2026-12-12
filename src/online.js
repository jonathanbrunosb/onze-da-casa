// Ranking online e duelos com resultado verificado.
// O servidor (supabase/functions/onze) entrega a semente só na hora de começar e, no fim,
// recebe apenas as posturas do técnico por minuto. Ele refaz a partida (src/sim.js) e
// grava o placar dele: um placar editado no aparelho não entra no ranking.
// Uma tentativa por jogador em cada desafio. Nada da carreira é enviado.
(() => {
  "use strict";
  const API = "https://ejuvydxcgbyfzmyfutbc.supabase.co/functions/v1/onze";
  const KEY = "onze.online.v1";
  const get = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const me = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      return v && /^[0-9a-f]{64}$/.test(v.token) ? v : null;
    } catch {
      return null;
    }
  };
  const pretty = (code) => (code[0] === "D" ? "Desafio do dia " + code.slice(7, 9) + "/" + code.slice(5, 7) : "Duelo " + code);
  const duelLink = (code) =>
    (location.protocol === "file:" ? "https://onze-da-casa.jonathanbezerra.com.br/" : location.href.split(/[?#]/)[0]) + "?duelo=" + code;

  async function call(op, data = {}) {
    let res;
    try {
      res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op, ...data }) });
    } catch {
      throw Object.assign(new Error("Sem conexão com o ranking. Tente de novo."), { offline: true });
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(body.error || "Erro " + res.status), body);
    return body;
  }

  const panel = document.createElement("dialog");
  panel.id = "hub";
  panel.className = "online";
  panel.setAttribute("aria-labelledby", "hubTitle");
  panel.addEventListener("close", () => panel.remove());
  function show(title, body) {
    panel.innerHTML =
      '<div class="row"><small>Onze da Casa · online</small><button id="hubClose" class="ghost">Fechar</button></div><h1 id="hubTitle"></h1>' +
      body +
      '<p role="status" id="hubStatus"></p>';
    if (!panel.isConnected) document.body.append(panel);
    get("hubTitle").textContent = title;
    get("hubClose").onclick = () => panel.close();
    if (!panel.open) panel.showModal();
  }
  const status = (t) => get("hubStatus") && (get("hubStatus").textContent = t);

  function table(rows, cols) {
    if (!rows.length) return '<p class="note">Ninguém jogou ainda. Seja o primeiro.</p>';
    return (
      '<ol class="board">' +
      rows.map((r) => `<li><span>${esc(r.nick)}</span><b>${cols(r)}</b></li>`).join("") +
      "</ol>"
    );
  }

  function join() {
    show(
      "Ranking online",
      "<p>Dispute o desafio do dia contra técnicos de todo lugar e chame amigos para duelos com resultado conferido pelo servidor.</p>" +
        '<label class="tfield"><span>Seu apelido</span><input id="nick" maxlength="16" autocomplete="nickname" aria-label="Apelido"></label>' +
        '<div class="actions"><button id="joinGo" class="primary">Entrar no ranking</button></div>' +
        '<p class="note">Sem e-mail e sem senha: a chave fica só neste navegador. O servidor guarda o apelido, o placar e as posturas de cada desafio. Apague quando quiser limpando os dados do site.</p>',
    );
    get("joinGo").onclick = async () => {
      const nick = get("nick").value.trim();
      if (!/^[\p{L}0-9 _-]{3,16}$/u.test(nick)) return status("Use de 3 a 16 letras, números, espaço, _ ou -.");
      status("Entrando…");
      try {
        const r = await call("register", { nick });
        localStorage.setItem(KEY, JSON.stringify(r));
        home(pending);
      } catch (err) {
        status(err.message);
      }
    };
  }

  async function home(focus) {
    const who = me();
    if (!who) return join();
    show(
      "Ranking online",
      `<p>Técnico <b>${esc(who.nick)}</b>. Cada desafio vale uma tentativa: o servidor refaz a partida com as suas posturas e confere o placar.</p>` +
        '<div class="actions"><button id="goDaily" class="primary">Desafio do dia</button><button id="goDuel">Criar duelo</button></div>' +
        '<label class="tfield"><span>Código de duelo</span><input id="duelCode" maxlength="7" placeholder="A123456" aria-label="Código de duelo"></label>' +
        '<div class="actions"><button id="goJoin">Entrar no duelo</button><button id="goBoard">Ver ranking</button></div>' +
        '<div id="boards"></div>',
    );
    get("goDaily").onclick = () => start("");
    get("goJoin").onclick = () => {
      const c = get("duelCode").value.trim().toUpperCase();
      if (!/^A\d{6}$/.test(c)) return status("O código tem a letra A e seis números.");
      start(c);
    };
    get("goBoard").onclick = () => boards(get("duelCode").value.trim().toUpperCase());
    get("goDuel").onclick = async () => {
      status("Criando duelo…");
      try {
        const { code } = await call("create", { token: who.token });
        get("duelCode").value = code;
        status("");
        get("boards").innerHTML =
          `<h3>${pretty(code)}</h3><p>Envie o link. Cada um joga uma vez a mesma partida; o servidor confere os dois placares.</p><div class="actions"><button id="duelShare">Enviar convite</button><button id="duelPlay" class="primary">Jogar agora</button></div>`;
        get("duelShare").onclick = () => share(`Onze da Casa • Te desafio no ${pretty(code)}. Placar conferido pelo servidor • ${duelLink(code)}`);
        get("duelPlay").onclick = () => start(code);
      } catch (err) {
        status(err.message);
      }
    };
    if (focus) {
      get("duelCode").value = focus;
      boards(focus);
    }
  }

  async function boards(code) {
    status("Carregando ranking…");
    try {
      const r = await call("ranking", /^A\d{6}$/.test(code) ? { code } : {});
      status("");
      get("boards").innerHTML =
        `<h3>${pretty(r.code)}</h3>` +
        table(r.lista, (x) => `${x.gf} × ${x.ga}`) +
        (r.code[0] === "D" ? "<h3>Ranking geral</h3>" + table(r.geral, (x) => `${x.pontos} pts · saldo ${x.saldo} · ${x.jogos} j`) : "") +
        (r.code[0] === "A" ? `<div class="actions"><button id="duelPlay2" class="primary">Jogar este duelo</button></div>` : "");
      if (get("duelPlay2")) get("duelPlay2").onclick = () => start(r.code);
    } catch (err) {
      status(err.message);
    }
  }

  async function start(code) {
    const who = me();
    if (!who) return join();
    status("Preparando a partida…");
    let r;
    try {
      r = await call("start", { token: who.token, ...(code ? { code } : {}) });
    } catch (err) {
      if (err.done) return status(err.done.finished_at ? `Você já jogou: ${err.done.gf} × ${err.done.ga}.` : err.message + ". Vale uma tentativa por desafio.");
      return status(err.message);
    }
    panel.close();
    play(true, "challenge", String(r.seed), {
      label: pretty(r.code) + " · valendo ranking",
      onEnd: (res) => submit(r.code, res),
    });
  }

  async function submit(code, res) {
    const who = me(),
      note = document.createElement("p");
    note.className = "online-note";
    note.textContent = "Enviando ao servidor para conferir…";
    get("controls")?.before(note);
    try {
      const v = await call("submit", { token: who.token, code, line: res.line });
      window.ODCCareer?.unlock("online");
      note.textContent = `Placar conferido pelo servidor: ${v.gf} × ${v.ga} · ${v.pos}º de ${v.total} no ${pretty(code)}.`;
      const b = document.createElement("button");
      b.textContent = "Ver ranking";
      b.onclick = () => {
        get("modal").close();
        home(code);
      };
      get("controls")?.prepend(b);
    } catch (err) {
      note.textContent = "Resultado não registrado: " + err.message;
    }
  }

  let pending;
  const btn = get("online");
  if (btn) btn.onclick = () => home();
  // Convite de duelo pelo link: abre o ranking do duelo.
  const invite = new URLSearchParams(location.search).get("duelo");
  if (invite && /^A\d{6}$/.test(invite))
    setTimeout(() => {
      pending = invite;
      if (get("modal")?.open) get("modal").close();
      me() ? home(invite) : join();
    }, 300);
  window.ODCOnline = { home, start, me, API };
})();
