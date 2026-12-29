/* Life OS v4 · 逐条落地用户 12 类测试问题
 * 覆盖渲染器策略：日记/日历由 app.js 委托钩子接管；其余模块覆盖 window.LifeOSModules。
 * 严格沿用设计令牌（米白/鼠尾草绿浅色主题）、隐私分级与同源唯一正文纪律。
 */
(function () {
'use strict';
// v5.0.1 修复：本文件为无参 IIFE，原代码直接引用 global.AttStore 会抛 ReferenceError，
// 导致照片墙渲染中断/上传失败。与 engine.js / cloudsync.js / attstore.js 的
// (function (global) { ... })(window) 约定保持一致，显式绑定 global = window。
const global = window;

let L = null, E = null;
let M = null;
const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]; }); };
const el = function (h) { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; };
const $ = function (s, r) { return (r || document).querySelector(s); };
const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
const pct = function (n) { return Math.max(0, Math.min(100, Number(n) || 0)); };
// 轻量内容指纹：滚动双哈希 + 长度，纯同步、无需 secure context，file:// 下同样可用
const contentHash = function (str) {
  const s = String(str || '');
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  const step = Math.max(1, Math.floor(s.length / 6000));
  for (let i = 0; i < s.length; i += step) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = (Math.imul(h2 ^ (c + i), 2246822519) >>> 0);
  }
  return 'h' + s.length.toString(36) + '-' + h1.toString(36) + '-' + h2.toString(36);
};
const toast = function (m, err) { if (L) L.toast(m, null, !!err); };
const tag = function (t, cls) { return '<span class="tag ' + (cls || 'gray') + '">' + esc(t) + '</span>'; };
const bar = function (p, cls) { return '<div class="v4-bar"><i class="' + (cls || '') + '" style="width:' + pct(p) + '%"></i></div>'; };
const card = function (title, body, extra) {
  return '<div class="card v4-card ' + (extra || '') + '">' + (title ? '<div class="card-t">' + title + '</div>' : '') + body + '</div>';
};
const head = function (title, desc, actions) {
  return '<div class="page-head"><div><h1>' + title + '</h1><p>' + desc + '</p></div><div class="row">' + (actions || '') + '</div></div>';
};
const noData = function (t, h, btn, act) {
  return '<div class="empty"><b>' + esc(t) + '</b><br>' + esc(h) + (btn ? '<br><button class="go" data-act="' + act + '">' + esc(btn) + '</button>' : '') + '</div>';
};
function today() { return E.todayKey(); }
function modal(h) { L.modal(h); }
function closeModal() { L.closeModal(); }

/* ============ 通用：数字输入框 / SVG 分析图 ============ */
function svgDonut(parts, size) {
  // parts: [{label, value, color}] 纯前端环形占比图，无外部依赖
  const total = parts.reduce(function (a, p) { return a + (Number(p.value) || 0); }, 0);
  const R = (size || 132) / 2 - 12, C = (size || 132) / 2, sw = 18;
  const circ = 2 * Math.PI * R;
  let off = 0;
  let segs = '<circle cx="' + C + '" cy="' + C + '" r="' + R + '" fill="none" stroke="var(--sand)" stroke-width="' + sw + '"/>';
  parts.forEach(function (p) {
    const v = Number(p.value) || 0;
    if (v <= 0) return;
    const len = (v / total) * circ;
    segs += '<circle cx="' + C + '" cy="' + C + '" r="' + R + '" fill="none" stroke="' + p.color + '" stroke-width="' + sw +
      '" stroke-dasharray="' + len.toFixed(2) + ' ' + (circ - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) +
      '" transform="rotate(-90 ' + C + ' ' + C + ')"/>';
    off += len;
  });
  return '<svg width="' + (size || 132) + '" height="' + (size || 132) + '" viewBox="0 0 ' + (size || 132) + ' ' + (size || 132) + '">' + segs +
    '<text x="' + C + '" y="' + (C - 2) + '" text-anchor="middle" font-size="11" fill="var(--ink3)">合计</text>' +
    '<text x="' + C + '" y="' + (C + 16) + '" text-anchor="middle" font-size="15" font-weight="700" fill="var(--sage-d)">' + esc(fmtMoney(total)) + '</text></svg>';
}
function svgBars(items, color) {
  // items: [{label, value}] 柱状趋势
  if (!items.length) return '<div class="muted" style="padding:18px;text-align:center">还没有数据，记一笔就会出现趋势图</div>';
  const max = Math.max.apply(null, items.map(function (x) { return Number(x.value) || 0; }).concat([1]));
  const W = 100 / items.length;
  return '<div class="v4-bars">' + items.map(function (x) {
    const h = Math.round((Number(x.value) || 0) / max * 100);
    return '<div class="v4-bar-col" style="width:' + W + '%"><div class="v4-bar-track"><i style="height:' + h + '%;background:' + (color || 'var(--sage)') + '"></i></div>' +
      '<small>' + esc(x.label) + '</small><b>' + esc(fmtMoney(x.value)) + '</b></div>';
  }).join('') + '</div>';
}
function fmtMoney(n) {
  const v = Number(n) || 0;
  return '¥' + (Math.round(v * 100) / 100).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
}

/* ============ 一、每日日记（重构：待办 + 日程安排 + 每周总览 + 维护 + 实际完成情况 + 7 区块） ============ */
const DN_V4 = [
  { k:'B', t:'二、今日日常', h:'三句话记今天发生了什么', ph:'① …\n② …\n③ …' },
  { k:'C', t:'三、做得好', h:'1. 2. 只写真实做到的', ph:'1. …\n2. …' },
  { k:'D', t:'四、待改进', h:'1. 不自责，只记下次怎么避', ph:'1. …' },
  { k:'E', t:'五、明日唯一必做', h:'只写一件，写成具体动作，不写状态词', ph:'明天只做一件具体动作…' },
  { k:'F', t:'六、感恩清单', h:'1. 2. 3. 可只写一件', ph:'1. …\n2. …\n3. …' },
  { k:'G', t:'七、今日一句话', h:'给今天留一句话', ph:'今天的一句话…' },
];
let schedTab = 'today'; // today | week

function renderJournal() {
  const d = L.journalDate;
  const wk = E.WEEK[E.parseDay(d).getDay()];
  $('#journalDate').textContent = d + ' · ' + wk + (d === today() ? '（今天）' : '（历史 / 补记）');
  $('#journalPicker').value = d;
  $('#btnToday').classList.toggle('hidden', d === today());
  const n = E.getDailyNote(d);
  $('#journalStatus').textContent = E.dnHasContent(n) ? '✓ 今日已记录' : '尚未记录';
  $('#journalStatus').style.color = E.dnHasContent(n) ? 'var(--sage)' : 'var(--ink3)';

  // 顺延队列（沿用 app.js 委托渲染的 #deferZone）
  if (renderDeferV4) renderDeferV4();

  const box = $('#journalBlocks');
  let h = '';

  // ① 待办（完成划横线）
  h += renderJournalTodosV4(d);

  // ② 日程安排：今日作息 / 每周总览 / 维护
  h += renderScheduleV4(d);

  // ③ 7 区块之 二~七
  h += '<div class="v4-jblocks">' + DN_V4.map(function (b) {
    return '<div class="block ' + (b.k === 'G' ? 'gold' : '') + '">' +
      '<div class="block-h"><span class="block-k">' + b.k + '</span><b>' + b.t + '</b><span class="hint">' + esc(b.h) + '</span></div>' +
      '<textarea data-dn="' + b.k + '" placeholder="' + esc(b.ph) + '">' + esc(n ? (n[b.k] || '') : '') + '</textarea></div>';
  }).join('') + '</div>';

  box.innerHTML = h;
  bindJournalV4(box, d);
}

let renderDeferV4 = null; // 由 init 绑定 app.js 的 renderDeferZone（通过闭包函数不可直接取，故自实现）

function renderDeferOwn(d) {
  const zone = $('#deferZone');
  if (!zone) return;
  if (d !== today()) { zone.innerHTML = ''; return; }
  const q = E.deferQueue();
  if (!q.length) { zone.innerHTML = ''; return; }
  zone.innerHTML = '<div class="defer-box"><h3>⏳ 昨日顺延待确认（' + q.length + ' 项）· 不会自动写入今日待办</h3>' +
    q.map(function (it) {
      const warn = it.defer_count >= 3 ? ' <span class="tag r">已顺延 ' + it.defer_count + ' 次，是否需要拆小或放弃？</span>' : '';
      return '<div class="defer-item"><span class="tx">' + esc(it.text) + warn + '<div class="muted">' + esc(it.origin) + '</div></span>' +
        '<span class="acts"><button class="btn sm" data-df="confirm">确认进今日</button><button class="btn ghost sm" data-df="defer">改期</button><button class="btn ghost sm" data-df="drop">忽略</button></span></div>';
    }).join('') + '</div>';
  $$('.defer-item', zone).forEach(function (row) {
    const it = q[$$('.defer-item', zone).indexOf(row)];
    $$('[data-df]', row).forEach(function (b) {
      b.onclick = async function () {
        await E.resolveDefer(it, b.dataset.df);
        toast(b.dataset.df === 'confirm' ? '已转入今日待办' : (b.dataset.df === 'defer' ? '已改期顺延' : '已忽略'));
        renderJournal();
      };
    });
  });
}
renderDeferV4 = renderDeferOwn;

function renderJournalTodosV4(d) {
  const list = E.state.entries.filter(function (e) { return e.type === 'todo' && E.dayKey(e.occurred_at) === d; });
  const done = list.filter(function (e) { return e.status === 'done'; }).length;
  return '<div class="card v4-card v4-mb" id="v4TodoCard"><div class="card-t">一、待办 <span class="lnk">完成后点一下划横线 · ' + done + '/' + list.length + '</span></div>' +
    '<div class="v4-todos">' + (list.length ? list.map(function (e) {
      const on = e.status === 'done';
      return '<div class="v4-todo ' + (on ? 'done' : '') + '"><span class="v4-todo-cb ' + (on ? 'on' : '') + '" data-jtoggle="' + e.id + '">' + (on ? '✓' : '') + '</span>' +
        '<span class="tx">' + esc(e.title) + '</span><span class="v4-todo-x" data-jdel="' + e.id + '">×</span></div>';
    }).join('') : '<div class="muted" style="padding:6px 0">今天还没有待办，加一条吧</div>') + '</div>' +
    '<div style="margin-top:8px"><button class="btn ghost sm" id="v4AddTodo">＋ 加一条待办</button></div></div>';
}

function renderScheduleV4(d) {
  const slots = E.state.schedule || [];
  const log = E.scheduleDayLog(d);
  const actual = (log && log.actual) || {};
  let body = '';
  body += '<div class="v4-tabs"><button class="v4-tab ' + (schedTab === 'today' ? 'on' : '') + '" data-schedtab="today">今日作息 · 实际完成情况</button>' +
    '<button class="v4-tab ' + (schedTab === 'week' ? 'on' : '') + '" data-schedtab="week">每周总览（周一~周日）</button>' +
    '<button class="btn ghost sm" id="v4MaintSched" style="margin-left:auto">⚙ 维护作息表</button></div>';

  if (schedTab === 'today') {
    const filled = slots.filter(function (s) { return (actual[s.id] || '').trim(); }).length;
    body += '<div class="v4-sched-hint">维护一处作息表 → 每天只需在右侧填「实际完成情况」；每周总览会自动汇总。今日已填 <b>' + filled + '/' + slots.length + '</b></div>' +
      '<div class="v4-sched">' + slots.map(function (s) {
        return '<div class="v4-sched-row"><div class="v4-sched-time">' + esc(s.time) + '</div>' +
          '<div class="v4-sched-label">' + esc(s.label) + (s.kind ? ' <span class="v4-sched-kind">' + esc(s.kind) + '</span>' : '') + '</div>' +
          '<input class="v4-sched-actual inp" data-slot="' + s.id + '" placeholder="实际完成情况…" value="' + esc(actual[s.id] || '') + '"></div>';
      }).join('') + '</div>';
  } else {
    const m = E.scheduleWeekMatrix(0);
    body += '<div class="v4-week-hint">维护作息表后，每天填的实际完成情况会汇总到这里；本周共 <b>' + m.days.length + '</b> 天</div>' +
      '<div class="v4-week-grid"><div class="v4-week-row v4-week-head"><div>时段</div>' +
      m.days.map(function (day) {
        const wd = '一二三四五六日'[(E.parseDay(day).getDay() + 6) % 7];
        return '<div class="' + (day === today() ? 'is-today' : '') + '">周' + wd + '<small>' + day.slice(5) + '</small></div>';
      }).join('') + '</div>' +
      m.slots.map(function (s) {
        return '<div class="v4-week-row"><div class="v4-week-slot"><b>' + esc(s.time) + '</b><small>' + esc(s.label) + '</small></div>' +
          m.days.map(function (day) {
            const lg = m.byDay[day];
            const val = lg && lg.actual ? (lg.actual[s.id] || '') : '';
            return '<div class="v4-week-cell ' + (day === today() ? 'is-today' : '') + '" title="' + esc(val || '未填') + '">' + (val ? '<span class="v4-dot">✓</span>' : '<span class="v4-dash">·</span>') + '</div>';
          }).join('') + '</div>';
      }).join('') + '</div>' +
      '<div class="v4-week-sum">' + m.days.map(function (day) {
        const lg = m.byDay[day];
        const cnt = lg && lg.actual ? Object.keys(lg.actual).filter(function (k) { return (lg.actual[k] || '').trim(); }).length : 0;
        return '<div><b>' + cnt + '</b>/' + m.slots.length + '<small>' + day.slice(5) + '</small></div>';
      }).join('') + '</div>';
  }
  return card('日程安排 <span class="lnk">每日作息 + 每周总览 + 维护</span>', body, 'v4-mb');
}

function bindJournalV4(box, d) {
  // 待办勾选 / 删除
  $$('[data-jtoggle]', box).forEach(function (c) {
    c.onclick = async function () {
      const e = E.getEntry(c.dataset.jtoggle); if (!e) return;
      await E.updateEntry(e.id, { status: e.status === 'done' ? 'todo' : 'done' });
      renderJournal();
      if (L.curPage === 'home') L.renderAll();
    };
  });
  $$('[data-jdel]', box).forEach(function (c) {
    c.onclick = async function () { await L.delEntry(c.dataset.jdel); renderJournal(); };
  });
  const addTodo = $('#v4AddTodo', box);
  if (addTodo) addTodo.onclick = function () { L.openQuick('todo'); };

  // 日程 tab / 维护
  $$('[data-schedtab]', box).forEach(function (b) {
    b.onclick = function () { schedTab = b.dataset.schedtab; renderJournal(); };
  });
  const mnt = $('#v4MaintSched', box);
  if (mnt) mnt.onclick = openScheduleMaintain;

  // 实际完成情况：输入即存（防抖 500ms + 失焦即存）
  $$('.v4-sched-actual', box).forEach(function (inp) {
    let tm = null;
    const save = async function () {
      clearTimeout(tm);
      const sid = inp.dataset.slot, val = inp.value;
      const lg = E.scheduleDayLog(d) || { id: 'sl-' + d, date: d, actual: {} };
      lg.actual = Object.assign({}, lg.actual);
      lg.actual[sid] = val;
      await E.saveScheduleLog(lg);
      $('#journalSaveTip').textContent = '已保存 · ' + new Date().toLocaleTimeString('zh-CN', { hour:'2-digit', minute:'2-digit' });
    };
    inp.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(save, 600); });
    inp.addEventListener('blur', save);
  });

  // 7 区块失焦即存
  $$('textarea[data-dn]', box).forEach(function (ta) {
    let tm = null;
    const save = async function () {
      clearTimeout(tm);
      const patch = {}; patch[ta.dataset.dn] = ta.value;
      try {
        await E.saveDailyNote(d, patch);
        $('#journalStatus').textContent = '✓ 今日已记录';
        $('#journalStatus').style.color = 'var(--sage)';
        $('#journalSaveTip').textContent = '已保存 · ' + new Date().toLocaleTimeString('zh-CN', { hour:'2-digit', minute:'2-digit' });
      } catch (err) { toast('保存失败，内容已保留，请重试', true); }
    };
    ta.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(save, 8000); });
    ta.addEventListener('blur', save);
  });
}

function openScheduleMaintain() {
  const slots = (E.state.schedule || []).slice();
  const kinds = E.dictList('schedule_kinds').concat(['作息','工作','学习','修心','自由']);
  let h = '<h3>维护作息表</h3><p class="muted">改这里会同步到「今日作息」与「每周总览」。不追求完美，作息是服务你的框架。</p>' +
    '<div id="v4MaintRows">' + slots.map(function (s, i) { return maintRow(s, i, kinds); }).join('') + '</div>' +
    '<button class="btn ghost sm" id="v4MaintAdd" style="margin-top:8px">＋ 加一个时段</button>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="v4MaintSave">保存作息表</button></div>';
  modal(h);
  $('#mCancel').onclick = closeModal;
  $('#v4MaintAdd').onclick = function () {
    const rows = $('#v4MaintRows');
    rows.insertAdjacentHTML('beforeend', maintRow({ id: 'sc-' + Date.now().toString(36), time: '', label: '', kind: '作息' }, rows.children.length, kinds));
  };
  $$('[data-mdel]', $('#v4MaintRows')).forEach(function (b) {
    b.onclick = function () { b.closest('.v4-maint-row').remove(); };
  });
  $('#v4MaintSave').onclick = async function () {
    const next = $$('.v4-maint-row', $('#v4MaintRows')).map(function (r) {
      return { id: r.dataset.id, time: $('.v4-mtime', r).value.trim(), label: $('.v4-mlabel', r).value.trim(), kind: $('.v4-mkind', r).value };
    }).filter(function (x) { return x.time || x.label; });
    for (const old of E.state.schedule) if (!next.some(function (n) { return n.id === old.id; })) await E.removeFrom('schedule', old.id);
    for (const x of next) await E.saveSchedule(x);
    closeModal(); toast('作息表已更新，已同步到每周总览'); renderJournal();
  };
}
function maintRow(s, i, kinds) {
  return '<div class="v4-maint-row" data-id="' + esc(s.id) + '">' +
    '<input class="inp v4-mtime" placeholder="05:30-06:00" value="' + esc(s.time) + '" style="width:118px">' +
    '<input class="inp v4-mlabel" placeholder="做什么" value="' + esc(s.label) + '" style="flex:1">' +
    '<select class="inp v4-mkind" style="width:90px">' + Array.from(new Set(kinds)).map(function (k) { return '<option ' + (k === s.kind ? 'selected' : '') + '>' + esc(k) + '</option>'; }).join('') + '</select>' +
    '<button class="btn ghost sm" data-mdel="1">×</button></div>';
}

/* ============ 二、健康生活记录（快捷模板 + 近 7 天趋势，不做诊断） ============ */
function V4_health() {
  const box = $('#healthBody');
  const all = E.state.entries.filter(function (e) { return e.type === 'health' || (e.tags || []).indexOf('健康记录') >= 0; });
  const days = []; for (let i = 6; i >= 0; i--) days.push(E.shiftDay(today(), -i));
  const fields = E.dictList('health_fields');
  let h = head('健康生活记录', '点一下快捷模板就知道记什么 · 只看按周趋势，不做诊断、不给健康建议',
    '<button class="btn sm" data-act="addHealth">＋ 记一条</button>');
  h += '<div class="v4-quick-tpl"><div class="card-t">不知道写什么？点一个快捷记：</div><div class="v4-tpl-row">' +
    fields.map(function (f) { return '<button class="v4-tpl" data-tpl="' + esc(f) + '">＋ ' + esc(f) + '</button>'; }).join('') + '</div></div>';
  h += '<div class="card v4-card v4-mb"><div class="card-t">近 7 天记录点 <span class="lnk">空 = 当天没有记录</span></div>' +
    '<div class="hb-grid"><div class="hb-row hb-head"><div class="hb-name">日期</div>' +
    days.map(function (d) { return '<div class="hb-cell">周' + '一二三四五六日'[(E.parseDay(d).getDay() + 6) % 7] + '<br><span>' + d.slice(5) + '</span></div>'; }).join('') + '</div>' +
    '<div class="hb-row"><div class="hb-name"><b>记录点</b><small>体重 / 运动 / 睡眠</small></div>' +
    days.map(function (d) { const c = all.filter(function (e) { return E.dayKey(e.occurred_at) === d; }).length;
      return '<div class="hb-cell"><span class="hb-dot ' + (c ? 'on' : '') + '">' + (c || '·') + '</span></div>'; }).join('') + '</div></div></div>';
  h += all.length ? sortDesc(all).map(function (e) { return entryCardV4(e); }).join('')
    : noData('还没有健康记录', '点上面的快捷模板，记一条体重或运动', '＋ 记一条', 'addHealth');
  box.innerHTML = h;
  $$('[data-act]', box).forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation();
    if (b.dataset.act === 'addHealth') addHealthModal(''); }; });
  $$('[data-tpl]', box).forEach(function (b) { b.onclick = function () { addHealthModal(b.dataset.tpl); }; });
  bindEntriesV4(box);
};
function addHealthModal(tpl) {
  const fields = E.dictList('health_fields');
  modal('<h3>记一条健康记录</h3><p class="muted">只记录，不做诊断、不给建议</p>' +
    '<div class="v4-health-tpl">' + fields.map(function (f) { return '<button class="v4-tpl ' + (tpl === f ? 'on' : '') + '" data-hfield="' + esc(f) + '">' + esc(f) + '</button>'; }).join('') + '</div>' +
    '<div class="field"><label>记录项</label><input class="inp" id="hhField" value="' + esc(tpl || '体重') + '"></div>' +
    '<div class="row"><div class="field grow"><label>数值 / 内容</label><input class="inp" id="hhVal" placeholder="如 142 斤 / 穿鞋出门 30 分钟"></div>' +
    '<div class="field grow"><label>日期</label><input type="date" class="inp" id="hhDate" value="' + today() + '"></div></div>' +
    '<div class="field"><label>备注（可选）</label><input class="inp" id="hhNote"></div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="hhSave">保存</button></div>');
  $$('[data-hfield]', $('#modalBox')).forEach(function (b) { b.onclick = function () {
    $$('[data-hfield]', $('#modalBox')).forEach(function (x) { x.classList.remove('on'); });
    b.classList.add('on'); $('#hhField').value = b.dataset.hfield;
  }; });
  $('#mCancel').onclick = closeModal;
  $('#hhSave').onclick = async function () {
    const f = $('#hhField').value.trim() || '健康'; const v = $('#hhVal').value.trim();
    if (!v) { toast('写点内容再保存', true); return; }
    await E.addEntry('health', f + '：' + v, { title: f + ' · ' + v, occurred_at: $('#hhDate').value + 'T12:00:00.000Z',
      tags: ['健康记录'], health_field: f, health_value: v, note: $('#hhNote').value.trim() });
    closeModal(); toast('已记录'); L.renderAll();
  };
}

/* ============ 三、照片记忆（相册分组 + 高清原图上传） ============ */
function V4_photos() {
  const box = $('#photosBody');
  const photos = E.state.entries.filter(function (e) { return e.type === 'photo'; });
  const atts = E.state.attachments || [];
  const groups = E.state.photoGroups || [];
  const sel = box.dataset.group || '';
  const list = sel ? photos.filter(function (e) { return (e.group_id || '') === sel; }) : photos;
  let h = head('照片记忆', '按相册分组回看 · 支持高清原图，照片随数据自动同步',
    '<button class="btn ghost sm" data-act="maintGroup">⚙ 管理分组</button><button class="btn sm" data-act="upload">＋ 添加照片</button>' +
    '<input type="file" id="photoFile" accept="image/*" multiple class="hidden">');
  h += '<div class="filter-bar"><button class="btn ' + (!sel ? '' : 'ghost') + ' sm" data-act="grp" data-v="">全部 ' + photos.length + '</button>' +
    groups.map(function (g) { const c = photos.filter(function (e) { return e.group_id === g.id; }).length;
      return '<button class="btn ' + (sel === g.id ? '' : 'ghost') + ' sm" data-act="grp" data-v="' + g.id + '">' + esc(g.name) + ' ' + c + '</button>'; }).join('') +
    '<label class="v4-hd-toggle" style="margin-left:auto"><input type="checkbox" id="v4HdUpload"> 高清原图上传</label></div>';
  h += list.length ? '<div class="photo-grid">' + list.map(function (e) {
    const a = atts.find(function (x) { return x.owner_id === e.id; });
    const orphan = e.event_id && !E.getEntry(e.event_id);
    const g = groups.find(function (x) { return x.id === e.group_id; });
    const imgHtml = a && (a.attPath || a.data)
      ? '<img ' + (a.attPath ? 'data-att-path="' + esc(a.attPath) + '" ' : '') + (a.data ? 'src="' + a.data + '" ' : '') + 'alt="' + esc(e.title) + '">'
      : '<div class="photo-ph">▣</div>';
    return '<div class="photo-card">' + imgHtml +
      '<div class="ph-body"><b>' + esc(e.title) + '</b><div class="muted">' + esc(E.dayKey(e.occurred_at)) + (g ? ' · ' + esc(g.name) : '') + '</div>' +
      (orphan ? '<div class="tag r" style="margin-top:5px">所属事件已删除</div>' : '') +
      '<div class="row" style="margin-top:7px">' + (g ? '<button class="btn ghost sm" data-act="setGrp" data-id="' + e.id + '">换分组</button>' : '<button class="btn ghost sm" data-act="setGrp" data-id="' + e.id + '">设分组</button>') +
      '<button class="btn ghost sm" data-act="delPhoto" data-id="' + e.id + '">删除</button></div></div></div>';
  }).join('') + '</div>' : noData('这个分组还没有照片', '点「添加照片」选几张，勾选「高清原图」可保留原始画质', '＋ 添加照片', 'upload');
  box.innerHTML = h;
  if (global.AttStore && AttStore.hydrate) AttStore.hydrate(box);
  $$('[data-act]', box).forEach(function (b) { b.onclick = async function (ev) {
    ev.stopPropagation(); const act = b.dataset.act;
    if (act === 'grp') { box.dataset.group = b.dataset.v; M.photos(); }
    if (act === 'upload') $('#photoFile').click();
    if (act === 'maintGroup') openPhotoGroupModal();
    if (act === 'setGrp') openPhotoSetGroup(b.dataset.id);
    if (act === 'delPhoto') {
      const id = b.dataset.id;
      modal('<h3>删除这张照片？</h3><p class="muted">照片与关联事件相互独立，删除照片不会影响事件。</p>' +
        '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn danger" id="phDel">确认删除</button></div>');
      $('#mCancel').onclick = closeModal;
      $('#phDel').onclick = async function () {
        const a = (E.state.attachments || []).filter(function (x) { return x.owner_id === id; });
        for (const x of a) await E.removeFrom('attachments', x.id);
        await E.removeEntry(id); closeModal(); toast('照片已删除'); L.renderAll();
      };
    }
  };});
  const file = $('#photoFile');
  file.onchange = function () {
    const fs = Array.prototype.slice.call(file.files || []);
    if (!fs.length) return;
    const hd = $('#v4HdUpload').checked;
    // v4.1 内容去重：同一张照片（含同一批次内重复）只存一份，不重复占用本机配额
    const seen = {};
    (E.state.attachments || []).forEach(function (a) { if (a && a.hash) seen[a.hash] = true; });
    let done = 0, added = 0, dup = 0;
    const finish = function () {
      toast('新增 ' + added + ' 张' + (dup ? ' · 已自动跳过 ' + dup + ' 张重复照片' : '') + '（' + (hd ? '高清原图 · ' : '') + '自动同步）');
      L.renderAll();
    };
    fs.forEach(function (f) {
      const r = new FileReader();
      r.onload = async function () {
        try {
          const data = await new Promise(function (resolve) {
            if (hd) return resolve(r.result); // 高清原图：直接存 dataURL，不缩放
            const img = new Image();
            img.onload = function () {
              const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
              const c = document.createElement('canvas');
              c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
              c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
              resolve(c.toDataURL('image/jpeg', 0.78));
            };
            img.src = r.result;
          });
          const hash = global.AttStore ? AttStore.contentHash(data) : contentHash(data);
          if (seen[hash]) { dup++; done++; if (done === fs.length) finish(); return; }
          seen[hash] = true;
          const e = await E.addEntry('photo', f.name, { tags: ['照片记忆'], title: f.name.replace(/\.[^.]+$/, ''),
            group_id: box.dataset.group || '' });
          // v5.0：图片二进制推独立 blob，主包只存元数据（不含 data）
          let meta = { hash: hash, size: data.length, hd: hd, attV: 1 };
          if (global.AttStore) {
            try { const r = await AttStore.push(data, hash); meta = Object.assign(meta, r); }
            catch (err) { toast('照片同步到云端失败，稍后会自动重试：' + (err && err.message ? err.message : '')); meta = { hash: hash, size: data.length, hd: hd, attV: 1, data: data }; }
          } else meta.data = data;
          await E.saveAttachment(Object.assign({ id: E.uid(), owner_id: e.id, kind: 'image', local_path: 'OPFS/private/' + f.name }, meta));
          added++;
        } catch (err) { toast('这张照片保存失败：' + (err && err.message ? err.message : '未知原因'), true); }
        done++; if (done === fs.length) finish();
      };
      r.readAsDataURL(f);
    });
    file.value = '';
  };
};
function openPhotoGroupModal() {
  const groups = (E.state.photoGroups || []).slice();
  modal('<h3>管理相册分组</h3><p class="muted">分组只用于照片墙归类，随时可改</p>' +
    '<div id="v4PgRows">' + groups.map(function (g, i) { return photoGroupRow(g); }).join('') + '</div>' +
    '<button class="btn ghost sm" id="v4PgAdd" style="margin-top:8px">＋ 新增分组</button>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="v4PgSave">保存</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#v4PgAdd').onclick = function () { $('#v4PgRows').insertAdjacentHTML('beforeend', photoGroupRow({ id: 'pg-' + Date.now().toString(36), name: '' })); };
  $$('[data-pgdel]', $('#v4PgRows')).forEach(function (b) { b.onclick = function () { b.closest('.v4-pg-row').remove(); }; });
  $('#v4PgSave').onclick = async function () {
    const next = $$('.v4-pg-row', $('#v4PgRows')).map(function (r) { return { id: r.dataset.id, name: $('.v4-pgname', r).value.trim() }; }).filter(function (x) { return x.name; });
    for (const old of E.state.photoGroups) if (!next.some(function (n) { return n.id === old.id; })) await E.removeFrom('photoGroups', old.id);
    for (const x of next) await E.savePhotoGroup(x);
    closeModal(); toast('分组已保存'); L.renderAll();
  };
}
function photoGroupRow(g) {
  return '<div class="v4-pg-row" data-id="' + esc(g.id) + '"><input class="inp v4-pgname" value="' + esc(g.name) + '" placeholder="分组名">' +
    '<button class="btn ghost sm" data-pgdel="1">×</button></div>';
}
function openPhotoSetGroup(id) {
  const e = E.getEntry(id); if (!e) return;
  const groups = E.state.photoGroups || [];
  modal('<h3>给照片设分组</h3><div class="v4-tpl-row">' +
    groups.map(function (g) { return '<button class="v4-tpl" data-pgid="' + g.id + '">' + esc(g.name) + '</button>'; }).join('') + '</div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button></div>');
  $('#mCancel').onclick = closeModal;
  $$('[data-pgid]', $('#modalBox')).forEach(function (b) { b.onclick = async function () {
    e.group_id = b.dataset.pgid; await E.updateEntry(id, { group_id: b.dataset.pgid }); closeModal(); toast('已移到「' + b.textContent.trim() + '」'); L.renderAll();
  }; });
}

/* ============ 四、旅行足迹（城市点亮 + 时间 + 关联照片 + 合规地图深链） ============ */
// 合规：绝不自绘中国/世界地图边界，不用 Google/OSM/Mapbox；用官方 URI 深链调起手机高德/百度或网页跳转
function mapLink(city, provider, app) {
  const c = encodeURIComponent(city);
  if (provider === 'amap') {
    if (app === 'ios') return 'iosamap://searchMap?sourceApplication=LifeOS&keyword=' + c;
    if (app === 'android') return 'androidamap://keywordNavi?sourceApplication=LifeOS&keyword=' + c;
    return 'https://uri.amap.com/search?keyword=' + c + '&src=LifeOS';
  }
  // baidu
  if (app === 'ios' || app === 'android') return 'baidumap://map/place/search?query=' + c + '&src=LifeOS';
  return 'https://api.map.baidu.com/geocoder?address=' + c + '&output=html&src=LifeOS';
}
function isMobile() { return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent); }
function V4_travel() {
  const box = $('#travelBody');
  const all = E.state.entries.filter(function (e) { return e.type === 'travel' || (e.tags || []).indexOf('旅行足迹') >= 0; });
  const cities = {};
  all.forEach(function (e) { const c = (e.city || '').trim(); if (c) { cities[c] = cities[c] || []; cities[c].push(e); } });
  const cityNames = Object.keys(cities);
  const year = box.dataset.year || '';
  const list = sortDesc(year ? all.filter(function (e) { return (e.occurred_at || '').slice(0, 4) === year; }) : all);
  const years = Array.from(new Set(all.map(function (e) { return (e.occurred_at || '').slice(0, 4); }))).sort().reverse();
  let h = head('旅行足迹', '点亮去过的城市 · 记录时间、关联照片，一键调起高德 / 百度地图',
    '<button class="btn sm" data-act="addTravel">＋ 记一段旅程</button>');
  h += '<div class="card v4-card v4-mb"><div class="card-t">城市点亮 <span class="lnk">已点亮 <b>' + cityNames.length + '</b> 座城市 · 不做地图边界绘制</span></div>' +
    '<div class="v4-city-lights">' + (cityNames.length ? cityNames.map(function (c) {
      const cnt = cities[c].length;
      return '<span class="v4-city on" data-city="' + esc(c) + '">📍 ' + esc(c) + ' <small>×' + cnt + '</small></span>';
    }).join('') : '<span class="muted">还没有点亮的的城市，记一段旅程即可点亮</span>') + '</div>' +
    '<div class="muted" style="margin-top:9px">点城市可调起高德或百度地图查看；地点坐标随数据一起同步。</div></div>';
  h += '<div class="filter-bar"><button class="btn ' + (!year ? '' : 'ghost') + ' sm" data-act="yr" data-v="">全部</button>' +
    years.map(function (y) { return '<button class="btn ' + (year === y ? '' : 'ghost') + ' sm" data-act="yr" data-v="' + y + '">' + y + '</button>'; }).join('') +
    '<span class="muted">共 ' + all.length + ' 段旅程</span></div>';
  h += list.length ? list.map(function (e) { return entryCardV4(e, { extra: travelExtra(e) }); }).join('')
    : noData('这一年还没有旅行记录', '记一段去过的城市与时间，可关联照片并点亮城市', '＋ 记一段旅程', 'addTravel');
  box.innerHTML = h;
  $$('[data-act]', box).forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation();
    const act = b.dataset.act;
    if (act === 'yr') { box.dataset.year = b.dataset.v; M.travel(); }
    if (act === 'addTravel') addTravelModal();
    if (act === 'map') { ev.stopPropagation(); openMapChoice(b.dataset.city); }
    if (act === 'goPhotos') { ev.stopPropagation(); L.goto('photos'); }
  };});
  $$('[data-city]', box).forEach(function (c) { c.onclick = function () { openMapChoice(c.dataset.city); }; });
  bindEntriesV4(box);
};
function travelExtra(e) {
  let x = '';
  if (e.city) x += '<span class="tag g">📍 ' + esc(e.city) + '</span>';
  if (e.visited_at || e.occurred_at) x += '<span class="tag gray">🗓 ' + esc((e.visited_at || E.dayKey(e.occurred_at))) + '</span>';
  if (e.photo_ids && e.photo_ids.length) x += '<button class="btn ghost sm" data-act="goPhotos">▣ ' + e.photo_ids.length + ' 张照片</button>';
  if (e.city) x += '<button class="btn ghost sm" data-act="map" data-city="' + esc(e.city) + '">🗺 打开地图</button>';
  return x;
}
function openMapChoice(city) {
  const mob = isMobile();
  modal('<h3>🗺 在地图里看「' + esc(city) + '」</h3><p class="muted">调起本机地图 App 或网页版，无需配置密钥；坐标随数据一起同步。</p>' +
    '<div class="v4-map-btns">' +
    '<a class="btn" href="' + mapLink(city, 'amap', mob ? 'app' : 'web') + '" target="_blank" rel="noopener">高德地图' + (mob ? ' App' : ' 网页') + ' ›</a>' +
    '<a class="btn" href="' + mapLink(city, 'baidu', mob ? 'app' : 'web') + '" target="_blank" rel="noopener">百度地图' + (mob ? ' App' : ' 网页') + ' ›</a>' +
    '</div><div class="modal-foot"><button class="btn ghost" id="mCancel">关闭</button></div>');
  $('#mCancel').onclick = closeModal;
}
function addTravelModal() {
  const photos = E.state.entries.filter(function (e) { return e.type === 'photo'; });
  modal('<h3>记一段旅程</h3>' +
    '<div class="field"><label>城市 / 国家（用于点亮）</label><input class="inp" id="tvCity" placeholder="如 北京 / 天津 / 大理"></div>' +
    '<div class="row"><div class="field grow"><label>旅行时间</label><input type="date" class="inp" id="tvDate" value="' + today() + '"></div>' +
    '<div class="field grow"><label>同行人</label><input class="inp" id="tvWith"></div></div>' +
    '<div class="field"><label>当时感受 / 想起什么</label><textarea class="inp" id="tvBody" style="min-height:90px"></textarea></div>' +
    '<div class="field"><label>关联照片（可多选）</label><div class="v4-photo-pick">' +
    (photos.length ? photos.map(function (p) { return '<label class="v4-pick"><input type="checkbox" value="' + p.id + '"> ' + esc(p.title); }).join('') : '<span class="muted">还没有照片，可先在「照片记忆」上传</span>') + '</div></div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="tvSave">保存并点亮</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#tvSave').onclick = async function () {
    const city = $('#tvCity').value.trim();
    if (!city) { toast('填一个城市名才能点亮', true); return; }
    const ids = $$('.v4-pick input:checked', $('#modalBox')).map(function (x) { return x.value; });
    await E.addEntry('travel', $('#tvBody').value.trim() || city, { title: city, city: city, visited_at: $('#tvDate').value,
      with_whom: $('#tvWith').value.trim(), occurred_at: $('#tvDate').value + 'T12:00:00.000Z',
      tags: ['旅行足迹'], photo_ids: ids });
    closeModal(); toast('已点亮「' + city + '」'); L.renderAll();
  };
}

/* ============ 五、财务（轻量记账 + SVG 分析图 + 资金分配 + 债务 + 月度提醒） ============ */
function V4_finance() {
  const box = $('#financeBody');
  const st = E.financeStats();
  const plan = E.state.financePlan || [];
  const debts = E.state.debts || [];
  const tx = sortDesc(E.state.financeTx || []);
  const cats = E.dictList('finance_categories');
  const planSum = plan.reduce(function (a, p) { return a + (Number(p.pct) || 0); }, 0);
  const colors = ['var(--sage)', 'var(--gold)', 'var(--blue)', 'var(--red)', 'var(--sage-d)', 'var(--sand2)'];
  const donutParts = Object.keys(st.byCat).sort(function (a, b) { return st.byCat[b] - st.byCat[a]; })
    .map(function (k, i) { return { label: k, value: st.byCat[k], color: colors[i % colors.length] }; });
  const monthItems = Object.keys(st.byMonth).sort().slice(-6).map(function (k) { return { label: k.slice(5), value: st.byMonth[k] }; });

  let h = head('财务 · 价值账本', '轻量记账 + 分析图 + 资金分配 + 债务 · 金额默认仅自己，导出不含金额（可勾选）',
    '<button class="btn sm" data-act="addTx">＋ 记一笔</button>');
  h += '<div class="draft-banner v4-mb"><span>💰 金额随数据同步；默认不进公开导出。每月提醒维护一次资金分配与债务。</span>' +
    '<label style="font-size:12px;display:flex;align-items:center;gap:5px"><input type="checkbox" id="finExportAmount"> 显式勾选才导出金额</label></div>';

  // 顶部 6 数字
  h += '<div class="v4-fin-stats">' + [
    ['本月支出', fmtMoney(st.monthTotal), st.ym],
    ['累计记录', fmtMoney(st.total), st.count + ' 笔'],
    ['大额支出', fmtMoney(st.bigTotal), st.bigCount + ' 笔'],
    ['随礼 / 份子', fmtMoney(st.giftTotal), st.giftCount + ' 笔'],
    ['债务余额', fmtMoney(st.debtTotal), debts.length + ' 项'],
    ['本月笔数', st.monthCount, '笔'],
  ].map(function (x) { return '<div class="v4-fin-stat"><small>' + x[0] + '</small><b>' + esc(x[1]) + '</b><span>' + esc(x[2]) + '</span></div>'; }).join('') + '</div>';

  // 分析图
  h += '<div class="v4-fin-charts">' +
    '<div class="card v4-card"><div class="card-t">分类占比 <span class="lnk">钱花在哪</span></div>' +
      (donutParts.length ? '<div class="v4-donut-wrap">' + svgDonut(donutParts) + '<div class="v4-legend">' +
        donutParts.map(function (p) { return '<div><i style="background:' + p.color + '"></i>' + esc(p.label) + ' <b>' + fmtMoney(p.value) + '</b></div>'; }).join('') + '</div></div>'
        : '<div class="muted" style="padding:24px;text-align:center">记第一笔后这里会出现环形占比图</div>') + '</div>' +
    '<div class="card v4-card"><div class="card-t">月度支出趋势 <span class="lnk">近 6 个月</span></div>' + svgBars(monthItems, 'var(--gold)') + '</div>' +
    '</div>';

  // 资金分配策略
  h += '<div class="card v4-card v4-mb"><div class="card-t">资金分配策略 <span class="lnk">合计 ' + planSum + '% · 每月提醒维护一次</span>' +
    '<button class="btn ghost sm" data-act="maintPlan" style="margin-left:auto">⚙ 调整比例</button></div>' +
    '<div class="v4-plan">' + plan.map(function (p, i) {
      return '<div class="v4-plan-row"><div class="v4-plan-h"><b>' + esc(p.label) + '</b><span>' + p.pct + '% <small>' + esc(p.note || '') + '</small></span></div>' +
        bar(p.pct, i === 1 ? 'gold' : '') + '</div>';
    }).join('') + '</div>' +
    (planSum !== 100 ? '<div class="tag r" style="margin-top:8px">当前合计 ' + planSum + '%，建议调整为 100%</div>' : '') + '</div>';

  // 债务情况
  h += '<div class="card v4-card v4-mb"><div class="card-t">债务情况 <span class="lnk">看清余额，不回避</span>' +
    '<button class="btn ghost sm" data-act="addDebt" style="margin-left:auto">＋ 记一项债务</button></div>' +
    (debts.length ? debts.map(function (d) {
      return '<div class="v4-debt-row"><b>' + esc(d.name) + '</b><span>余额 ' + fmtMoney(d.remaining) +
        (d.monthly ? ' · 月还 ' + fmtMoney(d.monthly) : '') + '</span>' +
        '<button class="btn ghost sm" data-act="editDebt" data-id="' + d.id + '">改</button>' +
        '<button class="btn ghost sm" data-act="delDebt" data-id="' + d.id + '">×</button></div>';
    }).join('') : '<div class="muted">目前没有登记债务</div>') + '</div>';

  // 流水明细
  h += '<div class="card v4-card"><div class="card-t">流水明细 <span class="lnk">' + tx.length + ' 笔 · 点一行可编辑</span></div>' +
    (tx.length ? tx.map(function (t) {
      return '<div class="v4-tx-row" data-tx="' + t.id + '"><span class="tag ' + (t.is_big ? 'r' : (t.is_gift ? 'y' : 'g')) + '">' + esc(t.category || '其他') + '</span>' +
        '<b>' + esc(t.title || t.note || t.category || '一笔') + '</b>' +
        (t.is_big ? '<span class="tag r">大额</span>' : '') + (t.is_gift ? '<span class="tag y">随礼</span>' : '') +
        '<span class="muted">' + esc(E.dayKey(t.occurred_at)) + '</span><b class="v4-tx-amt">' + fmtMoney(t.amount) + '</b></div>';
    }).join('') : '<div class="muted" style="padding:16px;text-align:center">还没有记账，点「＋ 记一笔」开始</div>') + '</div>';

  box.innerHTML = h;
  $$('[data-act]', box).forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation();
    const act = b.dataset.act;
    if (act === 'addTx') addTxModal(cats);
    if (act === 'maintPlan') maintPlanModal();
    if (act === 'addDebt' || act === 'editDebt') addDebtModal(act === 'editDebt' ? b.dataset.id : null);
    if (act === 'delDebt') E.removeFrom('debts', b.dataset.id).then(function () { toast('已删除'); L.renderAll(); });
  };});
  $$('[data-tx]', box).forEach(function (r) { r.onclick = function () { addTxModal(cats, r.dataset.tx); }; });
};
function addTxModal(cats, id) {
  const t = id ? (E.state.financeTx || []).find(function (x) { return x.id === id; }) : null;
  modal('<h3>' + (t ? '编辑这一笔' : '记一笔') + '</h3>' +
    '<div class="row"><div class="field grow"><label>金额（元）</label><input type="number" step="0.01" class="inp" id="txAmt" value="' + (t ? esc(t.amount) : '') + '"></div>' +
    '<div class="field grow"><label>日期</label><input type="date" class="inp" id="txDate" value="' + (t ? E.dayKey(t.occurred_at) : today()) + '"></div></div>' +
    '<div class="field"><label>分类</label><select class="inp" id="txCat">' + Array.from(new Set(cats.concat([t && t.category]))).filter(Boolean).map(function (c) {
      return '<option ' + (t && t.category === c ? 'selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></div>' +
    '<div class="field"><label>说明（可选）</label><input class="inp" id="txNote" value="' + esc(t ? (t.note || t.title) : '') + '"></div>' +
    '<div class="row"><label class="v4-check"><input type="checkbox" id="txBig" ' + (t && t.is_big ? 'checked' : '') + '> 大额支出</label>' +
    '<label class="v4-check"><input type="checkbox" id="txGift" ' + (t && t.is_gift ? 'checked' : '') + '> 随礼 / 份子</label></div>' +
    '<div class="modal-foot">' + (t ? '<button class="btn danger sm" id="txDel">删除</button>' : '') +
    '<button class="btn ghost" id="mCancel">取消</button><button class="btn" id="txSave">保存</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#txSave').onclick = async function () {
    const amt = $('#txAmt').value;
    if (amt === '') { toast('填一个金额', true); return; }
    const obj = Object.assign({}, t || { id: E.uid() }, { amount: Number(amt), occurred_at: $('#txDate').value + 'T12:00:00.000Z',
      date: $('#txDate').value, category: $('#txCat').value, note: $('#txNote').value.trim(),
      title: $('#txNote').value.trim() || $('#txCat').value, is_big: $('#txBig').checked, is_gift: $('#txGift').checked,
      tags: ['财务'], visibility: 'private' });
    await E.saveFinanceTx(obj); closeModal(); toast('已保存'); L.renderAll();
  };
  if (t) $('#txDel').onclick = async function () { await E.removeFrom('financeTx', t.id); closeModal(); toast('已删除'); L.renderAll(); };
}
function maintPlanModal() {
  const plan = (E.state.financePlan || []).slice();
  modal('<h3>调整资金分配比例</h3><p class="muted">建议合计 100%；按自己的阶段调整，每月维护一次</p>' +
    '<div id="v4PlanRows">' + plan.map(function (p) { return '<div class="v4-plan-edit" data-key="' + esc(p.key) + '"><b>' + esc(p.label) + '</b>' +
      '<input type="number" class="inp v4-ppct" value="' + p.pct + '" style="width:80px"> % <small>' + esc(p.note || '') + '</small></div>'; }).join('') + '</div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="v4PlanSave">保存</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#v4PlanSave').onclick = async function () {
    for (const r of $$('.v4-plan-edit', $('#modalBox'))) {
      const p = plan.find(function (x) { return x.key === r.dataset.key; });
      if (p) { p.pct = Number($('.v4-ppct', r).value) || 0; await E.saveFinancePlan(p); }
    }
    closeModal(); toast('分配比例已更新'); L.renderAll();
  };
}
function addDebtModal(id) {
  const d = id ? (E.state.debts || []).find(function (x) { return x.id === id; }) : null;
  modal('<h3>' + (d ? '修改债务' : '记一项债务') + '</h3>' +
    '<div class="field"><label>名称</label><input class="inp" id="dbName" value="' + esc(d ? d.name : '') + '" placeholder="如 房贷 / 信用卡"></div>' +
    '<div class="row"><div class="field grow"><label>剩余金额（元）</label><input type="number" step="0.01" class="inp" id="dbRem" value="' + (d ? esc(d.remaining) : '') + '"></div>' +
    '<div class="field grow"><label>每月还款（可选）</label><input type="number" step="0.01" class="inp" id="dbMo" value="' + (d ? esc(d.monthly) : '') + '"></div></div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="dbSave">保存</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#dbSave').onclick = async function () {
    const name = $('#dbName').value.trim(); if (!name) { toast('填一个名称', true); return; }
    await E.saveDebt(Object.assign({}, d || { id: E.uid() }, { name: name, remaining: Number($('#dbRem').value) || 0,
      monthly: Number($('#dbMo').value) || 0, updated_at: today() }));
    closeModal(); toast('已保存'); L.renderAll();
  };
}

/* ============ 六、写给未来的自己（去锁 + 信笺样式 + 好看引导） ============ */
function V4_capsules() {
  const box = $('#capsulesBody');
  const cs = E.state.capsules || [];
  let h = head('写给未来的自己', '不必上锁 · 写给半年后 / 一年后的信，随时可读，也随时可修改',
    '<button class="btn sm" data-act="addCap">＋ 写一封信</button>');
  h += '<div class="v4-letter-guide"><div class="v4-letter-guide-badge">✉</div><div><b>给未来的自己写封信</b>' +
    '<p>不需要密码、不需要上锁——写下此刻的判断与初心，等那天到来时读一读，看自己走了多远。可以设一个「回看日」做温柔提醒。</p></div></div>';
  h += cs.length ? '<div class="v4-letters">' + cs.map(function (c) {
    const e = E.getEntry(c.payload_entry_id) || (c.content ? { body: c.content } : null);
    const body = e ? (e.body || '') : '';
    return '<div class="v4-letter"><div class="v4-letter-top"><span class="v4-letter-stamp">' + esc(c.open_at || '随时') + '</span>' +
      '<b>' + esc(c.title) + '</b><button class="btn ghost sm" data-act="editCap" data-id="' + c.id + '">编辑</button></div>' +
      '<div class="v4-letter-body">' + esc(body.slice(0, 180)) + (body.length > 180 ? '…' : '') + '</div>' +
      '<div class="v4-letter-foot">致 ' + esc(c.addressee || '未来的自己') + ' · 写于 ' + esc(E.dayKey(c.created_at)) + '</div></div>';
  }).join('') + '</div>' : noData('还没有信', '给半年后或一年后的自己写几句', '＋ 写一封信', 'addCap');
  box.innerHTML = h;
  $$('[data-act]', box).forEach(function (b) { b.onclick = function () {
    if (b.dataset.act === 'addCap') capModalV4();
    if (b.dataset.act === 'editCap') capModalV4(b.dataset.id);
  };});
};
function capModalV4(id) {
  const c = id ? (E.state.capsules || []).find(function (x) { return x.id === id; }) : null;
  const e = c && c.payload_entry_id ? E.getEntry(c.payload_entry_id) : null;
  modal('<h3>' + (c ? '编辑这封信' : '写给未来的自己') + '</h3>' +
    '<div class="field"><label>标题</label><input class="inp" id="cpTitle" value="' + esc(c ? c.title : '') + '" placeholder="给一年后的自己"></div>' +
    '<div class="field"><label>信的内容（不上锁，随时可读可改）</label><textarea class="inp" id="cpBody" style="min-height:170px">' + esc(e ? e.body : (c ? c.content : '')) + '</textarea></div>' +
    '<div class="row"><div class="field grow"><label>回看日（温柔提醒，非锁定）</label><input type="date" class="inp" id="cpOpen" value="' + esc(c ? c.open_at : E.shiftDay(today(), 365)) + '"></div>' +
    '<div class="field grow"><label>称谓对象</label><select class="inp" id="cpTo">' + ['一年后','五年后','十年后','四十岁','未来的自己'].map(function (o) {
      return '<option ' + (c && c.addressee === o ? 'selected' : '') + '>' + o + '</option>'; }).join('') + '</select></div></div>' +
    '<div class="modal-foot">' + (c ? '<button class="btn danger sm" id="cpDel">删除</button>' : '') +
    '<button class="btn ghost" id="mCancel">取消</button><button class="btn" id="cpSave">保存</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#cpSave').onclick = async function () {
    const title = $('#cpTitle').value.trim() || '给未来的信', body = $('#cpBody').value.trim();
    if (!body) { toast('写几句再保存吧', true); return; }
    const ent = e || await E.addEntry('diary', body, { title: title, tags: ['时间胶囊'], visibility: 'private' });
    if (e) await E.updateEntry(e.id, { body: body, title: title });
    await E.saveCapsule(Object.assign({}, c || { id: E.uid(), created_at: E.nowIso() }, {
      title: title, open_at: $('#cpOpen').value, payload_entry_id: ent.id, locked: false,
      addressee: $('#cpTo').value, content: '',
    }));
    closeModal(); toast('已保存'); L.renderAll();
  };
  if (c) $('#cpDel').onclick = async function () {
    if (e) await E.removeEntry(e.id); await E.removeFrom('capsules', c.id); closeModal(); toast('已删除'); L.renderAll();
  };
}

/* ============ 七、读书档案（v5.0.4：一行快速加 + 待读/已读分组） ============
 * 专家评审共识（产品/交互/工程三方）：
 *   1. 零弹窗快速加：书名 + 状态，回车即加；去重、连录、成功反馈。
 *   2. 待读（含在读）与已读两段分组，零点击预分流；弃读仅在「全部」里出现，不碎片化。
 *   3. 只改本覆盖层（M.books = V4_books），不动 engine.js / cloudsync.js 同步主循环。
 */
let booksFilter = '全部';
let booksQuickBusy = false;
function normBookTitle(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }
function bookStatusCls(s) {
  if (s === '已读') return 'done';
  if (s === '在读') return 'doing';
  if (s === '弃读') return 'drop';
  return 'todo';
}
function bookCardV4(b, linked) {
  const st = b.status || '待读';
  return '<div class="card"><div class="card-t">' + esc(b.category || '读书') +
    '<span class="lnk v4-bst v4-bst-' + bookStatusCls(st) + '">' + esc(st) + '</span></div>' +
    '<div class="card-big" style="font-size:16px">' + esc(b.title) + '</div>' +
    '<div class="card-sub">' + esc(b.author || '佚名') + (b.rating ? ' · 评分 ' + esc(b.rating) : '') + '</div>' +
    (b.note ? '<div class="card-sub">' + esc(b.note) + '</div>' : '') +
    '<div style="margin-top:9px"><button class="btn ghost sm" data-act="book" data-id="' + esc(b.id) + '">查看摘录 ' + linked.length + ' 条</button> ' +
    (st !== '已读' ? '<button class="btn ghost sm" data-act="markRead" data-id="' + esc(b.id) + '">标为已读</button> ' : '') +
    '<button class="btn ghost sm" data-act="editBook" data-id="' + esc(b.id) + '">编辑</button></div></div>';
}
async function booksQuickAdd() {
  if (booksQuickBusy) return;
  const inp = $('#bkQuickTitle'), sel = $('#bkQuickStatus');
  const title = inp ? inp.value.trim() : '';
  if (!title) return;
  const hit = (E.state.books || []).find(function (b) { return normBookTitle(b.title) === normBookTitle(title); });
  if (hit) { toast('《' + hit.title + '》已在书架，不用重复加'); if (inp) inp.select(); return; }
  booksQuickBusy = true;
  const status = sel ? sel.value : '待读';
  const now = new Date().toISOString();
  try {
    await E.saveBook({ id: E.uid(), title: title, author: '', category: '', status: status,
      rating: '', note: '', start_at: '', end_at: '', linked_entries: [],
      created_at: now, updated_at: now });
    toast('已加入「' + status + '」');
    // 加完看得见：若当前筛选与新增状态不符，自动切到对应分组
    if (booksFilter === '已读' && status !== '已读') booksFilter = '待读';
    if (booksFilter === '待读' && status === '已读') booksFilter = '已读';
    L.renderAll();
    const again = $('#bkQuickTitle'); if (again) again.focus();
  } catch (e) { toast('保存失败：' + (e && e.message ? e.message : '未知原因'), true); }
  booksQuickBusy = false;
}
function V4_books() {
  const box = $('#booksBody'); if (!box) return;
  const books = E.state.books || [], exs = E.state.entries.filter(function (e) { return e.type === 'excerpt'; });
  const todo = books.filter(function (b) { return b.status === '待读' || b.status === '在读' || b.status === '想读'; });
  const done = books.filter(function (b) { return b.status === '已读'; });
  const other = books.filter(function (b) { return todo.indexOf(b) < 0 && done.indexOf(b) < 0; });
  let h = head('读书档案', '想到就加，读没读一眼看清 · 详情与摘录仍可点开补',
    '<button class="btn sm" data-act="addBook">＋ 新增书（详细）</button><button class="btn ghost sm" data-act="addExcerpt">＋ 记摘录</button>');
  // 一行快速加：零弹窗、回车即加、默认待读
  h += '<div class="v4-quick">' +
    '<input class="inp" id="bkQuickTitle" aria-label="书名" placeholder="书名，回车加入书单" enterkeyhint="done" autocomplete="off">' +
    '<select class="inp" id="bkQuickStatus" aria-label="状态">' + ['待读', '在读', '已读', '弃读'].map(function (s) {
      return '<option' + (s === '待读' ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>' +
    '<button class="btn" id="bkQuickAdd">＋ 加入</button></div>';
  h += '<div class="stat-row">' + [['书目', books.length], ['摘录与读后感', exs.length],
    ['已读', done.length], ['待读', todo.length]]
    .map(function (x) { return '<div class="stat"><div class="n">' + x[1] + '</div><div class="l">' + x[0] + '</div></div>'; }).join('') + '</div>';
  // 筛选：计数写进标签，避免状态只靠颜色表达
  h += '<div class="v4-tabs">' + [['全部', books.length], ['待读', todo.length], ['已读', done.length]].map(function (x) {
    return '<button class="v4-tab' + (booksFilter === x[0] ? ' on' : '') + '" data-filter="' + x[0] + '" aria-pressed="' + (booksFilter === x[0]) + '">' +
      x[0] + ' <span>' + x[1] + '</span></button>'; }).join('') + '</div>';
  const sections = [];
  if (booksFilter !== '已读') sections.push(['待读与在读', todo, '输入书名回车加入，或点「标为已读」']);
  if (booksFilter !== '待读') sections.push(['已读', done, '读完的书把足迹留在这里']);
  if (booksFilter === '全部' && other.length) sections.push(['其它', other, '']);
  h += sections.map(function (sec) {
    const list = sec[1];
    return '<div class="v4-sec-t">' + esc(sec[0]) + ' <span>' + list.length + '</span></div>' +
      (list.length ? '<div class="grid g2">' + list.map(function (b) {
        return bookCardV4(b, exs.filter(function (e) { return e.book_id === b.id; }));
      }).join('') + '</div>' : '<div class="empty">' + esc(sec[2] || '这里还空着') + '</div>');
  }).join('');
  box.innerHTML = h;
  $$('[data-act]', box).forEach(function (b) { b.onclick = async function () {
    const act = b.dataset.act, id = b.dataset.id;
    if (act === 'addBook') bookModalV4();
    if (act === 'editBook') bookModalV4(id);
    if (act === 'addExcerpt') excerptModalV4();
    if (act === 'book') showBookV4(id);
    if (act === 'markRead') {
      const cur = (E.state.books || []).find(function (x) { return x.id === id; });
      if (cur) {
        await E.saveBook(Object.assign({}, cur, { status: '已读', updated_at: new Date().toISOString() }));
        booksFilter = '已读'; toast('已标为已读'); L.renderAll();
      }
    }
  };});
  $$('.v4-tab', box).forEach(function (t) { t.onclick = function () { booksFilter = t.dataset.filter; V4_books(); }; });
  const ti = $('#bkQuickTitle'), add = $('#bkQuickAdd');
  if (ti) ti.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); booksQuickAdd(); } };
  if (add) add.onclick = function () { booksQuickAdd(); };
}
function bookModalV4(id) {
  const b = id ? (E.state.books || []).find(function (x) { return x.id === id; }) : null;
  const cats = E.dictList('book_categories');
  modal('<h3>' + (b ? '编辑书目' : '新增书目') + '</h3>' +
    '<div class="field"><label>书名</label><input class="inp" id="bkTitle" value="' + esc(b ? b.title : '') + '"></div>' +
    '<div class="row"><div class="field grow"><label>作者</label><input class="inp" id="bkAuthor" value="' + esc(b ? b.author : '') + '"></div>' +
    '<div class="field grow"><label>分类（可在系统管理维护）</label><input class="inp" id="bkCat" list="v4BookCats" value="' + esc(b ? b.category : '') + '">' +
    '<datalist id="v4BookCats">' + cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist></div></div>' +
    '<div class="row"><div class="field grow"><label>状态</label><select class="inp" id="bkStatus">' + ['待读','在读','已读','弃读'].map(function (s) {
      return '<option ' + (b && b.status === s ? 'selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
    '<div class="field grow"><label>评分</label><input class="inp" id="bkRating" value="' + esc(b ? b.rating : '') + '"></div></div>' +
    '<div class="field"><label>一句话备注</label><input class="inp" id="bkNote" value="' + esc(b ? b.note : '') + '"></div>' +
    '<div class="modal-foot">' + (b ? '<button class="btn danger sm" id="bkDel">删除</button>' : '') +
    '<button class="btn ghost" id="mCancel">取消</button><button class="btn" id="bkSave">保存</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#bkSave').onclick = async function () {
    const title = $('#bkTitle').value.trim(); if (!title) { toast('填一个书名', true); return; }
    const cat = $('#bkCat').value.trim();
    if (cat && cats.indexOf(cat) < 0) await E.saveDict({ book_categories: cats.concat([cat]) });
    await E.saveBook(Object.assign({}, b || { id: E.uid(), start_at:'', end_at:'', linked_entries: [] }, {
      title: title, author: $('#bkAuthor').value.trim(), category: cat, status: $('#bkStatus').value,
      rating: $('#bkRating').value.trim(), note: $('#bkNote').value.trim() }));
    closeModal(); toast('已保存'); L.renderAll();
  };
  if (b) $('#bkDel').onclick = async function () { await E.removeFrom('books', b.id); closeModal(); toast('已删除'); L.renderAll(); };
}
function excerptModalV4() {
  const books = E.state.books || [];
  modal('<h3>新增摘录 / 读后感</h3>' +
    '<div class="field"><label>正文（可留空，只写标题也能存）</label><textarea class="inp" id="exBody" style="min-height:110px"></textarea></div>' +
    '<div class="row"><div class="field grow"><label>发生日期</label><input type="date" class="inp" id="exDate" value="' + today() + '"></div>' +
    '<div class="field grow"><label>所属书目（可直接选你新增的书）</label><select class="inp" id="exBook"><option value="">（不关联）</option>' +
    books.map(function (b) { return '<option value="' + b.id + '">' + esc(b.title) + '</option>'; }).join('') + '</select></div></div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="exSave">保存</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#exSave').onclick = async function () {
    const body = $('#exBody').value.trim(); if (!body) { toast('写点内容再保存', true); return; }
    const bid = $('#exBook').value;
    await E.addEntry('excerpt', body, { title: body.split('\n')[0].slice(0, 20), occurred_at: $('#exDate').value + 'T12:00:00.000Z',
      tags: ['读书摘录'], book_id: bid });
    closeModal(); toast('已保存'); L.renderAll();
  };
}
function showBookV4(id) {
  const b = (E.state.books || []).find(function (x) { return x.id === id; }); if (!b) return;
  const list = E.state.entries.filter(function (e) { return e.type === 'excerpt' && e.book_id === id; });
  modal('<h3>' + esc(b.title) + ' · 摘录与读后感</h3>' +
    (list.length ? list.map(function (e) { return entryCardV4(e); }).join('') : noData('这本书还没有摘录', '在读书档案里点「记摘录」')) +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">关闭</button></div>');
  $('#mCancel').onclick = closeModal;
  $$('[data-entry]', $('#modalBox')).forEach(function (el) { el.onclick = function () { closeModal(); L.openEditModal(el.dataset.entry); }; });
}

/* ============ 八、人生日历（易用性优化：年热力 / 月网格 / 日三栏） ============ */
let calDaySel = '';
function renderCalendar() {
  const box = $('#calBody');
  const all = E.state.entries.filter(function (e) { return e.type === 'event'; });
  const byDay = {};
  all.forEach(function (e) { const k = E.dayKey(e.occurred_at); (byDay[k] = byDay[k] || []).push(e); });
  const years = {}; all.forEach(function (e) { const y = new Date(e.occurred_at).getFullYear(); years[y] = (years[y] || 0) + 1; });
  const ymin = 1995, ymax = Math.max(new Date().getFullYear() + 1, 2041);
  const sel = $('#calYearSel');
  if (!sel.options.length) for (let y = ymax; y >= ymin; y--) { const o = document.createElement('option'); o.value = y; o.textContent = y + ' 年'; sel.appendChild(o); }
  const cy = L.calYear || Number(sel.value) || new Date().getFullYear();
  sel.value = cy;
  const level = calCalLevel || 'year';

  let h = '<div class="v4-cal-tabs"><button class="v4-tab ' + (level === 'year' ? 'on' : '') + '" data-cal="year">年总览</button>' +
    '<button class="v4-tab ' + (level === 'month' ? 'on' : '') + '" data-cal="month">月网格</button>' +
    '<button class="v4-tab ' + (level === 'day' ? 'on' : '') + '" data-cal="day">日详情</button></div>';

  if (level === 'year') {
    const keep = {}; Object.keys(years).forEach(function (y) { keep[+y] = true; });
    const nowY = new Date().getFullYear(); [nowY - 1, nowY, nowY + 1, ymin, ymax].forEach(function (y) { keep[y] = true; });
    const ys = Object.keys(keep).map(Number).sort(function (a, b) { return a - b; });
    h += '<div class="card v4-card"><div class="timeline"><div class="tl-line"></div><div class="tl-years">' + ys.map(function (y) {
      const evs = all.filter(function (e) { return new Date(e.occurred_at).getFullYear() === y; });
      const mile = evs.find(function (e) { return e.is_milestone; });
      return '<div class="tl-y ' + (mile ? 'mile' : (evs.length ? '' : 'empty')) + '" data-calyear="' + y + '"><div class="pt"></div><b>' + y + '</b><small>' +
        esc(mile ? mile.title.slice(0, 10) : (evs.length ? evs.length + ' 条' : '点此补记')) + '</small></div>';
    }).join('') + '</div></div><div class="muted" style="text-align:center">点任意年份 → 月网格补记 · 大事以暖金高亮</div></div>';
  } else if (level === 'month') {
    const evs = all.filter(function (e) { return new Date(e.occurred_at).getFullYear() === cy; });
    h += '<div class="card v4-card"><div class="row" style="margin-bottom:12px"><b style="color:var(--sage-d)">' + cy + ' 年 · ' + evs.length + ' 条</b>' +
      '<button class="btn sm" data-cal="add" style="margin-left:auto">＋ 补记事件</button></div>';
    for (let m = 1; m <= 12; m++) {
      const mevs = evs.filter(function (e) { return new Date(e.occurred_at).getMonth() + 1 === m; });
      if (!mevs.length) continue;
      const dim = new Date(cy, m, 0).getDate();
      h += '<div class="v4-cal-month"><b>' + m + ' 月</b><div class="v4-cal-days">' +
        Array.from({ length: dim }, function (_, i) {
          const dk = cy + '-' + ('0' + m).slice(-2) + '-' + ('0' + (i + 1)).slice(-2);
          const has = byDay[dk] || [];
          const mile = has.some(function (e) { return e.is_milestone; });
          return '<div class="v4-cal-day ' + (mile ? 'mile' : (has.length ? 'has' : '')) + '" data-calday="' + dk + '">' +
            (i + 1) + (has.length ? '<i>' + has.length + '</i>' : '') + '</div>';
        }).join('') + '</div></div>';
    }
    if (!evs.length) h += noData('这一年还没有事件', '点右上角「＋ 补记事件」开始', '＋ 补记事件', 'add');
    h += '</div>';
  } else {
    const day = calDaySel || today();
    const evs = (byDay[day] || []).slice().sort(function (a, b) { return (b.is_milestone ? 1 : 0) - (a.is_milestone ? 1 : 0); });
    const d = E.parseDay(day);
    const todos = E.state.entries.filter(function (e) { return e.type === 'todo' && E.dayKey(e.occurred_at) === day; });
    const dn = E.getDailyNote(day);
    h += '<div class="card v4-card"><div class="row" style="margin-bottom:12px"><input type="date" class="inp" id="v4CalDayPick" value="' + day + '" style="width:150px">' +
      '<b style="color:var(--sage-d)">' + esc(day) + ' · ' + E.WEEK[d.getDay()] + '</b>' +
      '<button class="btn sm" data-cal="add" style="margin-left:auto">＋ 补记事件</button></div>' +
      '<div class="v4-day-three">' +
        '<div><div class="card-t">待办事项</div>' + (todos.length ? todos.map(function (e) { return '<div class="v4-todo ' + (e.status === 'done' ? 'done' : '') + '"><span class="v4-todo-cb ' + (e.status === 'done' ? 'on' : '') + '">' + (e.status === 'done' ? '✓' : '') + '</span><span class="tx">' + esc(e.title) + '</span></div>'; }).join('') : '<div class="muted">无</div>') + '</div>' +
        '<div><div class="card-t">计划 / 事件</div>' + (evs.length ? evs.map(function (e) { return '<div class="v4-day-ev">' + (e.is_milestone ? '◆ ' : '· ') + esc(e.title) + '</div>'; }).join('') : '<div class="muted">无</div>') + '</div>' +
        '<div><div class="card-t">实际完成（日记）</div>' + (dn && (dn.B || dn.C) ? '<div class="v4-day-ev">' + esc((dn.B || '') + (dn.C ? '\n' + dn.C : '')) + '</div>' : '<div class="muted">当天暂无日记</div>') + '</div>' +
      '</div></div>';
  }
  box.innerHTML = h;
  $$('[data-cal]', box).forEach(function (b) { b.onclick = function () {
    const v = b.dataset.cal;
    if (v === 'add') return L.openEventModal();
    calCalLevel = v; renderCalendar();
  };});
  $$('[data-calyear]', box).forEach(function (e) { e.onclick = function () { calCalYear = +e.dataset.calyear; calCalLevel = 'month'; renderCalendar(); }; });
  $$('[data-calday]', box).forEach(function (e) { e.onclick = function () { calDaySel = e.dataset.calday; calCalLevel = 'day'; renderCalendar(); }; });
  const pick = $('#v4CalDayPick', box);
  if (pick) pick.onchange = function () { calDaySel = pick.value; renderCalendar(); };
  $('#calYearSel').onchange = function () { calCalYear = +$('#calYearSel').value; calCalLevel = 'month'; renderCalendar(); };
  $('#calYearBtn').onclick = function () { calCalLevel = 'year'; renderCalendar(); };
  $('#calShowDaily').onchange = function () { renderCalendar(); };
}
let calCalLevel = 'year', calCalYear = new Date().getFullYear();

/* ============ 九、系统管理 · 档案项管理（字典集中维护 + 引用迁移） ============ */
function V4_admin() {
  const box = $('#adminBody');
  const d = E.state.dict || {};
  const sections = [
    ['book_categories', '书目分类', '读书档案新增书时的分类选项'],
    ['finance_categories', '财务分类', '财务「记一笔」的分类选项'],
    ['health_fields', '健康记录项', '健康页快捷模板（体重 / 运动 / 睡眠…）'],
    ['schedule_kinds', '作息类别', '作息表维护时的时段类别'],
  ];
  let h = head('系统管理 · 档案项', '在一处维护各模块的分类与选项；改名字会自动同步到已引用的条目', '');
  h += '<div class="v4-alert"><span>这里管理的是「字典项」而不是你的日记正文。修改某个分类名，引用它的旧条目会一起更新，不会丢失。</span></div>';
  h += sections.map(function (s) {
    const items = E.dictList(s[0]);
    return '<div class="card v4-card v4-mb"><div class="card-t">' + s[1] + ' <span class="lnk">' + s[2] + '</span></div>' +
      '<div class="v4-dict-list">' + items.map(function (x, i) {
        return '<div class="v4-dict-row"><input class="inp v4-dict-val" data-dict="' + s[0] + '" data-i="' + i + '" value="' + esc(x) + '">' +
          '<button class="btn ghost sm" data-dictdel="' + s[0] + '" data-i="' + i + '">×</button></div>';
      }).join('') + '</div><button class="btn ghost sm" data-dictadd="' + s[0] + '" style="margin-top:8px">＋ 新增一项</button></div>';
  }).join('');
  // 作息表快捷入口
  h += '<div class="card v4-card"><div class="card-t">作息表模板 <span class="lnk">每日日记「维护作息表」的 15 个时段</span></div>' +
    '<p class="muted">共 ' + (E.state.schedule || []).length + ' 个时段，可在「每日日记 → 日程安排 → 维护作息表」里增删改，改完同步到每周总览。</p>' +
    '<button class="btn ghost sm" id="v4GoJournal">去维护作息表 ›</button></div>';
  box.innerHTML = h;
  $$('[data-dictadd]', box).forEach(function (b) { b.onclick = async function () {
    const key = b.dataset.dictadd; await E.saveDict((function () { const a = E.dictList(key); a.push('新分类'); return (function () { const o = {}; o[key] = a; return o; })(); })());
    renderAdmin();
  };});
  $$('[data-dictdel]', box).forEach(function (b) { b.onclick = async function () {
    const key = b.dataset.dictdel, i = +b.dataset.i; const a = E.dictList(key); a.splice(i, 1);
    const o = {}; o[key] = a; await E.saveDict(o); renderAdmin();
  };});
  $$('.v4-dict-val', box).forEach(function (inp) {
    inp.onblur = async function () {
      const key = inp.dataset.dict, i = +inp.dataset.i; const a = E.dictList(key);
      const old = a[i], val = inp.value.trim(); if (!val || val === old) return;
      a[i] = val; const o = {}; o[key] = a; await E.saveDict(o);
      // 引用迁移：书目分类 / 财务分类 / 健康模板名同步更新
      if (key === 'book_categories') (E.state.books || []).forEach(function (b) { if (b.category === old) b.category = val; });
      if (key === 'finance_categories') (E.state.financeTx || []).forEach(function (t) { if (t.category === old) t.category = val; });
      await E.commit(); toast('已更新并同步引用'); L.renderAll();
    };
  });
  $('#v4GoJournal').onclick = function () { schedTab = 'today'; L.goto('journal'); };
};
function renderAdmin() { M.admin(); }

/* ============ 十、模块打通与优化（灵感↔啊哈、人物↔人际、人生说明书新增） ============ */
function enhanceLinks() {
  // 灵感收集箱 → 顶部说明与啊哈打通（不强行合并，保留各自定位，给一键转化）
  if (M.ideas) {
    const orig = M.ideas;
    M.ideas = function (opts) {
      orig(opts);
      const body = $('#ideasBody'); if (!body || body.querySelector('.v4-idea-link')) return;
      body.insertAdjacentHTML('afterbegin', '<div class="v4-alert v4-idea-link"><span>💡 灵感是「还没想清的念头」，✦ 啊哈是「突然想明白的一刻」——两者不合并，转化时点条目即可「转为啊哈」并保留原条目。</span>' +
        '<button class="btn ghost sm" data-v4go="ahas">去看啊哈 ›</button></div>');
      const b = $('[data-v4go]', body); if (b) b.onclick = function () { L.goto('ahas'); };
    };
  }
  // 人物档案 ↔ 人际关系：互相给一句定位说明与跳转
  ['people', 'relations'].forEach(function (k) {
    if (!M[k]) return;
    const orig = M[k], other = k === 'people' ? 'relations' : 'people';
    M[k] = function (opts) {
      orig(opts);
      const body = $('#' + k + 'Body'); if (!body || body.querySelector('.v4-rel-link')) return;
      const txt = k === 'people' ? '人物档案记「认可的人及其可复用品质（榜样）」，人际关系记「和我具体怎么相处」——共用同一 Person，不重复建档。'
        : '人际关系记「我和这个人的具体相处」，人物档案记「他身上值得学的品质」——共用同一 Person，不重复建档。';
      body.insertAdjacentHTML('afterbegin', '<div class="v4-alert v4-rel-link"><span>' + txt + '</span><button class="btn ghost sm" data-v4go="' + other + '">去' + (k === 'people' ? '人际关系' : '人物档案') + ' ›</button></div>');
      const b = $('[data-v4go]', body); if (b) b.onclick = function () { L.goto(other); };
    };
  });
  // 人生说明书：支持新增自定义章节
  if (M.manual) {
    const orig = M.manual;
    M.manual = function (opts) {
      orig(opts);
      const body = $('#manualBody'); if (!body || body.querySelector('#v4AddChapter')) return;
      const foot = el('<div style="margin-top:14px"><button class="btn ghost sm" id="v4AddChapter">＋ 新增一章</button></div>');
      body.appendChild(foot);
      $('#v4AddChapter').onclick = addChapterModal;
    };
  }
}
function addChapterModal() {
  modal('<h3>新增说明书章节</h3><p class="muted">写属于你自己的一章，随时可编辑</p>' +
    '<div class="field"><label>章节名</label><input class="inp" id="chTitle" placeholder="如：我如何做决定 / 给家人的话"></div>' +
    '<div class="field"><label>内容</label><textarea class="inp" id="chBody" style="min-height:150px"></textarea></div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="chSave">保存</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#chSave').onclick = async function () {
    const title = $('#chTitle').value.trim(); if (!title) { toast('填一个章节名', true); return; }
    await E.saveManual({ id: 'man-' + Date.now().toString(36), chapter: title, content: $('#chBody').value.trim(), updated_at: today(), history: [] });
    closeModal(); toast('已新增章节'); L.renderAll();
  };
}

/* ============ 通用条目卡片与绑定 ============ */
function entryCardV4(e, opts) {
  opts = opts || {};
  const m = E.TYPE_META[e.type] || { label: e.type, tag: 'gray' };
  const body = (e.body || '').replace(/\n/g, ' ').slice(0, opts.len || 150);
  return '<div class="rec-item" data-entry="' + e.id + '"><div class="h"><span class="tag ' + m.tag + '">' + m.label + '</span><b>' + esc(e.title) + '</b>' +
    '<span class="muted">' + esc(E.dayKey(e.occurred_at)) + '</span></div>' +
    (body ? '<div class="b">' + esc(body) + '</div>' : '') +
    '<div class="m">' + (e.tags || []).slice(0, 4).map(function (t) { return '<span class="tag gray">' + esc(t) + '</span>'; }).join('') + (opts.extra || '') + '</div></div>';
}
function bindEntriesV4(box) {
  $$('[data-entry]', box).forEach(function (el) { el.onclick = function (ev) {
    if (ev.target.closest('[data-act]')) return;
    L.openEditModal(el.dataset.entry);
  };});
}
function sortDesc(arr) { return arr.slice().sort(function (a, b) { return (b.occurred_at || '').localeCompare(a.occurred_at || ''); }); }

/* ============ 注册与启动 ============ */
function registerV4() {
  const M = window.LifeOSModules;
  L.PAGE_META.admin = ['系统管理 · 档案项', '一处维护书目分类、财务分类、健康项与作息表'];
  L.PAGE_META.capsules = ['写给未来的自己', '不必上锁，写给未来的一封信，随时可读'];
  L.PAGE_META.finance = ['财务 · 价值账本', '轻量记账 + 分析图 + 资金分配 + 债务，金额仅自己'];
  L.PAGE_META.travel = ['旅行足迹', '城市点亮 + 时间 + 关联照片 + 一键调起高德/百度'];
  L.PAGE_META.photos = ['照片记忆', '相册分组 + 高清原图，自动同步'];
  L.PAGE_META.health = ['健康生活记录', '快捷模板 + 近 7 天趋势，不做诊断'];
  L.PAGE_META.calendar = ['人生日历', '年总览 / 月网格 / 日三栏，补记更顺手'];
  M.health = V4_health; M.photos = V4_photos; M.travel = V4_travel;
  M.finance = V4_finance; M.capsules = V4_capsules; M.books = V4_books; M.admin = V4_admin;
  enhanceLinks();
}

function init() {
  L = window.LifeOS; E = window.Engine; M = window.LifeOSModules;
  if (!L || !E || !E.state || !E.state.entries || !E.state.entries.length) { setTimeout(init, 80); return; }
  // 等 v3 增强层注册完成（v3 用 setTimeout(init,60)，本层用 160ms）
  try {
    registerV4();
    // app.js 的委托钩子：renderJournal / renderCalendar 调用本层
    window.LifeOSV4 = {
      ready: true,
      renderJournal: renderJournal,
      renderCalendar: renderCalendar,
      openScheduleMaintain: openScheduleMaintain,
      mapLink: mapLink,
    };
    // 标题由 index.html 统一定义，此处不改写
    L.renderAll();
  } catch (err) { console.error('[LifeOS v4] init failed', err); }
}
setTimeout(init, 160);
})();
