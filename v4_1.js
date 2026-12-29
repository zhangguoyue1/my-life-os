/* Life OS v4.1 · 收尾遗留项（增量增强层，不改已有页面结构）
 * ① 首次可见导航 ≤6 的渐进披露（用过即点亮）
 * ② 导入差异预览 + 双设备合并规则（以本机为准，双方新增都保留）
 * ③ 存储状态可视化（IDB 唯一主存 / 轻量 meta / 异常降落伞）
 * ④ 认知议题时间线入口（配合 app.js 编辑弹窗的「关联认知议题」下拉）
 */
(function () {
'use strict';

let L = null, E = null;
const $ = function (s, r) { return (r || document).querySelector(s); };
const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]; }); };
const toast = function (m, err) { if (L) L.toast(m, null, !!err); };

/* ============ ① 渐进披露导航 ============ */
// 首次只给 6 个真正每天要用的入口；其余模块「用过即点亮」，也可一键展开。
const CORE = ['home', 'journal', 'calendar', 'notes', 'all', 'settings'];
const NAV_MODE_KEY = 'v41-nav-mode';
const NAV_USER_SET_KEY = 'v41-nav-user-set';

function navMode() { try { return localStorage.getItem(NAV_MODE_KEY) || 'compact'; } catch (e) { return 'compact'; } }
function navUserSet() { try { return localStorage.getItem(NAV_USER_SET_KEY) === '1'; } catch (e) { return false; } }
// PC 端侧栏有完整文字、能滚动，无需靠渐进披露收起；窄屏仍用「6 项 + 全部模块抽屉」。
function isDesktopNav() { return window.innerWidth > 820; }
function visited() { return (E && E.state && E.state.meta && E.state.meta.openedModules) || {}; }

function applyNav() {
  const nav = $('.nav'); if (!nav) return;
  const mode = (isDesktopNav() && !navUserSet()) ? 'full' : navMode(), v = visited();
  const links = $$('a[data-page]', nav);
  let shown = 0;
  links.forEach(function (a) {
    const p = a.dataset.page;
    const show = mode === 'full' || CORE.indexOf(p) >= 0 || !!v[p];
    a.classList.toggle('v41-hide', !show);
    if (show) shown++;
  });
  // 整组都隐藏时，连分组标题一起收起（与 v3 的折叠逻辑互不干扰）
  $$('.nav-h', nav).forEach(function (h) {
    let n = h.nextElementSibling, any = false;
    while (n && !n.classList.contains('nav-h')) {
      if (n.tagName === 'A' && !n.classList.contains('v41-hide')) any = true;
      n = n.nextElementSibling;
    }
    h.classList.toggle('v41-hide', !any);
  });
  let btn = $('#v41NavToggle');
  if (btn) btn.remove();
  btn = document.createElement('button');
  btn.id = 'v41NavToggle';
  btn.className = 'v41-nav-toggle';
  btn.type = 'button';
  btn.innerHTML = mode === 'compact'
    ? '<span>＋ 显示全部模块（' + links.length + '）</span><small>常用 6 个 + 用过即点亮</small>'
    : '<span>－ 收起为常用模块</span><small>其余模块仍可用 ⌘K / 搜索直达</small>';
  btn.onclick = function () {
    const next = mode === 'compact' ? 'full' : 'compact';
    try { localStorage.setItem(NAV_MODE_KEY, next); localStorage.setItem(NAV_USER_SET_KEY, '1'); } catch (e) {}
    applyNav();
    toast(next === 'compact' ? '已收起为常用 + 用过即点亮' : '已展开全部模块');
  };
  // 放在 nav 之前：避免被 v3 的分组折叠遍历误隐藏
  nav.insertAdjacentElement('beforebegin', btn);
  if (window.LifeOSV41) window.LifeOSV41.navShown = shown;
}

/* ============ ② 导入差异预览 + 双设备合并 ============ */
const ARR_KEYS = ['entries','dailyNotes','goals','persons','books','habits','topics','manual',
  'capsules','attachments','projects','focus','career','weeklyReviews','schedule','scheduleLog',
  'financePlan','financeTx','debts','photoGroups'];
const KEY_OF = {
  dailyNotes: function (x) { return x.date; },
  links: function (x) { return x.from_id + '|' + x.to_id + '|' + x.relation; },
  manual: function (x) { return x.chapter || x.id; },
};
function keyOf(k, x) { return (KEY_OF[k] || function (o) { return o.id; })(x); }

function diffSummary(local, incoming) {
  const stat = { onlyLocal: 0, onlyIncoming: 0, conflict: 0, byStore: {}, incomingEntries: (incoming.entries || []).length, localEntries: (local.entries || []).length };
  const lmap = {};
  (local.entries || []).forEach(function (e) { lmap[e.id] = e; });
  (incoming.entries || []).forEach(function (e) {
    if (!lmap[e.id]) stat.onlyIncoming++;
    else if (JSON.stringify(lmap[e.id]) !== JSON.stringify(e)) stat.conflict++;
  });
  stat.onlyLocal = Object.keys(lmap).filter(function (id) {
    return !(incoming.entries || []).some(function (e) { return e.id === id; });
  }).length;
  ARR_KEYS.concat(['links']).forEach(function (k) {
    const have = {}; (local[k] || []).forEach(function (x) { have[keyOf(k, x)] = true; });
    let n = 0; (incoming[k] || []).forEach(function (x) { if (!have[keyOf(k, x)]) n++; });
    if (n) stat.byStore[k] = n;
  });
  return stat;
}
// 合并规则：以本机为准；导入包中本机没有的实体全部追加；同 id 冲突保留本机（原库存快照可回滚）。
function mergePack(local, incoming) {
  const out = JSON.parse(JSON.stringify(local));
  ARR_KEYS.concat(['links']).forEach(function (k) {
    const have = {}; (out[k] || []).forEach(function (x) { have[keyOf(k, x)] = true; });
    (incoming[k] || []).forEach(function (x) {
      const key = keyOf(k, x);
      if (key == null || have[key]) return;
      have[key] = true;
      if (!Array.isArray(out[k])) out[k] = [];
      out[k].push(JSON.parse(JSON.stringify(x)));
    });
  });
  // 分类字典：本机优先，导入包里新增的分类值补进来
  if (incoming.dict && out.dict) {
    // dict 里既有数组分类（book_categories 等），也有标量字段（id），只合并数组
    Object.keys(incoming.dict).forEach(function (g) {
      const a = out.dict[g], b = incoming.dict[g];
      if (!Array.isArray(a) || !Array.isArray(b)) return;
      b.forEach(function (v) { if (a.indexOf(v) < 0) a.push(v); });
      out.dict[g] = a;
    });
  } else if (incoming.dict && !out.dict) out.dict = JSON.parse(JSON.stringify(incoming.dict));
  out.counts = undefined; // 由 importPack 走结构校验，counts 非必需
  return out;
}

function showImportPreview(p) {
  const local = E.serialize('full');
  const stat = diffSummary(local, p);
  const storeRows = Object.keys(stat.byStore).map(function (k) {
    return '<span class="v41-chip">' + esc(k) + ' +' + stat.byStore[k] + '</span>';
  }).join('');
  const html = '<h3>导入前 · 差异预览</h3>' +
    '<p class="muted">先看清两台设备差在哪，再决定怎么合。原库会自动存快照，随时可回滚。</p>' +
    '<div class="v41-diff">' +
      '<div><b>' + stat.localEntries + '</b><span>本机条目</span></div>' +
      '<div><b>' + stat.incomingEntries + '</b><span>备份包条目</span></div>' +
      '<div class="pos"><b>+' + stat.onlyIncoming + '</b><span>仅备份包有（合并会补进）</span></div>' +
      '<div class="neg"><b>' + stat.onlyLocal + '</b><span>仅本机有（合并会保留）</span></div>' +
      '<div class="warn"><b>' + stat.conflict + '</b><span>同 id 内容不同（以本机为准）</span></div>' +
    '</div>' +
    (storeRows ? '<div class="v41-chips"><label>其他档案将补入</label><div>' + storeRows + '</div></div>' : '') +
    '<div class="v41-rule">合并约定：按 id / 日期 / 关联三元组去重，双方各自新增的都保留；冲突不动本机；meta 与分类字典以本机为准并补齐新分类。</div>' +
    '<div class="modal-foot"><button class="btn ghost" id="v41ImpCancel">取消</button>' +
      '<button class="btn ghost sm" id="v41ImpReplace">整体替换（旧行为）</button>' +
      '<button class="btn" id="v41ImpMerge">合并两台设备</button></div>';
  L.modal(html);
  $('#v41ImpCancel').onclick = L.closeModal;
  $('#v41ImpReplace').onclick = async function () {
    L.closeModal();
    const res = await E.importPack(p);
    toast(res.ok ? '已整体替换 · 原库已存快照' : '导入被拒绝：' + res.error, !res.ok);
    if (res.ok) L.renderAll();
  };
  $('#v41ImpMerge').onclick = async function () {
    L.closeModal();
    const res = await E.importPack(mergePack(local, p));
    toast(res.ok ? '已合并两台设备 · 原库已存快照' : '合并被拒绝：' + res.error, !res.ok);
    if (res.ok) { applyNav(); L.renderAll(); }
  };
}

function hookImport() {
  const f = $('#importFile'); if (!f) return;
  // 覆盖 app.js 的直接导入：先给差异预览，用户选择后再落库
  f.onchange = function (e) {
    const file = e.target.files[0]; if (!file) return;
    const r = new FileReader();
    r.onload = function () {
      try {
        const p = JSON.parse(r.result);
        const why = E.validatePack(p);
        if (why) toast('导入被拒绝：' + why, true);
        else showImportPreview(p);
      } catch (err) { toast('导入被拒绝：文件损坏或不是有效 JSON', true); }
      e.target.value = '';
    };
    r.readAsText(file);
  };
}

/* ============ ③ 存储状态可视化 ============ */
function injectStorageBadge() {
  const foot = $('.side-foot'); if (!foot || $('#v41Storage')) return;
  const d = document.createElement('div');
  d.id = 'v41Storage';
  d.className = 'v41-storage';
  foot.appendChild(d);
  refreshStorageBadge();
}
function refreshStorageBadge() {
  const d = $('#v41Storage'); if (!d || !E || !E.storageInfo) return;
  const i = E.storageInfo();
  const kb = (i.lsBytes / 1024).toFixed(1);
  d.innerHTML = i.mode === 'idb'
    ? '主存：IndexedDB · 缓存 ' + kb + ' KB' + (i.dirty ? ' <span class="v41-dot" title="正在写入"></span>' : '')
    : '主存：localStorage（兼容模式）· ' + kb + ' KB';
}

/* ============ 注册与启动 ============ */
function init() {
  L = window.LifeOS; E = window.Engine;
  if (!L || !E || !window.LifeOSV4 || !window.LifeOSV4.ready || !E.state.entries.length) { setTimeout(init, 90); return; }
  try {
    applyNav();
    hookImport();
    injectStorageBadge();
    // 用过即点亮：仅在「模式 / 访问过的模块 / 导航项数」变化时才重建，避免无谓 DOM 抖动
    let lastSig = '';
    function syncIfChanged() {
      const sig = navMode() + '|' + Object.keys(visited()).sort().join(',') + '|' + $$('.nav a[data-page]').length;
      if (sig === lastSig) return;
      lastSig = sig; applyNav();
    }
    window.addEventListener('hashchange', function () { setTimeout(syncIfChanged, 60); });
    // 窗口跨过 820px 断点时，PC / 移动两套导航策略自动切换
    let rzTimer = null;
    window.addEventListener('resize', function () { clearTimeout(rzTimer); rzTimer = setTimeout(applyNav, 120); });
    setInterval(function () { syncIfChanged(); refreshStorageBadge(); }, 1500);
    window.LifeOSV41 = {
      ready: true, navShown: 0, CORE: CORE, applyNav: applyNav,
      diffSummary: diffSummary, mergePack: mergePack, showImportPreview: showImportPreview,
      storageInfo: function () { return E.storageInfo(); },
    };
    applyNav();
    document.title = '今天 · Life OS v5.0.1';
  } catch (err) { console.error('[LifeOS v4.1] init failed', err); }
}
setTimeout(init, 340);
})();
