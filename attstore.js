/* Life OS v5.0 · 附件二进制独立存储层
 * 职责：把照片二进制从结构化主包中彻底剥离，按内容 hash 存为仓库内独立 blob（att/<hash>.jpg），
 *       本机用独立 IndexedDB 缓存 dataURL，渲染时按需拉取/懒加载。
 * 设计要点：
 *   1. 主包 lifeos.json 只存附件元数据（hash/attPath/mime/size/blobSha），永不内联 base64 →
 *      主包恒定 <500KB，物理上不可能再触发 GitHub Contents API 1MB 上限。
 *   2. 独立 IDB（lifeos-attcache-v1），不动 Engine 的 DB_VER/ALL_STORES/persistAll → 零存储迁移风险。
 *   3. 内容寻址 + 去重：同一张图只存一份 blob，多条目可共享。
 *   4. 不内嵌任何凭据：通过 LifeOSCloud.api() 获取读写 blob 的能力。
 */
(function (global) {
  'use strict';

  const DB = 'lifeos-attcache-v1';
  const STORE = 'img';
  let db = null;
  let CLOUD = null;

  function contentHash(dataURL) {
    const s = String(dataURL || '');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return 'h' + ((h >>> 0).toString(36)) + '-' + s.length.toString(36);
  }
  function extOf(mime) {
    return mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  }
  function mimeOf(dataURL) {
    const m = String(dataURL || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
    return m ? m[1] : 'image/jpeg';
  }
  function safe(s) { return String(s).replace(/[^a-zA-Z0-9._-]/g, '_'); }
  function pathOf(hash, mime) { return 'att/' + safe(hash) + '.' + extOf(mime); }

  /* ---------- 独立 IndexedDB 缓存 ---------- */
  function openCache() {
    if (db) return Promise.resolve(db);
    return new Promise(function (resolve) {
      try {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = function () {
          const d = req.result;
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
        };
        req.onsuccess = function () { db = req.result; resolve(db); };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }
  async function cacheGet(attPath) {
    const d = await openCache();
    if (!d) return null;
    return new Promise(function (resolve) {
      try {
        const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(attPath);
        r.onsuccess = function () { resolve(r.result || null); };
        r.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }
  async function cacheSet(attPath, dataURL) {
    const d = await openCache();
    if (!d) return;
    return new Promise(function (resolve) {
      try {
        const r = d.transaction(STORE, 'readwrite').objectStore(STORE).put(dataURL, attPath);
        r.onsuccess = function () { resolve(); };
        r.onerror = function () { resolve(); };
      } catch (e) { resolve(); }
    });
  }

  /* ---------- 云端附件 blob 读写（经 cloudsync 提供的能力） ---------- */
  async function push(dataURL, hash) {
    if (!CLOUD) throw new Error('同步层未就绪');
    const mime = mimeOf(dataURL);
    const b64 = String(dataURL).replace(/^data:[^;]+;base64,/, '');
    const attPath = pathOf(hash, mime);
    const res = await CLOUD.writeBlob(attPath, b64); // 返回 blob sha
    await cacheSet(attPath, dataURL);
    return { attPath: attPath, mime: mime, blobSha: res && res.sha, size: dataURL.length };
  }
  async function pull(att) {
    if (!att || !att.attPath) return null;
    const cached = await cacheGet(att.attPath);
    if (cached) return cached;
    if (!CLOUD) return null;
    const b64 = await CLOUD.readBlob(att.attPath); // 纯 base64（原始二进制）
    if (!b64) return null;
    const dataURL = 'data:' + (att.mime || 'image/jpeg') + ';base64,' + b64.replace(/\s/g, '');
    await cacheSet(att.attPath, dataURL);
    return dataURL;
  }

  /* ---------- 渲染辅助：扫描 data-att-path 异步填图 ---------- */
  function hydrate(root) {
    const scope = root || document;
    const imgs = scope.querySelectorAll ? scope.querySelectorAll('img[data-att-path]') : [];
    if (!imgs.length) return;
    const pathMap = {};
    const atts = (global.Engine && global.Engine.state && global.Engine.state.attachments) || [];
    atts.forEach(function (a) { if (a && a.attPath) pathMap[a.attPath] = a; });
    Array.prototype.forEach.call(imgs, function (img) {
      const p = img.getAttribute('data-att-path');
      const att = pathMap[p] || { attPath: p };
      pull(att).then(function (dataURL) {
        if (dataURL) img.src = dataURL;
      }).catch(function () {});
    });
  }

  global.AttStore = {
    init: function (cloudApi) { CLOUD = cloudApi; return openCache(); },
    contentHash: contentHash, pathOf: pathOf, mimeOf: mimeOf,
    cacheGet: cacheGet, cacheSet: cacheSet,
    push: push, pull: pull, hydrate: hydrate,
  };
})(window);
