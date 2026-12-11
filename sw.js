// Offline support. All game files are stored on first visit and served from that store afterwards.
// IMPORTANT: change VERSION whenever any file below changes, otherwise installed tablets keep the old game.
const VERSION = 'instappen-v3';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'js/main.js',
  'js/store.js',
  'js/i18n.js',
  'js/icons.js',
  'js/art.js',
  'js/audio.js',
  'js/board.js',
  'js/traffic.js',
  'js/game.js',
  'js/core/rng.js',
  'js/core/model.js',
  'js/core/solver.js',
  'js/core/generator.js',
  'js/themes/city.js',
  'js/themes/animals.js',
  'js/themes/ninja.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      // only our own old stores: other games on the same site (same origin) keep theirs
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('instappen-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }),
  );
});
