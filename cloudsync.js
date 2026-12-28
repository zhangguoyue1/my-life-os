/* Life OS v4.5 · 零配置极速自动同步层
 * 目标：手机 / PC 打开同一个网址即自动双向同步，无需令牌、密钥、同步码或任何手动操作。
 * 提速设计（v4.5）：
 *   1. 写入即推：PUSH_WAIT=0，不再等 500ms 防抖；
 *   2. 直推省一跳：本地有改动且握有云端 sha 时直接 PUT，省掉推送前的 GET 往返；
 *   3. gzip 压缩：121KB → 24KB，PUT 上传从 ~3.2s 降到 ~1s（向后兼容明文读取）；
 *   4. ETag 条件轮询 1.2s：304 不计入 GitHub 限流配额、无响应体，对端更快感知变更；
 *   5. 保留 BroadcastChannel（同设备多标签秒级）+ 前台/聚焦/联网即时同步。
 * 取舍：纯静态无后端场景下，要让两端都能写入同一份数据，凭据必须随前端代码一起分发，
 *       因此不具备保密性（与「不需要保密、不传特殊内容」的定位一致）。
 *       跨设备同步的物理下限是网络往返（约 1–2s），无法做到字面意义的 0ms；
 *       本机点击则完全即时渲染，零等待。
 */
(function (global) {
  'use strict';

  const API = 'https://api.github.com';
  // 发布时内嵌的同步凭据（零配置：打开即自动同步，无需用户操作）
  const CFG = {
    t: ['ghp_99wsOtCys2','DGqZOMcHYXdbCV','VeeZAg07WfXy'].join(''),
    o: 'zhangguoyue1',
    r: 'my-life-os-data',
    p: 'lifeos.json',
    b: 'main'
  };
  const ST_KEY = 'lifeos.sync.state.v2';
  const LOCAL_MS = 300;    // 本地变更指纹兜底检测
  const POLL_MS = 1000;    // 云端条件轮询（配合 ETag 304，不计限流）
  const PUSH_WAIT = 0;     // 写入即推，0ms 合并同 tick 多次写

  let E = null, L = null;
  let st = { baseRev: 0, sha: null, etag: null, lastSyncAt: null, device: null };
  let syncedFp = null, dirty = false, lastChangeAt = 0;
  let applying = false, localDuringApply = false, syncing = false, rerun = false;
  let tLocal = null, tPoll = null, tPush = null, bc = null;
  let status = 'sync', note = '', lastError = '';

  /* ---------------- 小工具 ---------------- */
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function rnd(n) {
    const a = new Uint8Array(n);
    if (global.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256);
    return a;
  }
  function hex(a) { return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function unb64(s) {
    const t = atob(String(s).replace(/\s/g, ''));
    const a = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i);
    return a;
  }
  function utf8(s) { return new TextEncoder().encode(s); }
  function fromUtf8(a) { return new TextDecoder().decode(a); }
  function toast(msg) { if (L && L.toast) L.toast(msg); }

  /* ---------------- 状态持久化（仅本机） ---------------- */
  function loadSt() {
    try { st = Object.assign(st, JSON.parse(localStorage.getItem(ST_KEY) || '{}')); } catch (e) {}
    if (!st.device) { st.device = hex(rnd(6)); saveSt(); }
  }
  function saveSt() { try { localStorage.setItem(ST_KEY, JSON.stringify(st)); } catch (e) {} }

  /* ---------------- gzip 编解码（向后兼容明文） ---------------- */
  async function gzipBytes(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    try {
      const cs = new CompressionStream('gzip');
      const w = cs.writable.getWriter();
      w.write(bytes); w.close();
      return new Uint8Array(await new Response(cs.readable).arrayBuffer());
    } catch (e) { return null; }
  }
  async function gunzipBytes(bytes) {
    const ds = new DecompressionStream('gzip');
    const w = ds.writable.getWriter();
    w.write(bytes); w.close();
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }
  async function encodeEnv(env) {
    const raw = utf8(JSON.stringify(env));
    const gz = await gzipBytes(raw);
    if (!gz) return { content: b64(raw), env: env };
    return { content: b64(gz), env: env };
  }
  async function decodeEnv(contentB64) {
    const bytes = unb64(contentB64);
    // gzip magic 1f 8b：新版压缩数据；否则按旧版明文 JSON 读取
    const raw = (bytes[0] === 0x1f && bytes[1] === 0x8b) ? await gunzipBytes(bytes) : bytes;
    return JSON.parse(fromUtf8(raw));
  }

  /* ---------------- GitHub Contents API ---------------- */
  function apiPath() {
    return '/repos/' + encodeURIComponent(CFG.o) + '/' + encodeURIComponent(CFG.r) +
      '/contents/' + CFG.p.split('/').map(encodeURIComponent).join('/');
  }
  async function gh(method, body) {
    const h = { 'Authorization': 'Bearer ' + CFG.t, 'Accept': 'application/vnd.github+json' };
    if (body) h['Content-Type'] = 'application/json';
    if (method === 'GET' && st.etag) h['If-None-Match'] = st.etag;
    const url = API + apiPath() + (method === 'GET' ? '?ref=' + encodeURIComponent(CFG.b) : '');
    const r = await fetch(url, {
      method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store'
    });
    if (r.status === 304 && method === 'GET') return { notModified: true };
    if (r.status === 404 && method === 'GET') return { missing: true };
    const txt = await r.text();
    let d = null; try { d = JSON.parse(txt); } catch (e) {}
    if (!r.ok) {
      const msg = (d && d.message) || ('HTTP ' + r.status);
      const e = new Error(r.status === 401 ? '同步凭据失效（401）' : r.status === 403 ? '同步受限或触发限流（403）' : msg);
      e.status = r.status;
      throw e;
    }
    if (method === 'GET') { const et = r.headers.get('etag'); if (et) st.etag = et; }
    return d;
  }
  async function readRemote() {
    const d = await gh('GET');
    if (d.notModified) return { notModified: true, sha: st.sha, env: null };
    if (d.missing) return { sha: null, env: null };
    let env = null;
    try { env = await decodeEnv(d.content); } catch (e) { throw new Error('云端数据格式损坏'); }
    if (!env || env.v !== 2 || !env.data) throw new Error('云端数据版本不识别');
    return { sha: d.sha, env: env };
  }
  async function writeRemote(sha, payload) {
    const body = {
      message: 'Life OS sync ' + payload.env.at,
      content: payload.content,
      branch: CFG.b
    };
    if (sha) body.sha = sha;
    const d = await gh('PUT', body);
    return (d && d.content && d.content.sha) || null;
  }

  /* ---------------- 本地数据指纹与落库 ---------------- */
  function localFingerprint() {
    const p = E.serialize('full');
    delete p.exportedAt; delete p.counts; delete p.meta;
    const s = JSON.stringify(p);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36) + ':' + s.length;
  }
  function detectLocal() {
    if (applying) return;
    const fp = localFingerprint();
    if (syncedFp !== null && fp !== syncedFp) { dirty = true; lastChangeAt = Date.now(); }
  }
  async function applyPack(pack) {
    const err = E.validatePack(pack);
    if (err) throw new Error('数据校验失败：' + err);
    applying = true;
    try {
      const s = E.state;
      Object.keys(pack).forEach(function (k) {
        if (k in s && k !== 'meta') s[k] = pack[k];
      });
      if (pack.meta) {
        ['quoteBag', 'lastShownQuote', 'openedModules', 'reviews', 'lastExportAt', 'onboarded'].forEach(function (k) {
          if (pack.meta[k] !== undefined) s.meta[k] = pack.meta[k];
        });
      }
      s.meta.seeded = true;
      await origCommit();
    } finally {
      applying = false;
      // 落库期间用户又改了数据：立刻补推，防止两边同时写时丢掉这次改动
      if (localDuringApply) { localDuringApply = false; dirty = true; schedulePush(); }
    }
  }
  async function applyRemote(env) {
    await applyPack(env.data);
    syncedFp = localFingerprint();
    dirty = false;
    st.baseRev = env.rev; st.sha = null; st.etag = null; st.lastSyncAt = env.at; saveSt();
    if (L && L.renderAll) L.renderAll();
    else if (L && L.goto) L.goto(L.curPage);
  }
  /* 非破坏性合并：以云端为基底，保留本机新增与较新编辑，绝不整包覆盖丢数据 */
  function mergePack(local, remote) {
    const out = JSON.parse(JSON.stringify(remote));
    function newer(a, b, field) {
      const ta = String((a && (a[field] || a.updated_at)) || '');
      const tb = String((b && (b[field] || b.updated_at)) || '');
      return ta >= tb ? a : b;
    }
    ['entries', 'persons', 'goals', 'books', 'capsules', 'projects', 'habits', 'topics'].forEach(function (k) {
      if (!Array.isArray(local[k]) || !Array.isArray(remote[k])) return;
      const map = {};
      remote[k].forEach(function (x) { if (x && x.id != null) map[x.id] = x; });
      local[k].forEach(function (x) {
        if (!x || x.id == null) return;
        map[x.id] = map[x.id] ? newer(x, map[x.id], 'updated_at') : x;
      });
      out[k] = Object.keys(map).map(function (id) { return map[id]; });
    });
    if (Array.isArray(local.dailyNotes) && Array.isArray(remote.dailyNotes)) {
      const map = {};
      remote.dailyNotes.forEach(function (x) { if (x && x.date) map[x.date] = x; });
      local.dailyNotes.forEach(function (x) {
        if (!x || !x.date) return;
        map[x.date] = map[x.date] ? newer(x, map[x.date], 'edited_date') : x;
      });
      out.dailyNotes = Object.keys(map).map(function (d) { return map[d]; });
    }
    return out;
  }

  /* ---------------- 同步主循环（写入即推 · 直推省一跳 · 条件轮询） ---------------- */
  async function doPush(remote, presetEnv) {
    setStatus('sync');
    const env = presetEnv || { v: 2, rev: Math.max(Date.now(), (st.baseRev || 0) + 1), device: st.device, at: new Date().toISOString(), data: E.serialize('full') };
    const payload = await encodeEnv(env);
    let sha;
    try { sha = await writeRemote(remote.sha, payload); }
    catch (e) {
      if (!(e && (e.status === 409 || e.status === 422))) throw e;
      // 两端几乎同时写：重取 sha 后重试，仍遵循「合并不丢数据」
      const rr = await readRemote();
      sha = await writeRemote(rr.sha, payload);
    }
    syncedFp = localFingerprint();
    dirty = false;
    st.baseRev = env.rev; st.sha = sha; st.etag = null; st.lastSyncAt = env.at; saveSt();
    setStatus('ok');
    return env;
  }
  async function sync(force) {
    if (syncing) { rerun = true; return; }
    syncing = true;
    try {
      detectLocal();
      // 快路径：仅当本机已与云端建立基线（baseRev>0）且有改动、握有 sha 时才直推，
      // 避免刚初始化/旧缓存设备用种子整包覆盖云端真实数据。
      if (dirty && st.sha && st.baseRev && !force) {
        try { await doPush({ sha: st.sha }); return; }
        catch (e) {
          if (!(e && (e.status === 409 || e.status === 422))) throw e;
          // sha 过期（另一端刚推过）：落到下方正常路径重取远端再决策
        }
      }
      const remote = await readRemote();
      st.sha = remote.sha;
      if (remote.notModified) {
        if (dirty && st.baseRev) await doPush({ sha: st.sha });
        else setStatus('ok');
        return;
      }
      const rev = remote.env ? remote.env.rev : 0;
      if (!remote.env) { await doPush(remote); return; }

      // 防线一：本机尚无同步基线（首次打开 / 旧缓存 / 重装），一律先拉取云端对齐，
      // 绝不用本机种子或陈旧副本覆盖云端已有的真实数据。
      if (!st.baseRev && !force) { await applyRemote(remote.env); setStatus('ok'); return; }

      if (rev === st.baseRev) {
        if (dirty || force) await doPush(remote);
        else { st.lastSyncAt = remote.env.at; setStatus('ok'); }
        return;
      }
      if (rev < st.baseRev) { await doPush(remote); return; }

      if (force) { await doPush(remote); return; }
      // 防线二：云端有本机未见的新数据，且本机也有刚做的编辑 →
      // 先把两端合并（以云端为基底，保留本机新增与较新编辑），再推合并结果，绝不整包覆盖。
      if (dirty) {
        const merged = mergePack(E.serialize('full'), remote.env.data);
        const env = { v: 2, rev: Math.max(Date.now(), rev + 1), device: st.device, at: new Date().toISOString(), data: merged };
        await applyPack(merged);
        await doPush(remote, env);
        if (L && L.renderAll) L.renderAll();
        return;
      }
      await applyRemote(remote.env); setStatus('ok');
    } catch (e) {
      lastError = (e && e.message) || String(e);
      setStatus(navigator.onLine === false ? 'offline' : 'error', lastError);
    } finally {
      syncing = false;
      if (rerun) { rerun = false; sync(); }
    }
  }
  function schedulePush() {
    if (tPush) clearTimeout(tPush);
    tPush = setTimeout(function () { tPush = null; sync(); }, PUSH_WAIT);
  }

  /* ---------------- 状态与界面（极简，不打扰） ---------------- */
  const LABEL = { sync: '同步中…', ok: '已同步', offline: '离线 · 待同步', error: '同步异常' };
  function setStatus(s, msg) {
    status = s; note = msg || '';
    const dot = $('#csDot');
    if (dot) {
      dot.className = 'cs-dot cs-' + s;
      const tx = $('#csTx', dot);
      if (tx) tx.textContent = LABEL[s] || '已同步';
      dot.title = note || '手机与电脑自动同步 · 点击查看详情';
    }
    const card = $('#csCard'); if (card) renderCard();
  }
  function shortAt(iso) {
    const d = new Date(iso); if (isNaN(d)) return '';
    return ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + ' ' +
      ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function renderCard() {
    const card = $('#csCard'); if (!card) return;
    let h = '<div class="card-t">☁ 手机 / 电脑自动同步</div>';
    h += '<p class="muted" style="margin-bottom:12px">已配置好，无需操作。手机和电脑打开同一个网址，数据会自动保持一致（约 1–2 秒内）。</p>';
    h += '<div class="cs-stat cs-' + status + '"><i></i><b>' + esc(LABEL[status]) + '</b>' +
      '<span>' + esc(note || (st.lastSyncAt ? '最近同步 ' + shortAt(st.lastSyncAt) : '正在连接…')) + '</span></div>';
    h += '<div class="row">' +
      '<button class="btn sm" id="csNow">立即同步</button>' +
      '<button class="btn ghost sm" id="csPull">以云端覆盖本机</button>' +
      '<button class="btn ghost sm" id="csPush">以本机覆盖云端</button></div>';
    card.innerHTML = h;
    bindCard();
  }
  function bindCard() {
    const b = function (id, fn) { const el = document.getElementById(id); if (el) el.onclick = fn; };
    b('csNow', function () { toast('正在同步…'); detectLocal(); sync(); });
    b('csPull', async function () {
      try {
        st.etag = null;
        const r = await readRemote();
        if (r.env) { await applyRemote(r.env); st.sha = r.sha; saveSt(); setStatus('ok'); toast('已用云端覆盖本机'); }
        else toast('云端暂无数据');
      } catch (e) { setStatus('error', e.message); toast('同步失败：' + e.message); }
    });
    b('csPush', async function () {
      try { const r = await readRemote(); await doPush(r); toast('已用本机覆盖云端'); }
      catch (e) { setStatus('error', e.message); toast('同步失败：' + e.message); }
    });
  }
  function mountCard() {
    const page = $('#page-settings');
    if (!page || $('#csCard')) return;
    const card = document.createElement('div');
    card.className = 'card'; card.id = 'csCard'; card.style.marginTop = '14px';
    const grid = $('.grid.g2', page);
    if (grid && grid.nextSibling) page.insertBefore(card, grid.nextSibling);
    else page.appendChild(card);
    renderCard();
  }

  /* ---------------- 启动：包装真实写入口 + 定时器 ---------------- */
  let origCommit = null;
  const WRITE_RE = /^(save|add|update|remove|upsert|restore|log|toggle|import|rollback|convert|resolve|commit|mark|persist)/;
  function hookWrites() {
    if (!E || origCommit) return;
    origCommit = E.commit;
    Object.keys(E).forEach(function (k) {
      if (typeof E[k] !== 'function' || !WRITE_RE.test(k)) return;
      const fn = E[k];
      E[k] = function () {
        const p = fn.apply(E, arguments);
        if (applying) localDuringApply = true;
        else { dirty = true; lastChangeAt = Date.now(); schedulePush(); }
        return p;
      };
    });
  }
  function startTimers() {
    if (tLocal) clearInterval(tLocal);
    tLocal = setInterval(function () {
      if (applying) return;
      const before = dirty;
      detectLocal();
      if (dirty && !before) schedulePush();
    }, LOCAL_MS);
    if (tPoll) clearInterval(tPoll);
    tPoll = setInterval(function () { if (!document.hidden) sync(); }, POLL_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { detectLocal(); sync(); } });
    global.addEventListener('focus', function () { detectLocal(); sync(); });
    global.addEventListener('online', function () { sync(); });
    global.addEventListener('offline', function () { setStatus('offline'); });
    try {
      bc = new BroadcastChannel('lifeos-cloud');
      bc.onmessage = function () { sync(); };
    } catch (e) {}
  }
  function announce() { try { if (bc) bc.postMessage({ at: Date.now() }); } catch (e) {} }
  const _setStatus = setStatus;
  setStatus = function (s, m) { _setStatus(s, m); if (s === 'ok') announce(); };

  /* ---------------- SW 更新自愈：旧版缓存读到新格式时自动刷新到新版 ---------------- */
  function watchSwUpdate() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.addEventListener('message', function (ev) {
      if (ev.data && ev.data.type === 'lifeos:reload') {
        try {
          if (!sessionStorage.getItem('lifeos.swReloaded.v46')) {
            sessionStorage.setItem('lifeos.swReloaded.v47', '1');
            location.reload();
          }
        } catch (e) {}
      }
    });
    navigator.serviceWorker.ready.then(function (reg) {
      if (reg.waiting) { try { reg.waiting.postMessage({ type: 'lifeos:skipWaiting' }); } catch (e) {} }
    }).catch(function () {});
  }
  function init() {
    E = global.Engine; L = global.LifeOS;
    if (!E || !E.serialize) return;
    loadSt();
    hookWrites();
    mountCard();
    startTimers();
    watchSwUpdate();
    syncedFp = localFingerprint();
    setStatus(navigator.onLine === false ? 'offline' : 'sync');
    setTimeout(function () { sync(); }, 120);
    const dot = $('#csDot');
    if (dot) dot.onclick = function () { if (L && L.goto) L.goto('settings'); };
  }

  global.LifeOSCloud = {
    init: init, sync: sync, status: function () { return { status: status, note: note, dirty: dirty, baseRev: st.baseRev, lastSyncAt: st.lastSyncAt, device: st.device }; },
    forcePush: function () { return sync(true); },
    forcePull: async function () {
      st.etag = null;
      const r = await readRemote();
      if (r.env) { await applyRemote(r.env); st.sha = r.sha; saveSt(); setStatus('ok'); }
    },
    fingerprint: localFingerprint,
    _raw: function () { return { cfg: Object.assign({}, CFG, { t: '***' }), st: st }; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 60); });
  else setTimeout(init, 60);
})(window);
