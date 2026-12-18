// O mundo além da sua liga (modo mundial): atletas e clubes das outras ligas da base,
// sempre na temporada vigente de cada competição.
// - Mercado: atletas de clubes de todas as outras ligas entram no Mercado (club -2 + p.ext).
// - Técnico: propostas de emprego de clubes da sua liga e de outras ligas; aceitar uma de
//   outra liga começa uma carreira nova lá, levando reputação, experiência, conquistas e troféus.
// Usa as globais do jogo (s, e, teams, render, toast, news...) só quando chamado.
// Nada aqui usa o rand() da partida: o mercado é determinístico pela semente da carreira.
(function () {
  "use strict";
  const W = window.ODCWorld,
    U = () => window.ODCWorldUI;
  const st = { ready: false, loading: null, clubs: [], src: null, err: "" };
  const esc = (v) => String(v ?? "").replace(/[&<>"'`]/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const playable = (x) => x.situation === "real" || x.situation === "complementos";

  // De cada competição, só a edição mais recente.
  function latest(list) {
    let top = {};
    for (const x of list) if (!(x.competition in top) || x.startYear > top[x.competition]) top[x.competition] = x.startYear;
    return list.filter((x) => x.startYear === top[x.competition]);
  }
  async function source() {
    let k = s.world.source;
    return k === "public" ? U().loadPublic() : k === "demo" ? U().loadDemo() : U().loadLocal();
  }
  // Carrega (uma vez) os clubes das outras ligas. Devolve a lista ou [] se não der.
  function load() {
    if (!s?.world || !U()) return Promise.resolve([]);
    if (st.ready) return Promise.resolve(st.clubs);
    if (st.loading) return st.loading;
    st.loading = (async () => {
      try {
        let src = await source();
        if (!src) throw new Error("base indisponível");
        let mine = new Set(Object.values(s.world.divs || {}).map((d) => d.code));
        let eds = latest((src.index.editions || []).filter(playable)).filter((x) => !mine.has(x.competition));
        let seasons = [...new Set(eds.map((x) => x.season))];
        let clubs = [];
        for (let season of seasons) {
          let pack;
          try {
            pack = await U().packFor(src, String(season).replace("/", "-"));
          } catch {
            continue;
          }
          for (let x of eds.filter((v) => v.season === season)) {
            let ed = pack.editions[x.id];
            if (!ed) continue;
            for (let c of ed.clubs || [])
              clubs.push({ id: String(c.id), name: String(c.name || "Clube").slice(0, 48), league: String(x.name || x.competition).slice(0, 60), country: String(x.countryName || ""), level: x.level || 1, x, raw: c, season });
          }
        }
        st.src = src;
        st.clubs = clubs;
        st.ready = true;
      } catch (err) {
        st.err = err.message;
        st.clubs = [];
        st.ready = true;
      }
      return st.clubs;
    })();
    return st.loading;
  }
  // Elenco e força de um clube de fora (calculados sob demanda e guardados em memória).
  function roster(c) {
    if (!c.list) {
      c.list = U().rosterOf(c.raw, c.level).list;
      c.power = rosterPower(c.list);
    }
    return c.list;
  }
  function power(c) {
    roster(c);
    return c.power;
  }
  const rngOf = (tag) => W.rng(W.hash(`${s.world.seed}:${s.year}:${tag}`));
  function shuffle(a, rand) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      let j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- mercado ----------
  // Atletas de outras ligas para o Mercado: um por clube sorteado, de ligas variadas.
  function players(n = 36) {
    if (!s?.world || !st.ready || !st.clubs.length) return [];
    let half = s.history.length < Math.floor(ROUNDS / 2) ? 0 : 1,
      rand = rngOf("mercado-mundo:" + half),
      gone = new Set([...(s.world.gone || []), ...s.squad.map((p) => p.id), ...s.market.map((p) => p.id)]),
      perLeague = {},
      out = [];
    for (let c of shuffle(st.clubs, rand)) {
      if (out.length >= n) break;
      if ((perLeague[c.league] || 0) >= 3) continue;
      let pick = roster(c).filter((r) => !gone.has(r[0]) && r[4] >= 55);
      if (!pick.length) continue;
      let r = pick[Math.floor(rand() * pick.length)];
      gone.add(r[0]);
      perLeague[c.league] = (perLeague[c.league] || 0) + 1;
      out.push({ ...fromPack(r), club: -2, ext: { n: c.name, l: c.league, c: c.id } });
    }
    return out;
  }
  // Primeira vez que a base carrega: completa o Mercado atual com as outras ligas.
  function fillMarket() {
    if (!s?.world || s.market.some((p) => p.ext)) return;
    let a = players();
    if (!a.length) return;
    s.market.push(...a);
    try {
      render();
    } catch {}
  }

  // ---------- técnico ----------
  // Clubes de outras ligas que aceitam um técnico desta reputação (até 3, ligas diferentes).
  function jobClubs(tag = "") {
    if (!st.ready) return [];
    let cap = 73 + e.rep * 0.12,
      rand = rngOf("emprego:" + s.history.length + tag),
      seen = new Set(),
      out = [];
    for (let c of shuffle(st.clubs, rand)) {
      if (out.length >= 3) break;
      if (seen.has(c.league)) continue;
      let pw = power(c);
      if (pw > cap || pw < cap - 14) continue;
      seen.add(c.league);
      out.push(c);
    }
    return out;
  }
  const byId = (id) => st.clubs.find((c) => c.id === id);
  // Seção "Outras ligas" do diálogo de emprego (Pedir demissão / demitido).
  function jobsHTML(fired) {
    if (!s?.world) return "";
    if (!st.ready) {
      load().then(() => {
        if (modal.open && document.getElementById("globeJobs")) jobs(fired);
      });
      return `<h3 id="globeJobs">Outras ligas</h3><p class="tip">Procurando clubes nas outras ligas…</p>`;
    }
    let list = jobClubs();
    if (!list.length) return "";
    return (
      `<h3 id="globeJobs">Outras ligas</h3>` +
      list
        .map(
          (c) =>
            `<button class="item choice" onclick="ODCGlobe.take('${esc(c.id)}',${!!fired})">${window.ODCKits ? ODCKits.crestSVG(U().cleanClub ? U().cleanClub(c.raw) : c.raw, 34) : ""}<span><span class="name">${esc(c.name)}</span><span class="meta">${esc(c.league)} · ${esc(c.country)} · Força ${Math.round(power(c))}</span></span><span class="right">Assinar →</span></button>`,
        )
        .join("") +
      `<p class="tip">Em outra liga você começa a temporada de lá do zero, com o elenco e o caixa do novo clube. Reputação, experiência, conquistas e troféus vão com você.</p>`
    );
  }
  // Assume um clube de outra liga: carreira nova naquela edição, levando o técnico.
  async function take(id, fired) {
    let c = byId(id);
    if (!c) return toast("Proposta indisponível");
    try {
      let pack = await U().packFor(st.src, String(c.season).replace("/", "-")),
        ed = pack.editions[c.x.id];
      let rep = !fired && e.board < 50 ? Math.max(0, e.rep - 5) : e.rep;
      let d = U().buildSave(st.src, pack, c.x, ed, c.raw.id, { coach: e.coach || "Professor", seed: W.hash(`${s.world.seed}:${s.year}:${c.id}:troca`) });
      // O técnico leva a carreira dele; o resto (elenco, caixa, liga) é do novo clube.
      for (let k of ["xp", "cstat", "ach", "troph", "titles", "jobs"]) if (e[k] != null) d.extra[k] = JSON.parse(JSON.stringify(e[k]));
      d.extra.rep = rep;
      d.extra.newsSeen = e.newsSeen ?? d.extra.newsSeen;
      d.extra.jobs = (d.extra.jobs || []).concat([[s.year, teams[0], s.world.label]]).slice(-20);
      if (s.year > d.year) d.year = s.year;
      d.world.gone = [];
      d.extra.news.unshift(`${e.coach || "Professor"} deixa o ${teams[0]} e assume o ${c.name} (${c.league}).`);
      U().commit(d);
    } catch (err) {
      toast("Não foi possível assumir o clube: " + err.message);
    }
  }

  // ---------- propostas que chegam sozinhas ----------
  // Depois de cada rodada: um clube (da sua liga ou de outra) pode chamar o técnico.
  // A proposta vale até a próxima rodada.
  function tick() {
    let r = s.history.length + "-" + s.year;
    if (e.jobOffer && e.jobOffer.r !== r) delete e.jobOffer;
    if (e.jobOffer || s.history.length < 3) return;
    let chance = 0.05 + (e.rep >= 60 ? 0.03 : 0) + (e.board < 40 ? 0.04 : 0);
    if (Math.random() >= chance) return;
    let other = s.world && st.ready && st.clubs.length && Math.random() < 0.6;
    if (other) {
      let c = jobClubs(":proposta")[0];
      if (!c) return;
      e.jobOffer = { r, id: c.id, n: c.name, l: c.league };
    } else {
      let own = jobOffers().filter((k) => k !== 0);
      if (!own.length) return;
      let k = own[Math.floor(Math.random() * own.length)];
      e.jobOffer = { r, k, n: teams[k], l: "sua liga" };
    }
    news(`📨 O ${e.jobOffer.n} (${e.jobOffer.l}) quer ${e.coach || "você"} como técnico. Veja em Clube.`);
    toast(`Proposta de emprego: ${e.jobOffer.n}`);
  }
  function card() {
    let o = e.jobOffer;
    if (!o || o.r !== s.history.length + "-" + s.year) return "";
    return `<p class="hint" id="jobOffer" style="margin-top:12px"><span>📨 <b>${esc(o.n)}</b> (${esc(o.l)}) quer você como técnico. Vale até a próxima rodada.</span><button class="sm" onclick="ODCGlobe.offer()">Ver proposta</button></p>`;
  }
  function offer() {
    let o = e.jobOffer;
    if (!o) return;
    let c = o.id ? byId(o.id) : null;
    modal.className = "";
    modal.oncancel = null;
    modal.innerHTML =
      `<small>Proposta de emprego</small><h1>${esc(o.n)}</h1><p>${esc(o.l)}${c ? " · " + esc(c.country) + " · Força " + Math.round(power(c)) : " · Força " + Math.round(e.power[o.k])}</p>` +
      `<p>${o.id ? "Aceitar começa a temporada de lá do zero, com o elenco e o caixa do novo clube. Reputação, experiência, conquistas e troféus vão com você." : "Você troca de clube dentro da sua liga e assume o elenco de lá."}${e.board < 50 ? " Sair com a diretoria insatisfeita custa reputação." : ""}</p>` +
      `<div class="actions"><button class="primary" id="jobYes">Aceitar</button><button class="ghost" id="jobNo">Recusar</button></div>`;
    if (!modal.open) modal.showModal();
    document.getElementById("jobNo").onclick = () => {
      delete e.jobOffer;
      modal.close();
      render();
    };
    document.getElementById("jobYes").onclick = () => {
      delete e.jobOffer;
      if (o.id) {
        if (!c) return toast("Proposta indisponível"), modal.close(), render();
        return take(o.id, false);
      }
      takeJob(o.k, false);
    };
  }

  window.ODCGlobe = { load, roster, players, fillMarket, jobsHTML, take, tick, card, offer, state: st };
  if (s?.world) load().then(fillMarket);
})();
