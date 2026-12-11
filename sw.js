// Offline support. Everything, the page included, is served from cache first so the app opens instantly
// even on a weak sideline signal. The page is refreshed in the background, so a fix shows up on the next open.
const VERSION = 'pitchboard-v23';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
// cache: 'reload' skips the browser's HTTP cache (GitHub Pages lets it keep files for 10 minutes), so a new version
// never stores the previous release's page.
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit && req.mode !== 'navigate') return hit;            // static files: cache only once stored
    const net = fetch(req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache' }) : req)   // page: always ask the server
      .then((r) => { if (r.ok) c.put(req, r.clone()); return r; });
    net.catch(() => {});                                        // offline: never an unhandled rejection
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }  // page: cached copy now, refresh for next open
    return net.catch(() => Response.error());
  }));
});
