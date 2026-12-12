// Carreira entre aparelhos: a mesma carreira no celular, no tablet e no computador.
// Usa a conta do ranking online (chave em onze.online.v1, sem e-mail e sem senha) e a
// Edge Function "onze" (operações link_* e sync_*). Cada modo de jogo (clássico e
// mundial) tem um save na nuvem com revisão. Este aparelho envia o save alguns segundos
// depois de cada mudança e confere a nuvem ao abrir e ao voltar para a aba. Se outro
// aparelho gravou depois da última vez que este sincronizou, e aqui também há mudança
// não enviada, o jogador escolhe qual carreira continua (a outra vira cópia de segurança).
(() => {
  "use strict";
  const ACC = "onze.online.v1";
  const KEY = "onze.sync.v1";
  const SLOTS = ["classico", "mundo"];
  const DELAY = 3000;
  const get = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const api = () => window.ODCOnline?.API || "https://ejuvydxcgbyfzmyfutbc.supabase.co/functions/v1/onze";
  const hhmm = (t) => (t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
  const read = (k) => {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      return null;
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  };
  const account = () => {
    const v = read(ACC);
    return v && /^[0-9a-f]{64}$/.test(v.token) ? v : null;
  };
  let st = Object.assign({ on: false, rev: {}, dirty: {}, sig: {}, at: 0, msg: "" }, read(KEY) || {});
  st.sig ||= {};
  // Assinatura do conteúdo, sem a hora do salvamento: reabrir a página regrava o save com
  // outro horário e isso não pode contar como mudança (senão dois aparelhos abertos ficam
  // trocando a mesma carreira entre si).
  const sig = (raw) => {
    let h = 2166136261;
    const s = String(raw).replace(/"savedAt":\d+/g, "");
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36) + ":" + s.length;
  };
  const keep = () => write(KEY, st);
  const device = () => {
    const u = navigator.userAgent;
    return /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)
      ? "iPad"
      : /iPhone/.test(u)
        ? "iPhone"
        : /Android/.test(u)
          ? (/Mobile/.test(u) ? "Celular Android" : "Tablet Android")
          : /Windows/.test(u)
            ? "Computador Windows"
            : /Macintosh/.test(u)
              ? "Mac"
              : "Navegador";
  };
  const game = () => window.ODCSave;
  const playing = () => !!document.querySelector("dialog.live[open]");

  async function call(op, data = {}, opts = {}) {
    let res;
    try {
      res = await fetch(api(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op, ...data }), ...opts });
    } catch {
      throw Object.assign(new Error("Sem conexão. A carreira continua salva neste aparelho e sobe quando a internet voltar."), { offline: true });
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(body.error || "Erro " + res.status), body, { status: res.status });
    return body;
  }
  function note(msg) {
    st.msg = msg;
    keep();
    const el = get("syncStatus");
    if (el) el.textContent = msg;
  }
  const localRaw = (slot) => {
    try {
      return localStorage.getItem(game().key(slot));
    } catch {
      return null;
    }
  };

  // ---------- envio ----------
  let timer = 0,
    busy = null;
  function changed(slot) {
    if (!st.on || !account() || applying) return;
    const raw = localRaw(slot);
    if (raw && sig(raw) === st.sig[slot] && st.rev[slot]) return;
    st.dirty[slot] = true;
    keep();
    clearTimeout(timer);
    timer = setTimeout(() => push(slot), DELAY);
  }
  async function push(slot, force = false) {
    const acc = account();
    if (!st.on || !acc) return;
    if (!force && !st.dirty[slot] && st.rev[slot]) return; // nada novo para enviar
    if (busy) return busy.then(() => st.dirty[slot] && push(slot, force));
    const raw = localRaw(slot);
    if (!raw) return;
    busy = (async () => {
      try {
        const r = await call("sync_push", {
          token: acc.token,
          slot,
          data: JSON.parse(raw),
          base: st.rev[slot] ?? null,
          force,
          summary: game().summary(slot),
          device: device(),
        });
        st.rev[slot] = r.rev;
        st.sig[slot] = sig(raw);
        st.dirty[slot] = sig(localRaw(slot)) !== st.sig[slot];
        st.at = Date.now();
        note("Sincronizado às " + hhmm(st.at).slice(-5) + ".");
      } catch (err) {
        if (err.conflict) conflict(slot, err.conflict);
        else note(err.message);
      } finally {
        keep();
        busy = null;
      }
    })();
    return busy;
  }

  // ---------- recebimento ----------
  let applying = false;
  async function check() {
    const acc = account();
    if (!st.on || !acc || document.hidden) return;
    let meta;
    try {
      meta = await call("sync_meta", { token: acc.token });
    } catch (err) {
      if (err.status === 401) {
        st.on = false;
        keep();
      }
      return note(err.message);
    }
    for (const slot of SLOTS) {
      const remote = meta.slots[slot];
      const known = st.rev[slot] || 0;
      if (remote && remote.rev > known) {
        if (st.dirty[slot] && localRaw(slot)) conflict(slot, remote);
        else await pull(slot);
        return;
      }
      if (localRaw(slot) && (!remote || st.dirty[slot])) await push(slot);
    }
    if (!st.msg || /Sem conexão/.test(st.msg)) note("Sincronizado às " + hhmm(Date.now()).slice(-5) + ".");
  }
  async function pull(slot) {
    if (playing()) return; // nunca troca a carreira no meio de uma partida
    const acc = account();
    let r;
    try {
      r = await call("sync_pull", { token: acc.token, slot });
    } catch (err) {
      return note(err.message);
    }
    if (!store(slot, r)) return;
    if (slot === game().slot()) reload(r);
  }
  // Grava o save recebido na chave do modo, com cópia de segurança do que havia.
  function store(slot, r) {
    const key = game().key(slot),
      cur = localRaw(slot);
    try {
      if (cur) localStorage.setItem(key + ".bak", cur);
      localStorage.setItem(key, JSON.stringify(r.data));
    } catch {
      note("Sem espaço neste navegador para receber a carreira.");
      return false;
    }
    st.rev[slot] = r.rev;
    st.sig[slot] = sig(JSON.stringify(r.data));
    st.dirty[slot] = false;
    st.at = Date.now();
    keep();
    return true;
  }
  function reload(r) {
    applying = true; // o jogo não reenvia o save que acabou de chegar
    sessionStorage.setItem("onze.sync.toast", `Carreira atualizada com o que você jogou ${r.device ? "no " + r.device : "em outro aparelho"}.`);
    location.reload();
  }

  function conflict(slot, remote) {
    if (playing() || get("syncConflict")) return;
    const d = document.createElement("dialog");
    d.id = "syncConflict";
    d.innerHTML =
      `<small>Carreira em dois aparelhos</small><h1>Qual carreira continua?</h1>` +
      `<p>Você jogou ${remote.device ? "no <b>" + esc(remote.device) + "</b>" : "em outro aparelho"} (${esc(hhmm(remote.updated_at))}) e também aqui, sem sincronizar no meio. Escolha uma; a outra fica guardada como cópia de segurança neste aparelho.</p>` +
      `<div class="kpis"><div class="kpi"><small>Outro aparelho</small><b style="font-size:var(--fs-sm)">${esc(remote.summary || "Carreira salva")}</b></div><div class="kpi"><small>Este aparelho</small><b style="font-size:var(--fs-sm)">${esc(game().summary(slot))}</b></div></div>` +
      `<div class="actions"><button class="primary" id="syncTheirs">Usar a do outro aparelho</button><button id="syncMine">Manter a deste aparelho</button></div>`;
    document.body.append(d);
    d.addEventListener("close", () => d.remove());
    d.showModal();
    get("syncTheirs").onclick = () => {
      d.close();
      st.dirty[slot] = false;
      pull(slot);
    };
    get("syncMine").onclick = () => {
      d.close();
      push(slot, true);
    };
  }

  // ---------- conta e aparelhos ----------
  function dialog(title, body) {
    let d = get("syncDlg");
    if (!d) {
      d = document.createElement("dialog");
      d.id = "syncDlg";
      d.addEventListener("close", () => d.remove());
      document.body.append(d);
    }
    d.innerHTML = `<div class="row"><small>Carreira em todos os aparelhos</small><button class="ghost sm" id="syncClose">Fechar</button></div><h1>${title}</h1>${body}<p role="status" id="syncMsg"></p>`;
    get("syncClose").onclick = () => d.close();
    if (!d.open) d.showModal();
    return d;
  }
  const msg = (t) => get("syncMsg") && (get("syncMsg").textContent = t);

  async function enable() {
    const acc = account();
    if (!acc) {
      dialog(
        "Ativar sincronização",
        `<p>Crie a conta do técnico para guardar a carreira na nuvem. Sem e-mail e sem senha: cada aparelho recebe uma chave própria. A mesma conta vale para o ranking online.</p><label class="tfield"><span>Apelido</span><input id="syncNick" maxlength="16" aria-label="Apelido" value="${esc((game().coach() || "").slice(0, 16))}"></label><div class="actions"><button class="primary" id="syncGo">Ativar</button></div>`,
      );
      get("syncGo").onclick = async () => {
        const nick = get("syncNick").value.trim();
        if (!/^[\p{L}0-9 _-]{3,16}$/u.test(nick)) return msg("Use de 3 a 16 letras, números, espaço, _ ou -.");
        msg("Criando a conta…");
        try {
          write(ACC, await call("register", { nick }));
          get("syncDlg").close();
          enable();
        } catch (err) {
          msg(err.message);
        }
      };
      return;
    }
    st.on = true;
    st.rev = {};
    st.dirty = Object.fromEntries(SLOTS.map((k) => [k, !!localRaw(k)]));
    keep();
    note("Ativando…");
    await check();
    game().refresh();
    if (st.on) game().toast("Sincronização ativada");
  }
  function disable() {
    st.on = false;
    keep();
    game().refresh();
    game().toast("Sincronização desligada neste aparelho");
  }
  const linkUrl = (code) =>
    (location.protocol === "file:" ? "https://onze-da-casa.jonathanbezerra.com.br/" : location.href.split(/[?#]/)[0]) + "?conectar=" + code;
  async function pair() {
    const acc = account();
    if (!acc || !st.on) return enable();
    await push(game().slot());
    const d = dialog("Conectar outro aparelho", `<p>Gerando o código…</p>`);
    try {
      const r = await call("link_create", { token: acc.token });
      const pretty = r.code.slice(0, 4) + " " + r.code.slice(4);
      d.querySelector("p").outerHTML =
        `<p>Envie o link para o outro aparelho e abra lá. Ou, no outro aparelho, toque em <b>Usar código de outro aparelho</b> (na tela inicial ou em Clube) e digite:</p><p class="sync-code" id="syncCode">${pretty}</p><div class="actions"><button class="primary" id="syncShare">Enviar link</button><button id="syncCopy">Copiar código</button></div><p class="tip">Vale por 10 minutos e funciona uma vez. Depois de conectado, o outro aparelho continua exatamente de onde você parou aqui.</p>`;
      get("syncShare").onclick = () => share("Onze da Casa • continuar minha carreira neste aparelho: " + linkUrl(r.code));
      get("syncCopy").onclick = async () => {
        try {
          await navigator.clipboard.writeText(r.code);
          msg("Código copiado.");
        } catch {
          msg("Copie o código: " + r.code);
        }
      };
    } catch (err) {
      msg(err.message);
    }
  }
  function claimDialog(code = "") {
    const has = SLOTS.some((k) => localRaw(k));
    dialog(
      "Continuar a carreira de outro aparelho",
      `<p>Digite o código de 8 números gerado no aparelho onde você já joga (Clube → Conectar outro aparelho).</p><label class="tfield"><span>Código</span><input id="syncClaim" inputmode="numeric" maxlength="9" aria-label="Código de conexão" placeholder="1234 5678" value="${esc(code)}"></label>${has ? '<p class="tip">A carreira deste aparelho será trocada pela da nuvem. Ela fica guardada como cópia de segurança.</p>' : ""}<div class="actions"><button class="primary" id="syncClaimGo">Conectar</button></div>`,
    );
    get("syncClaimGo").onclick = () => claim(get("syncClaim").value);
  }
  async function claim(code) {
    code = String(code).replace(/\D/g, "");
    if (code.length !== 8) return msg("O código tem 8 números.");
    msg("Conectando…");
    try {
      const r = await call("link_claim", { code, device: device() });
      write(ACC, { token: r.token, nick: r.nick });
      st = { on: true, rev: {}, dirty: {}, sig: {}, at: 0, msg: "" };
      keep();
      history.replaceState(null, "", location.pathname);
      let meta = await call("sync_meta", { token: r.token });
      const slots = SLOTS.filter((k) => meta.slots[k]);
      if (!slots.length) {
        get("syncDlg")?.close();
        st.dirty = Object.fromEntries(SLOTS.map((k) => [k, !!localRaw(k)]));
        keep();
        await check();
        return game().toast("Aparelho conectado. Nada na nuvem ainda: a carreira daqui foi enviada.");
      }
      // Recebe todos os modos e abre o da carreira jogada por último.
      let last = null;
      for (const k of slots) {
        const p = await call("sync_pull", { token: r.token, slot: k });
        if (!store(k, p)) return msg("Sem espaço neste navegador para receber a carreira.");
        if (!last || p.updated_at > last.updated_at) last = { ...p, slot: k };
      }
      game().setMode(last.slot);
      reload(last);
    } catch (err) {
      msg(err.message);
    }
  }

  // ---------- tela ----------
  function card() {
    const acc = account();
    if (!st.on || !acc)
      return `<div class="sync" id="syncBox"><h3>Jogar em vários aparelhos</h3><p>Ative para continuar a mesma carreira no celular, no tablet e no computador, sem exportar código.</p><div class="actions"><button class="primary" onclick="ODCSync.enable()">Ativar sincronização</button><button onclick="ODCSync.claimDialog()">Usar código de outro aparelho</button></div></div>`;
    return `<div class="sync" id="syncBox"><h3>Jogar em vários aparelhos</h3><p>Conta <b>${esc(acc.nick)}</b> · este aparelho: ${esc(device())}. <span id="syncStatus">${esc(st.msg || "Sincronizando…")}</span></p><div class="actions"><button class="primary" onclick="ODCSync.pair()">Conectar outro aparelho</button><button onclick="ODCSync.now()">Sincronizar agora</button><button class="ghost" onclick="ODCSync.disable()">Desligar aqui</button></div></div>`;
  }
  const line = () => (st.on && account() ? (st.dirty[game().slot()] ? "Nuvem: enviando…" : st.at ? "Nuvem: sincronizado às " + hhmm(st.at).slice(-5) : "") : "");
  async function now() {
    note("Sincronizando…");
    await push(game().slot());
    await check();
  }

  // Ao sair da aba, envia o que faltar (keepalive aceita até 64 KB).
  addEventListener("pagehide", () => {
    const acc = account(),
      slot = game()?.slot();
    if (!st.on || !acc || !slot || !st.dirty[slot] || busy) return;
    const raw = localRaw(slot);
    const body = raw && `{"op":"sync_push","token":"${acc.token}","slot":"${slot}","base":${st.rev[slot] ?? null},"device":${JSON.stringify(device())},"summary":${JSON.stringify(game().summary(slot))},"data":${raw}}`;
    if (body && body.length < 63000) fetch(api(), { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      const slot = game()?.slot();
      if (slot && st.dirty[slot]) push(slot);
    } else check();
  });
  addEventListener("online", () => check());
  setInterval(() => !playing() && check(), 60000);

  window.ODCSync = { changed, check, push, pull, enable, disable, pair, claim, claimDialog, card, line, now, state: () => st };

  const toastMsg = sessionStorage.getItem("onze.sync.toast");
  if (toastMsg) {
    // Recém-chegada da nuvem: o que o jogo regravar ao abrir (migração, horário) é a mesma
    // carreira, então vira a nova referência em vez de ser reenviado.
    sessionStorage.removeItem("onze.sync.toast");
    applying = true;
    setTimeout(() => {
      const slot = game()?.slot();
      if (slot && localRaw(slot)) st.sig[slot] = sig(localRaw(slot));
      st.dirty[slot] = false;
      keep();
      applying = false;
      game()?.toast(toastMsg);
    }, 1200);
  }
  const invite = new URLSearchParams(location.search).get("conectar");
  setTimeout(() => {
    if (invite && /^\d{8}$/.test(invite)) claimDialog(invite.slice(0, 4) + " " + invite.slice(4));
    else check();
  }, toastMsg ? 1500 : 300);
})();
