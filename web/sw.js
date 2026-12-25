// Keeps the app's own files so Raahi opens without a network. Live data (reports, weather,
// routes, map tiles) is never cached here: those requests go straight to the network.
const CACHE = 'raahi-shell-v11';
const SHELL = ['./', 'index.html', 'style.css', 'config.js', 'app.js', 'fog.js', 'route.js', 'weather.js', 'nearby.js', 'manifest.webmanifest', 'logo.svg', 'qa.js', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Own files: show the saved copy at once and refresh it in the background (new version on the next open).
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then((res) => { if (res.ok) cache.put(e.request, res.clone()); return res; });
    return saved || fresh;
  }));
});
