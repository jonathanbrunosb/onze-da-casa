// Extensão independente. A carreira e o placar continuam sob controle do jogo.
(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const panel = document.createElement("dialog");
  panel.id = "hub";
  panel.setAttribute("aria-labelledby","hubTitle");
  panel.addEventListener("close", () => { if (!panel.open) panel.remove(); });
  function show(title, body) {
    panel.innerHTML = '<div class="row"><small>Onze da Casa</small><button id="hubClose" class="ghost">Fechar</button></div>' +
      '<h1 id="hubTitle"></h1>' + body + '<p role="status" id="hubStatus"></p>';
    panel.querySelector("#hubTitle").textContent = title;
    panel.querySelector("#hubClose").onclick = () => panel.close();
    document.body.append(panel);
    panel.showModal();
  }

  const day = () => new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Maceio", year:"numeric", month:"2-digit", day:"2-digit"
  }).format(new Date()).replace(/-/g, "");
  const key = "onze.desafio.diario.v1";
  function record(code) {
    try {
      const data = JSON.parse(localStorage.getItem(key));
      if (data?.code === code && [data.goals,data.against,data.tries].every(Number.isSafeInteger)) return data;
    } catch {}
    return null;
  }
  function refresh() {
    const best = record(day());
    get("daily").querySelector("span").textContent = best ? "Melhor: " + best.goals + " × " + best.against : "Partida rápida";
  }
  function start(code) {
    panel.close();
    play(true, "challenge", code);
    const game = get("modal");
    const finish = new MutationObserver(() => {
      if (!get("back") || !get("score")) return;
      finish.disconnect();
      const [goals,against] = get("score").textContent.split("×").map(Number);
      if (![goals,against].every(Number.isInteger)) return;
      const prior = record(code);
      const improved = !prior || goals-against > prior.goals-prior.against ||
        (goals-against === prior.goals-prior.against && goals > prior.goals);
      const best = improved ? {code,goals,against} : prior;
      best.tries = (prior?.tries || 0)+1;
      const message = document.createElement("p");
      message.textContent = (improved ? "Melhor marca do dia" : "Seu melhor hoje") +
        " · " + best.goals + " × " + best.against + " · Tentativa " + best.tries;
      try { localStorage.setItem(key,JSON.stringify(best)); refresh(); }
      catch { message.textContent = "Placar diário não salvo neste dispositivo."; }
      get("controls").before(message);
    });
    finish.observe(get("controls"), {childList:true});
    game.addEventListener("close", () => finish.disconnect(), {once:true});
  }
  get("daily").onclick = () => {
    const code = day(), best = record(code);
    show("Desafio do dia", '<small>Código ' + code + ' · 00h de Brasília</small>' +
      '<div class="metric">' + (best ? best.goals + " × " + best.against : "76 × 76") + '</div>' +
      '<p>' + (best ? "Melhor placar em " + best.tries + " tentativa(s)." : "Forças iguais. Você comanda o time da esquerda.") +
      ' Vença pelo maior saldo de gols. Em caso de empate, vale quem marcar mais.</p>' +
      '<p class="note">Mude a postura durante a partida. O resultado não afeta sua carreira. Ao final, compartilhe o placar para desafiar um amigo com o mesmo código.</p>' +
      '<div class="actions"><button id="startDaily" class="primary">Jogar agora</button><button id="invite">Convidar amigo</button></div>');
    get("startDaily").onclick = () => start(code);
    get("invite").onclick = () => {
      const url = location.protocol === "file:" ? "https://onze-da-casa.jonathanbezerra.com.br/?desafio=" + code : link(code);
      const text = "Onze da Casa • " + (best ? "Supere meu " + best.goals + " × " + best.against : "Duelo de técnicos") + " • " + url;
      get("hubStatus").textContent = text;
      if (navigator.share) navigator.share({text}).catch(() => {});
      else navigator.clipboard?.writeText(text).then(() => get("hubStatus").textContent = "Convite copiado.").catch(() => {});
    };
  };
  refresh();
  window.addEventListener("focus", refresh);

  get("brief").onclick = () => {
    const xi = s.squad.slice(0,11), slots = positions();
    const tired = xi.filter(p => p.energy < 70), absent = xi.filter(out);
    const wrong = xi.filter((p,i) => p.pos !== slots[i][2]);
    const energy = Math.round(xi.reduce((n,p) => n+p.energy,0)/xi.length);
    show("Antes do apito", '<div class="facts">' +
      [["Energia média",energy+"%"],["Cansados",tired.length],["Fora de posição",wrong.length],["Desfalques",absent.length]]
        .map(([label,value]) => '<div><b>'+value+'</b>'+label+'</div>').join("") +
      '</div><div id="advice"></div><div class="actions"><button id="focusLine" class="primary">Ver escalação</button><button id="focusGame">Ver rodada</button></div>');
    const tips = [
      [absent,"Substitua os titulares indisponíveis"],
      [wrong,"Revise a posição destes jogadores"],
      [tired,"Considere poupar quem está abaixo de 70%"]
    ];
    for (const [list,label] of tips) if (list.length) {
      const p = document.createElement("p");
      p.textContent = label + " — " + list.map(a=>a.name).join(", ");
      get("advice").append(p);
    }
    if (!get("advice").childElementCount) get("advice").textContent = "Onze disponíveis, em suas posições e com pelo menos 70% de energia.";
    const go = el => { panel.close(); el?.scrollIntoView({block:"center"}); };
    get("focusLine").onclick = () => go(document.querySelector(".squad .player"));
    get("focusGame").onclick = () => go(document.querySelector(".vs") || document.querySelector(".layout aside .fixture:last-of-type"));
  };

  async function unpack(file) {
    if (file.size > 48*1024*1024) throw Error("Pacote acima de 48 MB. Use a importação por pasta.");
    const data = JSON.parse(await file.text());
    if (data.format !== "odc-mobile-1") throw Error("Escolha o arquivo .odc.json gerado para o celular.");
    const files = Object.entries(data.files).map(([name,b64]) => {
      if (!/^(manifest\.json|index\.json|[\w-]+\.odcpack\.json\.gz)$/.test(name)) throw Error("Arquivo inesperado.");
      const raw = atob(b64);
      const bytes = new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++) bytes[i] = raw.charCodeAt(i);
      return new File([bytes], name);
    });
    const m = JSON.parse(await files.find(f=>f.name==="manifest.json").text());
    const available = new Set(files.map(f=>f.name));
    if (!m.packs.length || m.packs.some(p=>!available.has(p.path.split("/").pop()))) throw Error("Pacote incompleto.");
    return files;
  }
  get("atlas").onclick = async () => {
    show("Carreira mundial", '<p id="installed">Consultando este dispositivo…</p>' +
      '<div class="actions"><button id="catalogue" class="primary">Escolher liga</button><button id="installOne">Instalar arquivo</button></div>' +
      '<input type="file" id="oneFile" accept=".json,application/json" hidden>' +
      '<p class="note">Para jogar com dados locais, selecione seu arquivo .odc.json. A instalação substitui a base deste navegador e preserva as carreiras salvas. Use apenas arquivos de confiança.</p>');
    const status = get("hubStatus"), info = get("installed"), picker = get("oneFile");
    const browse = get("catalogue"), install = get("installOne");
    const api = window.ODCWorldUI;
    if (!api) { info.textContent = "Módulo mundial indisponível."; install.disabled = browse.disabled = true; return; }
    browse.onclick = async () => {
      panel.close();
      await api.open();
      get("wUseLocal")?.click();
    };
    install.onclick = () => picker.click();
    picker.onchange = async () => {
      const f = picker.files[0];
      if (!f) return;
      picker.value = "";
      if (!confirm("Instalar esta base no lugar da anterior neste navegador?")) return;
      install.disabled = browse.disabled = true;
      status.textContent = "Conferindo a base…";
      try {
        const result = await api.importFiles(await unpack(f), text => status.textContent = text);
        info.textContent = result.packs + " temporadas instaladas. Escolha uma liga para começar.";
        status.textContent = "Base verificada e instalada.";
      } catch (err) { status.textContent = "Falha ao instalar. " + err.message; }
      finally { install.disabled = browse.disabled = false; }
    };
    try {
      const local = await api.loadLocal();
      info.textContent = local ? Object.keys(local.index.packs).length + " temporadas disponíveis neste dispositivo." :
        "Experimente as ligas fictícias ou instale sua base mundial.";
    } catch { info.textContent = "Armazenamento local indisponível. Experimente a demonstração."; }
  };
})();
