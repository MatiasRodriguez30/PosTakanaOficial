// La app sin internet. Cada compilación guarda TODOS sus archivos en un caché
// propio (vite.config.js completa VERSION y ARCHIVOS), así una versión nunca se
// mezcla con otra. La versión nueva espera a que la app la active (src/pwa.js):
// no recarga en el medio de una venta. /api no se guarda jamás.
const VERSION = 'desarrollo';
const ARCHIVOS = [];
const CACHE = `takana-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((c) => c.startsWith('takana-') && c !== CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api') || url.pathname.startsWith('/static')) return;
  const clave = request.mode === 'navigate' ? '/index.html' : request;
  e.respondWith(caches.open(CACHE).then((c) => c.match(clave, { ignoreVary: true })).then((r) => r || fetch(request)));
});
