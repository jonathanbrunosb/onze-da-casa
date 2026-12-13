// Sons da partida assistida: torcida no gol e apitos do árbitro.
// Tudo sintetizado com Web Audio, sem arquivos de áudio (nada a licenciar, nada a baixar).
// A preferência fica no localStorage deste aparelho, fora do save.
(function () {
  "use strict";
  const KEY = "onzeCasaSom";
  let ctx = null,
    master = null,
    noise = null;
  const played = [];
  const on = () => {
    try {
      return localStorage.getItem(KEY) !== "0";
    } catch {
      return true;
    }
  };
  // Cria (ou retoma) o contexto de áudio. Chamar a partir de um toque do jogador,
  // porque o navegador só libera som depois de um gesto.
  // iPhone: o contexto fica "interrupted" (não "suspended") depois de bloquear a tela,
  // trocar de app ou receber ligação, e só volta com resume() dentro de um toque.
  // Sem a sessão "playback", o Safari também silencia o Web Audio na chave de silencioso.
  function unlock() {
    if (!on()) return null;
    let AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback";
    } catch {}
    try {
      if (ctx && ctx.state === "closed") ctx = master = noise = null;
      if (!ctx) {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.8;
        let comp = ctx.createDynamicsCompressor();
        master.connect(comp).connect(ctx.destination);
      }
      if (ctx.state !== "running") {
        let r = ctx.resume();
        if (r && r.catch) r.catch(() => {});
        // Safari antigo só libera de vez depois de tocar algo dentro do gesto.
        let src = ctx.createBufferSource();
        src.buffer = ctx.createBuffer(1, 1, 22050);
        src.connect(ctx.destination);
        src.start(0);
      }
    } catch {
      ctx = null;
    }
    return ctx;
  }
  // Qualquer toque retoma um contexto que o sistema pausou no meio da carreira.
  function wake() {
    if (ctx && ctx.state !== "running" && on()) unlock();
  }
  ["pointerdown", "touchend", "click", "keydown"].forEach((t) => document.addEventListener(t, wake, { capture: true, passive: true }));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) wake();
  });
  function noiseBuffer() {
    if (noise) return noise;
    let len = ctx.sampleRate * 4,
      buf = ctx.createBuffer(1, len, ctx.sampleRate),
      d = buf.getChannelData(0),
      b0 = 0,
      b1 = 0,
      b2 = 0;
    // Ruído rosa aproximado (filtro de Paul Kellet, versão econômica): soa como multidão.
    for (let i = 0; i < len; i++) {
      let w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }
    return (noise = buf);
  }
  // Um apito: tom agudo com o "trinado" da bolinha do apito (modulação rápida).
  function blow(at, dur, vol = 0.32) {
    let o = ctx.createOscillator(),
      lfo = ctx.createOscillator(),
      depth = ctx.createGain(),
      g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = 2950;
    lfo.frequency.value = 34;
    depth.gain.value = 160;
    lfo.connect(depth).connect(o.frequency);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.02);
    g.gain.setValueAtTime(vol, at + dur - 0.05);
    g.gain.linearRampToValueAtTime(0, at + dur);
    o.connect(g).connect(master);
    o.start(at);
    lfo.start(at);
    o.stop(at + dur + 0.02);
    lfo.stop(at + dur + 0.02);
  }
  function mark(kind) {
    played.push(kind);
    if (played.length > 50) played.shift();
  }
  // Intervalo: dois apitos curtos e um longo. Fim de jogo: dois curtos e um bem longo.
  function whistle(kind) {
    mark("apito-" + kind);
    if (!unlock()) return;
    let t = ctx.currentTime + 0.05;
    if (kind === "fim") {
      blow(t, 0.28);
      blow(t + 0.42, 0.28);
      blow(t + 0.84, 1.5);
    } else {
      blow(t, 0.3);
      blow(t + 0.45, 0.9);
    }
  }
  // Grito da torcida: ruído filtrado que cresce e se espalha. Gol do seu time soa mais
  // alto e mais longo; gol do rival, um grito menor da torcida visitante.
  function crowd(mine = true) {
    mark(mine ? "torcida" : "torcida-rival");
    if (!unlock()) return;
    let t = ctx.currentTime + 0.02,
      dur = mine ? 4.2 : 2.2,
      peak = mine ? 0.9 : 0.35;
    [
      [420, 0.8],
      [900, 1.1],
      [1700, 1.6],
    ].forEach(([f, q], i) => {
      let src = ctx.createBufferSource(),
        bp = ctx.createBiquadFilter(),
        g = ctx.createGain(),
        sway = ctx.createOscillator(),
        swayG = ctx.createGain();
      src.buffer = noiseBuffer();
      src.loop = true;
      bp.type = "bandpass";
      bp.frequency.value = f;
      bp.Q.value = q;
      // Oscilação lenta do volume: a multidão "respira" durante o grito.
      sway.frequency.value = 2.5 + i * 1.3;
      swayG.gain.value = peak * 0.12;
      sway.connect(swayG).connect(g.gain);
      let p = peak * (i === 1 ? 1 : 0.7);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(p, t + 0.35 + i * 0.08);
      g.gain.setValueAtTime(p, t + dur * 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp).connect(g).connect(master);
      src.start(t, Math.random() * 3);
      sway.start(t);
      src.stop(t + dur + 0.05);
      sway.stop(t + dur + 0.05);
    });
  }
  function set(v) {
    try {
      localStorage.setItem(KEY, v ? "1" : "0");
    } catch {}
    if (v) unlock();
    else if (ctx && ctx.state === "running") ctx.suspend();
  }
  window.ODCSfx = { unlock, whistle, crowd, on, set, played };
})();
