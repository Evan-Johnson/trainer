// Network first so updates arrive immediately; cached copy keeps the app working offline (e.g. in a gym basement).
// The cache name carries this app's path, so another app on the same site, or a second copy of Trainer, is never touched.
const SCOPE = new URL(self.registration.scope).pathname;
const CACHE = `trainer-v10|${SCOPE}`;
const SHELL = ['./', 'index.html', 'styles.css', 'js/app.js', 'js/store.js', 'js/game.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
// Older caches of this app: the same path, or the names used before the path was part of the name.
const mine = (k) => k !== CACHE && (/^trainer-v\d+$/.test(k) || (k.startsWith('trainer-') && k.endsWith(`|${SCOPE}`)));

self.addEventListener('install', (e) => {
  // addAll rejects if any file fails, so a broken download never replaces the working version.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter(mine).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(SCOPE)) return;
  const cached = () => caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true }).then((r) => r || (req.mode === 'navigate' ? c.match('index.html') : undefined))); // only a page load may fall back to the app page
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then((res) => { // always ask the server, so a phone never sits on a stale copy
      if (res.ok && res.type === 'basic') { // only a good answer may replace the saved copy
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(url.origin + url.pathname, copy)).catch(() => {}));
        return res;
      }
      return res.status >= 500 ? cached().then((r) => r || res) : res; // server trouble: keep using the saved copy
    }).catch(() => cached().then((r) => r || Response.error()))
  );
});
