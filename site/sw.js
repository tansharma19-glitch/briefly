// Network first, so news is fresh; the saved copy is used offline.
const SHELL = 'briefly-shell-3', PICS = 'briefly-pics-1';
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(['./', 'style.css', 'app.js', 'rank.js', 'days.js', 'merge.js', 'account.js', 'config.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const { request: r } = e, own = new URL(r.url).origin === location.origin;
  if (r.method !== 'GET' || (!own && r.destination !== 'image')) return;
  e.respondWith((async () => {
    const cache = await caches.open(own ? SHELL : PICS);
    if (!own) { const hit = await cache.match(r); if (hit) return hit; }
    try {
      const res = await fetch(r);
      if (res.ok || res.type === 'opaque') e.waitUntil(cache.put(r, res.clone()).then(async () => {
        if (!own) for (const k of (await cache.keys()).slice(0, -40)) await cache.delete(k);
      }).catch(() => {}));
      return res;
    } catch (err) { const hit = await cache.match(r, { ignoreSearch: own }); if (hit) return hit; throw err; }
  })());
});
