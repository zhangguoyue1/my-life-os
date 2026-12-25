/* Life OS M1 · 视图与交互
 * 对应 DDS 5.x / 8.x 与 11.3 验收矩阵 A1-A20
 */
(function () {
'use strict';
const E = window.Engine;
const $ = function (s) { return document.querySelector(s); };
// 支持作用域参数：修复「顺延队列各行按钮全绑到最后一项」等跨元素串扰
const $$ = function (s, root) { return Array.prototype.slice.call((root || document).querySelectorAll(s)); };
const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]; }); };
const TODAY = E.todayKey();
let curPage = 'home';
let journalDate = TODAY;
let calYear = new Date().getFullYear();
let calLevel = 'year'; // year | month | day
let calMonth = new Date().getMonth() + 1;
let calSelectedDay = '';
let quickType = 'idea';
let quickToken = null;
let lastDeleted = null;
let toastTimer = null;

/* ============ Toast & 撤销 ============ */
function toast(msg, undoFn, isErr) {
  const el = $('#toast');
  $('#toastMsg').textContent = msg;
  const u = $('#toastUndo');
  u.classList.toggle('hidden', !undoFn);
  u.onclick = undoFn ? function () { undoFn(); el.classList.remove('show'); } : null;
  el.classList.toggle('err', !!isErr);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove('show'); }, undoFn ? 6000 : 2800);
}

/* ============ 导航 ============ */
const PAGE_META = {
  home: ['首页仪表盘', '打开即知今天做什么、最近发生什么'],
  journal: ['每日日记', '一个自然日一篇，7 区块各自可选'],
  calendar: ['人生日历', '年 → 月 → 日三级归档与补记'],
  habits: ['习惯追踪', '每周 N 次，与日记连续天数两套独立计数'],
  health: ['健康生活记录', '只记录与按周趋势查看，不做诊断'],
  photos: ['照片记忆', '按日期回看生活照片，附件存私有目录'],
  travel: ['旅行足迹', '城市清单 + 时间轴 + 照片墙，不做地图'],
  finance: ['财务里程碑', '只记里程碑，不做记账'],
  ahas: ['啊哈时刻', '同一议题按年排认知变化线，不自动合成结论'],
  quotes: ['名言警句', '收藏的话能随机回来提醒自己'],
  books: ['读书档案', '读过的书、摘录、读后感可回查'],
  ideas: ['灵感收集箱', '临时想法先收进来，之后再整理或转化'],
  lessons: ['遗憾与教训', '错在哪、为什么、下次怎么避，能复查'],
  decisions: ['决策档案', '留住当时的判断依据，事后能验对错'],
  people: ['人物档案', '认可的人留下可复用的品质'],
  relations: ['人际关系档案', '与人物档案共用同一 Person，不重复建档'],
  goals: ['人生目标', '能建、能显示进度、能关联待办'],
  review: ['年度总结与复盘', '12 项草稿由查询生成，每条可下钻原文'],
  manual: ['人生说明书', '10 章独立编辑，保留修改历史'],
  capsules: ['写给未来的自己', '定时解锁，到期前正文不可见'],
  all: ['全部记录 / 检索', '按类型、标签、关键词筛选，直达编辑'],
  settings: ['设置与备份', '数据永远属于你'],
};
function goto(page, opts) {
  opts = opts || {};
  curPage = page;
  $$('.page').forEach(function (p) { p.classList.remove('on'); });
  const el = $('#page-' + page);
  if (el) el.classList.add('on');
  $$('.nav a').forEach(function (a) { a.classList.toggle('on', a.dataset.page === page); });
  $('#crumb').textContent = PAGE_META[page][0];
  $('#topHint').textContent = PAGE_META[page][1];
  E.state.meta.openedModules = E.state.meta.openedModules || {};
  E.state.meta.openedModules[page] = TODAY;
  E.persistMeta();
  updateSideCount();
  if (page === 'home') renderHome();
  if (page === 'journal') { if (opts.date) journalDate = opts.date; renderJournal(); }
  if (page === 'calendar') renderCalendar();
  if (page === 'all') { if (opts.type !== undefined) $('#searchType').value = opts.type; renderSearch(); }
  if (page === 'goals') renderGoals();
  if (page === 'settings') renderSettings();
  const mods = window.LifeOSModules;
  if (mods && mods[page]) mods[page](opts);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* ============ 首页仪表盘 5.3 ============ */
function renderHome() {
  const d = E.parseDay(TODAY);
  $('#homeDate').textContent = d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + E.WEEK[d.getDay()];
  const wall = (E.state.goals.find(function (g) { return (g.tags || []).indexOf('墙上六句话') >= 0; }) || {}).title || '身体健康 · 活在当下 · 财富自由 · 环游世界 · 灵魂伴侣 · 平安喜乐';
  $('#homeWall').innerHTML = '<div class="wall-words">' + wall.split('·').map(function (w) { return '<span>' + esc(w.trim()) + '</span>'; }).join('') + '</div>';
  const st = E.streak();
  $('#streakN').textContent = st.current;
  $('#streakL').textContent = st.current === 0 ? ('当前 0 天 · 历史最长 ' + st.longest + ' 天') : ('连续记录 · 历史最长 ' + st.longest + ' 天');

  // 今日三件事 / 待办进度（取当天 todo 与日记 A 区块）
  const todayTodos = E.state.entries.filter(function (e) { return e.type === 'todo' && E.dayKey(e.occurred_at) === TODAY; });
  const dn = E.getDailyNote(TODAY);
  const top3 = todayTodos.slice(0, 3);
  if (top3.length) {
    $('#top3Body').innerHTML = top3.map(function (e, i) { return '<div class="todo-item ' + (e.status === 'done' ? 'done' : '') + '"><span class="cbx ' + (e.status === 'done' ? 'done' : '') + '" data-toggle-todo="' + e.id + '">' + (e.status === 'done' ? '✓' : '') + '</span><span class="tx">' + esc(e.title) + '</span></div>'; }).join('');
  } else if (dn && (dn.A || '').trim()) {
    $('#top3Body').innerHTML = '<div class="muted" style="white-space:pre-wrap">' + esc(dn.A) + '</div>';
  } else {
    $('#top3Body').innerHTML = emptyHtml('还没有今天的三件事', '写下今天最重要的三件事', '去日记 A 区块', function () { goto('journal'); });
  }
  const done = todayTodos.filter(function (e) { return e.status === 'done'; }).length;
  if (todayTodos.length) {
    const pct = Math.round(done / todayTodos.length * 100);
    $('#todoProgBody').innerHTML = '<div class="card-big">' + done + ' / ' + todayTodos.length + ' 已完成</div><div class="bar"><i style="width:' + pct + '%"></i></div>';
  } else {
    $('#todoProgBody').innerHTML = emptyHtml('今天还没有待办', '快速记一条，或去日记里安排', '＋ 快速记录', openQuick);
  }

  // 正在推进的目标（仅 confirmed=true，最多 3，D4/A14）
  const active = E.state.goals.filter(function (g) { return g.confirmed && g.status === '进行中'; }).slice(0, 3);
  if (active.length) {
    $('#goalsBody').innerHTML = active.map(function (g) {
      return '<div style="padding:6px 0;border-bottom:1px solid var(--line)"><div class="row"><span class="tag ' + (g.level === 'vision' ? 'y' : 'g') + '">' + levelName(g.level) + '</span><b style="flex:1">' + esc(g.title) + '</b><span class="muted">' + (g.progress || 0) + '%</span></div>' + (g.next_action ? '<div class="card-sub">下一步：' + esc(g.next_action) + '</div>' : '') + '</div>';
    }).join('');
  } else {
    const drafts = E.state.goals.filter(function (g) { return !g.confirmed; }).length;
    $('#goalsBody').innerHTML = emptyHtml('还没有已确认的正式目标', drafts ? ('有 ' + drafts + ' 条预置愿景草稿等待你确认') : '去目标页建一条，确认后才显示在首页', '去目标页', function () { goto('goals'); });
  }

  // 最近啊哈
  const ahas = E.state.entries.filter(function (e) { return e.type === 'aha'; }).sort(function (a, b) { return (b.occurred_at || '').localeCompare(a.occurred_at || ''); });
  if (ahas.length) {
    const a = ahas[0];
    $('#ahaBody').innerHTML = '<div class="quote" style="font-size:13px">「' + esc(a.title) + '」</div><div class="card-sub">' + esc((a.body || '').split('\n')[0].slice(0, 70)) + '</div>';
  } else { $('#ahaBody').innerHTML = emptyHtml('还没有啊哈时刻', '记下今天突然想明白的一件事', '记一个啊哈', function () { openQuick('aha'); }); }

  // 最近感恩 / 重要事件
  const recents = E.state.entries.filter(function (e) { return e.type === 'gratitude' || (e.type === 'event' && e.is_milestone); }).sort(function (a, b) { return (b.occurred_at || '').localeCompare(a.occurred_at || ''); }).slice(0, 3);
  if (recents.length) {
    $('#recentBody').innerHTML = recents.map(function (e) { return '<div style="padding:4px 0;font-size:12.5px;color:var(--ink2)">· ' + (e.type === 'gratitude' ? '♡ ' : '◆ ') + esc(e.title) + '</div>'; }).join('');
  } else { $('#recentBody').innerHTML = emptyHtml('还没有记录', '写一件感恩或一件人生大事', '去日历', function () { goto('calendar'); }); }

  renderQuote();
  updateSideCount();
}
// 空态按钮：注册表 + 捕获阶段事件委托。
// 修两个真实缺陷：fn 参数此前被完全忽略；冒泡会先触发卡片的 data-go 跳转。
const emptyFns = {};
let emptySeq = 0;
function emptyHtml(title, hint, btn, fn) {
  const id = 'eg' + (++emptySeq);
  emptyFns[id] = fn || null;
  return '<div class="empty"><b>' + esc(title) + '</b><br>' + esc(hint) + '<br><button class="go" data-empty-go="' + id + '">' + esc(btn) + '</button></div>';
}
function bindEmpty(box) { /* 统一委托，无需逐卡绑定 */ }
function bindEmptyDelegate() {
  document.addEventListener('click', function (e) {
    const b = e.target && e.target.closest && e.target.closest('[data-empty-go]');
    if (!b) return;
    e.stopPropagation(); e.preventDefault();
    const fn = emptyFns[b.dataset.emptyGo];
    if (fn) { fn(); return; }
    const card = b.closest('.card');
    if (card && card.id === 'cardTop3') goto('journal');
    else if (card && card.id === 'cardTodo') openQuick('todo');
    else if (card && card.id === 'cardGoals') goto('goals');
    else if (card && card.id === 'cardAha') openQuick('aha');
    else if (card && card.id === 'cardRecent') goto('calendar');
  }, true);
}
function renderQuote() {
  const q = E.nextQuote();
  if (q) {
    const lines = (q.body || '').split('\n');
    $('#quoteBody').innerHTML = '「' + esc(lines[0]) + '」' + (lines[1] ? '<small>' + esc(lines[1]) + '</small>' : '');
  } else {
    $('#quoteBody').innerHTML = '<span class="muted">还没有名言，快速记一条吧</span>';
  }
}
function updateSideCount() {
  $('#sideCount').textContent = E.searchableEntries().length;
}
function levelName(l) { return ({ vision:'人生愿景', five_year:'五年目标', year:'年度目标', action:'行动' })[l] || l; }

/* ============ 每日日记 5.2 ============ */
const DN_DEF = [
  { k:'A', t:'今日计划', h:'最重要的三件事 / 日程 / 预计耗时', ph:'① …\n② …\n③ …' },
  { k:'B', t:'今日执行', h:'完成情况、实际耗时、未完成原因（可在上方待办直接勾选）', ph:'今天推进到哪一步？' },
  { k:'C', t:'今日流水账', h:'自由文本，不限字数，无任何必填', ph:'想到什么写什么，只写一段也算完成…' },
  { k:'D', t:'今日感恩', h:'三个提示问题，可只写一件（→ 感恩库）', ph:'今天有什么值得感谢的？' },
  { k:'E', t:'今日复盘', h:'做得最好 / 不够好 / 最大收获 / 有无浪费', ph:'今天最值得记住的一点…' },
  { k:'F', t:'今日啊哈', h:'今天突然想明白什么（→ 啊哈库，同源同步）', ph:'今天突然想明白…' },
  { k:'G', t:'明日计划', h:'明天三件事 / 需顺延的任务（次日进入「昨日顺延」，不自动进今日待办）', ph:'明天最重要的三件事…' },
];
function renderJournal() {
  if (window.LifeOSV4 && window.LifeOSV4.renderJournal) return window.LifeOSV4.renderJournal();
  const d = E.parseDay(journalDate);
  $('#journalDate').textContent = journalDate + ' · ' + E.WEEK[d.getDay()] + (journalDate === TODAY ? '（今天）' : '（历史 / 补记）');
  $('#journalPicker').value = journalDate;
  $('#btnToday').classList.toggle('hidden', journalDate === TODAY);
  const n = E.getDailyNote(journalDate);
  $('#journalStatus').textContent = E.dnHasContent(n) ? '✓ 今日已记录' : '尚未记录';
  $('#journalStatus').style.color = E.dnHasContent(n) ? 'var(--sage)' : 'var(--ink3)';

  renderDeferZone();
  const box = $('#journalBlocks');
  box.innerHTML = DN_DEF.map(function (b) {
    return '<div class="block ' + (b.k === 'G' ? 'gold' : '') + '">' +
      '<div class="block-h"><span class="block-k">' + b.k + '</span><b>' + b.t + '</b><span class="hint">' + esc(b.h) + '</span></div>' +
      '<textarea data-dn="' + b.k + '" placeholder="' + esc(b.ph) + '">' + esc(n ? (n[b.k] || '') : '') + '</textarea>' +
      (b.k === 'A' ? '<div class="todo-inline" id="journalTodoInline"></div>' : '') +
      '</div>';
  }).join('');
  // 绑定失焦即存 + 节流 10 秒
  $$('textarea[data-dn]', box).forEach(function (ta) {
    let timer = null;
    ta.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { saveBlock(ta); }, 10000);
    });
    ta.addEventListener('blur', function () { clearTimeout(timer); saveBlock(ta); });
  });
  renderJournalTodos();
}
async function saveBlock(ta) {
  const k = ta.dataset.dn;
  const patch = {}; patch[k] = ta.value;
  try {
    await E.saveDailyNote(journalDate, patch);
    $('#journalStatus').textContent = '✓ 今日已记录';
    $('#journalStatus').style.color = 'var(--sage)';
    $('#journalSaveTip').textContent = '已保存 · ' + new Date().toLocaleTimeString('zh-CN', { hour:'2-digit', minute:'2-digit' });
    renderJournalTodos();
  } catch (e) { toast('保存失败，内容已保留，请重试', null, true); }
}
function renderJournalTodos() {
  const box = $('#journalTodoInline');
  if (!box) return;
  const list = E.state.entries.filter(function (e) { return e.type === 'todo' && E.dayKey(e.occurred_at) === journalDate; });
  if (!list.length) { box.innerHTML = '<button class="btn ghost sm" id="jAddTodo">＋ 加一条可勾选待办</button>'; }
  else {
    box.innerHTML = list.map(function (e) {
      return '<span class="mini-todo ' + (e.status === 'done' ? 'done' : '') + '"><span class="cbx ' + (e.status === 'done' ? 'done' : '') + '" data-jtoggle="' + e.id + '">' + (e.status === 'done' ? '✓' : '') + '</span><span class="tx">' + esc(e.title) + '</span><span data-jdel="' + e.id + '" style="cursor:pointer;color:var(--ink3)">×</span></span>';
    }).join('') + '<button class="btn ghost sm" id="jAddTodo">＋</button>';
  }
  $('#jAddTodo').onclick = function () { openQuick('todo'); };
  $$('[data-jtoggle]', box).forEach(function (c) { c.onclick = function () { toggleTodo(c.dataset.jtoggle); }; });
  $$('[data-jdel]', box).forEach(function (c) { c.onclick = function () { delEntry(c.dataset.jdel); renderJournalTodos(); }; });
}
function renderDeferZone() {
  const zone = $('#deferZone');
  if (journalDate !== TODAY) { zone.innerHTML = ''; return; }
  const q = E.deferQueue();
  if (!q.length) { zone.innerHTML = ''; return; }
  zone.innerHTML = '<div class="defer-box"><h3>⏳ 昨日顺延待确认（' + q.length + ' 项）· 不会自动写入今日待办</h3>' +
    q.map(function (it) {
      const warn = it.defer_count >= 3 ? ' <span class="tag r">已顺延 ' + it.defer_count + ' 次，是否需要拆小或放弃？</span>' : '';
      return '<div class="defer-item"><span class="tx">' + esc(it.text) + warn + '<div class="muted">' + esc(it.origin) + '</div></span>' +
        '<span class="acts"><button class="btn sm" data-df="confirm">确认进今日</button><button class="btn ghost sm" data-df="defer">改期</button><button class="btn ghost sm" data-df="drop">忽略</button></span></div>';
    }).join('') + '</div>';
  $$('.defer-item', zone).forEach(function (row) {
    const idx = Array.prototype.indexOf.call($$('.defer-item', zone), row);
    const it = q[idx];
    $$('[data-df]', row).forEach(function (b) {
      b.onclick = async function () {
        await E.resolveDefer(it, b.dataset.df);
        toast(b.dataset.df === 'confirm' ? '已转入今日待办' : (b.dataset.df === 'defer' ? '已改期顺延' : '已忽略'));
        renderDeferZone(); renderJournalTodos(); if (curPage === 'home') renderHome();
      };
    });
  });
}
async function toggleTodo(id) {
  const e = E.getEntry(id);
  if (!e) return;
  await E.updateEntry(id, { status: e.status === 'done' ? 'todo' : 'done' });
  if (curPage === 'home') renderHome();
  if (curPage === 'journal') renderJournalTodos();
}
async function delEntry(id) {
  const e = await E.removeEntry(id);
  lastDeleted = e;
  if (e) toast('已删除 · 可撤销', function () { E.restoreEntry(e).then(function () { renderAll(); toast('已恢复（含关联）'); }); });
  renderAll();
}

/* ============ 人生日历 5.4 ============ */
function renderCalendar() {
  if (window.LifeOSV4 && window.LifeOSV4.renderCalendar) return window.LifeOSV4.renderCalendar();
  const years = {};
  E.state.entries.filter(function (e) { return e.type === 'event'; }).forEach(function (e) {
    const y = new Date(e.occurred_at).getFullYear();
    years[y] = years[y] || []; years[y].push(e);
  });
  const ymin = 1995, ymax = Math.max(new Date().getFullYear() + 1, 2041);
  const sel = $('#calYearSel');
  sel.innerHTML = '';
  for (let y = ymax; y >= ymin; y--) {
    const o = document.createElement('option'); o.value = y; o.textContent = y + ' 年'; sel.appendChild(o);
  }
  sel.value = calYear;
  const body = $('#calBody');
  if (calLevel === 'year') {
    // 时间轴只展示「有记录年份 + 当前年 ±1 + 首尾空年锚点」，空年仍保留节点可补记（A11）
    const keep = {};
    Object.keys(years).forEach(function (y) { keep[+y] = true; });
    const nowY = new Date().getFullYear();
    [nowY - 1, nowY, nowY + 1, ymin, ymax].forEach(function (y) { keep[y] = true; });
    const ys = Object.keys(keep).map(Number).sort(function (a, b) { return a - b; });
    body.innerHTML = '<div class="card"><div class="timeline"><div class="tl-line"></div><div class="tl-years">' +
      ys.map(function (y) {
        const evs = years[y] || [];
        const mile = evs.some(function (e) { return e.is_milestone; });
        const label = mile ? (evs.find(function (e) { return e.is_milestone; }).title.slice(0, 10)) : (evs.length ? evs.length + ' 条' : '无记录');
        return '<div class="tl-y ' + (mile ? 'mile' : (evs.length ? '' : 'empty')) + '" data-year="' + y + '"><div class="pt"></div><b>' + y + '</b><small>' + esc(label) + '</small></div>';
      }).join('') + '</div></div><div class="muted" style="text-align:center">空年仍保留节点，点击即可补记 · 大事以暖金高亮</div></div>';
    $$('[data-year]', body).forEach(function (el) {
      el.onclick = function () { calYear = +el.dataset.year; calLevel = 'month'; renderCalendar(); };
    });
  } else if (calLevel === 'month') {
    const evs = (years[calYear] || []).slice().sort(function (a, b) { return a.occurred_at.localeCompare(b.occurred_at); });
    const months = {};
    evs.forEach(function (e) { const m = new Date(e.occurred_at).getMonth() + 1; (months[m] = months[m] || []).push(e); });
    let h = '<div class="card"><div class="row" style="margin-bottom:12px"><button class="btn ghost sm" id="calBackYear">← 年视图</button><b style="color:var(--sage-d)">' + calYear + ' 年事件（' + evs.length + '）</b></div>';
    if (!evs.length) h += emptyHtml('这一年还没有记录', '可以直接补记一件大事或日常', '＋ 补记事件', function () { openEventModal(); });
    else {
      const showDaily = $('#calShowDaily').checked;
      for (let m = 1; m <= 12; m++) {
        if (!months[m]) continue;
        h += '<div style="margin:12px 0 4px;font-size:12px;font-weight:700;color:var(--gold-d)">' + m + ' 月</div>';
        const byDay = {};
        months[m].forEach(function (e) { const dk = E.dayKey(e.occurred_at); (byDay[dk] = byDay[dk] || []).push(e); });
        Object.keys(byDay).sort().forEach(function (dk) {
          const list = byDay[dk];
          const miles = list.filter(function (e) { return e.is_milestone; });
          const dailies = list.filter(function (e) { return !e.is_milestone; });
          h += '<div class="row" style="margin-top:8px"><span class="tag gray">' + esc(dk.slice(5)) + '</span><span class="lnk" data-day-detail="' + dk + '" style="cursor:pointer;font-size:11.5px;color:var(--sage)">日详情 ›</span></div>';
          h += miles.map(function (e) { return evRow(e); }).join('');
          if (dailies.length) {
            h += '<div style="padding:4px 0 4px 98px"><button class="btn ghost sm" data-day-toggle>' + (showDaily ? '收起' : '另有 ' + dailies.length + ' 条日常 · 展开 ▾') + '</button></div>';
            if (showDaily) h += dailies.map(function (e) { return evRow(e); }).join('');
          }
        });
      }
    }
    h += '</div>';
    body.innerHTML = h;
    $('#calBackYear').onclick = function () { calLevel = 'year'; renderCalendar(); };
    $$('[data-day-detail]', body).forEach(function (el) { el.onclick = function () { calSelectedDay = el.dataset.dayDetail; calLevel = 'day'; renderCalendar(); }; });
    $$('[data-day-toggle]', body).forEach(function (el) { el.onclick = function () { $('#calShowDaily').checked = !$('#calShowDaily').checked; renderCalendar(); }; });
    bindEvRows(body);
  } else if (calLevel === 'day') {
    // 日详情：大事全展示，日常默认折叠（A10）
    const all = E.state.entries.filter(function (e) { return e.type === 'event' && E.dayKey(e.occurred_at) === calSelectedDay; })
      .sort(function (a, b) { return (b.is_milestone ? 1 : 0) - (a.is_milestone ? 1 : 0); });
    const miles = all.filter(function (e) { return e.is_milestone; });
    const dailies = all.filter(function (e) { return !e.is_milestone; });
    const showDaily = $('#calShowDaily').checked;
    let h = '<div class="card"><div class="row" style="margin-bottom:12px"><button class="btn ghost sm" id="calBackMonth">← ' + calYear + ' 年</button><b style="color:var(--sage-d)">' + esc(calSelectedDay) + ' · 事件（' + all.length + '）</b></div>';
    if (!all.length) h += emptyHtml('这一天没有事件', '可以补记', '＋ 补记事件', function () { openEventModal(); });
    else {
      h += miles.map(function (e) { return evRow(e); }).join('');
      if (dailies.length) {
        h += '<div style="margin-top:10px"><button class="btn ghost sm" id="calToggleDaily">' + (showDaily ? '收起' : '另有 ' + dailies.length + ' 条日常 · 展开 ▾') + '</button></div>';
        if (showDaily) h += '<div style="margin-top:8px">' + dailies.map(function (e) { return evRow(e); }).join('') + '</div>';
      }
    }
    h += '</div>';
    body.innerHTML = h;
    $('#calBackMonth').onclick = function () { calLevel = 'month'; renderCalendar(); };
    if ($('#calToggleDaily')) $('#calToggleDaily').onclick = function () { $('#calShowDaily').checked = !$('#calShowDaily').checked; renderCalendar(); };
    bindEvRows(body);
  }
  $('#calShowDaily').onchange = function () { renderCalendar(); };
}
function evRow(e) {
  const cat = e.event_cat || '未分类';
  return '<div class="ev-item"><div class="ev-date">' + esc(E.dayKey(e.occurred_at)) + '</div><div class="ev-body"><div class="row"><b>' + (e.is_milestone ? '◆ ' : '') + esc(e.title) + '</b>' +
    (e.is_milestone ? '<span class="tag y">大事</span>' : '') + '<span class="tag ' + (cat === '未分类' ? 'gray' : 'g') + '">' + esc(cat) + '</span>' +
    '<button class="btn ghost sm" style="margin-left:auto" data-ev-edit="' + e.id + '">编辑</button></div>' +
    (e.body ? '<div class="desc">' + esc(e.body) + '</div>' : '') + '</div></div>';
}
function bindEvRows(box) {
  $$('[data-ev-edit]', box).forEach(function (b) { b.onclick = function () { openEventModal(b.dataset.evEdit); }; });
}

/* ============ 检索 5.6 ============ */
function renderSearch() {
  const typeSel = $('#searchType'), tagSel = $('#searchTag');
  if (typeSel.options.length <= 1) {
    Object.keys(E.TYPE_META).forEach(function (k) {
      const o = document.createElement('option'); o.value = k; o.textContent = E.TYPE_META[k].label; typeSel.appendChild(o);
    });
  }
  const curTag = tagSel.value;
  const tags = E.allTags();
  tagSel.innerHTML = '<option value="">全部标签</option>' + tags.map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
  tagSel.value = curTag;
  const arr = E.search($('#searchInput').value, typeSel.value, tagSel.value);
  $('#searchCount').textContent = arr.length + ' 条';
  const box = $('#searchResults');
  if (!arr.length) { box.innerHTML = '<div class="empty">没有匹配的记录，换个关键词或清空筛选试试</div>'; return; }
  const q = $('#searchInput').value.trim();
  box.innerHTML = arr.slice(0, 300).map(function (e) {
    const m = E.TYPE_META[e.type] || { label: e.type, tag: 'gray' };
    const title = q ? highlight(e.title, q) : esc(e.title);
    const body = q ? highlight((e.body || '').slice(0, 120), q) : esc((e.body || '').slice(0, 120));
    return '<div class="rec-item" data-rec="' + e.id + '"><div class="h"><span class="tag ' + m.tag + '">' + m.label + '</span><b>' + title + '</b><span class="muted">' + esc(E.dayKey(e.occurred_at)) + '</span></div>' +
      '<div class="b">' + body + '</div><div class="m">' + (e.tags || []).map(function (t) { return '<span class="tag gray">' + esc(t) + '</span>'; }).join('') + '</div></div>';
  }).join('') + (arr.length > 300 ? '<div class="muted" style="text-align:center;padding:12px">仅显示前 300 条，请用筛选缩小范围</div>' : '');
  $$('[data-rec]', box).forEach(function (el) { el.onclick = function () { openEditModal(el.dataset.rec); }; });
}
function highlight(s, q) {
  const safe = esc(s);
  const idx = safe.toLowerCase().indexOf(esc(q).toLowerCase());
  if (idx < 0) return safe;
  return safe.slice(0, idx) + '<mark>' + safe.slice(idx, idx + esc(q).length) + '</mark>' + safe.slice(idx + esc(q).length);
}

/* ============ 目标 5.5 ============ */
function renderGoals() {
  const drafts = E.state.goals.filter(function (g) { return !g.confirmed; });
  // 不提供「一键全部确认」：目标必须由本人逐条点头（心理学视角：避免替用户定人生目标）
  $('#goalDraftBanner').innerHTML = drafts.length ? '<div class="draft-banner"><span>📌 有 <b>' + drafts.length + '</b> 条预置「愿景草稿（未确认）」——系统不替你定人生目标，请在下方逐条点头，确认后才进入首页。</span></div>' : '';
  const list = E.state.goals.slice().sort(function (a, b) { return (a.confirmed ? 0 : 1) - (b.confirmed ? 0 : 1); });
  const box = $('#goalsList');
  if (!list.length) { box.innerHTML = '<div class="empty">还没有目标，点右上角新建一条</div>'; return; }
  box.innerHTML = list.map(function (g) {
    const linked = E.state.entries.filter(function (e) { return e.type === 'todo' && e.goal_id === g.id && e.status !== 'done'; });
    return '<div class="goal-card"><div class="top"><span class="tag ' + (g.level === 'vision' ? 'y' : 'g') + '">' + levelName(g.level) + '</span>' +
      '<span class="ttl">' + esc(g.title) + '</span>' +
      (!g.confirmed ? '<span class="tag y">草稿未确认</span>' : '<span class="tag ' + (g.status === '进行中' ? 'g' : 'gray') + '">' + esc(g.status) + '</span>') +
      '<button class="btn ghost sm" data-gedit="' + g.id + '">编辑</button></div>' +
      '<div class="row" style="margin-top:8px"><span class="muted">进度 ' + (g.progress || 0) + '%</span><div class="bar" style="flex:1;margin-top:0"><i style="width:' + (g.progress || 0) + '%"></i></div>' +
      '<input type="range" min="0" max="100" value="' + (g.progress || 0) + '" data-gprog="' + g.id + '" style="width:110px"></div>' +
      (g.next_action ? '<div class="goal-next">下一步：' + esc(g.next_action) + '</div>' : '') +
      (linked.length ? '<div class="card-sub">关联待办：' + linked.map(function (e) { return '<span data-open-entry="' + e.id + '" style="cursor:pointer;text-decoration:underline;color:var(--sage)">' + esc(e.title) + '</span>'; }).join(' / ') + '</div>' : '') +
      '<div style="margin-top:8px"><button class="btn ghost sm" data-gtodo="' + g.id + '">＋ 关联今日待办</button></div>' +
      (g.tags && g.tags.length ? '<div class="m" style="margin-top:6px">' + g.tags.map(function (t) { return '<span class="tag gray">' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
      '</div>';
  }).join('');
  $$('[data-gedit]', box).forEach(function (b) { b.onclick = function () { openGoalModal(b.dataset.gedit); }; });
  $$('[data-gtodo]', box).forEach(function (b) { b.onclick = function () { openQuick('todo', b.dataset.gtodo); }; });
  $$('[data-open-entry]', box).forEach(function (b) { b.onclick = function () { openEditModal(b.dataset.openEntry); }; });
  $$('[data-gprog]', box).forEach(function (r) {
    r.oninput = function () { const g = E.state.goals.find(function (x) { return x.id === r.dataset.gprog; }); if (g) { g.progress = +r.value; r.previousElementSibling.querySelector('i').style.width = r.value + '%'; } };
    r.onchange = async function () { const g = E.state.goals.find(function (x) { return x.id === r.dataset.gprog; }); if (g) await E.saveGoal(g); toast('进度已保存'); };
  });
}

/* ============ 设置与备份 ============ */
function renderSettings() {
  const m = E.metrics();
  $('#statRow').innerHTML = [
    ['条目总数', E.state.entries.length], ['日记天数', E.state.dailyNotes.length],
    ['目标', E.state.goals.length], ['贵人', E.state.persons.length],
  ].map(function (x) { return '<div class="stat"><div class="n">' + x[1] + '</div><div class="l">' + x[0] + '</div></div>'; }).join('');
  const st = E.streak();
  const vc = E.visibilityCounts();
  $('#metricsBody').innerHTML = '当前连续 <b>' + st.current + '</b> 天 · 历史最长 <b>' + st.longest + '</b> 天　|　有效记录日 ' + m.validDays + ' 天　|　已打开模块 ' + m.openedModules + ' 个　|　快照 ' + (E.state.meta.snapshots || []).length + ' 份　|　schemaVersion ' + E.state.meta.schemaVersion +
    '<br>可见范围：可公开 <b>' + vc.public + '</b> 条 · 仅自己 <b>' + vc.private + '</b> 条 · 敏感 <b>' + vc.secret + '</b> 条 · 未解锁胶囊 <b>' + vc.lockedCapsules + '</b> 个（点任一记录可改可见范围）';
}

/* ============ 快速记录面板 5.1 ============ */
let quickGoalId = '';
function openQuick(type, goalId) {
  quickType = type || quickType || 'idea';
  quickGoalId = goalId || '';
  quickToken = E.uid();
  const d = E.state.meta.draft;
  $('#quickBody').value = d && d.body ? d.body : '';
  if (d && d.type && E.QUICK_TYPES.indexOf(d.type) >= 0) quickType = d.type;
  $('#quickDate').value = TODAY;
  $('#quickOverlay').classList.remove('hidden');
  renderQuickTypes();
  updateQuickDraftTip();
  setTimeout(function () { $('#quickBody').focus(); }, 30);
}
function closeQuick() {
  $('#quickOverlay').classList.add('hidden');
  const body = $('#quickBody').value;
  E.state.meta.draft = body.trim() ? { type: quickType, body } : null;
  E.persistMeta();
}
function renderQuickTypes() {
  $('#quickTypes').innerHTML = E.QUICK_TYPES.map(function (k) {
    return '<button class="type-tab ' + (quickType === k ? 'on' : '') + '" data-qt="' + k + '">' + E.TYPE_META[k].emoji + ' ' + E.TYPE_META[k].label + '</button>';
  }).join('');
  $$('[data-qt]', $('#quickTypes')).forEach(function (b) {
    b.onclick = function () { quickType = b.dataset.qt; renderQuickTypes(); syncQuickDate(); };
  });
  syncQuickDate();
}
function syncQuickDate() { $('#quickDateWrap').classList.toggle('hidden', quickType !== 'event'); }
function updateQuickDraftTip() {
  const d = E.state.meta.draft;
  $('#quickDraftTip').textContent = d && d.body ? '已恢复上次未保存草稿' : '';
}
async function saveQuick() {
  const body = $('#quickBody').value.trim();
  if (!body || !quickToken) return;
  const similar = E.similarRecent(body); // 必须在写入前判断，否则会和自己比中
  const token = quickToken; quickToken = null; // 幂等：一次打开只落一条
  const opts = {};
  if (quickType === 'event') opts.occurred_at = $('#quickDate').value + 'T12:00:00.000Z';
  if (quickType === 'todo' && quickGoalId) opts.goal_id = quickGoalId;
  try {
    const e = await E.addEntry(quickType, body, opts);
    $('#quickBody').value = '';
    E.state.meta.draft = null;
    E.persistMeta();
    $('#quickOverlay').classList.add('hidden');
    toast(similar ? '已保存 · 刚才有一条相似内容（可到全部记录查看）' : '已保存 · 可在撤销中恢复', function () {
      E.removeEntry(e.id).then(function () { renderAll(); toast('已撤销'); });
    });
    renderAll();
  } catch (err) {
    quickToken = token;
    toast('保存失败，草稿已保留，请重试', null, true);
  }
}

/* ============ 模态框：事件 / 目标 / 编辑 ============ */
function modal(html) { $('#modalBox').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); }
function openEventModal(id) {
  const e = id ? E.getEntry(id) : null;
  modal('<h3>' + (e ? '编辑事件' : '补记事件') + '</h3>' +
    '<div class="field"><label>标题</label><input class="inp" id="mEvTitle" value="' + esc(e ? e.title : '') + '" placeholder="一句话说清这件事"></div>' +
    '<div class="row"><div class="field grow"><label>发生日期</label><input type="date" class="inp" id="mEvDate" value="' + esc(e ? E.dayKey(e.occurred_at) : TODAY) + '"></div>' +
    '<div class="field grow"><label>分类</label><select class="inp" id="mEvCat">' + (function () {
      const cats = E.EVENT_CATS.slice();
      if (e && e.event_cat && cats.indexOf(e.event_cat) < 0) cats.unshift(e.event_cat); // 未知分类保留原值
      return cats.map(function (c) { return '<option ' + (e && e.event_cat === c ? 'selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    })() + '</select></div></div>' +
    '<div class="field"><label>经过 / 当时想法 / 影响</label><textarea class="inp" id="mEvBody">' + esc(e ? e.body : '') + '</textarea></div>' +
    '<label style="font-size:12.5px;color:var(--ink2);display:flex;align-items:center;gap:7px"><input type="checkbox" id="mEvMile" ' + (e && e.is_milestone ? 'checked' : '') + '> 标记为「人生大事」（手动，系统不自动升级）</label>' +
    '<div class="modal-foot">' + (e ? '<button class="btn danger sm" id="mEvDel">删除</button>' : '') + '<button class="btn ghost" id="mCancel">取消</button><button class="btn" id="mEvSave">保存</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#mEvSave').onclick = async function () {
    const title = $('#mEvTitle').value.trim();
    if (!title) { toast('请填标题', null, true); return; }
    const patch = { title, occurred_at: $('#mEvDate').value + 'T12:00:00.000Z', event_cat: $('#mEvCat').value, body: $('#mEvBody').value.trim(), is_milestone: $('#mEvMile').checked };
    if (e) await E.updateEntry(e.id, patch); else await E.addEntry('event', patch.body || title, patch);
    closeModal(); toast('已保存'); renderAll();
  };
  if (e) $('#mEvDel').onclick = function () { closeModal(); delEntry(e.id); };
}
function openGoalModal(id) {
  const g = id ? E.state.goals.find(function (x) { return x.id === id; }) : null;
  modal('<h3>' + (g ? '编辑目标' : '新建目标') + '</h3>' +
    '<div class="field"><label>目标标题</label><input class="inp" id="mGTitle" value="' + esc(g ? g.title : '') + '"></div>' +
    '<div class="row"><div class="field grow"><label>层级</label><select class="inp" id="mGLevel"><option value="vision">人生愿景</option><option value="year">年度目标</option></select></div>' +
    '<div class="field grow"><label>状态</label><select class="inp" id="mGStatus"><option>进行中</option><option>未开始</option><option>已完成</option><option>已搁置</option></select></div></div>' +
    '<div class="field"><label>下一步行动</label><input class="inp" id="mGNext" value="' + esc(g ? g.next_action : '') + '" placeholder="一个具体可执行的动作"></div>' +
    '<label style="font-size:12.5px;color:var(--ink2);display:flex;align-items:center;gap:7px"><input type="checkbox" id="mGConf" ' + (g && g.confirmed ? 'checked' : '') + '> 已确认（未确认则不显示在首页）</label>' +
    '<div class="modal-foot">' + (g ? '<button class="btn danger sm" id="mGDel">删除</button>' : '') + '<button class="btn ghost" id="mCancel">取消</button><button class="btn" id="mGSave">保存</button></div>');
  if (g) { $('#mGLevel').value = g.level; $('#mGStatus').value = g.status; }
  $('#mCancel').onclick = closeModal;
  $('#mGSave').onclick = async function () {
    const title = $('#mGTitle').value.trim();
    if (!title) { toast('请填标题', null, true); return; }
    const obj = Object.assign({}, g || { id: E.uid(), progress: 0, tags: [], milestones: [], parent_id: null, start_at: '', end_at: '' }, {
      title, level: $('#mGLevel').value, status: $('#mGStatus').value, next_action: $('#mGNext').value.trim(), confirmed: $('#mGConf').checked,
    });
    await E.saveGoal(obj); closeModal(); toast('已保存'); renderAll();
  };
  if (g) $('#mGDel').onclick = async function () { await E.removeGoal(g.id); closeModal(); toast('已删除'); renderAll(); };
}
function openEditModal(id) {
  const e = E.getEntry(id);
  if (!e) return;
  const m = E.TYPE_META[e.type] || { label: e.type };
  const gn = e.goal_id ? E.state.goals.find(function (g) { return g.id === e.goal_id; }) : null;
  const curTopic = (E.state.links || []).find(function (l) { return l.from_id === e.id && l.relation === '属于议题'; });
  modal('<h3>编辑 · ' + esc(m.label) + (gn ? ' <span class="tag y">所属目标：' + esc(gn.title) + '</span>' : '') + '</h3>' +
    '<div class="field"><label>标题</label><input class="inp" id="mETitle" value="' + esc(e.title) + '"></div>' +
    '<div class="field"><label>正文（同源唯一，改这里处处同步）</label><textarea class="inp" id="mEBody" style="min-height:150px">' + esc(e.body) + '</textarea></div>' +
    '<div class="field"><label>标签（逗号分隔）</label><input class="inp" id="mETags" value="' + esc((e.tags || []).join('，')) + '"></div>' +
    '<div class="field"><label>可见范围（决定能否进入公开导出）</label><select class="inp" id="mEVis">' +
      [['private','仅自己（默认）'],['public','可公开'],['secret','敏感·完整备份可排除']].map(function (o) {
        return '<option value="' + o[0] + '"' + ((e.visibility || 'private') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div>' +
    '<div class="field"><label>关联认知议题（啊哈 / 想法按议题形成认知时间线）</label><select class="inp" id="mETopic">' +
      '<option value="">（不关联）</option>' + (E.state.topics || []).map(function (t) {
        return '<option value="' + esc(t.id) + '"' + (curTopic && curTopic.to_id === t.id ? ' selected' : '') + '>' + esc(t.question || t.title || t.id) + '</option>';
      }).join('') + '</select></div>' +
    '<div class="modal-foot"><button class="btn danger sm" id="mEDel">删除</button><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="mESave">保存</button></div>');
  $('#mCancel').onclick = closeModal;
  $('#mESave').onclick = async function () {
    await E.updateEntry(e.id, { title: $('#mETitle').value.trim(), body: $('#mEBody').value.trim(), tags: $('#mETags').value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean), visibility: $('#mEVis').value });
    // v4.1 认知时间线：议题关联走 Links（同源唯一，不复制正文）
    const tid = $('#mETopic') ? $('#mETopic').value : '';
    const old = (E.state.links || []).filter(function (l) { return l.from_id === e.id && l.relation === '属于议题'; });
    if (old.length && (!tid || old[0].to_id !== tid)) {
      E.state.links = E.state.links.filter(function (l) { return !(l.from_id === e.id && l.relation === '属于议题'); });
      await E.commit();
    }
    if (tid) await E.addLink(e.id, tid, '属于议题');
    closeModal(); toast('已保存 · 同源已同步'); renderAll();
  };
  $('#mEDel').onclick = function () { closeModal(); delEntry(e.id); };
}

/* ============ 导出 / 导入 ============ */
function download(name, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
}
function doExport(scope) {
  const p = E.serialize(scope);
  const suffix = scope === 'public' ? '-public' : (scope === 'full_no_secret' ? '-clean' : '');
  download('lifeos-' + (scope === 'public' ? 'public' : 'backup') + '-' + TODAY + suffix + '.json', JSON.stringify(p, null, 2), 'application/json');
  if (E.markExported) E.markExported().then(function () { if (curPage === 'today') renderAll(); });
  toast('已导出' + (scope === 'public' ? '公开范围' : '备份') + '（' + p.counts.entries + ' 条）');
}
function exportJson() {
  const c = E.visibilityCounts();
  modal('<h3>选择导出范围</h3>' +
    '<p class="muted">默认「仅自己」的内容不会进入公开范围。导出文件只落在你的下载目录，不会上传。</p>' +
    '<div class="exp-opt"><b>① 完整备份（推荐用于存档）</b><div class="muted">含全部 ' + E.state.entries.length + ' 条、日记、关联与胶囊全文，可 100% 回导。</div></div>' +
    '<div class="exp-opt"><b>② 完整备份·排除敏感</b><div class="muted">排除 ' + c.secret + ' 条敏感条目与 ' + c.lockedCapsules + ' 个未解锁胶囊正文。</div></div>' +
    '<div class="exp-opt"><b>③ 仅公开范围（可发布）</b><div class="muted">只含标记为「可公开」的 ' + c.public + ' 条；不含日记、复盘与私密内容，胶囊正文占位。</div></div>' +
    '<div class="modal-foot"><button class="btn ghost" id="exCancel">取消</button><button class="btn gold sm" id="exPublic">仅公开</button><button class="btn ghost sm" id="exClean">排除敏感</button><button class="btn" id="exFull">完整备份</button></div>');
  $('#exCancel').onclick = closeModal;
  $('#exFull').onclick = function () { closeModal(); doExport('full'); };
  $('#exClean').onclick = function () { closeModal(); doExport('full_no_secret'); };
  $('#exPublic').onclick = function () { closeModal(); doExport('public'); };
}
function exportMd() {
  let out = '# 静远 · 人生记录系统导出\n\n导出时间：' + new Date().toLocaleString('zh-CN') + '\n\n';
  const groups = {};
  E.state.entries.forEach(function (e) { (groups[e.type] = groups[e.type] || []).push(e); });
  Object.keys(groups).forEach(function (k) {
    out += '\n## ' + ((E.TYPE_META[k] || {}).label || k) + '\n\n';
    groups[k].forEach(function (e) {
      out += '### ' + e.title + '\n\n' + (e.body || '') + '\n\n> ' + E.dayKey(e.occurred_at) + (e.tags && e.tags.length ? ' · ' + e.tags.join(' / ') : '') + '\n\n';
    });
  });
  download('lifeos-export-' + TODAY + '.md', out, 'text/markdown;charset=utf-8');
  toast('Markdown 已导出（可读，但不能回导；要备份请用 JSON）');
}

/* ============ 全局渲染 ============ */
function renderAll() {
  updateSideCount();
  if (curPage === 'home') renderHome();
  if (curPage === 'journal') renderJournal();
  if (curPage === 'calendar') renderCalendar();
  if (curPage === 'all') renderSearch();
  if (curPage === 'goals') renderGoals();
  if (curPage === 'settings') renderSettings();
  const mods = window.LifeOSModules;
  if (mods && mods[curPage]) mods[curPage]();
}

/* ============ 事件绑定 ============ */
function bind() {
  $$('.nav a').forEach(function (a) { a.onclick = function () { goto(a.dataset.page); }; });
  $$('[data-go]').forEach(function (a) { a.onclick = function () { goto(a.dataset.go, { type: a.dataset.filterType }); }; });
  $$('[data-quick]').forEach(function (b) { b.onclick = function () { openQuick(); }; });
  $('#fab').onclick = function () { openQuick(); };
  $('#quickClose').onclick = closeQuick;
  $('#quickCancel').onclick = closeQuick;
  $('#quickOverlay').onclick = function (e) { if (e.target === $('#quickOverlay')) closeQuick(); };
  $('#quickBody').addEventListener('input', function () {
    E.state.meta.draft = { type: quickType, body: $('#quickBody').value };
    E.persistMeta();
  });
  $('#quickSave').onclick = saveQuick;
  $('#quickBody').addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') saveQuick(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeQuick(); closeModal(); }
    if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && $('#quickOverlay').classList.contains('hidden') && $('#modal').classList.contains('hidden')) { openQuick(); }
  });
  $('#quoteShuffle').onclick = renderQuote;
  $('#cardTop3').addEventListener('click', function (e) { if (e.target.dataset.toggleTodo) { e.stopPropagation(); toggleTodo(e.target.dataset.toggleTodo); } });
  $$('.card').forEach(bindEmpty);
  bindEmptyDelegate();

  // 日记
  $('#journalPicker').onchange = function () { journalDate = $('#journalPicker').value || TODAY; renderJournal(); };
  $('#btnToday').onclick = function () { journalDate = TODAY; renderJournal(); };
  $('#btnJournalDone').onclick = function () { toast('今天的日记已保存'); goto('home'); };
  // 日历
  $('#btnAddEvent').onclick = function () { openEventModal(); };
  $('#calYearSel').onchange = function () { calYear = +$('#calYearSel').value; calLevel = 'month'; renderCalendar(); };
  $('#calYearBtn').onclick = function () { calLevel = 'year'; renderCalendar(); };
  // 检索
  $('#searchInput').addEventListener('input', renderSearch);
  $('#searchType').onchange = renderSearch;
  $('#searchTag').onchange = renderSearch;
  // 目标
  $('#btnAddGoal').onclick = function () { openGoalModal(); };
  // 设置
  $('#btnExportJson').onclick = exportJson;
  $('#btnExportMd').onclick = exportMd;
  $('#btnImport').onclick = function () { $('#importFile').click(); };
  $('#importFile').onchange = function (e) {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = async function () {
      try {
        const p = JSON.parse(r.result);
        const res = await E.importPack(p);
        if (res.ok) { toast('导入成功 · 原库已存快照'); renderAll(); }
        else toast('导入被拒绝：' + res.error, null, true);
      } catch (err) { toast('导入被拒绝：文件损坏或不是有效 JSON', null, true); }
      e.target.value = '';
    };
    r.readAsText(f);
  };
  $('#btnRollback').onclick = async function () {
    const ok = await E.rollback();
    toast(ok ? '已回滚到上一个快照' : '没有可回滚的快照', null, !ok);
    if (ok) renderAll();
  };
  $('#btnRestoreSeed').onclick = async function () {
    modal('<h3>恢复预置档案？</h3><p class="muted">将用初始 140 条「关于我」档案替换当前条目（日记会清空），操作前会自动存一份快照，可撤销。</p><div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn gold" id="mRestore">确认恢复</button></div>');
    $('#mCancel').onclick = closeModal;
    $('#mRestore').onclick = async function () { await E.restoreSeed(); closeModal(); toast('已恢复预置档案'); renderAll(); };
  };
  $('#modal').onclick = function (e) { if (e.target === $('#modal')) closeModal(); };
  // 在线状态
  function offline() {
    const on = navigator.onLine !== false;
    $('#offDot').classList.toggle('warn', !on);
    $('#offText').textContent = on ? '本地可用' : '离线可用';
  }
  window.addEventListener('online', offline); window.addEventListener('offline', offline); offline();
  // 运行期改 hash 也要切页（此前只有首次启动解析 hash）
  window.addEventListener('hashchange', function () {
    const p = (location.hash || '').replace('#', '');
    const fallback = (window.LifeOSModules && window.LifeOSModules.today) ? 'today' : 'home';
    goto(PAGE_META[p] ? p : fallback);
  });
}

/* ============ 供 modules.js 复用的接口 ============ */
window.LifeOS = {
  E, $, $$, esc, toast, goto, renderAll, modal, closeModal,
  openQuick, openEditModal, openEventModal, openGoalModal,
  emptyHtml, levelName, toggleTodo, delEntry, PAGE_META,
  get curPage() { return curPage; },
  get journalDate() { return journalDate; },
  set journalDate(v) { journalDate = v; },
  renderJournal, renderCalendar, openEventModal,
};

/* ============ 启动 ============ */
async function boot() {
  await E.init();
  bind();
  const initPage = (location.hash || '').replace('#', '');
  goto(PAGE_META[initPage] ? initPage : 'home');
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  const dn = E.getDailyNote(TODAY);
  if (!E.dnHasContent(dn)) {
    // 新用户引导 ≤ 2 条（A8）
  }
}
boot();
})();
