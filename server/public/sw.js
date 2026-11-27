/* Service worker leve: cache de shell visual + rede para a API.
   Mantem o app utilizavel no celular com internet ruim, sem guardar dados de
   agendamento em cache. */
const CACHE = 'bruno-souza-v2';
const SHELL = [
  '/', '/agendar', '/valores',
  '/css/styles.css', '/css/public.css',
  '/js/api.js', '/js/app.js', '/js/public.js',
  '/img/icon-192.png', '/img/icon-512.png', '/img/logo.png', '/img/favicon-32.png',
  '/manifest.webmanifest',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;                    // escrita vai direto para a rede
  if (url.pathname.startsWith('/api/')) return;              // API nunca em cache
  if (url.origin !== self.location.origin) return;

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request).then((hit) => hit || caches.match('/'))),
  );
});


