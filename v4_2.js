/* ============================================================
 * Life OS v4.2 · 行动台「可维护」增强层
 *  ① 设置首页：顶部周度数字按需显示（默认收起）/ 雅思起始日 / 区块显隐
 *  ② 本周只推这三件 → 在「周复盘」页维护（增删改、关联项目、勾选完成）
 *  ③ 需要收个尾 → 逐条「去处理」直达编辑弹窗或对应页面
 *  ④ 在途的六件事 → 关联人生目标，人生目标页反向展示
 *  ⑤ 习惯追踪下线后的入口收束（CORE 由 v4_1 负责）
 * 增量层：不改数据结构、不联网、配置随 meta 落库并可导出。
 * ============================================================ */
(function () {
'use strict';

let L = null, E = null;
const $ = function (s, r) { return (r || document).querySelector(s); };
const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]; }); };
const toast = function (m, err) { if (L) L.toast(m, null, !!err); };
const DAY = 24 * 60 * 60 * 1000;

const CFG = 'homeConfig';
const SIX = [
  { k: 'ielts',   label: '雅思 Day' },
  { k: 'diary',   label: '本周日记' },
  { k: 'sport',   label: '运动出门' },
  { k: 'content', label: '造像成稿' },
  { k: 'work',    label: '主业节点' },
  { k: 'streak',  label: '连续记录' },
];
const BLOCKS = [
  { k: 'capture',  label: '随手记一条',     match: '随手记一条' },
  { k: 'three',    label: '今天要完成的',   match: '今天要完成的' },
  { k: 'focus',    label: '本周只推这三件', match: '本周只推这三件' },
  { k: 'projects', label: '在途的六件事',   match: '在途的六件事' },
  { k: 'pending',  label: '需要收个尾',     match: '需要收个尾' },
  { k: 'links',    label: '常用',           match: '常用' },
];
const DEFAULT_BLOCKS = { capture: true, three: true, focus: true, projects: true, pending: true, links: true };

function cfg() {
  const m = (E && E.state && E.state.meta) || {};
  const c = m[CFG] || {};
  return {
    sixKeys: Array.isArray(c.sixKeys) ? c.sixKeys.slice() : [],
    ieltsStart: c.ieltsStart || '',
    blocks: Object.assign({}, DEFAULT_BLOCKS, c.blocks || {}),
  };
}
function saveCfg(c) { E.state.meta[CFG] = c; return E.persistMeta(); }
function ieltsDefaultStart() {
  const p = (E.state.projects || []).find(function (x) { return x.id === 'pj-ielts'; });
  return (p && p.start_at) || '';
}
function goals() { return (E.state.goals || []).slice(); }
function options(list, cur, placeholder) {
  return '<option value="">' + esc(placeholder || '不关联') + '</option>' + list.map(function (x) {
    return '<option value="' + esc(x.id) + '"' + (cur === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>';
  }).join('');
}

/* ============ ① 顶部周度数字（由 v3.js renderToday 的钩子调用） ============ */
function renderSix() {
  const c = cfg();
  const vals = E.weekSixNumbers();
  if (!c.sixKeys.length) {
    return '<div class="v42-setbar"><span>◷ 顶部周度数字已收起 —— 不放没有维护入口的死数字。</span>' +
      '<button class="btn ghost sm" data-v42set>⚙ 设置首页</button></div>';
  }
  let html = '<div class="v3-six">';
  SIX.forEach(function (s, i) {
    if (c.sixKeys.indexOf(s.k) < 0) return;
    const v = vals[i] || { label: s.label, value: '—', sub: '' };
    let value = v.value;
    if (s.k === 'ielts' && c.ieltsStart) {
      value = Math.max(1, Math.floor((E.parseDay(E.todayKey()) - E.parseDay(c.ieltsStart)) / DAY) + 1);
    }
    html += '<div class="v3-six-i"><b>' + esc(value) + '</b><span>' + esc(v.label) + ' <small>' + esc(v.sub) + '</small></span></div>';
  });
  html += '<button class="v42-six-set" data-v42set title="设置首页">⚙ 设置首页</button></div>';
  return html;
}

/* ============ 「设置首页」弹窗 ============ */
function openSettings() {
  if (!L || !L.modal) return;
  const c = cfg();
  const ieltsStart = c.ieltsStart || ieltsDefaultStart();
  const html = '<h3>设置首页 · 今天行动台</h3>' +
    '<p class="v42-note">这里决定「今天」页显示什么、不显示什么。不勾选任何数字，顶部那排统计就自动收起；所有配置只存本机，随备份一起导出。</p>' +
    '<div class="v42-sec"><div class="v42-sec-t">① 顶部周度数字 <small>全部由真实数据计算，勾选才显示</small></div>' +
      '<div class="v42-checks">' + SIX.map(function (s) {
        return '<label class="v42-ck"><input type="checkbox" data-v42six="' + s.k + '"' + (c.sixKeys.indexOf(s.k) >= 0 ? ' checked' : '') + '><span>' + esc(s.label) + '</span></label>';
      }).join('') + '</div>' +
      '<div class="field"><label>雅思起始日（决定「雅思 Day」计数；留空则用预置档案的起始日）</label>' +
        '<input type="date" class="inp" id="v42Ielts" value="' + esc(ieltsStart) + '"></div></div>' +
    '<div class="v42-sec"><div class="v42-sec-t">② 行动台区块 <small>不想看的随时关掉，随时能再开</small></div>' +
      '<div class="v42-checks">' + BLOCKS.map(function (b) {
        return '<label class="v42-ck"><input type="checkbox" data-v42block="' + b.k + '"' + (c.blocks[b.k] !== false ? ' checked' : '') + '><span>' + esc(b.label) + '</span></label>';
      }).join('') + '</div></div>' +
    '<div class="v42-sec"><div class="v42-sec-t">③ 去维护内容 <small>不在首页堆入口，集中到各自页面</small></div>' +
      '<div class="v42-jump">' +
        '<button class="btn ghost sm" data-v42go="weekly">去周复盘维护「本周三件事」 ›</button>' +
        '<button class="btn ghost sm" data-v42go="goals">去人生目标看在途关联 ›</button>' +
        '<button class="btn ghost sm" data-v42go="today">回今天行动台 ›</button>' +
      '</div></div>' +
    '<div class="modal-foot"><button class="btn ghost" id="v42Cancel">取消</button><button class="btn" id="v42Save">保存设置</button></div>';
  L.modal(html);
  const box = $('#modalBox');
  $('#v42Cancel', box).onclick = function () { L.closeModal(); };
  $$('[data-v42go]', box).forEach(function (b) {
    b.onclick = function () { L.closeModal(); L.goto(b.dataset.v42go); };
  });
  $('#v42Save', box).onclick = async function () {
    const sixKeys = $$('[data-v42six]', box).filter(function (x) { return x.checked; }).map(function (x) { return x.dataset.v42six; });
    const blocks = {};
    $$('[data-v42block]', box).forEach(function (x) { blocks[x.dataset.v42block] = x.checked; });
    await saveCfg({ sixKeys: sixKeys, ieltsStart: $('#v42Ielts', box).value, blocks: blocks });
    L.closeModal();
    toast('首页设置已保存');
    L.renderAll();
    if (L.curPage !== 'today') L.goto('today');
  };
}

/* ============ ② 周复盘页：本周三件事维护卡 ============ */
function focusCardHtml() {
  const fs = E.state.focus || [];
  const ps = (E.state.projects || []).map(function (p) { return { id: p.id, name: p.name }; });
  let html = '<div class="card v42-focus-card" id="v42FocusCard"><div class="card-t">本周只推这三件 · 在这里维护' +
    '<span class="lnk">与「今天」行动台同源 ›</span></div>' +
    '<p class="v42-note">一周只推三件。改文字、换关联项目、勾选完成或删掉，都会同步到「今天」页；建议周日复盘时顺手更新。</p>';
  html += '<div class="v42-focus-list">' + (fs.length ? fs.map(function (f, i) {
    return '<div class="v42-focus-row' + (f.done ? ' is-done' : '') + '" data-v42fid="' + esc(f.id) + '">' +
      '<span class="v42-fn">' + (i + 1) + '</span>' +
      '<input class="inp v42-ftext" data-v42ftext="' + esc(f.id) + '" value="' + esc(f.text) + '">' +
      '<select class="inp v42-fsel" data-v42fproj="' + esc(f.id) + '">' + options(ps, f.project_id, '不关联项目') + '</select>' +
      '<label class="v42-fdone"><input type="checkbox" data-v42fdone="' + esc(f.id) + '"' + (f.done ? ' checked' : '') + '>完成</label>' +
      '<button class="btn ghost sm" data-v42fdel="' + esc(f.id) + '">删除</button></div>';
  }).join('') : '<p class="muted" style="margin:0">这周还没有三件事。下面加一件，或先把力气留给别处。</p>') + '</div>';
  html += '<div class="v42-focus-add"><input class="inp" id="v42FNew" placeholder="写一件本周真正要推进的事，例如：把 1230 验收风险写成决策档案">' +
    '<select class="inp" id="v42FNewProj">' + options(ps, '', '不关联项目') + '</select>' +
    '<button class="btn sm" id="v42FAdd">＋ 添加</button></div></div>';
  return html;
}
function enhanceWeekly() {
  const box = $('#weeklyBody'); if (!box) return;
  if ($('#v42FocusCard', box)) return; // 已注入（renderWeekly 未重绘）
  const anchor = $('.v3-wk-banner', box);
  const html = focusCardHtml();
  if (anchor) anchor.insertAdjacentHTML('afterend', html);
  else box.insertAdjacentHTML('afterbegin', html);
  const card = $('#v42FocusCard', box);

  const reload = function () { L.renderAll(); if (L.curPage !== 'weekly') L.goto('weekly'); };
  $$('[data-v42ftext]', card).forEach(function (inp) {
    inp.onchange = async function () {
      const f = (E.state.focus || []).find(function (x) { return x.id === inp.dataset.v42ftext; });
      const v = inp.value.trim(); if (!f || !v) { inp.value = f ? f.text : ''; return; }
      f.text = v; await E.saveFocus(f); toast('已更新'); reload();
    };
  });
  $$('[data-v42fproj]', card).forEach(function (sel) {
    sel.onchange = async function () {
      const f = (E.state.focus || []).find(function (x) { return x.id === sel.dataset.v42fproj; });
      if (!f) return; f.project_id = sel.value; await E.saveFocus(f); toast('关联项目已更新'); reload();
    };
  });
  $$('[data-v42fdone]', card).forEach(function (ck) {
    ck.onchange = async function () {
      const f = (E.state.focus || []).find(function (x) { return x.id === ck.dataset.v42fdone; });
      if (!f) return; f.done = ck.checked; await E.saveFocus(f); reload();
    };
  });
  $$('[data-v42fdel]', card).forEach(function (b) {
    b.onclick = async function () { await E.removeFrom('focus', b.dataset.v42fdel); toast('已删除'); reload(); };
  });
  const add = $('#v42FAdd', card);
  if (add) add.onclick = async function () {
    const t = $('#v42FNew', card).value.trim();
    if (!t) { toast('先写一件事再添加', true); return; }
    await E.saveFocus({ id: E.uid(), text: t, why: '', project_id: $('#v42FNewProj', card).value, done: false });
    toast('已加进本周三件事'); reload();
  };
  const inp = $('#v42FNew', card);
  if (inp) inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); add && add.click(); } };
}

/* ============ ③ 今天行动台：区块显隐 + 维护入口 + 在途关联 ============ */
function enhanceToday() {
  const box = $('#todayBody'); if (!box) return;
  const c = cfg();

  // 区块显隐：按 card 标题匹配
  $$('.card', box).forEach(function (el) {
    const t = $('.card-t', el); if (!t) return;
    const txt = t.textContent;
    const b = BLOCKS.find(function (x) { return txt.indexOf(x.match) === 0; });
    if (b) el.classList.toggle('v42-hide', c.blocks[b.k] === false);
  });
  $$('.grid', box).forEach(function (g) {
    const cards = $$('.card', g);
    g.classList.toggle('v42-hide', cards.length > 0 && cards.every(function (x) { return x.classList.contains('v42-hide'); }));
  });

  // 「本周只推这三件」卡：给一个明确的维护入口
  $$('.card', box).forEach(function (el) {
    const t = $('.card-t', el); if (!t || t.textContent.indexOf('本周只推这三件') !== 0) return;
    if ($('[data-v42go="weekly"]', el)) return;
    t.insertAdjacentHTML('beforeend', '<button class="v42-card-act" data-v42go="weekly">去周复盘维护 ›</button>');
  });

  // 「需要收个尾」卡：逐条去处理（v3.js 生成 data-v42edit / data-v42go）
  // 绑定统一放在下方 bindCommon

  // 「在途的六件事」：每条加关联人生目标下拉
  const gs = goals().map(function (g) { return { id: g.id, name: g.title.length > 22 ? g.title.slice(0, 22) + '…' : g.title }; });
  $$('.v3-pj', box).forEach(function (pj) {
    const btn = $('[data-v3pj]', pj); if (!btn) return;
    const id = btn.dataset.v3pj;
    const p = (E.state.projects || []).find(function (x) { return x.id === id; });
    if (!p) return;
    const foot = $('.v3-pj-foot', pj);
    if (foot && !$('[data-v42pj]', foot)) {
      const wrap = document.createElement('div');
      wrap.className = 'v42-pj-link';
      wrap.innerHTML = '<span class="v42-pj-k">人生目标</span>' +
        '<select class="inp v42-goal-sel" data-v42pj="' + esc(id) + '">' + options(gs, p.goal_id, '＋ 关联人生目标') + '</select>';
      foot.insertBefore(wrap, foot.firstChild);
      const sel = $('[data-v42pj]', wrap);
      sel.onchange = async function () {
        p.goal_id = sel.value; await E.saveProject(p);
        toast(sel.value ? '已关联人生目标' : '已取消关联'); L.renderAll();
      };
    }
    const head = $('.v3-pj-h', pj);
    if (head && !$('.v42-pj-tag', head) && p.goal_id) {
      const g = goals().find(function (x) { return x.id === p.goal_id; });
      if (g) head.insertAdjacentHTML('beforeend', '<span class="v42-pj-tag" data-v42go="goals">◎ ' + esc(g.title.slice(0, 16)) + '</span>');
    }
  });
}

/* ============ ④ 人生目标页：反向展示关联在途事 ============ */
function enhanceGoals() {
  const box = $('#goalsList'); if (!box) return;
  $$('.goal-card', box).forEach(function (gc) {
    const b = $('[data-gtodo]', gc); if (!b) return;
    const gid = b.dataset.gtodo;
    if ($('.v42-gl', gc)) return;
    const pjs = (E.state.projects || []).filter(function (p) { return p.goal_id === gid; });
    const div = document.createElement('div');
    div.className = 'v42-gl';
    div.innerHTML = pjs.length
      ? '<b>关联在途事 · ' + pjs.length + '</b>' + pjs.map(function (p) {
          return '<span class="v42-gl-i" data-v42go="today">› ' + esc(p.name) + '</span>';
        }).join('')
      : '<span class="muted">尚未关联在途的事 · 在「今天」页的在途卡片里选一个目标即可挂上</span>';
    gc.appendChild(div);
  });
}

/* ============ 设置页：也放一个「设置首页」入口 ============ */
function enhanceSettings() {
  const page = $('#page-settings'); if (!page || $('#v42SetEntry')) return;
  const head = $('.page-head', page) || page.firstElementChild;
  if (!head) return;
  head.insertAdjacentHTML('beforeend', '<div class="v42-set-entry" id="v42SetEntry">' +
    '<span>「今天」行动台显示什么，由你决定。</span><button class="btn ghost sm" data-v42set>⚙ 设置首页</button></div>');
}

/* ============ 通用按钮绑定（幂等 onclick 覆盖） ============ */
function bindCommon() {
  $$('[data-v42set]').forEach(function (b) { b.onclick = function (e) { e.preventDefault(); openSettings(); }; });
  $$('[data-v42go]').forEach(function (b) {
    if (b.closest && b.closest('#modalBox')) return; // 弹窗内已单独绑定
    b.onclick = function (e) { e.preventDefault(); L.goto(b.dataset.v42go); };
  });
  $$('[data-v42edit]').forEach(function (b) {
    b.onclick = function (e) { e.preventDefault(); L.openEditModal(b.dataset.v42edit); };
  });
}

/* ============ 启动与自愈同步 ============ */
function sync() {
  if (!L || !E || !E.state) return;
  // v4_1 层启动晚于本层，会覆盖标题；由最新层持续纠正为实际版本
  if (document.title !== '今天 · Life OS v4.2') document.title = '今天 · Life OS v4.2';
  const p = L.curPage;
  if (p === 'today') enhanceToday();
  else if (p === 'weekly') enhanceWeekly();
  else if (p === 'goals') enhanceGoals();
  else if (p === 'settings') enhanceSettings();
  bindCommon();
}
function init() {
  L = window.LifeOS; E = window.Engine;
  if (!L || !E || !E.state || !E.state.entries || !E.state.entries.length) { setTimeout(init, 80); return; }
  try {
    document.title = '今天 · Life OS v4.2';
    sync();
    setTimeout(sync, 420); // 覆盖 v4_1 层 340ms 时的标题设置
    setInterval(sync, 700);
    window.LifeOSV42 = {
      ready: true,
      renderSix: renderSix,
      openSettings: openSettings,
      cfg: cfg,
      saveCfg: saveCfg,
      sync: sync,
      SIX: SIX,
      BLOCKS: BLOCKS,
    };
  } catch (err) { console.error('[LifeOS v4.2] init failed', err); }
}
setTimeout(init, 260);
})();
