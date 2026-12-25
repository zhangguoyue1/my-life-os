/* Life OS v3 · 易用性增强层
 * 设计原则：不复制正文、不改用户数据、不新增后端。
 * 只做四件事：把入口收束到「今天」、把记录变成动作、把复盘变成闭环、把内容落到真实人生。
 * 依赖：app.js 暴露的 window.LifeOS；engine.js 暴露的 window.Engine。
 * 通过 window.LifeOSModules / window.LifeOS.PAGE_META 注册新页面，无需改动原应用逻辑。
 */
(function () {
'use strict';

let L, E, $;
const MOD = 'LifeOS v3';

/* ============ 小工具 ============ */
function esc(s) { return (s == null ? '' : String(s)).replace(/[&<>"']/g, function (c) {
  return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
function el(html) { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }
function toast(m, err) { if (L) L.toast(m, null, !!err); }
function tag(t, cls) { return '<span class="tag ' + (cls || 'gray') + '">' + esc(t) + '</span>'; }
function pct(n) { return Math.max(0, Math.min(100, Number(n) || 0)); }
function bar(p, cls) { return '<div class="v3-bar"><i class="' + (cls || '') + '" style="width:' + pct(p) + '%"></i></div>'; }
function card(title, body, extra) {
  return '<div class="card ' + (extra || '') + '"><div class="card-t">' + title + '</div>' + body + '</div>';
}
function empty(t, h, btn, act) {
  return '<div class="empty"><b>' + esc(t) + '</b><br>' + esc(h) +
    (btn ? '<br><button class="go" data-v3="' + act + '">' + esc(btn) + '</button>' : '') + '</div>';
}

/* ============ 结构注入：页面容器 + 导航 + 全局组件 ============ */
function injectShell() {
  const content = document.querySelector('.content');
  ['today', 'weekly', 'career', 'profile'].forEach(function (p) {
    if (!document.getElementById('page-' + p)) {
      content.appendChild(el('<section class="page" id="page-' + p + '"><div id="' + p + 'Body"></div></section>'));
    }
  });

  const nav = document.querySelector('.nav');
  if (nav && !nav.querySelector('[data-page="today"]')) {
    nav.insertAdjacentHTML('afterbegin',
      '<div class="nav-h v3-navh" data-grp="核心">◆ 核心 · 先看这里</div>' +
      '<a data-page="today"><span class="ic">◉</span><span class="tx">今天</span><span class="badge" id="navTodayBadge"></span></a>' +
      '<a data-page="weekly"><span class="ic">↻</span><span class="tx">周复盘</span></a>' +
      '<a data-page="career"><span class="ic">▤</span><span class="tx">能力与职业证据</span></a>' +
      '<a data-page="profile"><span class="ic">◍</span><span class="tx">关于我 · 自我画像</span></a>');
    // 让新导航项走原应用的 goto
    L.$$('.nav a').forEach(function (a) { a.onclick = function () { L.goto(a.dataset.page); }; });
  }

  const wrap = document.body;
  if (!document.getElementById('cmdOverlay')) {
    wrap.appendChild(el(
      '<div class="v3-overlay hidden" id="cmdOverlay"><div class="v3-cmd">' +
      '<div class="v3-cmd-in"><span class="ic">⌕</span><input id="cmdInput" placeholder="搜记录、跳页面、执行命令…  （Ctrl/⌘ + K）"><span class="kbd">ESC</span></div>' +
      '<div class="v3-cmd-list" id="cmdList"></div>' +
      '<div class="v3-cmd-foot">↑↓ 选择 · ↵ 执行 · 输入 / 开头可直接指定记录类型</div></div></div>'));
  }
  if (!document.getElementById('v3Tabbar')) {
    wrap.appendChild(el(
      '<div class="v3-tabbar" id="v3Tabbar">' +
      '<button data-v3tab="today"><i>◉</i><span>今天</span></button>' +
      '<button data-v3tab="journal"><i>✎</i><span>日记</span></button>' +
      '<button data-v3tab="all"><i>☰</i><span>记录</span></button>' +
      '<button data-v3tab="goals"><i>◎</i><span>方向</span></button>' +
      '<button data-v3tab="more"><i>≡</i><span>更多</span></button></div>'));
  }
  if (!document.getElementById('v3Drawer')) {
    wrap.appendChild(el('<div class="v3-drawer hidden" id="v3Drawer"><div class="v3-drawer-h"><b>全部模块</b><button id="v3DrawerX">×</button></div><div id="v3DrawerBody"></div></div>'));
  }
  if (!document.getElementById('v3Onboard')) {
    wrap.appendChild(el('<div class="v3-onboard hidden" id="v3Onboard"></div>'));
  }
}

/* ============ 注册页面（复用原 goto 的模块注册表） ============ */
function registerPages() {
  const M = window.LifeOSModules;
  L.PAGE_META.today = ['今天', '一屏做完今天该做的事，不用翻 22 个页面'];
  L.PAGE_META.weekly = ['周复盘', '本周数据自动汇总，五问把记录变成下周动作'];
  L.PAGE_META.career = ['能力与职业证据', '证据 → 能力 → 下一步，主业与副业都能复用'];
  L.PAGE_META.profile = ['关于我 · 自我画像', '86 条真实拆解按主题归位，只读、随时可查'];
  M.today = renderToday;
  M.weekly = renderWeekly;
  M.career = renderCareer;
  M.profile = renderProfile;

  // 灵感箱归位：86 条「关于我·」拆解不再污染灵感箱，只把未整理想法留在原页
  if (M.ideas) {
    const origIdeas = M.ideas;
    M.ideas = function (opts) {
      const bak = E.state.entries;
      E.state.entries = bak.filter(function (e) {
        return !(e.type === 'idea' && (e.tags || []).some(function (t) { return t.indexOf('关于我·') === 0; }));
      });
      try { origIdeas(opts); } finally { E.state.entries = bak; }
      const body = document.getElementById('ideasBody');
      if (body) {
        const n = bak.filter(function (e) { return e.type === 'idea' && (e.tags || []).some(function (t) { return t.indexOf('关于我·') === 0; }); }).length;
        body.insertAdjacentHTML('afterbegin', '<div class="v3-alert"><span>已把 ' + n + ' 条「关于我」拆解归位到「关于我 · 自我画像」，这里只留你随手记的未整理灵感。</span><button class="btn ghost sm" data-v3go="profile">去看画像 ›</button></div>');
        L.$$('[data-v3go]', body).forEach(function (b) { b.onclick = function () { L.goto(b.dataset.v3go); }; });
      }
    };
  }

  // 摆设型页面补「这一页到底能干什么」的真实引导（不改原渲染器，只追加）
  const GUIDE = {
    photos: ['照片记忆', '照片压缩后只存本机浏览器，不会上传。建议每次只传与某件大事相关的 1–3 张，并在「人生日历」里补记事件，照片才有来处。'],
    travel: ['旅行足迹', '不做地图，只记「去了哪、和谁、想起什么」。可从「人生大事记」里挑旅行生活类事件直接补记。'],
    finance: ['财务里程碑', '只记节点与原则，不记具体盈亏金额，导出备份时也不带金额。对应「投资交易规则」13 条做季度复查。'],
    health: ['健康生活记录', '只记趋势与动作（体重周均值、穿鞋出门、22:30 手机出卧室），不做任何诊断或建议。'],
    capsules: ['写给未来的自己', '写一封给半年后或一年后的信，设一个解锁日；锁定期间连自己都看不到正文。适合放现在最难说清的判断。'],
    ahas: ['啊哈时刻', '把「突然想明白」的一刻原样记下，不急着合成结论；长期追问的问题放进认知议题。'],
    quotes: ['名言警句', '首页「随机一句」用洗牌袋抽取，保证每句都轮到，不会总看同一句。'],
    lessons: ['遗憾与教训', '设复查日，到期会在「今天」提醒；重点不是自责，是让同一类错题少犯一次。'],
    decisions: ['决策档案', '当时怎么想、预期什么，之后回填实际结果才闭环。验收节点、选品判断都适合放这里。'],
    review: ['年度总结与复盘', '12 项草稿由查询生成，每条可下钻原文；查不到就写「本年度没有相关记录」，不编。'],
    manual: ['人生说明书', '10 章都从你的真实档案起步，保留修改历史；「工作经历」章可补项目证据。'],
    ideas: ['灵感收集箱', '灵感转化不删原条目，只标记「已转化」并建关联，避免丢失当时的想法。'],
  };
  Object.keys(GUIDE).forEach(function (k) {
    if (!M[k]) return;
    const orig = M[k];
    M[k] = function (opts) {
      orig(opts);
      const body = document.getElementById(k + 'Body');
      if (!body || body.querySelector('.v3-guide')) return;
      const g = GUIDE[k];
      body.appendChild(el('<div class="card v3-guide"><div class="card-t">这一页怎么用 · ' + esc(g[0]) + '</div>' +
        '<p class="muted" style="margin:0">' + esc(g[1]) + '</p></div>'));
    };
  });
}

/* ============ 一屏「今天」行动台 ============ */
let captureType = null;
function renderToday() {
  const box = document.getElementById('todayBody');
  if (!box) return;
  const TODAY = E.todayKey();
  const d = E.parseDay(TODAY);
  const dateStr = d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + E.WEEK[d.getDay()];
  const h = E.backupHealth();
  const st = E.streak();
  const sm = E.weeklySummary(0);

  let html = '<div class="page-head"><div><h1>今天</h1><p>' + esc(dateStr) +
    '　·　连续记录 ' + st.current + ' 天　·　本周已写 ' + sm.diaryDays + ' 天</p></div>' +
    '<div class="row"><button class="btn ghost sm" data-v3="weekly">↻ 周复盘</button>' +
    '<button class="btn sm" data-v3="journal">✎ 写日记</button></div></div>';

  if (h.warn) {
    html += '<div class="v3-alert"><span>⚠ ' + esc(h.text) + '。数据只在这台设备，清浏览器数据就没了。</span>' +
      '<button class="btn gold sm" data-v3="backup">现在导出备份</button>' +
      (window.showDirectoryPicker ? '<button class="btn ghost sm" data-v3="autobackup">启用自动备份</button>' : '') + '</div>';
  }

  // 0. 周度 6 数字：一屏看清真实进度，全部由数据计算（职业规划视角）
  const six = E.weekSixNumbers();
  html += '<div class="v3-six">' + six.map(function (x) {
    return '<div class="v3-six-i"><b>' + esc(x.value) + '</b><span>' + esc(x.label) + ' <small>' + esc(x.sub) + '</small></span></div>';
  }).join('') + '</div>';

  // 1. 一行式捕获（不用开面板）
  html += '<div class="v3-capture card"><div class="card-t">随手记一条 <span class="lnk">回车即存 · 不用起标题</span></div>' +
    '<div class="v3-cap-row"><input id="v3Cap" class="inp" placeholder="直接写… 例如：明天把 1230 验收风险写进决策档案">' +
    '<span class="v3-cap-type" id="v3CapType">一个想法</span>' +
    '<button class="btn" id="v3CapSave">保存 ↵</button></div>' +
    '<div class="v3-cap-tip">输入时自动识别类型；也可用 /todo、/aha、/idea、/quote、/gratitude、/event 开头指定。</div></div>';

  // 2. 三件事 + 待办进度
  const todos = E.state.entries.filter(function (e) { return e.type === 'todo' && E.dayKey(e.occurred_at) === TODAY; });
  const done = todos.filter(function (e) { return e.status === 'done'; }).length;
  let three = '<div class="v3-checklist">' + (todos.length ? todos.slice(0, 6).map(function (e) {
    return '<div class="v3-check ' + (e.status === 'done' ? 'done' : '') + '" data-v3todo="' + e.id + '">' +
      '<span class="cbx ' + (e.status === 'done' ? 'done' : '') + '">' + (e.status === 'done' ? '✓' : '') + '</span>' +
      '<span>' + esc(e.title) + '</span></div>';
  }).join('') : empty('今天还没有待办', '上面一行直接写「明天/要/记得…」就会变成待办', '去日记', 'journal')) + '</div>';
  if (todos.length) three = '<div class="v3-prog"><b>' + done + ' / ' + todos.length + '</b> 已完成' + bar(Math.round(done / todos.length * 100)) + '</div>' + three;

  // 3. 本周焦点
  const focus = E.state.focus || [];
  let focusHtml = focus.length ? focus.map(function (f) {
    const p = (E.state.projects || []).find(function (x) { return x.id === f.project_id; });
    return '<div class="v3-check ' + (f.done ? 'done' : '') + '" data-v3focus="' + f.id + '">' +
      '<span class="cbx ' + (f.done ? 'done' : '') + '">' + (f.done ? '✓' : '') + '</span>' +
      '<span><b>' + esc(f.text) + '</b><small>' + esc((p ? p.name + ' · ' : '') + (f.why || '')) + '</small></span></div>';
  }).join('') : '<p class="muted">本周还没有焦点。一周只推一件事，比列十件更有用。</p>';

  html += '<div class="grid g2" style="margin-bottom:14px">' +
    card('今天要完成的 <span class="lnk">勾选即完成 ›</span>', three) +
    card('本周只推这三件 <span class="lnk">' + focus.filter(function (f) { return f.done; }).length + ' / ' + focus.length + '</span>',
      '<div class="v3-checklist">' + focusHtml + '</div>') + '</div>';

  // 4. 今日习惯（四周爬坡：第 1 周只推 1 条必做，其余可选，防打卡焦虑）
  const habits = E.state.habits.filter(function (x) { return x.active !== false; });
  const logged = {};
  E.state.entries.forEach(function (e) {
    if (e.type === 'habit_log' && E.dayKey(e.occurred_at) === TODAY) logged[e.habit_id] = true;
  });
  const ramp = E.rampWeek();
  const must = habits.filter(function (x) { return x.must_do || ramp >= (x.ramp_week || 1); });
  const optional = habits.filter(function (x) { return !x.must_do && ramp < (x.ramp_week || 1); });
  const hbRow = function (x) {
    const wk = E.habitWeekDone(x.id);
    const doneN = typeof wk === 'object' ? wk.done : wk;
    const target = (wk && wk.target) || x.target_freq;
    const degraded = x.degradable && doneN < target && doneN > 0;
    return '<button class="v3-habit ' + (logged[x.id] ? 'on' : '') + '" data-v3habit="' + x.id + '">' +
      '<span class="hv">' + (logged[x.id] ? '✓' : '○') + '</span><span class="hn">' + esc(x.name) +
      (x.must_do ? ' <em class="v3-must">必做</em>' : '') + '</span>' +
      '<span class="hf">' + doneN + ' / ' + target + ' 次' + (degraded ? ' · 可降级' : '') + '</span></button>';
  };
  let hb = '<div class="v3-habits">' + must.map(hbRow).join('') + '</div>';
  if (optional.length) {
    hb += '<details class="v3-opt"><summary>另有 ' + optional.length + ' 条「可选习惯」（四周爬坡到第 ' + ramp + ' 周逐步加入，现在不做也没关系）</summary>' +
      '<div class="v3-habits" style="margin-top:8px">' + optional.map(hbRow).join('') + '</div></details>';
  }
  hb += '<div class="muted" style="margin-top:8px">点击即打卡，同日不重复；每周次数独立计算，断一天不用补。' +
    (ramp === 1 ? '本周是第 1 周：只把「' + esc((must[0] || {}).name || '必做项') + '」当成必须，其余做到即赚到。' : '') + '</div>';
  html += card('今天的习惯 <span class="lnk">第 ' + ramp + ' 周 · 点一下就记上 ›</span>', hb, 'v3-mb');

  // 5. 在途项目（真实人生，不是空壳）
  const projects = E.state.projects || [];
  let pj = '<div class="v3-projects">' + projects.map(function (p) {
    const s = E.projectStats(p);
    return '<div class="v3-pj"><div class="v3-pj-h"><span class="tag ' + (p.area === '主业' ? 'b' : p.area === '学习' ? 'g' : 'y') + '">' + esc(p.area) + '</span>' +
      '<b>' + esc(p.name) + '</b><span class="muted">' + esc(s.text) + '</span></div>' +
      bar(s.pct, p.status === '筹备' ? 'gold' : '') +
      '<div class="v3-pj-goal">' + esc(p.goal) + '</div>' +
      '<div class="v3-pj-next"><b>下一步</b> ' + esc(p.next_action) + '</div>' +
      '<div class="v3-pj-foot"><span class="muted">' + esc(p.cadence || '') + (p.risk ? ' · 风险：' + esc(p.risk) : '') + '</span>' +
      '<button class="btn ghost sm" data-v3pj="' + esc(p.id) + '">记一条进展</button></div></div>';
  }).join('') + '</div>';
  html += card('在途的六件事 <span class="lnk">都有明确的下一步 ›</span>', pj, 'v3-mb');

  // 6. 待复查 / 未闭环提醒
  const pend = [];
  (E.state.entries || []).forEach(function (e) {
    if (e.type === 'lesson' && e.review_at && e.review_at <= TODAY && !e.reviewed) pend.push('⚑ 教训到期复查：' + e.title);
    if (e.type === 'decision' && !e.actual_result) pend.push('◈ 决策还没回填实际结果：' + e.title);
  });
  const def = E.deferQueue();
  if (def && def.length) def.slice(0, 3).forEach(function (x) { pend.push('↷ 昨日顺延：' + (x.title || x.body || '')); });
  html += card('需要收个尾 <span class="lnk">' + pend.length + ' 项 ›</span>',
    pend.length ? '<div class="v3-pend">' + pend.slice(0, 8).map(function (t) { return '<div>· ' + esc(t) + '</div>'; }).join('') + '</div>'
                : '<p class="muted" style="margin:0">没有待复查、未闭环或顺延项。挺好。</p>', 'v3-mb');

  // 7. 快捷入口
  html += card('常用', '<div class="v3-links">' +
    [['journal', '✎ 每日日记'], ['calendar', '▦ 人生日历'], ['goals', '◎ 人生目标'],
     ['books', '❧ 读书档案'], ['lessons', '⚑ 遗憾与教训'], ['decisions', '◈ 决策档案'],
     ['career', '▤ 能力证据'], ['settings', '⚙ 设置与备份']].map(function (x) {
      return '<button class="v3-link" data-v3go="' + x[0] + '">' + x[1] + '</button>';
    }).join('') + '</div>');

  box.innerHTML = html;
  bindToday(box);
}

function bindToday(box) {
  const cap = document.getElementById('v3Cap');
  if (cap) {
    cap.addEventListener('input', function () {
      const r = E.smartType(cap.value);
      captureType = cap.value.trim() ? r.type : null;
      const pill = document.getElementById('v3CapType');
      if (pill) pill.textContent = (E.TYPE_META[r.type] || {}).label || '一个想法';
    });
    cap.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); saveCapture(); } });
    const b = document.getElementById('v3CapSave'); if (b) b.onclick = saveCapture;
  }
  L.$$('[data-v3]', box).forEach(function (b) {
    b.onclick = function () {
      const a = b.dataset.v3;
      if (a === 'journal') L.goto('journal');
      else if (a === 'weekly') L.goto('weekly');
      else if (a === 'backup') { L.goto('settings'); setTimeout(function () { const x = document.getElementById('btnExportJson'); if (x) x.click(); }, 120); }
      else if (a === 'autobackup') setupAutoBackup();
    };
  });
  L.$$('[data-v3go]', box).forEach(function (b) { b.onclick = function () { L.goto(b.dataset.v3go); }; });
  L.$$('[data-v3todo]', box).forEach(function (b) {
    b.onclick = function () { L.toggleTodo(b.dataset.v3todo); };
  });
  L.$$('[data-v3focus]', box).forEach(function (b) {
    b.onclick = async function () { await E.toggleFocus(b.dataset.v3focus); L.renderAll(); toast('本周焦点已更新'); };
  });
  L.$$('[data-v3habit]', box).forEach(function (b) {
    b.onclick = async function () {
      const r = await E.logHabit(b.dataset.v3habit);
      if (r) { toast('已打卡'); L.renderAll(); } else toast('今天已经打过卡了');
    };
  });
  L.$$('[data-v3pj]', box).forEach(function (b) {
    b.onclick = function () {
      const p = (E.state.projects || []).find(function (x) { return x.id === b.dataset.v3pj; });
      if (!p) return;
      L.modal('<h3>记一条进展 · ' + esc(p.name) + '</h3>' +
        '<p class="muted">下一步：' + esc(p.next_action) + '</p>' +
        '<div class="field"><label>今天做了什么 / 想到什么</label><textarea class="inp" id="pjLog" style="min-height:100px"></textarea></div>' +
        '<div class="modal-foot"><button class="btn ghost" id="pjCancel">取消</button><button class="btn" id="pjSave">保存</button></div>');
      document.getElementById('pjCancel').onclick = L.closeModal;
      document.getElementById('pjSave').onclick = async function () {
        const t = document.getElementById('pjLog').value.trim();
        if (!t) { toast('写一句就好', true); return; }
        await E.addEntry('idea', t, { tags: ['在途项目', p.name], project_id: p.id });
        L.closeModal(); toast('已记到「' + p.name + '」名下'); L.renderAll();
      };
    };
  });
}
async function saveCapture() {
  const cap = document.getElementById('v3Cap');
  if (!cap) return;
  const text = cap.value.trim();
  if (!text) return;
  const r = E.smartType(text);
  cap.value = '';
  captureType = null;
  const pill = document.getElementById('v3CapType'); if (pill) pill.textContent = '一个想法';
  try {
    const e = await E.addEntry(r.type, r.body, { source: 'v3-capture' });
    L.renderAll();
    // 可撤销：记错了不必去全部记录里翻
    L.toast('已存为「' + (E.TYPE_META[r.type] || {}).label + '」', function () {
      E.removeEntry(e.id).then(function () { L.renderAll(); });
    });
  } catch (err) { cap.value = text; toast('保存失败，文字已保留', true); }
}

/* ============ 周复盘：把记录变成下周动作 ============ */
let weekOffset = 0;
function renderWeekly() {
  const box = document.getElementById('weeklyBody');
  if (!box) return;
  const s = E.weeklySummary(weekOffset);
  const rate = s.todos ? Math.round(s.todosDone / s.todos * 100) : 0;
  let html = '<div class="page-head"><div><h1>周复盘</h1><p>数据自动汇总，结论由你写；查不到就写「没有」，不编</p></div>' +
    '<div class="row"><button class="btn ghost sm" id="wkPrev">← 上一周</button>' +
    '<button class="btn ghost sm" id="wkNext"' + (weekOffset >= 0 ? ' disabled' : '') + '>下一周 →</button></div></div>';
  html += '<div class="v3-wk-banner"><b>' + esc(s.range.label) + '</b>　·　' + (weekOffset === 0 ? '本周进行中' : '回看') + '</div>';

  const stats = [
    ['日记天数', s.diaryDays, '天'], ['待办完成', s.todosDone + ' / ' + s.todos, rate + '%'],
    ['习惯打卡', s.habitLogs, '次'], ['写下字数', s.words, '字'],
    ['啊哈 / 教训', s.ahas + ' / ' + s.lessons, '条'], ['决策 / 感恩', s.decisions + ' / ' + s.gratitude, '条'],
    ['本周焦点', s.focusDone + ' / ' + s.focusTotal, ''], ['记录总数', s.entries, '条'],
  ];
  html += '<div class="v3-stats">' + stats.map(function (x) {
    return '<div class="v3-stat"><b>' + esc(x[1]) + '</b><span>' + esc(x[0]) + (x[2] ? ' · ' + esc(x[2]) : '') + '</span></div>';
  }).join('') + '</div>';

  // 五问草稿：前两问给「数据提示」，不替用户下结论
  const hints = [
    '本周记录里出现最多的是：' + topType(s.items) + '；共 ' + s.entries + ' 条记录、' + s.words + ' 字。',
    '待办完成 ' + rate + '%；习惯打卡 ' + s.habitLogs + ' 次；日记 ' + s.diaryDays + ' 天。数据只是线索，卡在哪由你写。',
    '只写一件。写完后可一键变成下周待办。',
    '这周有哪件事能写进「能力与职业证据」？主业、内容、选品都算。',
    '写具体的人与具体的请求，不写「多沟通」。',
  ];
  const QS = [
    ['做成了什么', '写 1–3 件，具体到可复述'],
    ['卡在哪 / 为什么', '写触发条件，不只写「没时间」'],
    ['下周只做一件事', '一周只推一件，比列十件更有用'],
    ['这周的能力证据', '证据 → 能力 → 下一步'],
    ['需要谁帮忙', '具体的人 + 具体的请求'],
  ];
  const saved = (E.state.weeklyReviews || []).find(function (r) { return r.week === s.range.key; });
  html += '<div class="card v3-mb"><div class="card-t">复盘五问 <span class="lnk">草稿只存本机 · 随时可改 ›</span></div>' +
    QS.map(function (q, i) {
      return '<div class="field"><label>' + (i + 1) + '. ' + q[0] + '</label>' +
        '<div class="v3-hint">参考：' + esc(hints[i]) + '</div>' +
        '<textarea class="inp v3-q" data-q="' + i + '" placeholder="' + esc(q[1]) + '" style="min-height:64px">' +
        esc(saved ? (saved.answers || [])[i] || '' : '') + '</textarea></div>';
    }).join('') +
    '<div class="row" style="margin-top:10px"><button class="btn" id="wkSave">保存这周的复盘</button>' +
    '<button class="btn ghost" id="wkToTodo">把「下周只做一件事」变成待办</button>' +
    (saved ? '<span class="muted">已保存过，可继续修改</span>' : '') + '</div></div>';

  // 本周记录（可下钻）
  html += card('这周记了什么 <span class="lnk">点开可编辑 ›</span>',
    s.items.length ? '<div class="v3-wk-items">' + s.items.slice(0, 30).map(function (e) {
      return '<div class="rec-item" data-v3edit="' + e.id + '"><div class="h">' +
        tag((E.TYPE_META[e.type] || {}).label || e.type, (E.TYPE_META[e.type] || {}).tag) +
        '<b>' + esc(e.title) + '</b><span class="muted">' + esc(E.dayKey(e.occurred_at)) + '</span></div></div>';
    }).join('') + '</div>' : '<p class="muted">这一周还没有记录。去「今天」随手记一条。</p>', 'v3-mb');

  // 历史复盘
  const hist = (E.state.weeklyReviews || []).slice().sort(function (a, b) { return b.week.localeCompare(a.week); });
  html += card('写过的复盘 <span class="lnk">' + hist.length + ' 周 ›</span>',
    hist.length ? hist.map(function (r) {
      return '<div class="v3-hist"><b>' + esc(r.week) + '</b><span>' + esc((r.answers || [])[2] || '（未写下周一件事）') + '</span></div>';
    }).join('') : '<p class="muted">还没有保存过复盘。第一次只要写满第 3 问也算完成。</p>');

  box.innerHTML = html;
  document.getElementById('wkPrev').onclick = function () { weekOffset--; renderWeekly(); };
  document.getElementById('wkNext').onclick = function () { if (weekOffset < 0) { weekOffset++; renderWeekly(); } };
  L.$$('[data-v3edit]', box).forEach(function (b) { b.onclick = function () { L.openEditModal(b.dataset.v3edit); }; });
  function answers() { return L.$$('.v3-q', box).map(function (t) { return t.value.trim(); }); }
  document.getElementById('wkSave').onclick = async function () {
    const a = answers();
    if (!a.some(function (x) { return x; })) { toast('至少写一句再保存', true); return; }
    await E.saveWeeklyReview({ id: 'wk-' + s.range.key, week: s.range.key, label: s.range.label,
      answers: a, created_at: E.nowIso(), stats: { diaryDays: s.diaryDays, todosDone: s.todosDone, todos: s.todos } });
    toast('这周的复盘已保存'); renderWeekly();
  };
  document.getElementById('wkToTodo').onclick = async function () {
    const a = answers();
    if (!a[2]) { toast('先写第 3 问「下周只做一件事」', true); return; }
    // 下周一作为这条待办的发生日，避免「下周只做一件事」落到过去
    await E.addEntry('todo', a[2], { occurred_at: E.shiftDay(E.weekRange(0).start, 7) + 'T12:00:00.000Z', tags: ['周复盘产出'] });
    toast('已放进下周待办'); L.renderAll();
  };
}
function topType(items) {
  const c = {};
  items.forEach(function (e) { const n = (E.TYPE_META[e.type] || {}).label || e.type; c[n] = (c[n] || 0) + 1; });
  const k = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0];
  return k ? k + '（' + c[k] + ' 条）' : '还没有记录';
}

/* ============ 能力与职业证据 ============ */
function renderCareer() {
  const box = document.getElementById('careerBody');
  if (!box) return;
  const cs = E.state.career || [];
  const byType = {};
  cs.forEach(function (c) { (byType[c.type] = byType[c.type] || []).push(c); });
  const abilities = {};
  cs.forEach(function (c) { (c.ability || '').split(' / ').forEach(function (a) { if (a) abilities[a] = (abilities[a] || 0) + 1; }); });

  let html = '<div class="page-head"><div><h1>能力与职业证据</h1><p>主业、内容、选品共用一套「证据 → 能力 → 下一步」</p></div>' +
    '<button class="btn sm" id="crAdd">＋ 补一条证据</button></div>';
  html += '<div class="card v3-mb"><div class="card-t">能力分布 <span class="lnk">来自 ' + cs.length + ' 条真实证据 ›</span></div>' +
    '<div class="v3-abilities">' + Object.keys(abilities).sort(function (a, b) { return abilities[b] - abilities[a]; }).map(function (a) {
      return '<span class="v3-ab">' + esc(a) + ' <b>' + abilities[a] + '</b></span>';
    }).join('') + '</div></div>';

  Object.keys(byType).forEach(function (t) {
    html += '<div class="card v3-mb"><div class="card-t">' + esc(t) + ' <span class="lnk">' + byType[t].length + ' 条 ›</span></div>' +
      byType[t].map(function (c) {
        return '<div class="v3-cr"><div class="v3-cr-t"><b>' + esc(c.title) + '</b>' + tag(c.ability) + '</div>' +
          '<div class="v3-cr-e"><span>证据</span>' + esc(c.evidence) + '</div>' +
          '<div class="v3-cr-n"><span>下一步</span>' + esc(c.next_action) + '</div></div>';
      }).join('') + '</div>';
  });
  html += card('为什么要有这一页', '<p class="muted" style="margin:0">简历和述职靠回忆，回忆会漏。把项目节点、脚本、内容流程、选品判断当场写成「证据 + 能力」，年底复盘、晋升答辩、转岗谈话时直接取用。数据仍只在本机。</p>');

  box.innerHTML = html;
  document.getElementById('crAdd').onclick = function () {
    L.modal('<h3>补一条能力证据</h3>' +
      '<div class="field"><label>事件 / 成果</label><input class="inp" id="crT" placeholder="一句话说清"></div>' +
      '<div class="field"><label>体现了什么能力</label><input class="inp" id="crA" placeholder="如：项目推进 / 跨部门协调"></div>' +
      '<div class="field"><label>证据（可复述的事实）</label><textarea class="inp" id="crE" style="min-height:80px"></textarea></div>' +
      '<div class="field"><label>下一步动作</label><input class="inp" id="crN" placeholder="把它变成什么可复用的东西"></div>' +
      '<div class="field"><label>类型</label><select class="inp" id="crType">' +
      ['项目成果', '里程碑', '能力证据', '作品', '复盘'].map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></div>' +
      '<div class="modal-foot"><button class="btn ghost" id="crCancel">取消</button><button class="btn" id="crSave">保存</button></div>');
    document.getElementById('crCancel').onclick = L.closeModal;
    document.getElementById('crSave').onclick = async function () {
      const t = document.getElementById('crT').value.trim();
      if (!t) { toast('先写标题', true); return; }
      await E.saveCareer({ id: E.uid(), title: t, date: E.todayKey(), type: document.getElementById('crType').value,
        ability: document.getElementById('crA').value.trim(), evidence: document.getElementById('crE').value.trim(),
        next_action: document.getElementById('crN').value.trim(), tags: ['职业证据'] });
      L.closeModal(); toast('证据已入库'); renderCareer();
    };
  };
}

/* ============ 关于我 · 自我画像（86 条真实拆解按主题归位，只读） ============ */
const PROFILE_ORDER = [
  ['关于我·人物画像', '人物画像 · 性格与优势'],
  ['关于我·自我介绍', '自我介绍 · 四版本'],
  ['关于我·人生理想', '人生理想 · 愿景与拆解'],
  ['关于我·计划', '计划 · 作息与执行原则'],
  ['关于我·作息', '作息 · 每天的时间刻度'],
  ['关于我·交易规则', '投资交易规则 · 13 条'],
];
function renderProfile() {
  const box = document.getElementById('profileBody');
  if (!box) return;
  const mine = E.state.entries.filter(function (e) {
    return e.type === 'idea' && (e.tags || []).some(function (t) { return t.indexOf('关于我·') === 0; });
  });
  let html = '<div class="page-head"><div><h1>关于我 · 自我画像</h1><p>' + mine.length + ' 条真实拆解，按主题归位，只读；改正文请到「全部记录」以保证同源唯一</p></div>' +
    '<button class="btn ghost sm" data-v3go="ideas">去灵感箱 ›</button></div>';
  html += '<div class="v3-alert"><span>这一页是从 21 张档案表里沉淀下来的「关于我」，不是随手灵感。已按主题分组，方便随时回看与核对。</span></div>';
  PROFILE_ORDER.forEach(function (pair) {
    const list = mine.filter(function (e) { return (e.tags || []).indexOf(pair[0]) >= 0; });
    if (!list.length) return;
    html += '<div class="card v3-mb"><div class="card-t">' + esc(pair[1]) + ' <span class="lnk">' + list.length + ' 条 ›</span></div>' +
      '<div class="v3-profile-list">' + list.map(function (e) {
        return '<div class="v3-pr"><div class="v3-pr-h"><b>' + esc(e.title) + '</b></div>' +
          '<div class="v3-pr-b">' + esc((e.body || '').replace(/\n/g, ' · ')) + '</div></div>';
      }).join('') + '</div></div>';
  });
  const other = mine.filter(function (e) { return !(e.tags || []).some(function (t) { return PROFILE_ORDER.some(function (p) { return p[0] === t; }); }); });
  if (other.length) {
    html += '<div class="card v3-mb"><div class="card-t">其它拆解 <span class="lnk">' + other.length + ' 条 ›</span></div>' +
      other.map(function (e) { return '<div class="v3-pr"><b>' + esc(e.title) + '</b><div class="v3-pr-b">' + esc((e.body || '').slice(0, 200)) + '</div></div>'; }).join('') + '</div>';
  }
  box.innerHTML = html;
  L.$$('[data-v3go]', box).forEach(function (b) { b.onclick = function () { L.goto(b.dataset.v3go); }; });
}

/* ============ 文件目录授权自动备份（>24h 触发，滚动 14 份） ============ */
let autoDir = null;
async function setupAutoBackup() {
  if (!window.showDirectoryPicker) { toast('当前浏览器不支持文件夹授权，请用「导出 JSON」手动备份', true); return; }
  try {
    autoDir = await window.showDirectoryPicker({ mode: 'readwrite' });
    const p = E.serialize('full');
    await writeAutoBackup(p);
    E.state.meta.autoBackupDir = autoDir.name;
    E.persistMeta();
    toast('已授权「' + autoDir.name + '」并写入首份备份');
    renderSettings();
  } catch (e) { if (e && e.name !== 'AbortError') toast('自动备份授权失败：' + e.message, true); }
}
async function writeAutoBackup(pack) {
  if (!autoDir) return;
  const day = E.todayKey();
  const f = await autoDir.getFileHandle('lifeos-auto-' + day + '.json', { create: true });
  const w = await f.createWritable();
  await w.write(JSON.stringify(pack, null, 2));
  await w.close();
  // 滚动保留 14 份：删除更早的自动备份
  const keep = [];
  for await (const [name] of autoDir.entries()) {
    if (/^lifeos-auto-\d{4}-\d{2}-\d{2}\.json$/.test(name)) keep.push(name);
  }
  keep.sort();
  for (let i = 0; i < keep.length - 14; i++) await autoDir.removeEntry(keep[i]);
}
function maybeAutoBackup() {
  if (!autoDir) return;
  const last = E.state.meta.lastExportAt;
  const need = !last || (Date.now() - new Date(last).getTime()) > 86400000;
  if (need) writeAutoBackup(E.serialize('full')).then(function () { E.markExported(); }).catch(function () {});
}

/* ============ 命令面板 ⌘K ============ */
let cmdSel = 0, cmdResults = [];
function openCmd() {
  const o = document.getElementById('cmdOverlay'); if (!o) return;
  o.classList.remove('hidden');
  const i = document.getElementById('cmdInput'); i.value = '';
  cmdSel = 0; renderCmd('');
  setTimeout(function () { i.focus(); }, 20);
}
function closeCmd() { const o = document.getElementById('cmdOverlay'); if (o) o.classList.add('hidden'); }
function cmdItems(q) {
  q = (q || '').trim().toLowerCase();
  const out = [];
  Object.keys(L.PAGE_META).forEach(function (p) {
    const m = L.PAGE_META[p];
    if (!q || (m[0] + ' ' + m[1] + ' ' + p).toLowerCase().indexOf(q) >= 0) {
      out.push({ kind: 'page', label: m[0], sub: m[1], act: function () { L.goto(p); } });
    }
  });
  ['导出 JSON 备份', '开始本周复盘', '写今天的日记', '恢复预置档案'].forEach(function (c) {
    if (!q || c.toLowerCase().indexOf(q) >= 0) out.push({ kind: 'cmd', label: c, sub: '命令', act: function () {
      if (c.indexOf('导出') === 0) { L.goto('settings'); setTimeout(function () { const x = document.getElementById('btnExportJson'); if (x) x.click(); }, 120); }
      else if (c.indexOf('复盘') >= 0) L.goto('weekly');
      else if (c.indexOf('日记') >= 0) L.goto('journal');
      else L.goto('settings');
    } });
  });
  if (q.length >= 1) {
    E.search(q, '', '').slice(0, 12).forEach(function (e) {
      out.push({ kind: 'entry', label: e.title, sub: (E.TYPE_META[e.type] || {}).label + ' · ' + E.dayKey(e.occurred_at),
        act: function () { L.openEditModal(e.id); } });
    });
  }
  return out.slice(0, 24);
}
function renderCmd(q) {
  cmdResults = cmdItems(q);
  if (cmdSel >= cmdResults.length) cmdSel = 0;
  const box = document.getElementById('cmdList'); if (!box) return;
  box.innerHTML = cmdResults.length ? cmdResults.map(function (r, i) {
    return '<div class="v3-cmd-item ' + (i === cmdSel ? 'on' : '') + '" data-ci="' + i + '">' +
      '<span class="k">' + (r.kind === 'page' ? '页' : r.kind === 'cmd' ? '令' : '录') + '</span>' +
      '<b>' + esc(r.label) + '</b><small>' + esc(r.sub) + '</small></div>';
  }).join('') : '<div class="v3-cmd-none">没找到。直接回车可把这句话记成一条「一个想法」。</div>';
  L.$$('[data-ci]', box).forEach(function (x) {
    x.onclick = function () { cmdSel = +x.dataset.ci; execCmd(); };
  });
}
async function execCmd() {
  if (cmdResults.length) { const r = cmdResults[cmdSel]; closeCmd(); r.act(); return; }
  const q = document.getElementById('cmdInput').value.trim();
  if (!q) { closeCmd(); return; }
  const r = E.smartType(q);
  await E.addEntry(r.type, r.body, { source: 'cmd' });
  closeCmd(); toast('已记一条「' + (E.TYPE_META[r.type] || {}).label + '」'); L.renderAll();
}

/* ============ 首次引导（3 步，只出现一次） ============ */
const STEPS = [
  ['这里已经放好了你的档案', '140+ 条真实记录、12 本书、6 个习惯、6 件在途的事。数据只在这台设备，不上传、不联网。', '◉'],
  ['先会用「今天」这一屏', '上面一行直接打字回车就能记；待办和习惯点一下就完成。不用翻 22 个页面。', '✎'],
  ['每周花 5 分钟做一次复盘', '「周复盘」自动汇总本周数据，你只写第 3 问：下周只做一件事。然后一键变成待办。', '↻'],
];
let obStep = 0;
function showOnboard() {
  const o = document.getElementById('v3Onboard'); if (!o) return;
  const s = STEPS[obStep];
  o.classList.remove('hidden');
  o.innerHTML = '<div class="v3-ob"><div class="v3-ob-ic">' + s[2] + '</div>' +
    '<div class="v3-ob-step">第 ' + (obStep + 1) + ' / ' + STEPS.length + ' 步</div>' +
    '<h3>' + esc(s[0]) + '</h3><p>' + esc(s[1]) + '</p>' +
    '<div class="row"><button class="btn ghost sm" id="obSkip">跳过</button>' +
    '<button class="btn" id="obNext">' + (obStep === STEPS.length - 1 ? '开始用' : '下一步') + '</button></div></div>';
  document.getElementById('obSkip').onclick = finishOnboard;
  document.getElementById('obNext').onclick = function () {
    obStep++;
    if (obStep >= STEPS.length) finishOnboard(); else showOnboard();
  };
}
function finishOnboard() {
  const o = document.getElementById('v3Onboard'); if (o) o.classList.add('hidden');
  E.state.meta.onboarded = true; E.persistMeta();
}

/* ============ 导航分组折叠 + 移动端 ============ */
function setupNav() {
  document.querySelectorAll('.nav .nav-h').forEach(function (h, idx) {
    h.classList.add('v3-navh');
    h.dataset.grp = h.textContent.trim();
    h.onclick = function () {
      const g = h.dataset.grp;
      const collapsed = h.classList.toggle('collapsed');
      let n = h.nextElementSibling;
      while (n && !n.classList.contains('nav-h')) { n.classList.toggle('v3-hide', collapsed); n = n.nextElementSibling; }
      const saved = JSON.parse(localStorage.getItem('v3-nav-collapsed') || '{}');
      saved[g] = collapsed; localStorage.setItem('v3-nav-collapsed', JSON.stringify(saved));
    };
    const saved = JSON.parse(localStorage.getItem('v3-nav-collapsed') || '{}');
    if (saved[h.dataset.grp]) { h.classList.add('collapsed'); let n = h.nextElementSibling;
      while (n && !n.classList.contains('nav-h')) { n.classList.add('v3-hide'); n = n.nextElementSibling; } }
  });
  // 移动端底部 tab
  L.$$('[data-v3tab]').forEach(function (b) {
    b.onclick = function () {
      const t = b.dataset.v3tab;
      if (t === 'more') toggleDrawer(); else { L.goto(t); closeDrawer(); }
    };
  });
  const x = document.getElementById('v3DrawerX'); if (x) x.onclick = closeDrawer;
  // 抽屉内容 = 全部导航（带文字，修掉窄屏只有图标的问题）
  const db = document.getElementById('v3DrawerBody');
  if (db) {
    let html = '', cur = '';
    document.querySelectorAll('.nav > *').forEach(function (n) {
      if (n.classList.contains('nav-h')) { cur = n.textContent.trim(); html += '<div class="v3-dh">' + esc(cur) + '</div>'; }
      else if (n.tagName === 'A') html += '<button class="v3-di" data-v3go="' + n.dataset.page + '">' +
        '<i>' + esc(n.querySelector('.ic') ? n.querySelector('.ic').textContent : '·') + '</i>' +
        esc(n.querySelector('.tx') ? n.querySelector('.tx').textContent : n.dataset.page) + '</button>';
    });
    db.innerHTML = html;
    L.$$('[data-v3go]', db).forEach(function (b) { b.onclick = function () { L.goto(b.dataset.v3go); closeDrawer(); }; });
  }
}
function toggleDrawer() { const d = document.getElementById('v3Drawer'); if (d) d.classList.toggle('hidden'); }
function closeDrawer() { const d = document.getElementById('v3Drawer'); if (d) d.classList.add('hidden'); }
function injectSettingsExtra() {
  const card = document.querySelector('#page-settings .card');
  if (!card || document.getElementById('v3AutoBtn')) return;
  const box = document.createElement('div');
  box.className = 'v3-autobox';
  box.innerHTML = '<div class="card-t" style="margin-top:12px">自动备份（可选）</div>' +
    '<p class="muted">授权一个本地文件夹后，超过 24 小时未备份会自动写入一份 JSON，滚动保留最近 14 份。仅在支持文件夹授权的浏览器（如桌面 Chrome / Edge）可用；不支持时请用上方「导出 JSON」。</p>' +
    '<button class="btn ghost sm" id="v3AutoBtn">' + (E.state.meta.autoBackupDir ? '重新授权文件夹（当前：' + esc(E.state.meta.autoBackupDir) + '）' : '授权文件夹并启用自动备份') + '</button>';
  card.appendChild(box);
  const b = document.getElementById('v3AutoBtn');
  if (b) b.onclick = setupAutoBackup;
}
function syncActive(page) {
  L.$$('[data-v3tab]').forEach(function (b) { b.classList.toggle('on', b.dataset.v3tab === page); });
  const badge = document.getElementById('navTodayBadge');
  if (badge) { const s = E.weeklySummary(0); badge.textContent = s.diaryDays ? s.diaryDays + '天' : ''; }
  if (page === 'settings') injectSettingsExtra();
}

/* ============ 快捷键与启动 ============ */
function setupKeys() {
  document.addEventListener('keydown', function (e) {
    const cmdOpen = !document.getElementById('cmdOverlay').classList.contains('hidden');
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); cmdOpen ? closeCmd() : openCmd(); return; }
    if (cmdOpen) {
      if (e.key === 'Escape') { e.preventDefault(); closeCmd(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); cmdSel = Math.min(cmdSel + 1, cmdResults.length - 1); renderCmd(document.getElementById('cmdInput').value); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); cmdSel = Math.max(0, cmdSel - 1); renderCmd(document.getElementById('cmdInput').value); }
      else if (e.key === 'Enter') { e.preventDefault(); execCmd(); }
      return;
    }
    if (e.key === '?' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); openCmd(); }
  });
  const ci = document.getElementById('cmdInput');
  if (ci) ci.addEventListener('input', function () { cmdSel = 0; renderCmd(ci.value); });
  const ov = document.getElementById('cmdOverlay');
  if (ov) ov.onclick = function (e) { if (e.target === ov) closeCmd(); };
}

function hookGoto() {
  const orig = L.goto;
  // PAGE_META 是同一对象引用，此处只做激活态同步
  const proxy = function (page, opts) { const r = orig(page, opts); syncActive(page); return r; };
  L.goto = proxy;
  // app.js 内部 goto 调用不会被代理（闭包内引用），故用 hashchange + 定时同步兜底
  setInterval(function () { syncActive(L.curPage); }, 700);
}

function init() {
  L = window.LifeOS; E = window.Engine; $ = L && L.$;
  if (!L || !E || !E.state || !E.state.entries || !E.state.entries.length) { setTimeout(init, 80); return; }
  try {
    injectShell();
    registerPages();
    setupNav();
    setupKeys();
    hookGoto();
    // 启动时序护栏：app.js 的 boot 可能晚于本层，故做两次「收束到今天」的确认；
    // 一旦用户自己点过导航或带 hash 直达，就不再干预。
    let userTouched = false;
    document.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('.nav a,[data-v3tab],[data-v3go],[data-go]')) userTouched = true;
    }, true);
    function settleDefault() {
      if (userTouched) return;
      if ((location.hash || '').replace('#', '')) return;
      if (L.curPage === 'home') L.goto('today');
    }
    setTimeout(settleDefault, 120);
    setTimeout(settleDefault, 800);
    if (!E.state.meta.onboarded) setTimeout(showOnboard, 400);
    maybeAutoBackup();
    document.title = '今天 · Life OS v3.1';
    window.LifeOSV3 = { ready: true, pages: ['today', 'weekly', 'career', 'profile'], openCmd, showOnboard, setupAutoBackup };
  } catch (err) {
    console.error('[LifeOS v3] init failed', err);
  }
}
setTimeout(init, 60);
})();
