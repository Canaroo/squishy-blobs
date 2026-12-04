// Offline support for the installed app. Every file of a release is saved on the phone, so the
// game opens with no signal. A new release downloads in the background and is used from the
// next launch. The deploy workflow fills in VERSION and FILES (tools/build-sw.mjs).
const VERSION = 'dev';
const FILES = ['./', 'index.html'];
const CACHE = 'squishy-' + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('squishy-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// The page asks for the waiting update when the app is opened again.
self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = req.mode === 'navigate' ? await cache.match('./') : await cache.match(req, { ignoreSearch: true });
    return hit || fetch(req);
  })());
});
