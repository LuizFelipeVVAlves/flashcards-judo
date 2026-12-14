// Service worker: permite instalar como app e guarda os arquivos no aparelho.
// - Código e catálogo (HTML/JS/CSS): rede primeiro, cache se estiver sem internet
//   → atualizações publicadas chegam sozinhas.
// - Fotos e ícones: cache primeiro → abrem na hora depois da primeira vez.
// Ao regerar as fotos com o mesmo nome de arquivo, aumente VERSAO para renová-las.
const VERSAO = "v1";
const CACHE_APP = `judo-app-${VERSAO}`;
const CACHE_FOTOS = `judo-fotos-${VERSAO}`;

const APP = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "data/golpes.js",
  "manifest.webmanifest",
  "icones/icone-192.png",
  "icones/favicon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE_APP).then((c) => c.addAll(APP)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(
        chaves.filter((k) => k !== CACHE_APP && k !== CACHE_FOTOS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  const caminho = new URL(req.url).pathname;
  const ehFoto = caminho.includes("/imagens/") || caminho.includes("/icones/");
  e.respondWith(ehFoto ? cachePrimeiro(req) : redePrimeiro(req));
});

async function cachePrimeiro(req) {
  const cache = await caches.open(CACHE_FOTOS);
  const salvo = await cache.match(req);
  if (salvo) return salvo;
  const resp = await fetch(req);
  if (resp.ok) cache.put(req, resp.clone());
  return resp;
}

async function redePrimeiro(req) {
  const cache = await caches.open(CACHE_APP);
  try {
    const resp = await fetch(req);
    if (resp.ok) cache.put(req, resp.clone());
    return resp;
  } catch (err) {
    const salvo = await cache.match(req, { ignoreSearch: true });
    if (salvo) return salvo;
    throw err;
  }
}
