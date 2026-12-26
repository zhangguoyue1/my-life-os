/* Life OS v4.3 · 云同步层
 * 目标：手机 / PC 两端共用一份数据，数据落在 GitHub 私有仓，准实时（≤12s）双向同步。
 * 隐私边界：
 *   - 公开站只放代码，绝不含令牌、密钥、任何个人数据；
 *   - 令牌与同步密钥只保存在每台设备自己的 localStorage，随「同步码」由用户自行传递；
 *   - 上传内容先在本机 AES-GCM 加密，GitHub 上只有密文与时间戳，仓库即使被看到也读不出内容；
 *   - 公开脱敏数据（notes.js 等）完全不参与同步，不改动既有本地主存结构。
 */
(function (global) {
  'use strict';

  const API = 'https://api.github.com';
  const CFG_KEY = 'lifeos.cloud.cfg.v1';
  const ST_KEY = 'lifeos.cloud.state.v1';
  const DEF = { o: 'zhangguoyue1', r: 'my-life-os-data', p: 'lifeos.json.enc', b: 'main' };
  const LOCAL_MS = 900;    // 本地变更指纹兜底检测
  const POLL_MS = 8000;    // 云端轮询（准实时）
  const PUSH_WAIT = 500;   // 停止输入后落云

  let E = null, L = null;
  let cfg = null;
  let st = { baseRev: 0, sha: null, lastSyncAt: null, device: null, conflict: null };
  let syncedFp = null, dirty = false, lastChangeAt = 0;
  let applying = false, syncing = false, rerun = false;
  let tLocal = null, tPoll = null, tPush = null, bc = null;
  let status = 'off';   // off | sync | ok | offline | conflict | error
  let note = '';
  let lastError = '';

  /* ---------------- 小工具 ---------------- */
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rnd(n) {
    const a = new Uint8Array(n);
    if (global.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256);
    return a;
  }
  function hex(a) { return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function unhex(s) {
    const a = new Uint8Array(s.length / 2);
    for (let i = 0; i < a.length; i++) a[i] = parseInt(s.substr(i * 2, 2), 16);
    return a;
  }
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
  function b64url(s) { return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64url(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return atob(s); }
  function toast(msg) { if (L && L.toast) L.toast(msg); }

  /* ---------------- 配置与状态持久化（仅本机） ---------------- */
  function loadCfg() {
    try { cfg = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch (e) { cfg = null; }
    try { st = Object.assign(st, JSON.parse(localStorage.getItem(ST_KEY) || '{}')); } catch (e) {}
    if (!st.device) { st.device = hex(rnd(6)); saveSt(); }
  }
  function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {} }
  function saveSt() { try { localStorage.setItem(ST_KEY, JSON.stringify(st)); } catch (e) {} }
  function validCfg(c) { return !!(c && c.t && c.o && c.r && c.p && c.b && c.k && c.s); }

  function makeCfg(t, o, r, key) {
    return {
      t: String(t || '').trim(),
      o: String(o || DEF.o).trim(),
      r: String(r || DEF.r).trim(),
      p: DEF.p, b: DEF.b,
      k: String(key || hex(rnd(32))).trim(),
      s: hex(rnd(16)),
      d: st.device
    };
  }
  function syncCode() {
    if (!validCfg(cfg)) return '';
    return location.origin + location.pathname.replace(/index\.html$/, '') + '#sync=' + b64url(JSON.stringify(cfg));
  }
  function importCode(code) {
    let raw = String(code || '').trim();
    const i = raw.indexOf('#sync=');
    if (i >= 0) raw = raw.slice(i + 6);
    raw = raw.replace(/^sync=/, '');
    if (!raw) return '同步码为空';
    let c;
    try { c = JSON.parse(unb64url(raw)); } catch (e) { return '同步码格式不对，请完整复制'; }
    // 精简同步码可省略固定的仓库/路径参数，用默认值补齐（完整旧码照旧兼容）
    if (!c.o) c.o = DEF.o;
    if (!c.r) c.r = DEF.r;
    if (!c.p) c.p = DEF.p;
    if (!c.b) c.b = DEF.b;
    if (!validCfg(c)) return '同步码缺少令牌或密钥信息';
    cfg = c;
    cfg.d = st.device; // 设备身份必须是本机自己的，否则两端同 ID 会让冲突保护失效
    saveCfg();
    st.baseRev = 0; st.sha = null; st.conflict = null; saveSt();
    try { global.history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    return null;
  }

  /* ---------------- 加密（Web Crypto AES-GCM） ---------------- */
  function cryptoOk() { return !!(global.crypto && global.crypto.subtle && global.TextEncoder); }
  let keyPromise = null;
  function key() {
    if (!keyPromise) {
      keyPromise = crypto.subtle.importKey('raw', utf8(cfg.k), 'PBKDF2', false, ['deriveKey']).then(function (km) {
        return crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: unhex(cfg.s), iterations: 100000, hash: 'SHA-256' },
          km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      });
    }
    return keyPromise;
  }
  async function encrypt(text) {
    const iv = rnd(12);
    const buf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, await key(), utf8(text));
    return { iv: b64(iv), cipher: b64(new Uint8Array(buf)) };
  }
  async function decrypt(iv, cipher) {
    const buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(), unb64(cipher));
    return fromUtf8(new Uint8Array(buf));
  }

  /* ---------------- GitHub Contents API ---------------- */
  function apiPath() {
    return '/repos/' + encodeURIComponent(cfg.o) + '/' + encodeURIComponent(cfg.r) +
      '/contents/' + cfg.p.split('/').map(encodeURIComponent).join('/');
  }
  async function gh(method, body, etag) {
    const h = { 'Authorization': 'Bearer ' + cfg.t, 'Accept': 'application/vnd.github+json' };
    if (body) h['Content-Type'] = 'application/json';
    if (etag) h['If-None-Match'] = etag;
    // ts 破坏 GitHub CDN 对 contents 的短时缓存，否则另一端刚 push 这里仍读到旧信封
    const r = await fetch(API + apiPath() + (method === 'GET' ? '?ref=' + encodeURIComponent(cfg.b) + '&ts=' + Date.now() : ''), {
      method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store'
    });
    if (r.status === 304) return { notModified: true };
    if (r.status === 404 && method === 'GET') return { missing: true };
    const txt = await r.text();
    let d = null; try { d = JSON.parse(txt); } catch (e) {}
    if (!r.ok) {
      const msg = (d && d.message) || ('HTTP ' + r.status);
      const e = new Error(r.status === 401 ? '令牌无效或已过期（401）' : r.status === 403 ? '令牌权限不足或触发限流（403）' : msg);
      e.status = r.status;
      throw e;
    }
    return d;
  }
  async function readRemote() {
    const d = await gh('GET');
    if (d.missing) return { sha: null, env: null };
    let env = null;
    try { env = JSON.parse(fromUtf8(unb64(d.content))); } catch (e) { throw new Error('云端数据格式损坏'); }
    if (!env || env.v !== 1 || !env.cipher) throw new Error('云端数据版本不识别');
    return { sha: d.sha, env: env };
  }
  async function writeRemote(sha, env) {
    const body = {
      message: 'Life OS sync ' + env.at,
      content: b64(utf8(JSON.stringify(env))),
      branch: cfg.b
    };
    if (sha) body.sha = sha;
    const d = await gh('PUT', body);
    return (d && d.content && d.content.sha) || null;
  }

  /* ---------------- 本地数据指纹与落库 ---------------- */
  function localFingerprint() {
    const p = E.serialize('full');
    // meta 里的 openedModules / quoteBag 会随页面导航变化，不是用户数据，排除以免产生「假改动」
    delete p.exportedAt; delete p.counts; delete p.meta;
    const s = JSON.stringify(p);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36) + ':' + s.length;
  }
  function detectLocal() {
    if (applying || !cfg) return;
    const fp = localFingerprint();
    if (syncedFp !== null && fp !== syncedFp) { dirty = true; lastChangeAt = Date.now(); }
  }
  async function applyRemote(env) {
    const pack = JSON.parse(await decrypt(env.iv, env.cipher));
    const err = E.validatePack(pack);
    if (err) throw new Error('云端数据校验失败：' + err);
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
      syncedFp = localFingerprint();
      dirty = false;
      st.baseRev = env.rev; st.sha = null; st.lastSyncAt = env.at; st.conflict = null;
      saveSt();
      if (L && L.renderAll) L.renderAll();
      else if (L && L.goto) L.goto(L.curPage);
    } finally { applying = false; }
  }

  /* ---------------- 同步主循环 ---------------- */
  async function doPush(remote, force) {
    setStatus('sync');
    const pack = E.serialize('full');
    const enc = await encrypt(JSON.stringify(pack));
    const env = { v: 1, rev: Date.now(), device: st.device, at: new Date().toISOString(), iv: enc.iv, cipher: enc.cipher };
    let sha;
    try { sha = await writeRemote(remote.sha, env); }
    catch (e) {
      if (!(e && (e.status === 409 || e.status === 422))) throw e;
      // 两端几乎同时写：重取 sha；若确实是另一端的新数据，交给冲突处理而不是硬覆盖
      const rr = await readRemote();
      if (rr.env && rr.env.rev > st.baseRev && rr.env.device !== st.device && !force) {
        st.conflict = { at: rr.env.at, device: rr.env.device, rev: rr.env.rev };
        saveSt(); setStatus('conflict'); return null;
      }
      sha = await writeRemote(rr.sha, env);
    }
    syncedFp = localFingerprint();
    dirty = false;
    st.baseRev = env.rev; st.sha = sha; st.lastSyncAt = env.at; st.conflict = null;
    saveSt();
    setStatus('ok');
    return env;
  }
  async function sync(force) {
    if (!validCfg(cfg) || syncing) { if (syncing) rerun = true; return; }
    if (!cryptoOk()) { setStatus('error', '此环境不支持加密，请用 https 站点或本机双击版'); return; }
    syncing = true;
    try {
      // 冲突是本机已知状态，先即时反映，不必等一次网络往返（状态点/卡片立刻给出解决入口）
      if (st.conflict && !force) { setStatus('conflict'); return; }
      detectLocal();
      const remote = await readRemote();
      st.sha = remote.sha;
      const rev = remote.env ? remote.env.rev : 0;

      if (!remote.env) { await doPush(remote, force); return; }
      if (rev === st.baseRev) {
        if (dirty || force) await doPush(remote, force);
        else { st.lastSyncAt = remote.env.at; setStatus('ok'); }
        return;
      }
      if (rev < st.baseRev) { await doPush(remote, force); return; }

      // 云端比本机基准新
      if (remote.env.device === st.device && !force) { await applyRemote(remote.env); return; }
      if (!dirty) { await applyRemote(remote.env); setStatus('ok'); return; }
      // 两端都有实质改动：不静默丢任何一边，明确提示由用户选一份为准
      st.conflict = { at: remote.env.at, device: remote.env.device, rev: rev };
      saveSt(); setStatus('conflict'); return;
    } catch (e) {
      lastError = (e && e.message) || String(e);
      setStatus(navigator.onLine === false ? 'offline' : 'error', lastError);
    } finally {
      syncing = false;
      if (rerun) { rerun = false; setTimeout(function () { sync(); }, 300); }
    }
  }
  function schedulePush() {
    if (tPush) clearTimeout(tPush);
    tPush = setTimeout(function () { tPush = null; sync(); }, PUSH_WAIT);
  }

  /* ---------------- 状态与界面 ---------------- */
  const LABEL = {
    off: '未开启云同步', sync: '正在同步…', ok: '已同步',
    offline: '离线 · 待同步', conflict: '两端都有改动', error: '同步异常'
  };
  function setStatus(s, msg) {
    status = s; note = msg || '';
    const dot = $('#csDot');
    if (dot) {
      dot.className = 'cs-dot cs-' + s;
      const tx = $('#csTx', dot);
      if (tx) tx.textContent = LABEL[s] + (s === 'ok' && st.lastSyncAt ? ' · ' + shortAt(st.lastSyncAt) : '');
      dot.title = note || ('GitHub 私有仓 ' + (cfg ? cfg.o + '/' + cfg.r : '') + ' · 点击去设置');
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
    const on = validCfg(cfg);
    let h = '<div class="card-t">☁ 云同步 · 手机 / PC 两端一致 <span class="lnk" id="csHelp">怎么配？</span></div>';
    h += '<p class="muted" style="margin-bottom:12px">数据加密后存在你的 GitHub <b>私有仓库</b>，公开站只有代码。两端填入同一段「同步码」即可自动双向同步（约 12 秒内）。</p>';
    h += '<div class="cs-stat cs-' + status + '"><i></i><b>' + esc(LABEL[status]) + '</b>' +
      '<span>' + esc(note || (on ? cfg.o + '/' + cfg.r + ' · ' + cfg.p : '尚未配置')) + '</span></div>';
    if (st.conflict) {
      h += '<div class="cs-alert">⚠ 检测到另一端也有改动（' + esc(shortAt(st.conflict.at)) + '）。请选一份为准：' +
        '<div class="row" style="margin-top:8px"><button class="btn sm" id="csUseLocal">以本机覆盖云端</button>' +
        '<button class="btn ghost sm" id="csUseRemote">以云端覆盖本机</button></div></div>';
    }
    if (!on) {
      h += '<div class="cs-form">' +
        '<label>GitHub 令牌（仅存本机浏览器，绝不上传）</label><input id="csToken" type="password" placeholder="ghp_… 或 github_pat_…" autocomplete="off">' +
        '<label>私有数据仓库</label><input id="csRepo" value="' + esc(DEF.o + '/' + DEF.r) + '" placeholder="owner/repo">' +
        '<label>同步密钥（留空自动生成；两端必须一致）</label><input id="csKey" placeholder="留空自动生成">' +
        '<div class="row" style="margin-top:10px"><button class="btn" id="csEnable">启用云同步</button></div>' +
        '<label style="margin-top:12px">已有同步码？直接粘贴接入</label><div class="row"><input id="csCode" class="grow" placeholder="粘贴 #sync=… 或完整链接"><button class="btn ghost sm" id="csImport">接入</button></div>' +
        '</div>';
    } else {
      h += '<div class="row" style="margin-bottom:10px">' +
        '<button class="btn sm" id="csNow">立即同步</button>' +
        '<button class="btn ghost sm" id="csCopy">复制同步码</button>' +
        '<button class="btn ghost sm" id="csPull">以云端覆盖本机</button>' +
        '<button class="btn ghost sm" id="csPush">以本机覆盖云端</button>' +
        '<button class="btn danger sm" id="csOff">停用</button></div>';
      h += '<div class="cs-code" id="csCodeBox">' + esc(syncCode()) + '</div>';
      h += '<p class="muted" style="margin-top:10px;font-size:11.5px">同步码里含令牌与密钥，等同账号凭据：只在你自己的设备间传递，贴完可清掉浏览器历史。仓库 <b>' + esc(cfg.o + '/' + cfg.r) + '</b> 请保持 Private。</p>';
    }
    card.innerHTML = h;
    bindCard();
  }
  function bindCard() {
    const b = function (id, fn) { const el = document.getElementById(id); if (el) el.onclick = fn; };
    b('csHelp', function () { toast('在任一设备填令牌启用 → 复制同步码 → 另一设备粘贴接入即可'); });
    b('csEnable', async function () {
      const t = ($('#csToken') || {}).value || '';
      const repo = (($('#csRepo') || {}).value || '').split('/');
      const k = ($('#csKey') || {}).value || '';
      if (!t.trim()) { toast('请先填 GitHub 令牌'); return; }
      cfg = makeCfg(t, repo[0], repo[1], k); saveCfg();
      keyPromise = null; st.baseRev = 0; st.sha = null; st.conflict = null; saveSt();
      toast('已启用，正在首次同步…'); await sync();
    });
    b('csImport', async function () {
      const err = importCode(($('#csCode') || {}).value || '');
      if (err) { toast(err); return; }
      keyPromise = null; toast('同步码已接入，正在拉取…'); await sync();
    });
    b('csNow', function () { toast('正在同步…'); sync(true); });
    b('csCopy', function () {
      const s = syncCode();
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(function () { toast('同步码已复制'); }, function () { toast('请手动长按选择下方同步码'); });
      else toast('请手动长按选择下方同步码');
    });
    b('csPull', async function () { await resolve('remote'); toast('已用云端覆盖本机'); });
    b('csPush', async function () { await resolve('local'); toast('已用本机覆盖云端'); });
    b('csUseRemote', async function () { await resolve('remote'); toast('已用云端覆盖本机'); });
    b('csUseLocal', async function () { await resolve('local'); toast('已用本机覆盖云端'); });
    b('csOff', function () {
      cfg = null; try { localStorage.removeItem(CFG_KEY); } catch (e) {}
      st.baseRev = 0; st.sha = null; st.conflict = null; saveSt();
      keyPromise = null; dirty = false; syncedFp = null;
      setStatus('off'); toast('云同步已停用，数据仍在本机');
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
  async function resolve(way) {
    st.conflict = null; saveSt();
    if (way === 'remote') {
      try {
        const r = await readRemote();
        if (r.env) { await applyRemote(r.env); st.sha = r.sha; saveSt(); setStatus('ok'); }
      } catch (e) { setStatus('error', e.message); }
      return;
    }
    try { const r = await readRemote(); await doPush(r, true); } catch (e) { setStatus('error', e.message); }
  }

  /* ---------------- 启动：包装真实写入口 + 定时器 ----------------
   * engine.js 内部保存走的是闭包里的 commit()，直接替换 E.commit 无效；
   * 但所有增强层都是 `E = window.Engine` 的对象引用、通过 E.xxx 动态取方法，
   * 因此包装导出的写方法即可捕获每一次真实写入。
   */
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
        if (!applying && cfg) { setTimeout(detectLocal, 0); schedulePush(); }
        return p;
      };
    });
  }
  function startTimers() {
    if (tLocal) clearInterval(tLocal);
    tLocal = setInterval(function () {
      if (!cfg || applying) return;
      const before = dirty;
      detectLocal();
      if (dirty && !before) schedulePush();
    }, LOCAL_MS);
    if (tPoll) clearInterval(tPoll);
    tPoll = setInterval(function () { if (cfg && !document.hidden) sync(); }, POLL_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && cfg) { detectLocal(); sync(); } });
    global.addEventListener('focus', function () { if (cfg) { detectLocal(); sync(); } });
    global.addEventListener('online', function () { if (cfg) sync(); });
    global.addEventListener('offline', function () { if (cfg) setStatus('offline'); });
    try {
      bc = new BroadcastChannel('lifeos-cloud');
      bc.onmessage = function () { if (cfg) sync(); };
    } catch (e) {}
  }
  function announce() { try { if (bc) bc.postMessage({ at: Date.now() }); } catch (e) {} }
  const _setStatus = setStatus;
  setStatus = function (s, m) {
    _setStatus(s, m);
    if (s === 'ok') announce();
  };

  function init() {
    E = global.Engine; L = global.LifeOS;
    if (!E || !E.serialize) return;
    loadCfg();
    hookWrites();
    mountCard();
    startTimers();

    // 同步码接入（hash 不发送到服务器）
    const hash = location.hash || '';
    if (hash.indexOf('#sync=') === 0) {
      const err = importCode(hash);
      if (!err) { keyPromise = null; setTimeout(function () { sync(); }, 200); }
      else toast('同步码接入失败：' + err);
    }

    if (validCfg(cfg)) {
      syncedFp = localFingerprint();
      setStatus(navigator.onLine === false ? 'offline' : 'sync');
      setTimeout(function () { sync(); }, 350);
    } else setStatus('off');

    // 顶部状态点点击 → 设置页
    const dot = $('#csDot');
    if (dot) dot.onclick = function () { if (L && L.goto) L.goto('settings'); };
  }

  global.LifeOSCloud = {
    init: init, sync: sync, resolve: resolve, status: function () { return { status: status, note: note, dirty: dirty, baseRev: st.baseRev, conflict: st.conflict, cfg: !!validCfg(cfg), device: st.device }; },
    config: function () { return cfg ? Object.assign({}, cfg, { t: '***' }) : null; },
    syncCode: syncCode, importCode: importCode, makeCfg: makeCfg,
    enable: function (t, o, r, k) { cfg = makeCfg(t, o, r, k); saveCfg(); keyPromise = null; return sync(); },
    disable: function () { cfg = null; try { localStorage.removeItem(CFG_KEY); } catch (e) {} setStatus('off'); },
    // 重置本机同步状态（保留设备身份），用于换仓 / 换同步码 / 排障；不影响本机数据
    reset: function () {
      cfg = null; keyPromise = null; dirty = false; syncedFp = null;
      st = { baseRev: 0, sha: null, lastSyncAt: null, device: st.device, conflict: null };
      try { localStorage.removeItem(CFG_KEY); } catch (e) {}
      saveSt(); setStatus('off');
    },
    forcePush: function () { return resolve('local'); },
    forcePull: function () { return resolve('remote'); },
    fingerprint: localFingerprint,
    cryptoOk: cryptoOk,
    _raw: function () { return { cfg: cfg, st: st }; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 60); });
  else setTimeout(init, 60);
})(window);
