// SponsorMP PWA service worker
const CACHE = 'smp-v1';
const SHELL = ['/', '/submit.html', '/auth.html', '/cabinet.html', '/icon-192.png', '/icon-512.png', '/favicon.svg', '/manifest.webmanifest'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL).catch(() => {})));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;        // внешние запросы — как есть
  if (url.pathname.startsWith('/api/')) return;       // API — всегда из сети, не кэшируем

  if (req.mode === 'navigate') {                      // HTML-страницы — сеть, офлайн → кэш
    e.respondWith(
      fetch(req).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); return r; })
        .catch(() => caches.match(req).then(r => r || caches.match('/')))
    );
    return;
  }

  // статика (иконки, шрифты, картинки) — из кэша, параллельно обновляем
  e.respondWith(
    caches.match(req).then(cached => {
      const net = fetch(req).then(r => {
        if (r && r.status === 200) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
        return r;
      }).catch(() => cached);
      return cached || net;
    })
  );
});
