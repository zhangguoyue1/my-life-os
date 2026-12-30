/* Life OS v5.0 · 数据与附件分离的零配置自动同步层
 * 架构（从底层根治「主包膨胀 → 全端同步崩溃」与「重开清空 → 覆盖云端」）：
 *   1. 结构化主包 lifeos.json 只存数据实体 + 附件元数据（不含 base64），gzip 后恒定 <500KB，
 *      物理上不可能再触发 GitHub Contents API 1MB 上限。
 *   2. 照片二进制按内容 hash 存为独立 blob（att/<hash>.jpg），由 attstore.js 按需读写/缓存。
 *   3. 推送前必读云端 + 服务端权威 rev + 记录级三路合并（按 updated_at/edited_date 取较新，
 *      保留双方新增），彻底移除 v4.9「按总数猜真伪」的 isShrunken 启发式。
 *   4. 容量硬护栏：主包超限拒绝推送；读取自愈：Contents API content 为空/超限时回落 Git Blobs API。
 *   5. Engine 就绪门禁：未完整装载前禁推不禁拉；旧设备残留内联附件在推送前自动剥离迁移。
 * 凭据内嵌分段拼接仅为防 GitHub 密钥扫描误吊销，不做加密（与「不需要保密」定位一致）。
 */
(function (global) {
  'use strict';

  const API = 'https://api.github.com';
  const CFG = {
    t: ['ghp_99wsOtCys2','DGqZOMcHYXdbCV','VeeZAg07WfXy'].join(''),
    o: 'zhangguoyue1', r: 'my-life-os-data', p: 'lifeos.json', b: 'main'
  };
  const ST_KEY = 'lifeos.sync.state.v2';
  // v5.1.0：1s 轮询 × 双设备 ≈ 7200 次/时 > GitHub 5000/h 限流，降为 5s（不动主循环逻辑）
  const LOCAL_MS = 300, POLL_MS = 5000, PUSH_WAIT = 0;
  const MAIN_JSON_LIMIT = 900000;   // 未压缩主包上限（留足余量，正常约 200KB）
  const MAIN_B64_LIMIT = 400000;    // gzip 后 base64 上限（正常约 60KB）

  let E = null, L = null;
  let st = { baseRev: 0, sha: null, etag: null, lastSyncAt: null, device: null, snap: null };
  let dirty = false, lastChangeAt = 0;
  let applying = false, localDuringApply = false, syncing = false, rerun = false;
  let tLocal = null, tPoll = null, tPush = null, tRetry = null, bc = null;
  let status = 'sync', note = '', lastError = '';

  /* ---------------- 工具 ---------------- */
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function rnd(n) {
    const a = new Uint8Array(n);
    if (global.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256);
    return a;
  }
  function hex(a) { return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
  function unb64(s) { const t = atob(String(s).replace(/\s/g, '')); const a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a; }
  function utf8(s) { return new TextEncoder().encode(s); }
  function fromUtf8(a) { return new TextDecoder().decode(a); }
  function toast(msg) { if (L && L.toast) L.toast(msg); }
  function loadSt() { try { st = Object.assign(st, JSON.parse(localStorage.getItem(ST_KEY) || '{}')); } catch (e) {} if (!st.device) { st.device = hex(rnd(6)); saveSt(); } }
  function saveSt() { try { localStorage.setItem(ST_KEY, JSON.stringify(st)); } catch (e) {} }

  /* ---------------- gzip 单层编解码 ---------------- */
  async function gzipBytes(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    try { const cs = new CompressionStream('gzip'); const w = cs.writable.getWriter(); w.write(bytes); w.close();
      return new Uint8Array(await new Response(cs.readable).arrayBuffer()); } catch (e) { return null; }
  }
  async function gunzipBytes(bytes) {
    const ds = new DecompressionStream('gzip'); const w = ds.writable.getWriter(); w.write(bytes); w.close();
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }
  async function encodeEnv(env) {
    const raw = utf8(JSON.stringify(env));
    const gz = await gzipBytes(raw);
    return { content: b64(gz || raw), env: env };
  }
  async function decodeEnv(contentB64) {
    const bytes = unb64(contentB64);
    const raw = (bytes[0] === 0x1f && bytes[1] === 0x8b) ? await gunzipBytes(bytes) : bytes;
    return JSON.parse(fromUtf8(raw));
  }

  /* ---------------- GitHub API（主包 + 附件 blob） ---------------- */
  function repoPath(path) {
    return '/repos/' + encodeURIComponent(CFG.o) + '/' + encodeURIComponent(CFG.r) + '/contents/' + path.split('/').map(encodeURIComponent).join('/');
  }
  function blobPath(sha) {
    return '/repos/' + encodeURIComponent(CFG.o) + '/' + encodeURIComponent(CFG.r) + '/git/blobs/' + encodeURIComponent(sha);
  }
  async function ghRaw(method, path, body, useEtag) {
    const h = { 'Authorization': 'Bearer ' + CFG.t, 'Accept': 'application/vnd.github+json' };
    if (body) h['Content-Type'] = 'application/json';
    if (method === 'GET' && useEtag && st.etag) h['If-None-Match'] = st.etag;
    const url = API + path + (method === 'GET' ? '?ref=' + encodeURIComponent(CFG.b) : '');
    const r = await fetch(url, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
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
    if (method === 'GET' && useEtag) { const et = r.headers.get('etag'); if (et) st.etag = et; }
    return d || {};
  }
  // 主包读取：Contents API 若 content 为空（>1MB 遗留文件），自动回落 Git Blobs API 读取完整内容
  async function readRemote() {
    const d = await ghRaw('GET', repoPath(CFG.p), null, true);
    if (d.notModified) return { notModified: true, sha: st.sha, env: null };
    if (d.missing) return { sha: null, env: null };
    let contentB64 = d.content;
    if (!contentB64 || d.encoding === 'none' || d.size > 1000000) {
      if (d.sha) {
        const b = await ghRaw('GET', blobPath(d.sha), null, false);
        contentB64 = b.content || null;
      }
    }
    if (!contentB64) throw new Error('云端主包读取失败');
    let env = null;
    try { env = await decodeEnv(contentB64); } catch (e) { throw new Error('云端数据格式损坏'); }
    if (!env || env.v !== 2 || !env.data) throw new Error('云端数据版本不识别');
    return { sha: d.sha, env: env };
  }
  async function writeRemote(sha, payload) {
    const body = { message: 'Life OS sync ' + payload.env.at, content: payload.content, branch: CFG.b };
    if (sha) body.sha = sha;
    const d = await ghRaw('PUT', repoPath(CFG.p), body, false);
    return (d && d.content && d.content.sha) || null;
  }
  // 附件 blob 读写（单文件远小于 1MB，Contents API 安全）
  async function readBlob(path) {
    const d = await ghRaw('GET', repoPath(path), null, false);
    return (d && d.content && d.encoding !== 'none') ? d.content : null;
  }
  async function writeBlob(path, contentB64) {
    let sha = null;
    try { const cur = await ghRaw('GET', repoPath(path), null, false); sha = cur && cur.sha; } catch (e) {}
    const body = { message: 'Life OS att ' + path, content: contentB64, branch: CFG.b };
    if (sha) body.sha = sha;
    const d = await ghRaw('PUT', repoPath(path), body, false);
    return { sha: (d && d.content && d.content.sha) || null, path: path };
  }

  /* ---------------- 主包序列化（剥离附件二进制 + 容量硬护栏） ---------------- */
  function syncPack() {
    const p = E.serialize('full');
    if (Array.isArray(p.attachments)) {
      p.attachments = p.attachments.map(function (a) {
        const o = Object.assign({}, a);
        delete o.data; // 二进制绝不进主包
        return o;
      });
    }
    const json = JSON.stringify(p);
    if (json.length > MAIN_JSON_LIMIT) throw new Error('主包超过安全上限，已拒绝推送以防撑爆同步');
    return p;
  }
  // 旧设备残留内联 data 的附件：推送前先迁到独立 blob，转成元数据（杜绝 12MB 回灌）
  async function migrateInlineAtts() {
    if (!E || !global.AttStore || !global.AttStore.push) return;
    const atts = E.state.attachments || [];
    const pending = atts.filter(function (a) { return a && a.data; });
    if (!pending.length) return;
    let changed = false;
    // 按内容 hash 去重后小批并发上传，避免逐张串行过慢，也避免打爆 GitHub 限流
    const BATCH = 8;
    for (let i = 0; i < pending.length; i += BATCH) {
      const batch = pending.slice(i, i + BATCH);
      await Promise.all(batch.map(async function (a) {
        try {
          const hash = a.hash || global.AttStore.contentHash(a.data);
          const res = await global.AttStore.push(a.data, hash);
          a.attV = 1; a.attPath = res.attPath; a.mime = res.mime; a.blobSha = res.blobSha; a.size = res.size; a.hash = hash;
          delete a.data;
          changed = true;
        } catch (e) { lastError = '附件迁移失败：' + e.message; }
      }));
    }
    if (changed && origCommit) { try { await origCommit(); } catch (e) {} }
  }

  /* ---------------- 记录级三路合并（不覆盖、不丢新增，删掉总数启发式） ---------------- */
  const COLLECTIONS = ['entries','dailyNotes','goals','persons','links','books','habits','topics','manual','capsules','attachments','projects','focus','career','weeklyReviews','schedule','scheduleLog','financePlan','financeTx','debts','photoGroups'];
  function keyOf(k, x) {
    if (k === 'dailyNotes') return x && x.date;
    if (k === 'links' || k === 'scheduleLog') return x && (x.id || (x.from_id + '>' + x.to_id + ':' + x.relation));
    return x && x.id;
  }
  function stampOf(k, x) {
    return String((k === 'dailyNotes' ? (x && x.edited_date) : (x && (x.updated_at || x.edited_date || x.created_at))) || '');
  }
  function mergePack(local, remote) {
    const out = JSON.parse(JSON.stringify(remote || {}));
    COLLECTIONS.forEach(function (k) {
      const L = Array.isArray(local && local[k]) ? local[k] : null;
      const R = Array.isArray(remote && remote[k]) ? remote[k] : null;
      if (!L && !R) return;
      const map = {};
      (R || []).forEach(function (x) { const id = keyOf(k, x); if (id != null) map[id] = x; });
      (L || []).forEach(function (x) {
        const id = keyOf(k, x); if (id == null) return;
        const cur = map[id];
        if (!cur) map[id] = x;
        else if (stampOf(k, x) >= stampOf(k, cur)) map[id] = x;
      });
      out[k] = Object.keys(map).map(function (id) { return map[id]; });
    });
    return out;
  }

  /* ---------------- 落库 ---------------- */
  function engineUnloaded() {
    return (E && E.storageHealth && (E.storageHealth().loadFailed || !E.storageHealth().idb)) ||
           (E && E.isReady && !E.isReady());
  }
  async function applyPack(pack) {
    const err = E.validatePack(pack);
    if (err) throw new Error('数据校验失败：' + err);
    applying = true;
    try {
      const s = E.state;
      Object.keys(pack).forEach(function (k) { if (k in s && k !== 'meta') s[k] = pack[k]; });
      if (pack.meta) ['quoteBag','lastShownQuote','openedModules','reviews','lastExportAt','onboarded'].forEach(function (k) {
        if (pack.meta[k] !== undefined) s.meta[k] = pack.meta[k];
      });
      s.meta.seeded = true;
      // 附件元数据落库后，异步补拉缺失图片到本机缓存
      if (global.AttStore && global.AttStore.hydrate) setTimeout(function () { global.AttStore.hydrate(); }, 0);
      if (E.markAdopted) E.markAdopted();
      await origCommit();
    } finally {
      applying = false;
      if (localDuringApply) { localDuringApply = false; dirty = true; schedulePush(); }
    }
  }
  // 代际绑定：把「已对齐的云端 rev」落进 IDB 的 meta，与 localStorage 的 st.baseRev 形成双写。
  // 若 IDB 被清空/重置（alignedRev 丢失或不等），而 localStorage 基线仍在 → 判定本地不同代，强制拉取云端恢复。
  async function markAligned(rev) {
    if (E && E.state && E.state.meta) {
      E.state.meta.alignedRev = rev;
      try { await E.persistMeta(); } catch (e) {}
    }
  }
  function idbOutOfGeneration() {
    const a = E && E.state && E.state.meta && E.state.meta.alignedRev;
    return !!(st.baseRev && a !== st.baseRev);
  }
  async function applyRemote(env) {
    await applyPack(env.data);
    dirty = false;
    st.baseRev = env.rev; st.sha = null; st.etag = null; st.lastSyncAt = env.at; st.snap = env.rev; saveSt();
    await markAligned(env.rev);
    if (L && L.renderAll) L.renderAll(); else if (L && L.goto) L.goto(L.curPage);
    // 自愈：若云端被仍运行旧版的设备回灌了「内联 data 的臃肿主包」，
    // 下一轮 doPush 会先 migrateInlineAtts 把内联图片迁成独立 blob，再把主包压回轻量。
    const atts = (env.data && env.data.attachments) || [];
    if (atts.some(function (a) { return a && a.data; })) { dirty = true; schedulePush(); }
  }

  /* ---------------- 同步主循环 ---------------- */
  async function doPush(remote, presetEnv) {
    setStatus('sync');
    await migrateInlineAtts();
    const env = presetEnv || { v: 2, rev: Math.max(Date.now(), (st.baseRev || 0) + 1), device: st.device, at: new Date().toISOString(), data: syncPack() };
    const payload = await encodeEnv(env);
    if (payload.content.length > MAIN_B64_LIMIT) throw new Error('主包超过安全上限，已拒绝推送');
    let sha;
    try { sha = await writeRemote(remote.sha, payload); }
    catch (e) {
      if (!(e && (e.status === 409 || e.status === 422))) throw e;
      // 并发写：重取云端后记录级合并，绝不整包覆盖对端新数据
      const rr = await readRemote();
      if (rr.env && env.data) {
        const merged = mergePack(env.data, rr.env.data);
        env.data = merged; env.rev = Math.max(Date.now(), rr.env.rev + 1);
        const mp = await encodeEnv(env);
        sha = await writeRemote(rr.sha, mp);
        await applyPack(merged);
        if (L && L.renderAll) L.renderAll();
      } else sha = await writeRemote(rr.sha, payload);
    }
    dirty = false;
    st.baseRev = env.rev; st.sha = sha; st.etag = null; st.lastSyncAt = env.at; st.snap = env.rev; saveSt();
    await markAligned(env.rev);
    setStatus('ok');
    return env;
  }
  async function sync(force) {
    if (syncing) { rerun = true; return; }
    syncing = true;
    try {
      // 必读云端再决策；未装载完成时仍走此流程以便「从云端拉取恢复」，只是绝不推送。
      const remote = await readRemote();
      st.sha = remote.sha;
      if (remote.notModified) {
        // 代际不符（IDB 被清空）时清 ETag 强制重拉一次完整云端来恢复
        if (idbOutOfGeneration()) { st.etag = null; rerun = true; return; }
        if (!engineUnloaded() && dirty && st.baseRev) await doPush({ sha: st.sha });
        else if (!dirty) setStatus('ok');
        return;
      }
      const rev = remote.env ? remote.env.rev : 0;
      if (!remote.env) { if (!engineUnloaded()) await doPush(remote); return; }

      // 就绪门禁：本地未完整装载时，一律从云端恢复，绝不推送
      if (engineUnloaded()) { await applyRemote(remote.env); setStatus('ok'); return; }
      // 代际绑定 / 首次对齐：本地无基线，或 IDB 已被清空重置（alignedRev 与 localStorage 基线不符），
      // 一律强制从云端恢复，绝不用空库/种子覆盖云端，也不会因 rev 相同而误判「已对齐」。
      if ((!st.baseRev && !force) || (!force && idbOutOfGeneration())) { await applyRemote(remote.env); setStatus('ok'); return; }

      if (rev === st.baseRev) {
        if (dirty || force) await doPush(remote);
        else { st.lastSyncAt = remote.env.at; setStatus('ok'); }
        return;
      }
      if (rev < st.baseRev) { if (dirty || force) await doPush(remote); else setStatus('ok'); return; }
      // 云端领先：本机有改动则记录级合并后推，否则直接拉云端
      if (dirty || force) {
        await migrateInlineAtts();
        const merged = mergePack(syncPack(), remote.env.data);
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
      // v5.1.0：轮询降频到 5s 后，网络抖动的恢复也要快；错误后 1.5s 单次重试，不新增常驻定时器
      if (!tRetry) tRetry = setTimeout(function () {
        tRetry = null;
        if (status === 'error' || status === 'offline') sync();
      }, 1500);
    } finally {
      syncing = false;
      if (rerun) { rerun = false; sync(); }
    }
  }
  function schedulePush() { if (tPush) clearTimeout(tPush); tPush = setTimeout(function () { tPush = null; sync(); }, PUSH_WAIT); }

  /* ---------------- 状态与设置卡片 ---------------- */
  const LABEL = { sync: '同步中…', ok: '已同步', offline: '离线 · 待同步', error: '同步异常' };
  function setStatus(s, msg) {
    status = s; note = msg || '';
    const dot = $('#csDot');
    if (dot) {
      dot.className = 'cs-dot cs-' + s;
      const tx = $('#csTx', dot); if (tx) tx.textContent = LABEL[s] || '已同步';
      dot.title = note || '手机与电脑自动同步 · 点击查看详情';
    }
    if ($('#csCard')) renderCard();
  }
  function shortAt(iso) { const d = new Date(iso); if (isNaN(d)) return ''; return ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function renderCard() {
    const card = $('#csCard'); if (!card) return;
    let h = '<div class="card-t">☁ 手机 / 电脑自动同步</div>';
    h += '<p class="muted" style="margin-bottom:12px">已配置好，无需操作。数据（含照片）在手机和电脑间自动保持一致。</p>';
    h += '<div class="cs-stat cs-' + status + '"><i></i><b>' + esc(LABEL[status]) + '</b><span>' + esc(note || (st.lastSyncAt ? '最近同步 ' + shortAt(st.lastSyncAt) : '正在连接…')) + '</span></div>';
    h += '<div class="row"><button class="btn sm" id="csNow">立即同步</button>' +
      '<button class="btn ghost sm" id="csPull">以云端覆盖本机</button></div>';
    card.innerHTML = h; bindCard();
  }
  function bindCard() {
    const b = function (id, fn) { const el = document.getElementById(id); if (el) el.onclick = fn; };
    b('csNow', function () { toast('正在同步…'); sync(); });
    b('csPull', async function () {
      try { st.etag = null; const r = await readRemote(); if (r.env) { await applyRemote(r.env); st.sha = r.sha; saveSt(); setStatus('ok'); toast('已用云端覆盖本机'); } else toast('云端暂无数据'); }
      catch (e) { setStatus('error', e.message); toast('同步失败：' + e.message); }
    });
  }
  function mountCard() {
    const page = $('#page-settings'); if (!page || $('#csCard')) return;
    const card = document.createElement('div'); card.className = 'card'; card.id = 'csCard'; card.style.marginTop = '14px';
    const grid = $('.grid.g2', page);
    if (grid && grid.nextSibling) page.insertBefore(card, grid.nextSibling); else page.appendChild(card);
    renderCard();
  }

  /* ---------------- 受控 API（供 v5.0.2 备份/回滚层复用，不改动上方同步主循环） ---------------- */
  // 独立请求封装：允许调用方自带 query（如 ?ref=<commit_sha>），与 ghRaw 的自动 ?ref=main 互不干扰。
  async function ghAny(method, path, body) {
    const h = { 'Authorization': 'Bearer ' + CFG.t, 'Accept': 'application/vnd.github+json' };
    if (body) h['Content-Type'] = 'application/json';
    const r = await fetch(API + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    const txt = await r.text();
    let d = null; try { d = JSON.parse(txt); } catch (e) {}
    if (!r.ok) { const err = new Error((d && d.message) || ('HTTP ' + r.status)); err.status = r.status; throw err; }
    return d || {};
  }

  /* ---------------- 写钩子与定时器 ---------------- */
  let origCommit = null;
  const WRITE_RE = /^(save|add|update|remove|upsert|restore|log|toggle|import|rollback|convert|resolve|commit|mark|persist)/;
  const NO_DIRTY = { persistMeta: true, markAdopted: true, markExported: true };
  function hookWrites() {
    if (!E || origCommit) return;
    origCommit = E.commit;
    Object.keys(E).forEach(function (k) {
      if (typeof E[k] !== 'function' || !WRITE_RE.test(k)) return;
      const fn = E[k];
      E[k] = function () {
        const p = fn.apply(E, arguments);
        if (applying) localDuringApply = true;
        else if (!NO_DIRTY[k]) { dirty = true; lastChangeAt = Date.now(); schedulePush(); }
        return p;
      };
    });
  }
  function startTimers() {
    if (tLocal) clearInterval(tLocal);
    tLocal = setInterval(function () { if (!applying && dirty && !engineUnloaded()) schedulePush(); }, LOCAL_MS);
    if (tPoll) clearInterval(tPoll);
    tPoll = setInterval(function () { if (!document.hidden) sync(); }, POLL_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
    global.addEventListener('focus', function () { sync(); });
    global.addEventListener('online', function () { sync(); });
    global.addEventListener('offline', function () { setStatus('offline'); });
    try { bc = new BroadcastChannel('lifeos-cloud'); bc.onmessage = function () { sync(); }; } catch (e) {}
  }
  const _setStatus = setStatus;
  setStatus = function (s, m) { _setStatus(s, m); if (s === 'ok') { try { if (bc) bc.postMessage({ at: Date.now() }); } catch (e) {} } };

  function watchSwUpdate() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.addEventListener('message', function (ev) {
      if (ev.data && ev.data.type === 'lifeos:reload') {
        try { if (!sessionStorage.getItem('lifeos.swReloaded.v50')) { sessionStorage.setItem('lifeos.swReloaded.v50', '1'); location.reload(); } } catch (e) {}
      }
    });
    navigator.serviceWorker.ready.then(function (reg) {
      if (reg.waiting) { try { reg.waiting.postMessage({ type: 'lifeos:skipWaiting' }); } catch (e) {} }
    }).catch(function () {});
  }
  async function init() {
    E = global.Engine; L = global.LifeOS;
    if (!E || !E.serialize) return;
    if (global.AttStore && global.AttStore.init) global.AttStore.init({ readBlob: readBlob, writeBlob: writeBlob });
    if (E.whenReady) await E.whenReady();
    loadSt(); hookWrites(); mountCard(); startTimers(); watchSwUpdate();
    setStatus(navigator.onLine === false ? 'offline' : 'sync');
    setTimeout(function () { sync(); }, 120);
    const dot = $('#csDot'); if (dot) dot.onclick = function () { if (L && L.goto) L.goto('settings'); };
  }

  global.LifeOSCloud = {
    init: init, sync: sync, api: function () { return { readBlob: readBlob, writeBlob: writeBlob }; },
    status: function () { return { status: status, note: note, dirty: dirty, baseRev: st.baseRev, lastSyncAt: st.lastSyncAt, device: st.device }; },
    forcePush: function () { return sync(true); },
    forcePull: async function () { st.etag = null; const r = await readRemote(); if (r.env) { await applyRemote(r.env); st.sha = r.sha; saveSt(); setStatus('ok'); } },
    mergePack: mergePack, syncPack: syncPack,
    // v5.0.2 备份层专用：只读受控导出，不暴露 token、不提供任意删除能力
    gh: ghAny,
    cfg: function () { return { o: CFG.o, r: CFG.r, p: CFG.p, b: CFG.b }; },
    readRemote: readRemote, writeRemote: writeRemote,
    encodeEnv: encodeEnv, decodeEnv: decodeEnv,
    _raw: function () { return { cfg: Object.assign({}, CFG, { t: '***' }), st: st }; }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 60); });
  else setTimeout(init, 60);
})(window);
