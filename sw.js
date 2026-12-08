// Offline support. The page itself is fetched network-first (with a short timeout) so fixes reach
// devices on the next open; everything else is served from cache first. Without a network, all of it comes from cache.
const VERSION = 'pitchboard-v14';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; });
    if (req.mode === 'navigate') {
      // page: try the network for up to 3 s, then fall back to the cached copy
      const timeout = new Promise((res) => setTimeout(() => res(hit), 3000));
      try { return (await Promise.race([net, hit ? timeout : net])) || hit; } catch (_) { return hit || Response.error(); }
    }
    net.catch(() => {});
    return hit || net;
  }));
});
