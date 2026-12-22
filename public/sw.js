// Service Worker propio y liviano para Takana POS.
// - Cachea el cascarón y los estáticos para que la app abra sin internet.
// - Nunca intercepta ni guarda respuestas de /api.
// - Ante versión nueva espera en segundo plano sin recargar en medio de una venta.

const CACHE_NAME = 'takana-shell-v1';
const SHELL_URLS = ['/', '/index.html', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(SHELL_URLS.map((url) => cache.add(url)))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(claves.filter((c) => c !== CACHE_NAME).map((c) => caches.delete(c)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Regla estricta: jamás cachear ni interceptar respuestas de /api
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((respuesta) => {
          if (respuesta && respuesta.ok) {
            const copia = respuesta.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copia));
          }
          return respuesta;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(request)) || (await cache.match('/index.html')) || (await cache.match('/'));
        })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const enCache = await cache.match(request);
      if (enCache) return enCache;

      const respuesta = await fetch(request);
      if (respuesta && respuesta.ok && respuesta.type === 'basic') {
        cache.put(request, respuesta.clone());
      }
      return respuesta;
    })
  );
});
