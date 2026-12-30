/* Life OS v4.6 · Service Worker：网络优先（拿最新代码）+ 离线缓存兜底
 * 变更原因：v4.5 云端数据改为 gzip，若设备缓存旧版同步代码会读不了新格式、
 *          导致「同步异常 / 待办不同步」。改为 network-first 并在更新后主动
 *          通知页面刷新一次，确保所有设备始终运行与云端格式匹配的同步层。
 */
const CACHE = 'lifeos-v5-5-0';
const SHELL = ['./', './index.html', './styles.css', './v3.css', './v4.css', './v4_1.css', './v4_2.css', './lifeclock.css', './notesview.css', './shortcuts.css', './diarynotes.css', './cloudsync.css', './backup.css', './v51.css', './v52.css', './v53.css', './v54.css', './v55.css', './seed.js', './engine.js', './modules.js', './app.js', './v3.js', './v4.js', './v4_1.js', './v4_2.js', './lifeclock.js', './notes.js', './notesview.js', './shortcuts.js', './diarynotes.js', './attstore.js', './cloudsync.js', './backup.js', './v51.js', './v52.js', './v53.js', './v54.js', './v55.js', './manifest.json', './icon.svg'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }).then(function () {
    return self.clients.matchAll({ type: 'window' }).then(function (list) {
      list.forEach(function (c) { try { c.postMessage({ type: 'lifeos:reload' }); } catch (err) {} });
    });
  }));
});
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'lifeos:skipWaiting') self.skipWaiting();
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  // 网络优先：始终尝试拉取最新应用代码，成功则更新缓存；离线时回落缓存
  e.respondWith(
    fetch(e.request).then(function (resp) {
      if (resp && resp.ok) {
        const copy = resp.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); }).catch(function () {});
      }
      return resp;
    }).catch(function () { return caches.match(e.request); })
  );
});
