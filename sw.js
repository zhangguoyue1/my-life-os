/* Life OS M1 · Service Worker：预缓存应用外壳，断网可用（D3 不接天气） */
const CACHE = 'lifeos-v4-3-2';
const SHELL = ['./', './index.html', './styles.css', './v3.css', './v4.css', './v4_1.css', './v4_2.css', './lifeclock.css', './notesview.css', './shortcuts.css', './diarynotes.css', './cloudsync.css', './seed.js', './engine.js', './modules.js', './app.js', './v3.js', './v4.js', './v4_1.js', './v4_2.js', './lifeclock.js', './notes.js', './notesview.js', './shortcuts.js', './diarynotes.js', './cloudsync.js', './manifest.json', './icon.svg'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request).then(function (hit) { return hit || fetch(e.request); }));
});
