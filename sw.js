// Network first, so everyone in a room runs the same version. The cache is for slow or missing signal.
// The page registers this file as sw.js?v=VERSION, so a new version means a fresh cache.
const CACHE = `not-a-horse-v${new URL(location).searchParams.get('v') ?? '0'}`;
const SHELL = [
  './', 'css/style.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'js/app.js', 'js/config.js', 'js/game.js', 'js/prompts.js', 'js/pad.js', 'js/dom.js', 'js/logo.js', 'js/fx.js', 'js/share.js', 'js/tv.js', 'js/version.js', 'js/qr.js', 'js/club.js', 'js/words.js',
  'js/backend-firebase.js', 'js/backend-local.js',
];
const SDK = 'https://www.gstatic.com/firebasejs/';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('not-a-horse-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const opts = { ignoreSearch: request.mode === 'navigate' };
  // 'no-cache' makes the browser check with the server first. GitHub Pages otherwise lets it reuse files for 10 minutes.
  const fresh = fetch(request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) cache.put(request.mode === 'navigate' ? './' : request, r.clone());
    return r;
  });
  const slow = new Promise((resolve) => { setTimeout(resolve, 4000); });
  try {
    return await Promise.race([fresh, slow.then(() => cache.match(request, opts))]) ?? await fresh;
  } catch (err) {
    const hit = await cache.match(request, opts) ?? (request.mode === 'navigate' ? await cache.match('./') : null);
    if (hit) return hit;
    throw err;
  }
}
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const r = await fetch(request);
  if (r.ok) cache.put(request, r.clone());
  return r;
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  if (request.url.startsWith(SDK)) e.respondWith(cacheFirst(request)); // versioned, never changes
  else if (request.url.startsWith(self.registration.scope) && !request.url.includes('/dev/')) e.respondWith(networkFirst(request));
});
