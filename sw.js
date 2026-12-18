// Service worker do Manda11: o jogo abre sem internet depois da primeira visita.
// Rede primeiro (sempre a versão publicada, sem misturar arquivos de versões diferentes);
// cache só quando não há conexão.
// O ranking online (Supabase) nunca passa pelo cache.
const CACHE = "onze-v16";
const SHELL = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "src/central.css",
  "src/home.css",
  "src/central.js",
  "src/sfx.js",
  "src/motion.js",
  "src/tv.js",
  "src/market.js",
  "src/bids.js",
  "src/contracts.js",
  "src/sim.js",
  "src/comps.js",
  "src/career.js",
  "src/press.js",
  "src/online.js",
  "src/sync.js",
  "src/pwa.js",
  "src/ponte.js",
  "src/home.js",
  "src/world/engine.js",
  "src/world/kits.js",
  "src/world/world.js",
  "src/world/globe.js",
  "public/icons/icon-192.png",
  "public/icons/icon-512.png",
  "public/icons/favicon-48.png",
  "public/brand/manda11-horizontal.png",
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (ev) => {
  const req = ev.request,
    url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  // Rede primeiro para tudo: a página e os scripts sempre vêm da mesma versão publicada.
  // Sem internet, usa a última cópia guardada.
  const key = req.mode === "navigate" ? "index.html" : req;
  // cache "no-cache": confere com o servidor (ETag) em vez de usar a cópia do cache HTTP do
  // navegador, que no GitHub Pages vale 10 minutos e misturava index.html novo com scripts velhos.
  ev.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(key, copy));
        }
        return res;
      })
      .catch(() => caches.match(key).then((hit) => hit || caches.match(req, { ignoreSearch: true }))),
  );
});
