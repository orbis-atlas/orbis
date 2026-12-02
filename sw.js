/* ORBIS · service worker: funciona sin conexión y se actualiza solo.
   - Archivos de la app y datos: se sirven de la caché al instante y se renuevan en segundo plano.
   - Noticias: primero la red (para tener lo último) y, sin conexión, la última copia guardada.
   - Wikipedia, la IA y otros orígenes pasan directos, salvo las fuentes tipográficas, que se guardan. */
const CACHE = "orbis-v10";
const BASE = ["./", "index.html", "css/app.css", "js/app.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png",
  "data/world.json", "data/actores.json", "data/lugares.json", "data/vinculos.json", "data/eventos.json", "data/teorias.json", "data/paises.json", "data/bloqueos.json", "data/armas.json", "data/campanas.json", "data/musica.json", "data/noticias.json"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("orbis-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET") return;
  const fuente = u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com";
  if (u.origin !== location.origin && !fuente) return;
  if (u.origin === location.origin && !u.pathname.startsWith(new URL("./", self.registration.scope).pathname)) return;

  if (u.pathname.endsWith("/data/noticias.json")){
    e.respondWith(fetch(r).then(res => { if (res.ok) caches.open(CACHE).then(c => c.put(u.pathname, res.clone())); return res; })
      .catch(() => caches.match(u.pathname)));
    return;
  }
  // el resto: caché al instante y actualización en segundo plano
  e.respondWith(caches.open(CACHE).then(async c => {
    const clave = r.mode === "navigate" ? "./" : r;
    const guardada = await c.match(clave, {ignoreSearch: r.mode === "navigate"});
    const red = fetch(r).then(res => { if (res.ok || res.type === "opaque") c.put(clave, res.clone()); return res; }).catch(() => null);
    if (guardada){ e.waitUntil(red); return guardada; }
    return (await red) || new Response("Sin conexión", {status: 503});
  }));
});
