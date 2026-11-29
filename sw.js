// Guarda la app en el celular para que abra sin internet.
// La página se busca primero en internet para que los cambios se vean enseguida;
// sin señal, abre la copia guardada.
// Si algún día se cambia la app, sube este número (ss-calc-v4, ss-calc-v5...).
const CACHE = 'ss-calc-v3';
const FILES = [
  './',
  './index.html',
  './oms.json',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((u) => new Request(u, { cache: 'reload' }))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function timeout(ms) {
  return new Promise((resolve) => setTimeout(() => resolve(null), ms));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameSite = url.origin === self.location.origin;
  const fonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!sameSite && !fonts) return;

  // Tipografías: primero lo guardado
  if (fonts) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const saved = await cache.match(req);
      if (saved) return saved;
      try {
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      } catch (err) {
        return Response.error();
      }
    })());
    return;
  }

  const isPage = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html');

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = isPage ? './index.html' : req;
    const fresh = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
      if (res && res.ok) cache.put(key, res.clone());
      return res;
    });
    const saved = await cache.match(key, { ignoreSearch: true });

    if (isPage) {
      // Página: internet primero (máximo 4 segundos); sin señal, la copia guardada
      try {
        const res = await Promise.race([fresh, timeout(4000)]);
        if (res && res.ok) return res;
      } catch (err) { /* sin señal */ }
      event.waitUntil(fresh.catch(() => {}));
      return saved || (await fresh.catch(() => Response.error()));
    }

    // Tablas OMS e íconos: lo guardado al instante y se actualiza en segundo plano
    if (saved) {
      event.waitUntil(fresh.catch(() => {}));
      return saved;
    }
    try {
      return await fresh;
    } catch (err) {
      return Response.error();
    }
  })());
});
