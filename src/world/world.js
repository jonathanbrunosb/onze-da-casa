// Modo mundial do Manda11: bases instaladas, catálogo e início da carreira.
// Carregado depois do jogo (mesmo escopo global). Sem rede: a base de demonstração vem
// em public/world/demo-pack.js e a base local entra por seletor de arquivo e fica no
// IndexedDB deste aparelho. Conteúdo de pacote é tratado só como dados.
(function () {
  "use strict";
  if (!window.ODCWorld || !window.ODCKits) return;
  const W = window.ODCWorld,
    K = window.ODCKits;
  const DB_NAME = "onzeCasaBase",
    SCHEMA = 1;
  const SIT = {
    real: ["Jogável com dados reais", "ok"],
    complementos: ["Jogável com complementos", "warn"],
    consulta: ["Somente consulta", ""],
    bloqueada: ["Bloqueada", "bad"],
  };
  const TB = {
    points: "pontos",
    wins: "vitórias",
    gd: "saldo de gols",
    gf: "gols marcados",
    away_gf: "gols como visitante",
    h2h_points: "pontos no confronto direto",
    h2h_gd: "saldo no confronto direto",
    h2h_gf: "gols no confronto direto",
    h2h_away_gf: "gols fora no confronto direto",
    fewer_red: "menos cartões vermelhos",
    fewer_yellow: "menos cartões amarelos",
    fair_play: "fair play",
    decision_match: "jogo-desempate (simulado com semente)",
    lot: "sorteio (com semente)",
  };
  // ---------- utilidades ----------
  const esc = (v) => String(v ?? "").replace(/[&<>"'`]/g, (c) => "&#" + c.charCodeAt(0) + ";");
  // Texto vindo de pacote: sem marcação, sem controle, tamanho limitado.
  const txt = (v, n = 48) =>
    String(v ?? "")
      .replace(/[\u0000-\u001f\u007f<>"'`&\\]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, n);
  const fold = (v) =>
    String(v || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
  // Busca por palavras, em qualquer ordem, sem acento e sem diferenciar maiúsculas.
  const hit = (hay, q) => q.split(/\s+/).every((t) => hay.includes(t));
  const HEX = /^#[0-9a-f]{6}$/i;
  const int = (v, a, b, d) => (Number.isFinite(+v) ? Math.max(a, Math.min(b, Math.round(+v))) : d);
  const el = (id) => document.getElementById(id);
  const sitChip = (k) => `<span class="chip ${SIT[k]?.[1] || ""}">${SIT[k]?.[0] || esc(k)}</span>`;
  async function sha256(buf) {
    if (!crypto?.subtle) throw new Error("Este navegador não calcula SHA-256 aqui (abra por https ou pelo arquivo local).");
    let h = await crypto.subtle.digest("SHA-256", buf);
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function gunzip(buf) {
    if (!window.DecompressionStream) throw new Error("Este navegador não descompacta .gz (atualize o navegador).");
    let st = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(st).text();
  }
  // ---------- IndexedDB ----------
  function db() {
    return new Promise((ok, bad) => {
      if (!window.indexedDB) return bad(new Error("IndexedDB indisponível neste navegador."));
      let r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore("meta");
        r.result.createObjectStore("files");
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => bad(r.error);
    });
  }
  async function idbGet(store, key) {
    let d = await db();
    return new Promise((ok, bad) => {
      let q = d.transaction(store).objectStore(store).get(key);
      q.onsuccess = () => ok(q.result);
      q.onerror = () => bad(q.error);
    });
  }
  // Grava a base inteira numa transação: ou tudo entra, ou nada muda.
  async function idbReplace(meta, files) {
    let d = await db();
    return new Promise((ok, bad) => {
      let t = d.transaction(["meta", "files"], "readwrite");
      t.objectStore("files").clear();
      t.objectStore("meta").clear();
      for (let [k, v] of Object.entries(files)) t.objectStore("files").put(v, k);
      for (let [k, v] of Object.entries(meta)) t.objectStore("meta").put(v, k);
      t.oncomplete = () => ok();
      t.onerror = () => bad(t.error || new Error("falha ao gravar"));
      t.onabort = () => bad(t.error || new Error("gravação cancelada (espaço?)"));
    });
  }
  async function idbClear() {
    let d = await db();
    return new Promise((ok, bad) => {
      let t = d.transaction(["meta", "files"], "readwrite");
      t.objectStore("files").clear();
      t.objectStore("meta").clear();
      t.oncomplete = () => ok();
      t.onerror = () => bad(t.error);
    });
  }
  // ---------- fontes de dados ----------
  const cache = {};
  let local = null; // {manifest, index}
  async function loadLocal() {
    try {
      let manifest = await idbGet("meta", "manifest"),
        index = await idbGet("meta", "index");
      local = manifest && index ? { kind: "local", manifest, index } : null;
    } catch {
      local = null;
    }
    return local;
  }
  function loadDemo() {
    return new Promise((ok, bad) => {
      if (window.ODC_DEMO) return ok(demoSource());
      let sc = document.createElement("script");
      sc.src = "public/world/demo-pack.js";
      sc.onload = () => (window.ODC_DEMO ? ok(demoSource()) : bad(new Error("Base de demonstração vazia.")));
      sc.onerror = () => bad(new Error("Base de demonstração não encontrada (public/world/demo-pack.js)."));
      document.head.appendChild(sc);
    });
  }
  // Base completa publicada com o site (public/world/base). Cada arquivo é conferido pelo
  // SHA-256 do manifesto antes de usar; nada vai para o IndexedDB.
  const PUB = "public/world/base/";
  let pub = null;
  async function fetchBuf(path) {
    let r = await fetch(PUB + path, { cache: "no-cache" });
    if (!r.ok) throw new Error("Base completa indisponível (" + r.status + ").");
    return r.arrayBuffer();
  }
  async function loadPublic() {
    if (pub) return pub;
    let manifest;
    try {
      manifest = JSON.parse(new TextDecoder().decode(await fetchBuf("manifest.json")));
    } catch (err) {
      throw new Error("Base completa não encontrada neste endereço. Use a demonstração ou importe uma base local.");
    }
    if (manifest.kind !== "onze-da-casa/world-manifest") throw new Error("Manifesto da base completa inválido.");
    if (manifest.schemaVersion > SCHEMA) throw new Error("Base de versão mais nova que este jogo. Atualize a página.");
    let ibuf = await fetchBuf(manifest.index.path);
    if ((await sha256(ibuf)) !== manifest.index.sha256) throw new Error("Índice da base completa não confere com o manifesto. Atualize a página.");
    let index = JSON.parse(new TextDecoder().decode(ibuf));
    if (index.dataVersion !== manifest.dataVersion) throw new Error("Índice de outra versão da base. Atualize a página.");
    return (pub = { kind: "public", manifest, index });
  }
  const demoSource = () => ({ kind: "demo", manifest: ODC_DEMO.manifest, index: ODC_DEMO.index });
  async function packFor(src, season) {
    let key = src.kind + ":" + season;
    if (cache[key]) return cache[key];
    let data;
    if (src.kind === "demo") data = ODC_DEMO.packs[season];
    else if (src.kind === "public") {
      let path = src.index.packs?.[season],
        meta = (src.manifest.packs || []).find((p) => p.path === path);
      if (!path || !meta) throw new Error("A base completa não tem a temporada " + season + ".");
      let buf = await fetchBuf(path);
      if (buf.byteLength !== meta.bytes || (await sha256(buf)) !== meta.sha256) throw new Error("Pacote " + season + " não confere com o manifesto. Atualize a página.");
      data = JSON.parse(await gunzip(buf));
    } else {
      let path = src.index.packs?.[season];
      let buf = path && (await idbGet("files", path));
      if (!buf) throw new Error("Pacote da temporada " + season + " não está instalado.");
      data = JSON.parse(await gunzip(buf));
    }
    if (!data || data.kind !== "onze-da-casa/world-pack" || data.schemaVersion > SCHEMA || typeof data.editions !== "object") throw new Error("Pacote em formato desconhecido.");
    return (cache[key] = data);
  }
  // Importação: manifest.json + index.json + packs/*.odcpack.json.gz (arquivos ou pasta).
  async function importFiles(list, report) {
    let files = [...list],
      base = (f) => (f.webkitRelativePath || f.name).split("/").pop(),
      find = (n) => files.find((f) => base(f) === n);
    let mf = find("manifest.json"),
      ix = find("index.json");
    if (!mf || !ix) throw new Error("Selecione a pasta da base (ou os arquivos manifest.json, index.json e os pacotes .odcpack.json.gz).");
    let manifest = JSON.parse(await mf.text());
    if (manifest.kind !== "onze-da-casa/world-manifest") throw new Error("manifest.json não é de uma base do Manda11.");
    if (manifest.schemaVersion > SCHEMA) throw new Error("Base de versão mais nova que este jogo. Atualize a página.");
    let ibuf = await ix.arrayBuffer();
    if ((await sha256(ibuf)) !== manifest.index?.sha256) throw new Error("index.json não confere com o manifesto (arquivo alterado ou de outra versão).");
    let index = JSON.parse(new TextDecoder().decode(ibuf));
    if (index.dataVersion !== manifest.dataVersion) throw new Error("index.json é de outra versão da base.");
    let out = {},
      missing = [],
      done = 0;
    for (let p of manifest.packs || []) {
      let f = find(p.path.split("/").pop());
      if (!f) {
        missing.push(p.season);
        continue;
      }
      let buf = await f.arrayBuffer();
      if (buf.byteLength !== p.bytes || (await sha256(buf)) !== p.sha256) throw new Error(`Pacote ${p.season} não confere com o manifesto. Nada foi instalado.`);
      out[p.path] = buf;
      report?.(`Verificado ${++done} de ${manifest.packs.length}`);
    }
    if (!done) throw new Error("Nenhum pacote .odcpack.json.gz encontrado na seleção.");
    // Temporadas sem pacote somem do índice para não oferecer o que não está instalado.
    index.packs = Object.fromEntries(Object.entries(index.packs || {}).filter(([season]) => !missing.includes(season)));
    await idbReplace({ manifest, index, installedAt: new Date().toISOString(), missing }, out);
    Object.keys(cache).forEach((k) => k.startsWith("local:") && delete cache[k]);
    await loadLocal();
    return { packs: done, missing };
  }
  // ---------- estado da tela ----------
  const ui = { src: null, season: "", q: "", confed: "", sit: "play", limit: 60, ed: null, pack: null, club: null, optin: false, cq: "" };
  const modalEl = () => el("modal");
  function show(html) {
    let m = modalEl();
    m.className = "world";
    m.innerHTML = html;
    if (!m.open) m.showModal();
  }
  async function open() {
    await loadLocal();
    ui.ed = ui.pack = ui.club = null;
    home();
  }
  // Novo jogo do Manda11: vai direto para a base completa (clubes, escudos e ligas reais),
  // sem passar pela escolha de base. Se a base não carregar, cai na escolha com o erro.
  async function openPublic() {
    ui.ed = ui.pack = ui.club = null;
    show(`<small>Novo jogo</small><h1>Carregando clubes e ligas…</h1><p>Base completa com escudos atualizados. Leva alguns segundos na primeira vez.</p>`);
    try {
      useSource(await loadPublic());
    } catch (err) {
      await loadLocal();
      home(err.message);
    }
  }
  function home(msg = "") {
    let L = local,
      c = L?.index?.counts;
    show(
      `<small>Nova carreira mundial</small><h1>Escolha a base de dados</h1>${msg ? `<p class="hint"><span>${esc(msg)}</span></p>` : ""}` +
        `<section><h2>Base completa · dados reais</h2><p>Clubes e atletas reais de fontes abertas: Inglaterra e Espanha com elencos reais, Brasileirão 2026 e centenas de ligas pelo mundo. Baixa só a temporada escolhida.</p><div class="actions"><button class="primary" id="wPublic">Usar base completa</button></div></section>` +
        `<section><h2>Base local instalada</h2>${
          L
            ? `<p>Versão <b>${esc(L.manifest.dataVersion)}</b> · fonte de ${esc(String(L.manifest.asOf).slice(0, 10))} · ${Object.keys(L.index.packs || {}).length} temporadas · ${c ? `${c.editions?.real || 0} edições com dados reais, ${c.editions?.complementos || 0} com complementos` : ""}.</p><div class="actions"><button id="wUseLocal">Usar base instalada</button><button id="wImport">Atualizar base</button><button class="ghost" id="wDrop">Remover base</button></div>`
            : `<p>Opcional, para usar outra versão da base. Gere no computador (<code>python -m tools.world build</code>) e importe a pasta <code>dist/world/&lt;versão&gt;</code>. Os arquivos são conferidos pelo SHA-256 do manifesto e ficam só neste navegador.</p><div class="actions"><button id="wImport">Importar base local</button></div>`
        }<input type="file" id="wFiles" multiple accept=".json,.gz" hidden><input type="file" id="wDir" webkitdirectory hidden><p id="wHint"></p></section>` +
        `<section><h2>Base de demonstração</h2><p>Clubes e atletas 100% fictícios, para experimentar o modo mundial sem instalar nada: uma liga de 20 clubes e uma de 19 (com folgas), além de exemplos de edições somente para consulta e bloqueadas.</p><div class="actions"><button id="wDemo">Usar demonstração</button></div></section>` +
        `<div class="actions"><button class="ghost" id="wCredits">Dados e créditos</button><button class="ghost" onclick="modal.close()">Voltar</button></div>`,
    );
    let pick = () => el("wDir").click();
    if (el("wImport")) el("wImport").onclick = pick;
    el("wFiles").onchange = el("wDir").onchange = async (ev) => {
      let hint = el("wHint");
      hint.className = "";
      hint.textContent = "Conferindo arquivos…";
      try {
        let r = await importFiles(ev.target.files, (t) => (hint.textContent = t));
        home(`Base instalada: ${r.packs} temporadas.${r.missing.length ? " Faltaram: " + r.missing.join(", ") + "." : ""}`);
      } catch (err) {
        hint.className = "t-bad";
        hint.innerHTML = esc(err.message) + ' <button class="sm" id="wFilesBtn">Escolher arquivos soltos</button>';
        el("wFilesBtn").onclick = () => el("wFiles").click();
      }
    };
    if (el("wUseLocal")) el("wUseLocal").onclick = () => useSource(local);
    if (el("wDrop"))
      el("wDrop").onclick = async () => {
        await idbClear();
        local = null;
        home("Base local removida deste aparelho.");
      };
    el("wPublic").onclick = async () => {
      let b = el("wPublic");
      b.disabled = true;
      b.textContent = "Carregando…";
      try {
        useSource(await loadPublic());
      } catch (err) {
        home(err.message);
      }
    };
    el("wDemo").onclick = async () => {
      try {
        useSource(await loadDemo());
      } catch (err) {
        home(err.message);
      }
    };
    el("wCredits").onclick = credits;
  }
  function installedEditions(src) {
    return (src.index.editions || []).filter(x => src.kind !== "local" ||
      !["real","complementos"].includes(x.situation) || Object.hasOwn(src.index.packs, String(x.season).replace("/","-")));
  }
  function useSource(src) {
    ui.src = src;
    ui.confed = "";
    ui.sit = "play";
    let eds = installedEditions(src);
    let play = eds.filter((x) => x.situation === "real" || x.situation === "complementos");
    let seasons = [...new Set(eds.map((x) => x.season))].sort().reverse();
    // Temporada padrão: a mais recente com edição de dados reais.
    // Padrão: só a temporada vigente de cada liga (Brasil 2026, Europa 2026/27…), sem o histórico.
    ui.season = CUR;
    ui.q = "";
    ui.limit = 60;
    catalog();
  }
  // ---------- catálogo ----------
  // Temporada vigente: de cada competição, só a edição mais recente entre as filtradas.
  const CUR = "atual";
  function latestOnly(list) {
    let top = {};
    for (const x of list) if (!(x.competition in top) || x.startYear > top[x.competition]) top[x.competition] = x.startYear;
    return list.filter((x) => x.startYear === top[x.competition]);
  }
  function catalog() {
    let src = ui.src,
      eds = installedEditions(src);
    let seasons = [...new Set(eds.map((x) => x.season))].sort().reverse(),
      confeds = [...new Set(eds.map((x) => x.confed))].sort();
    let q = fold(ui.q).trim(),
      list = eds.filter(
        (x) =>
          (!ui.season || ui.season === CUR || x.season === ui.season) &&
          (!ui.confed || x.confed === ui.confed) &&
          (ui.sit === "all" || (ui.sit === "play" ? x.situation === "real" || x.situation === "complementos" : x.situation === ui.sit)) &&
          (!q || hit(fold([x.name, x.countryName, x.country, x.competition, x.label].join(" ")), q)),
      );
    if (ui.season === CUR) list = latestOnly(list);
    list.sort((a, b) => b.startYear - a.startYear || fold(a.countryName).localeCompare(fold(b.countryName)) || a.level - b.level || fold(a.name).localeCompare(fold(b.name)));
    let tot = { real: 0, complementos: 0, consulta: 0, bloqueada: 0 };
    (ui.season === CUR ? latestOnly(eds) : eds.filter((x) => !ui.season || x.season === ui.season)).forEach((x) => tot[x.situation]++);
    show(
      `<div class="row"><small>Nova carreira mundial · ${src.kind === "demo" ? "demonstração fictícia" : src.kind === "public" ? "base completa" : "base local " + esc(src.manifest.dataVersion)}</small><button class="sm ghost" id="wBack">Trocar base</button></div><h1>Escolha a competição</h1>` +
        `<div class="actions quickLeagues">
          ${eds.some(x=>x.country==="BRA") ? '<button id="wBrazil">Brasil</button>' : ""}
          ${eds.some(x=>x.situation==="real") ? '<button id="wReal">Elencos reais</button>' : ""}
          <button id="wClear" class="ghost">Limpar filtros</button></div>` +
        `<div class="wfilters"><input id="wQ" type="search" placeholder="Buscar país ou competição (sem acento também)" aria-label="Buscar país ou competição" value="${esc(ui.q)}">` +
        `<label class="tfield"><span>Temporada</span><select id="wSeason" aria-label="Temporada"><option value="${CUR}" ${ui.season === CUR ? "selected" : ""}>Vigente de cada liga</option><option value="" ${ui.season ? "" : "selected"}>Todas</option>${seasons.map((x) => `<option ${x === ui.season ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>` +
        `<label class="tfield"><span>Confederação</span><select id="wConfed" aria-label="Confederação"><option value="">Todas</option>${confeds.map((x) => `<option ${x === ui.confed ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>` +
        `<label class="tfield"><span>Situação</span><select id="wSit" aria-label="Situação">${[["play", "Jogáveis"], ["all", "Todas"], ["real", SIT.real[0]], ["complementos", SIT.complementos[0]], ["consulta", SIT.consulta[0]], ["bloqueada", SIT.bloqueada[0]]].map(([k, n]) => `<option value="${k}" ${k === ui.sit ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>` +
        `<p class="tip">${ui.season === CUR ? "Temporada vigente de cada liga: " : ui.season ? "Temporada " + esc(ui.season) + ": " : ""}${tot.real} com dados reais · ${tot.complementos} com complementos · ${tot.consulta} só consulta · ${tot.bloqueada} bloqueadas. ${list.length} na lista.</p>` +
        `<div class="list" id="wList">${
          list
            .slice(0, ui.limit)
            .map(
              (x) =>
                `<button class="item wrow" data-id="${esc(x.id)}"><span><span class="name">${esc(x.name || x.competition)} · ${esc(x.label)}</span><span class="meta">${esc(x.countryName)} · ${esc(x.confed)} · ${x.level}ª divisão · ${x.clubs} clubes${x.kind !== "league" ? " · " + (x.kind === "cup" ? "copa" : "continental") : ""}</span></span><span class="right">${sitChip(x.situation)}</span></button>`,
            )
            .join("") || '<p class="empty">Nada encontrado com esses filtros.</p>'
        }</div>${list.length > ui.limit ? `<div class="actions"><button id="wMore">Mostrar mais (${list.length - ui.limit})</button></div>` : ""}` +
        `<div class="actions"><button class="ghost" onclick="modal.close()">Fechar</button></div>`,
    );
    el("wBack").onclick = () => home();
    const quick = (q, sit) => {
      Object.assign(ui, { q, sit, confed:"", season:CUR, limit:60 });
      catalog();
      el("wList").scrollTop = 0;
    };
    if (el("wBrazil")) el("wBrazil").onclick = () => quick("BRA-", "play");
    if (el("wReal")) el("wReal").onclick = () => quick("", "real");
    el("wClear").onclick = () => quick("", "play");
    let qi = el("wQ");
    qi.oninput = () => {
      ui.q = qi.value;
      ui.limit = 60;
      let pos = qi.selectionStart;
      catalog();
      el("wQ").focus();
      el("wQ").setSelectionRange(pos, pos);
    };
    el("wSeason").onchange = (ev) => ((ui.season = ev.target.value), (ui.limit = 60), catalog());
    el("wConfed").onchange = (ev) => ((ui.confed = ev.target.value), (ui.limit = 60), catalog());
    el("wSit").onchange = (ev) => ((ui.sit = ev.target.value), (ui.limit = 60), catalog());
    if (el("wMore")) el("wMore").onclick = () => ((ui.limit += 120), catalog());
    el("wList").querySelectorAll(".wrow").forEach((b) => (b.onclick = () => edition(eds.find((x) => x.id === b.dataset.id))));
  }
  // ---------- edição ----------
  function ruleText(x, rule) {
    let n = x.clubs,
      legs = rule?.legs || 2,
      R = W.rounds(n, legs),
      games = (n * (n - 1) * legs) / 2;
    let out = [`${n} clubes${x.expected && x.expected !== n ? ` (esperados ${x.expected})` : ""}, ${legs === 2 ? "turno e returno" : legs + " turno(s)"}: ${R} rodadas e ${games} jogos.`];
    if (n % 2) out.push(`Número ímpar: em cada rodada um clube folga (${legs} folgas por clube na temporada).`);
    if (rule?.tiebreak) out.push("Desempate: " + rule.tiebreak.map((t) => TB[t] || t).join(", ") + ".");
    if (rule?.relegated) out.push(`Rebaixados: ${rule.relegated}.`);
    if (rule?.promoted) out.push(`Acesso direto: ${rule.promoted}${rule.promotionPlayoff ? " + 1 vaga de playoff (no jogo: o próximo colocado sobe direto)" : ""}.`);
    if (rule?.relegationPlayoff) out.push("Playoff de permanência: no jogo, simplificado (só rebaixamento direto).");
    return out;
  }
  async function edition(x) {
    ui.ed = x;
    ui.pack = null;
    ui.optin = false;
    ui.cq = "";
    let playable = x.situation === "real" || x.situation === "complementos";
    let reasons = (x.reasons || []).map((r) => `<li>${esc(r)}</li>`).join("");
    let head = `<div class="row"><small>${esc(x.countryName)} · ${esc(x.confed)}</small><button class="sm ghost" id="wBack">Voltar ao catálogo</button></div><h1>${esc(x.name || x.competition)} ${esc(x.label)}</h1><p>${sitChip(x.situation)} · corte ${esc(x.cut || "—")} · fontes: ${esc((x.sources || []).join(", "))}</p>`;
    if (!playable) {
      show(head + `<section><h2>Por que não é jogável</h2>${reasons ? `<ul>${reasons}</ul>` : "<p>Sem dados suficientes nas fontes habilitadas.</p>"}<p class="tip">O jogo não inventa participantes nem regras para completar edições oficiais.</p></section><div class="actions"><button class="ghost" id="wBack2">Voltar</button></div>`);
      el("wBack").onclick = el("wBack2").onclick = catalog;
      return;
    }
    show(head + "<p>Carregando clubes…</p>");
    el("wBack").onclick = catalog;
    let pack;
    try {
      pack = await packFor(ui.src, x.season.replace("/", "-"));
    } catch (err) {
      show(head + `<p class="t-bad">${esc(err.message)}</p><div class="actions"><button id="wBack2">Voltar</button></div>`);
      el("wBack").onclick = el("wBack2").onclick = catalog;
      return;
    }
    let ed = pack.editions[x.id];
    if (!ed) {
      show(head + `<p class="t-bad">Esta edição não está no pacote instalado.</p><div class="actions"><button id="wBack2">Voltar</button></div>`);
      el("wBack").onclick = el("wBack2").onclick = catalog;
      return;
    }
    ui.pack = pack;
    editionView(head, x, ed);
  }
  function editionView(head, x, ed) {
    let rule = ed.edition.rule,
      sq = x.squads || {},
      nb = ed.neighbours || [];
    let clubs = ed.clubs.map((c) => ({ c, pw: c.power || null })).sort((a, b) => (b.pw || 0) - (a.pw || 0));
    let q = fold(ui.cq).trim();
    let list = clubs.filter(({ c }) => !q || hit(fold(c.name + " " + (c.city || "")), q));
    let need = x.situation === "complementos";
    show(
      head +
        `<section><h2>Regulamento</h2><ul>${ruleText(x, rule)
          .map((t) => `<li>${esc(t)}</li>`)
          .join("")}</ul>${
          nb.length
            ? `<p>Divisão vizinha: ${nb.map((n) => `${esc(n.label)} (${n.relation === "lower" ? "abaixo" : "acima"}${n.sameYear ? "" : ", edição anterior mais recente"})`).join("; ")}.</p>`
            : "<p>Sem divisão vizinha nas fontes: não há acesso nem rebaixamento.</p>"
        }<p>Elencos: ${sq.playable ?? "?"} de ${x.clubs} clubes escaláveis · ${sq.players ?? "?"} atletas · ${sq.estimated ?? 0} com força estimada · ${esc(ed.edition.squadMode || "")}.</p>${
          need
            ? `<div class="hint"><span><b>Complementos nesta edição:</b> ${esc((x.reasons || []).join(" · ") || "dados parciais")}.</span></div><label class="tfield"><span><input type="checkbox" id="wOpt" ${ui.optin ? "checked" : ""}> Aceito jogar com atletas e dados gerados onde a fonte não tem</span></label>`
            : ""
        }</section>` +
        `<section><div class="row"><h2>Escolha o clube</h2><input id="wCQ" type="search" placeholder="Buscar clube" aria-label="Buscar clube" value="${esc(ui.cq)}" style="max-width:220px"></div><div class="list" id="wClubs">${list
          .map(
            ({ c, pw }) =>
              `<button class="item wclub" data-id="${esc(c.id)}" ${need && !ui.optin ? "disabled" : ""}>${K.crestSVG(cleanClub(c), 28)}<span><span class="name">${esc(txt(c.name))}</span><span class="meta">${esc(txt(c.city) || "—")} · ${c.players?.length ? c.players.length + " atletas" : "elenco gerado"}</span></span><span class="right">${pw ? ovr(Math.round(pw)) : '<span class="chip warn">gerado</span>'}</span></button>`,
          )
          .join("")}</div></section><div class="actions"><button class="ghost" id="wBack2">Voltar ao catálogo</button></div>`,
    );
    el("wBack").onclick = el("wBack2").onclick = catalog;
    if (el("wOpt")) el("wOpt").onchange = (ev) => ((ui.optin = ev.target.checked), editionView(head, x, ed));
    let ci = el("wCQ");
    ci.oninput = () => {
      ui.cq = ci.value;
      editionView(head, x, ed);
      el("wCQ").focus();
    };
    el("wClubs").querySelectorAll(".wclub").forEach((b) => (b.onclick = () => preview(x, ed, b.dataset.id, head)));
  }
  // ---------- prévia do clube ----------
  function cleanClub(c) {
    return {
      id: txt(c.id, 24),
      name: txt(c.name) || "Clube",
      short: txt(c.short, 24),
      city: txt(c.city),
      stadium: txt(c.stadium),
      capacity: int(c.capacity, 0, 250000, 0),
      founded: txt(c.founded, 10),
      colors: (Array.isArray(c.colors) ? c.colors : []).filter((v) => HEX.test(v)).slice(0, 3),
    };
  }
  function cleanPlayer(r) {
    if (!Array.isArray(r)) return null;
    let pos = "GDMA".includes(r[2]) && r[2] ? r[2] : "M";
    let att = Array.isArray(r[8]) && r[8].length === 4 ? r[8].map((v) => int(v, -25, 25, 0)) : BIAS[pos].slice();
    return [txt(r[0], 32) || "x" + W.hash(JSON.stringify(r)), txt(r[1], 40) || "Atleta", pos, int(r[3], 15, 45, 25), int(r[4], 40, 99, 62), int(r[5], 0, 99, 0), String(r[6] || "").replace(/[^a-z]/g, "").slice(0, 6), String(r[7] || "").replace(/[^a-z]/g, "").slice(0, 3), att];
  }
  const LEVEL_BASE = { 1: 70, 2: 64, 3: 60, 4: 57, 5: 54 };
  // Elenco gerado (complemento) para clube sem atletas na fonte: determinístico pelo clube.
  function genRoster(c, level, have = []) {
    let rand = W.rng(W.hash("elenco:" + c.id)),
      base = c.power || LEVEL_BASE[level] || 56,
      out = have.slice(),
      used = new Set(out.map((r) => r[1]));
    let want = "GGGDDDDDDDMMMMMMMAAAAA";
    let count = (p) => out.filter((r) => r[2] === p).length;
    for (let n = 0; out.length < 22 || count("G") < 2; n++) {
      let pos = count("G") < 2 ? "G" : want[n % want.length];
      if (out.length >= 22 && pos !== "G") continue;
      let name;
      for (let t = 0; t < 20 && (!name || used.has(name)); t++) name = POOL[Math.floor(rand() * POOL.length)] + " " + SUR[Math.floor(rand() * SUR.length)];
      used.add(name);
      out.push([`g${c.id}-${n}`, name, pos, 18 + Math.floor(rand() * 16), Math.round(base - 6 + rand() * 10), 0, "g", "", BIAS[pos].map((b) => b + Math.floor(rand() * 9) - 4)]);
      if (n > 80) break;
    }
    return out;
  }
  function rosterOf(c, level) {
    let pl = (Array.isArray(c.players) ? c.players : []).map(cleanPlayer).filter(Boolean);
    let gk = pl.filter((r) => r[2] === "G").length;
    if (pl.length >= 18 && gk >= 2) return { list: pl, gen: 0 };
    let all = genRoster({ ...c, power: c.power || (pl.length ? rosterPower(pl) : null) }, level, pl);
    return { list: all, gen: all.length - pl.length };
  }
  const budgetOf = (power, cap) => clamp(Math.round(900 + (power - 60) * 70 + (cap || 15000) / 80), 600, 4500);
  function preview(x, ed, cid, head) {
    let raw = ed.clubs.find((c) => c.id === cid),
      c = cleanClub(raw),
      { list, gen } = rosterOf(raw, x.level);
    let pw = rosterPower(list),
      rank = ed.clubs.map((o) => o.power || rosterPower(rosterOf(o, x.level).list)).filter((v) => v > pw).length + 1,
      n = ed.clubs.length;
    let diff = rank <= Math.ceil(n * 0.2) ? ["Favorito ao título", "ok"] : rank <= Math.ceil(n * 0.6) ? ["Meio de tabela", ""] : ["Luta contra o rebaixamento", "bad"];
    let kits = K.kitsFor(c),
      cnt = (p) => list.filter((r) => r[2] === p).length,
      needs = [["G", 2, "goleiros"], ["D", 6, "defensores"], ["M", 6, "meias"], ["A", 4, "atacantes"]].filter(([p, m]) => cnt(p) < m).map(([p, m, nm]) => `${nm} (${cnt(p)}/${m})`);
    let top = list.slice().sort((a, b) => b[4] - a[4]);
    let est = list.filter((r) => r[6].includes("e")).length;
    show(
      `<div class="row"><small>${esc(x.name || x.competition)} ${esc(x.label)}</small><button class="sm ghost" id="wBack">Outros clubes</button></div>` +
        `<div class="club">${K.crestSVG(c, 56)}<div><small>${esc(c.city || "—")}${c.founded ? " · fundado em " + esc(c.founded) : ""}</small><h1>${esc(c.name)}</h1></div><div class="kchips"><span class="chip ${diff[1]}">${diff[0]}</span><span class="chip">Força ${Math.round(pw)} · ${rank}º de ${n}</span></div></div>` +
        `<section><h2>Estádio e finanças</h2><p>${esc(c.stadium || "Estádio não informado na fonte")}${c.capacity ? " · " + c.capacity.toLocaleString("pt-BR") + " lugares" : ""}. Orçamento inicial no jogo: <b>${short(budgetOf(pw, c.capacity))}</b> (estimado pela força e pela capacidade; a fonte não traz finanças).</p></section>` +
        `<section><h2>Uniformes e escudo (gerados)</h2><div class="kits">${[kits.home, kits.away, kits.third, kits.gk].map((k) => `<span class="wkit">${K.kitSVG(k, 10, 40)}<small>${k.name}</small></span>`).join("")}</div><p class="tip">Escudo e uniformes são desenhos originais a partir das cores da fonte${c.colors.length ? "" : " (sem cores na fonte: paleta do jogo)"}. Nenhuma marca é reproduzida.</p></section>` +
        `<section><h2>Elenco · ${list.length} atletas</h2><p>${gen ? `<b class="t-fair">${gen} gerados</b> para completar o mínimo. ` : ""}${est ? `${est} com força estimada (sem valor de mercado nem nota na fonte). ` : ""}${needs.length ? "Carências: " + needs.join(", ") + "." : "Elenco completo por posição."}</p><table><tr><th>Pos</th><th>Atleta</th><th>Idade</th><th>Força</th></tr>${top
          .slice(0, 18)
          .map((r) => `<tr><td>${role[r[2]]}</td><td>${esc(r[1])}${r[6].includes("g") ? " <small>(gerado)</small>" : r[6].includes("l") ? " <small>(emprestado)</small>" : ""}</td><td>${r[3]}${r[6].includes("a") ? "*" : ""}</td><td>${r[4]}${r[6].includes("e") ? "*" : ""}</td></tr>`)
          .join("")}</table>${top.length > 18 ? `<p class="tip">+ ${top.length - 18} no elenco. * estimado.</p>` : ""}</section>` +
        `<section><h2>Técnico</h2><input id="wCoach" maxlength="24" aria-label="Nome do técnico" placeholder="Seu nome de técnico" value="${esc(e.coach || "")}"><p class="tip">A carreira clássica fica guardada à parte e continua disponível em Clube → Modos de jogo.</p></section>` +
        `<div class="actions"><button class="primary" id="wStart">Assumir o ${esc(c.name)}</button><button class="ghost" id="wBack2">Voltar</button></div><p id="wStartHint"></p>`,
    );
    el("wBack").onclick = el("wBack2").onclick = () => editionView(head, x, ed);
    el("wStart").onclick = () => {
      let name = cleanName(el("wCoach").value) || "Professor";
      try {
        let save = buildSave(ui.src, ui.pack, x, ed, cid, { coach: name });
        commit(save);
      } catch (err) {
        el("wStartHint").className = "t-bad";
        el("wStartHint").textContent = err.message;
      }
    };
  }
  // ---------- carreira ----------
  function buildSave(src, pack, x, ed, cid, opts = {}) {
    let E = ed.edition,
      rule = E.rule || { legs: 2, tiebreak: ["points", "gd", "gf", "lot"] };
    let nbs = ed.neighbours || [],
      nb = nbs.find((n) => n.sameYear && n.relation === "upper") || nbs.find((n) => n.sameYear) || nbs.find((n) => n.relation === "upper") || nbs[0] || null;
    let clubs = {},
      rosters = {},
      keyOf = {},
      k = 0,
      gens = 0;
    function add(c, level) {
      if (keyOf[c.id] != null) return keyOf[c.id];
      let kk = k++,
        r = rosterOf(c, level),
        cc = cleanClub(c);
      if (r.gen) cc.gen = r.gen;
      gens += r.gen;
      keyOf[c.id] = kk;
      clubs[kk] = cc;
      rosters[kk] = r.list;
      return kk;
    }
    let mine = ed.clubs.map((c) => add(c, x.level));
    let other = nb ? nb.clubs.filter((c) => keyOf[c.id] == null).map((c) => add(c, x.level + (nb.relation === "lower" ? 1 : -1))) : [];
    let me = keyOf[cid];
    if (me == null) throw new Error("Clube não encontrado nesta edição.");
    let div = nb && nb.relation === "upper" ? 2 : 1;
    let swap = nb ? (div === 1 ? rule.relegated || 0 : (rule.promoted || 0) + (rule.promotionPlayoff ? 1 : 0)) : 0;
    swap = Math.min(swap, Math.floor(Math.min(mine.length, other.length) / 2));
    let perm = [me, ...mine.filter((v) => v !== me)],
      power = perm.map((v) => rosterPower(rosters[v])),
      opow = other.map((v) => rosterPower(rosters[v]));
    let squad = rosters[me].map(fromPack);
    delete rosters[me];
    // Números únicos de camisa.
    let used = new Set();
    squad.forEach((p) => {
      if (!p.num || used.has(p.num)) p.num = undefined;
      else used.add(p.num);
    });
    squad.forEach((p) => {
      if (!p.num) {
        let n = 1;
        while (used.has(n)) n++;
        p.num = n;
        used.add(n);
      }
    });
    let range = (a) => [Math.max(45, Math.floor(Math.min(...a)) - 2), Math.min(95, Math.ceil(Math.max(...a)) + 2)];
    let compName = txt(E.name || x.name || E.competition, 60),
      nbName = nb ? txt(nb.name || nb.competition, 60) : "";
    let divs = { [div]: { name: compName, short: `${x.level}ª divisão`, code: E.competition } };
    if (nb) divs[3 - div] = { name: nbName || "Divisão vizinha", short: `${nb.level || x.level + (nb.relation === "lower" ? 1 : -1)}ª divisão`, code: nb.competition };
    let cap = clubs[me].capacity,
      pw = rosterPower(squad.map(toPack));
    let seed = opts.seed ?? W.hash(`${E.id}:${cid}:${opts.coach || ""}`);
    let year = +E.startYear;
    let d = {
      version: SAVE_VERSION,
      year,
      cash: budgetOf(pw, cap),
      plan: 0,
      tac: baseTac(),
      history: [],
      squad,
      market: [],
      world: {
        v: 1,
        source: src.kind,
        dataVersion: txt(src.manifest.dataVersion, 60),
        asOf: txt(src.manifest.asOf, 24),
        edition: E.id,
        competition: E.competition,
        label: `${E.competition} ${txt(E.label, 12)}`,
        country: txt(x.countryName),
        situation: x.situation,
        situationLabel: SIT[x.situation][0],
        approximations: (E.approximations || []).map((t) => txt(t, 200)),
        cut: txt(E.cut || x.cut, 10),
        rule: { legs: rule.legs || 2, tiebreak: (rule.tiebreak || []).filter((t) => TB[t]), teams: mine.length },
        swap,
        neighbourNote: nb && !nb.sameYear ? "A divisão vizinha usa a edição anterior mais recente das fontes" : "",
        divs,
        clubs,
        rosters,
        seed,
        squadMax: Math.max(22, Math.min(40, squad.length + 3)),
        range: { [div]: range(power), [3 - div]: other.length ? range(opow) : [50, 90] },
        generated: gens,
      },
      extra: {
        ...baseExtra(),
        newsSeen: NEWS_VER,
        coach: opts.coach || "Professor",
        perm,
        power,
        div,
        other: { ids: other, power: opow },
        cup: [],
        cards: {},
        pickPending: 1,
        news: [],
      },
    };
    career(d);
    d.extra.news = [
      `${d.extra.coach} assume o ${clubs[me].name} em ${compName} ${txt(E.label, 12)}.`,
      `Base ${d.world.dataVersion} · ${d.world.situationLabel} · elencos de ${d.world.cut}.${gens ? ` ${gens} atletas gerados para completar elencos.` : ""}`,
    ];
    return d;
  }
  function commit(d) {
    let raw = JSON.stringify(d);
    try {
      let cur = localStorage.getItem(WORLD_KEY);
      if (cur) localStorage.setItem(WORLD_KEY + ".bak", cur);
      // Guarda a carreira em andamento do modo atual antes de trocar.
      if (!s.world) writeSave();
      localStorage.setItem(WORLD_KEY, raw);
      if (localStorage.getItem(WORLD_KEY) !== raw) throw new Error("leitura divergente");
      localStorage.setItem(MODE_KEY, "mundo");
    } catch (err) {
      throw new Error("Sem espaço no navegador para gravar a carreira mundial (" + err.message + ").");
    }
    location.reload();
  }
  // ---------- dados e créditos ----------
  async function credits() {
    await loadLocal();
    await loadPublic().catch(() => null);
    let demo = window.ODC_DEMO ? demoSource() : null;
    let srcs = [pub, local, demo].filter(Boolean);
    let w = s.world;
    show(
      `<small>Dados e créditos</small><h1>De onde vêm os dados</h1>` +
        (w
          ? `<section><h2>Carreira atual</h2><p>${esc(w.label)} · ${esc(w.situationLabel)} · base ${esc(w.dataVersion)} · elencos de ${esc(w.cut)}.</p>${w.approximations.length ? `<ul>${w.approximations.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}<p class="tip">Escudos e uniformes são gerados pelo jogo. Força dos atletas: média de valor de mercado e nota da fonte, ajustada por idade (1 a 99); sem dado, estimada pela mediana do clube e marcada com *.</p></section>`
          : "") +
        `<section><h2>Situações das edições</h2><ul><li>${sitChip("real")} participantes, calendário e elencos das fontes.</li><li>${sitChip("complementos")} faltam dados (elencos, regras ou resultados); o jogo gera o que falta e avisa antes.</li><li>${sitChip("consulta")} formato ainda não suportado ou dados insuficientes; aparece só para leitura.</li><li>${sitChip("bloqueada")} licença incerta ou fonte não autorizada.</li></ul></section>` +
        (srcs.length
          ? srcs
              .map(
                (x) =>
                  `<section><h2>${x.kind === "demo" ? "Base de demonstração" : x.kind === "public" ? "Base completa" : "Base local"} · ${esc(x.manifest.dataVersion)}</h2>${x.manifest.notice ? `<p class="tip">${esc(x.manifest.notice)}</p>` : ""}<ul>${(x.manifest.credits || []).map((c) => `<li><b>${esc(c.name)}</b> · ${esc(c.license || "")}${c.version ? " · " + esc(c.version) : ""}${c.url ? ` · <code>${esc(c.url)}</code>` : ""}${c.attribution ? "<br><small>" + esc(c.attribution) + "</small>" : ""}</li>`).join("")}</ul></section>`,
              )
              .join("")
          : "<section><p>Nenhuma base carregada neste aparelho.</p></section>") +
        `<section><h2>Jogo</h2><p>Manda11 · código MIT. Ligas clássicas, clubes, escudos e atletas do modo clássico são fictícios.</p></section><div class="actions">${w ? "" : '<button id="wOpen">Nova carreira mundial</button>'}<button class="ghost" onclick="modal.close()">Fechar</button></div>`,
    );
    if (el("wOpen")) el("wOpen").onclick = open;
  }
  // API para testes automatizados (mesmo fluxo da tela, sem cliques).
  async function quickStart({ demo = true, season, edition: eid, club, coach = "Teste", seed } = {}) {
    let src = demo === "public" ? await loadPublic() : demo ? await loadDemo() : await loadLocal();
    if (!src) throw new Error("sem base");
    let x = src.index.editions.find((v) => v.id === eid || (v.competition === eid && (!season || v.season === season)));
    let pack = await packFor(src, x.season.replace("/", "-"));
    let ed = pack.editions[x.id];
    let cid = club ? (ed.clubs.find((c) => c.id === club || c.name === club) || ed.clubs[0]).id : ed.clubs[0].id;
    let d = buildSave(src, pack, x, ed, cid, { coach, seed });
    return d;
  }
  window.ODCWorldUI = { open, openPublic, credits, home, importFiles, loadDemo, loadLocal, loadPublic, packFor, buildSave, commit, quickStart, rosterOf, cleanClub };
  // O jogo já renderizou antes deste arquivo: redesenha para mostrar os botões do modo mundial.
  try {
    render();
  } catch {}
})();
