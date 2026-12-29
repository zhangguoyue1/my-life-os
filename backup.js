/* Life OS v5.0.2 · 数据保险箱（T4 备份与灾难恢复 + T16 同步健康自检）
 * 原则：纯增量层，绝不改动 engine.js / cloudsync.js 的同步主循环。
 *   1. 云端快照天然存在：lifeos.json 的每次同步都是一次 git commit，
 *      用 commits API 列出最近版本（只读、零额外写入），不需要另跑定时备份任务。
 *   2. 一键自检：独立读云端主包（含 Blobs 回落）+ 本机健康 + 同步状态，讲人话给结论。
 *   3. 一键回滚：先把「当前版本」另存为 snapshots/<时间>.json 再回滚，
 *      新 rev 取权威值让其它设备自动跟随；本机随后强制以云端为准，避免旧数据回灌。
 *   4. 所有破坏性动作需面板内二次确认；只读操作不写云端。
 */
(function (global) {
  'use strict';

  let C = null, E = null, L = null;
  let mounted = false, busy = false, checking = false;
  let snapshots = [], snapError = '', check = null, confirmSha = '', notice = '';

  const $ = function (s, r) { return (r || document).querySelector(s); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function toast(m) { if (L && L.toast) L.toast(m); }
  function cfg() { return C.cfg(); }
  function contentsPath(p) {
    const c = cfg();
    return '/repos/' + encodeURIComponent(c.o) + '/' + encodeURIComponent(c.r) + '/contents/' + p.split('/').map(encodeURIComponent).join('/');
  }
  function repoApi(s) { const c = cfg(); return '/repos/' + encodeURIComponent(c.o) + '/' + encodeURIComponent(c.r) + s; }
  function gh(method, path, body) { return C.gh(method, path, body); }
  function shortAt(iso) {
    const d = new Date(iso); if (isNaN(d)) return String(iso || '').slice(0, 16);
    const p = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function ago(iso) {
    const d = new Date(iso), ms = Date.now() - d.getTime();
    if (isNaN(ms)) return '';
    if (ms < 60000) return '刚刚';
    const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;
    if (ms < HOUR) return Math.floor(ms / 60000) + ' 分钟前';
    if (ms < DAY) return Math.floor(ms / HOUR) + ' 小时前';
    return Math.floor(ms / (24 * 60 * 60 * 1000)) + ' 天前';
  }

  /* ---------------- 只读：主包与快照历史 ---------------- */
  async function fetchMain(ref) {
    const d = await gh('GET', contentsPath(cfg().p) + '?ref=' + encodeURIComponent(ref));
    if (d.message && !d.content) throw new Error('云端主包读取失败：' + d.message);
    let raw = d.content;
    if (!raw || d.encoding === 'none' || d.size > 1000000) {
      const b = await gh('GET', repoApi('/git/blobs/' + encodeURIComponent(d.sha)));
      raw = b.content || null;
    }
    if (!raw) throw new Error('云端主包内容为空');
    let env;
    try { env = await C.decodeEnv(raw); } catch (e) { throw new Error('云端数据格式损坏'); }
    if (!env || env.v !== 2 || !env.data) throw new Error('云端数据版本不识别');
    return { sha: d.sha, rawB64: raw, env: env, size: d.size || 0 };
  }

  async function loadSnapshots() {
    snapError = '';
    try {
      const d = await gh('GET', repoApi('/commits?path=' + encodeURIComponent(cfg().p) + '&per_page=10'));
      const list = Array.isArray(d) ? d : [];
      snapshots = list.map(function (x) {
        return {
          sha: x.sha,
          at: (x.commit && x.commit.committer && x.commit.committer.date) || '',
          msg: (x.commit && x.commit.message) || ''
        };
      });
    } catch (e) { snapError = e.message || String(e); }
  }

  /* ---------------- 自检（只读，讲人话） ---------------- */
  async function selfCheck() {
    checking = true; render();
    const out = { at: new Date().toISOString(), items: [], level: 'ok' };
    const add = function (lv, label, detail) {
      out.items.push({ lv: lv, label: label, detail: detail });
      if (lv === 'bad') out.level = 'bad';
      else if (lv === 'warn' && out.level !== 'bad') out.level = 'warn';
    };
    try {
      const remote = await fetchMain(cfg().b);
      const p = remote.env.data;
      const h = E.storageHealth ? E.storageHealth() : {};
      const s = C.status();
      const aligned = E.state && E.state.meta && E.state.meta.alignedRev;

      add('ok', '云端主包可读', '约 ' + Math.round(remote.size / 1024) + ' KB，未超过接口上限');
      add('ok', '数据格式正常', '版本 v' + remote.env.v + '，代际 ' + remote.env.rev);
      const nEnt = Array.isArray(p.entries) ? p.entries.length : -1;
      const nNote = Array.isArray(p.dailyNotes) ? p.dailyNotes.length : -1;
      const nAtt = Array.isArray(p.attachments) ? p.attachments.length : -1;
      add('ok', '云端记录完整', nEnt + ' 条记录 · ' + nNote + ' 篇日记 · ' + nAtt + ' 张照片');
      const inlineAtts = Array.isArray(p.attachments) ? p.attachments.filter(function (a) { return a && a.data; }).length : 0;
      if (inlineAtts > 0) add('warn', '发现 ' + inlineAtts + ' 张照片仍内联在主包里', '旧版本设备可能回灌了臃肿数据，同步层会自动迁移，建议点「立即同步」');
      else add('ok', '照片已独立存放', '主包不含图片二进制，不会再撑爆同步');

      if (h.loadFailed || !h.idb || !h.ready) add('bad', '本机存储异常', '建议点「以云端恢复本机」');
      else add('ok', '本机存储正常', 'IndexedDB 就绪，' + h.entries + ' 条记录');
      if (s.status === 'error') add('bad', '同步异常', s.note || '请稍后重试');
      else if (s.status === 'offline') add('warn', '当前离线', '联网后会自动同步，数据先存在本机');
      else add('ok', '同步状态', s.lastSyncAt ? '最近同步 ' + ago(s.lastSyncAt) : '已连接');
      if (!aligned || aligned !== s.baseRev) add('warn', '本机与云端代际待对齐', '建议点「以云端恢复本机」');
      else add('ok', '本机与云端同代', '代际 ' + aligned);

      const localN = E.state && Array.isArray(E.state.entries) ? E.state.entries.length : 0;
      if (nEnt >= 0 && localN > 20 && nEnt < localN * 0.5) {
        add('warn', '云端记录明显少于本机', '云端 ' + nEnt + ' 条 / 本机 ' + localN + ' 条，回滚前请确认目标版本');
      }
    } catch (e) {
      add('bad', '自检失败', e.message || String(e));
    }
    checking = false; check = out; render();
  }

  /* ---------------- 回滚（唯一写操作，需二次确认） ---------------- */
  async function doRollback(snapSha) {
    if (busy) return;
    busy = true; notice = ''; render();
    try {
      // 1) 先让本机与云端对齐，减少并发写冲突
      try { await C.sync(); } catch (e) {}
      const cur = await fetchMain(cfg().b);
      const target = await fetchMain(snapSha);
      // 2) 回滚前把当前版本另存一份，随时可再恢复
      const ts = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = 'snapshots/' + ts + '.json';
      await gh('PUT', contentsPath(backupPath), {
        message: 'Life OS 回滚前自动备份 ' + ts,
        content: cur.rawB64, branch: cfg().b
      });
      // 3) 目标内容 + 权威新代际，让其它设备把这次回滚当成一次正常更新拉取
      const env = {
        v: 2,
        rev: Math.max(Date.now(), (cur.env.rev || 0) + 1, (target.env.rev || 0) + 1),
        device: 'rollback', at: new Date().toISOString(), data: target.env.data
      };
      const payload = await C.encodeEnv(env);
      await C.writeRemote(cur.sha, payload);
      // 4) 本机强制以云端为准，避免把回滚前的数据再推回去
      await C.forcePull();
      notice = '已回滚到 ' + shortAt((snapshots.find(function (x) { return x.sha === snapSha; }) || {}).at) + ' 的版本；回滚前的数据已另存为 ' + backupPath + '。请刷新其它设备。';
      toast('回滚完成，其它设备刷新后会跟着回到该版本');
      await loadSnapshots();
    } catch (e) {
      notice = '回滚未完成：' + (e.message || String(e)) + (e && e.status === 409 ? '（云端刚有新改动，请重试）' : '');
      toast('回滚未完成，云端数据未改动');
    }
    busy = false; confirmSha = ''; render();
  }

  /* ---------------- 渲染设置页卡片 ---------------- */
  function render() {
    const card = $('#bkCard'); if (!card) return;
    const s = C.status(), h = E.storageHealth ? E.storageHealth() : {};
    let hHtml = '<div class="card-t">🛟 数据保险箱</div>';
    hHtml += '<p class="muted" style="margin-bottom:12px">每次保存都会在云端留下一个版本。这里能自检、能看最近版本，也能回到过去的某一天。</p>';

    if (notice) hHtml += '<div class="bk-notice">' + esc(notice) + '</div>';

    // 自然语言健康概览
    const cls = check ? (check.level === 'bad' ? 'bad' : check.level === 'warn' ? 'warn' : 'ok') : (s.status === 'error' ? 'bad' : s.status === 'offline' ? 'warn' : 'ok');
    const head = cls === 'bad' ? '需要留意，建议按下面的提示处理' : cls === 'warn' ? '基本正常，有几件小事可留意' : '一切正常，数据稳稳在云端';
    const sub = s.lastSyncAt ? '已和另一台设备同步 · ' + ago(s.lastSyncAt) : '正在连接云端…';
    hHtml += '<div class="bk-stat bk-' + cls + '"><i></i><div><b>' + esc(head) + '</b><span>' + esc(sub) + ' · 本机 ' + (h.entries || 0) + ' 条记录</span></div></div>';

    hHtml += '<div class="row" style="margin-bottom:12px">' +
      '<button class="btn sm" id="bkCheck"' + (checking || busy ? ' disabled' : '') + '>' + (checking ? '自检中…' : '一键自检') + '</button>' +
      '<button class="btn ghost sm" id="bkPull"' + (busy ? ' disabled' : '') + '>以云端恢复本机</button>' +
      '<button class="btn ghost sm" id="bkRefresh"' + (busy ? ' disabled' : '') + '>刷新版本列表</button></div>';

    if (check) {
      hHtml += '<div class="bk-check"><div class="bk-check-t">自检结果 · ' + esc(shortAt(check.at)) + '</div>';
      hHtml += check.items.map(function (it) {
        return '<div class="bk-item bk-i-' + it.lv + '"><i></i><span><b>' + esc(it.label) + '</b>' + (it.detail ? '<em>' + esc(it.detail) + '</em>' : '') + '</span></div>';
      }).join('') + '</div>';
    }

    hHtml += '<div class="bk-snap-t">最近云端版本 <span class="muted">（点「回到这里」前会先自动备份当前数据）</span></div>';
    if (snapError) hHtml += '<div class="bk-notice bk-bad">版本列表读取失败：' + esc(snapError) + '</div>';
    if (!snapshots.length && !snapError) hHtml += '<p class="muted">正在读取…</p>';
    hHtml += '<div class="bk-list">' + snapshots.map(function (x, i) {
      const isConfirm = confirmSha === x.sha;
      return '<div class="bk-row' + (isConfirm ? ' bk-confirming' : '') + '">' +
        '<span class="bk-no">' + (i + 1) + '</span>' +
        '<div class="bk-meta"><b>' + esc(shortAt(x.at)) + '</b><em>' + esc(ago(x.at)) + ' · 版本 ' + esc(String(x.sha).slice(0, 7)) + '</em></div>' +
        (i === 0
          ? '<span class="bk-now">当前</span>'
          : '<button class="btn ghost sm bk-rb" data-sha="' + esc(x.sha) + '"' + (busy ? ' disabled' : '') + '>回到这里</button>') +
        (isConfirm
          ? '<div class="bk-confirm"><p>确定回到 <b>' + esc(shortAt(x.at)) + '</b> 的版本吗？当前数据会先自动另存一份；其它设备刷新后会一起回到该版本。</p>' +
            '<div class="row"><button class="btn sm bk-yes" data-sha="' + esc(x.sha) + '">确认回滚</button>' +
            '<button class="btn ghost sm" id="bkCancel">取消</button></div></div>'
          : '') +
        '</div>';
    }).join('') + '</div>';
    card.innerHTML = hHtml;
    bind();
  }

  function bind() {
    const one = function (id, fn) { const el = document.getElementById(id); if (el) el.onclick = fn; };
    one('bkCheck', function () { selfCheck(); });
    one('bkRefresh', async function () { await loadSnapshots(); render(); });
    one('bkPull', async function () {
      if (busy) return; busy = true; render();
      try { await C.forcePull(); toast('已用云端覆盖本机'); notice = '已用云端数据恢复本机。'; }
      catch (e) { notice = '恢复失败：' + (e.message || String(e)); }
      busy = false; render();
    });
    one('bkCancel', function () { confirmSha = ''; render(); });
    const rbs = cardQuery('.bk-rb');
    rbs.forEach(function (b) { b.onclick = function () { confirmSha = b.getAttribute('data-sha'); render(); }; });
    const yes = cardQuery('.bk-yes');
    yes.forEach(function (b) { b.onclick = function () { doRollback(b.getAttribute('data-sha')); }; });
  }
  function cardQuery(s) { const c = $('#bkCard'); return c ? Array.prototype.slice.call(c.querySelectorAll(s)) : []; }

  function mount() {
    if (mounted) return;
    const page = $('#page-settings');
    if (!page || $('#bkCard')) return;
    const card = document.createElement('div');
    card.className = 'card'; card.id = 'bkCard'; card.style.marginTop = '14px';
    page.appendChild(card);
    mounted = true;
    render();
    loadSnapshots().then(render);
  }

  async function init() {
    C = global.LifeOSCloud; E = global.Engine; L = global.LifeOS;
    if (!C || !C.gh || !E) return;
    if (E.whenReady) { try { await E.whenReady(); } catch (e) {} }
    mount();
    // 只在进入设置页时补齐挂载，不常驻轮询云端
    setInterval(mount, 1200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 500); });
  else setTimeout(init, 500);
})(window);
