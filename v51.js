/* Life OS v5.1.0 · 人人皆孤本（末位增量层）
 * 审计后策略：零改动 additive + 少量小改，绝不推倒重写。
 *   1. 六大系统一级导航（只加分组标签与快捷 chip，不删不重排任何原有入口）
 *   2. 新首页：包裹 M.today 追加真实数据区块，原有「随手记/三件事/renderSix」全部保留
 *   3. 人生作品系统：基于真实记录本地聚合生成草稿 + 可编辑 + 版本管理 + 导出，
 *      数据落现有 manual 集合（chapter/content/source/history/workType），零新增 store
 *   4. 数据主权：完整 JSON 导出 + 备份恢复说明
 *   5. 明确不做 AI：所有「洞察」均为真实数据摘要并标注，绝不冒充模型结论
 * 不动 engine.js / cloudsync.js 同步主循环；不改写 document.title；不新增定时器。
 */
(function () {
  'use strict';

  let L = null, E = null, M = null;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  const pad = function (n) { return ('0' + n).slice(-2); };
  const MMDD = pad(new Date().getMonth() + 1) + '-' + pad(new Date().getDate());
  const YEAR = String(new Date().getFullYear());
  const toast = function (m, bad) { if (L && L.toast) L.toast(m, null, !!bad); };

  /* ---------------- 六大系统 ---------------- */
  const SYSTEMS = [
    { k: 'record', n: '人生记录', i: '◈', to: 'today', pages: [['today', '今天'], ['journal', '每日日记'], ['notes', '笔记流'], ['calendar', '人生日历'], ['photos', '照片记忆'], ['travel', '旅行足迹']] },
    { k: 'mind', n: '认知成长', i: '✦', to: 'ahas', pages: [['ahas', '啊哈时刻'], ['books', '读书档案'], ['ideas', '灵感收集箱'], ['lessons', '遗憾与教训'], ['decisions', '决策档案']] },
    { k: 'asset', n: '个人资产', i: '◉', to: 'finance', pages: [['finance', '财务 · 价值账本'], ['career', '能力与职业证据'], ['goals', '人生目标'], ['manual', '人生说明书']] },
    { k: 'people', n: '人际关系', i: '♧', to: 'people', pages: [['people', '人物档案'], ['relations', '人际关系档案'], ['profile', '关于我 · 自我画像']] },
    { k: 'plan', n: '人生规划', i: '◎', to: 'goals', pages: [['goals', '人生目标'], ['weekly', '周复盘'], ['review', '年度总结与复盘'], ['career', '能力与职业证据']] },
    { k: 'works', n: '人生作品', i: '❧', to: 'works', pages: [['works', '人生作品'], ['capsules', '写给未来的自己'], ['manual', '人生说明书']] }
  ];
  // 27 个 data-page 的系统归属（仅用于标签，不改变链接顺序）
  const PAGE_SYS = {
    today: 'record', home: 'record', journal: 'record', notes: 'record', calendar: 'record', health: 'record', photos: 'record', travel: 'record', all: 'record',
    ahas: 'mind', quotes: 'mind', books: 'mind', ideas: 'mind', lessons: 'mind', decisions: 'mind', profile: 'mind', weekly: 'mind',
    finance: 'asset', career: 'asset', goals: 'asset', manual: 'asset',
    people: 'people', relations: 'people',
    review: 'plan',
    works: 'works', capsules: 'works',
    settings: '', admin: ''
  };
  function sysName(k) { const s = SYSTEMS.find(function (x) { return x.k === k; }); return s ? s.n : ''; }

  /* ---------------- 真实数据摘要（非 AI） ---------------- */
  function snapshot() {
    const s = E.state;
    return {
      entries: (s.entries || []).length,
      notes: (s.dailyNotes || []).length,
      books: (s.books || []).length,
      read: (s.books || []).filter(function (b) { return b.status === '已读'; }).length,
      persons: (s.persons || []).length,
      goals: (s.goals || []).length,
      events: (s.entries || []).filter(function (e) { return e.type === 'event'; }).length,
      yearEntries: (s.entries || []).filter(function (e) { return String(e.occurred_at || '').slice(0, 4) === YEAR; }).length
    };
  }
  function onThisDay() {
    const out = [];
    (E.state.entries || []).forEach(function (e) {
      const at = String(e.occurred_at || '');
      if (at.slice(5, 10) === MMDD && at.slice(0, 4) < YEAR) out.push({ y: at.slice(0, 4), t: e.title || String(e.body || '').split('\n')[0].slice(0, 24), type: e.type });
    });
    (E.state.dailyNotes || []).forEach(function (n) {
      if (String(n.date || '').slice(5, 10) === MMDD && String(n.date).slice(0, 4) < YEAR) out.push({ y: String(n.date).slice(0, 4), t: '这一天的日记', type: 'diary' });
    });
    return out.sort(function (a, b) { return b.y.localeCompare(a.y); });
  }
  function recentEvents() {
    return (E.state.entries || []).filter(function (e) { return e.occurred_at; })
      .sort(function (a, b) { return String(b.occurred_at).localeCompare(String(a.occurred_at)); })
      .slice(0, 5);
  }
  function todayTodos() {
    const key = E.todayKey();
    return (E.state.entries || []).filter(function (e) { return e.type === 'todo' && E.dayKey(e.occurred_at) === key; });
  }

  /* ---------------- 首页增强（包裹 M.today，保留原有全部内容） ---------------- */
  function enhanceHome() {
    const box = $('#todayBody'); if (!box || $('.v51-welcome', box)) return;
    const s = snapshot(), d = new Date();
    const week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    // 欢迎区
    box.insertAdjacentHTML('afterbegin',
      '<div class="v51-welcome"><div class="v51-w-kicker">LIFE OS · 人人皆孤本</div>' +
      '<h2>今天的自己</h2><p>' + d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · 星期' + week + '　|　人生没有标准答案，每个人都值得拥有一套属于自己的系统。</p>' +
      '<div class="v51-w-nums"><span><b>' + s.entries + '</b> 条人生记录</span><span><b>' + s.notes + '</b> 篇日记</span><span><b>' + s.read + '</b> 本已读</span><span><b>' + s.persons + '</b> 位重要的人</span></div></div>');
    // 快速记录（复用已有 #fab / openQuick）
    box.insertAdjacentHTML('afterbegin', '<div class="v51-quickbar"><span>想到就记，别让它溜走</span><button class="btn sm" id="v51Quick">✎ 快速记录</button><button class="btn ghost sm" id="v51Journal">写日记</button></div>');

    const todos = todayTodos(), done = todos.filter(function (e) { return e.status === 'done'; }).length;
    const otd = onThisDay(), recent = recentEvents();
    let h = '<div class="v51-sec"><div class="v51-sec-t">今日计划 <span>' + done + ' / ' + todos.length + '</span></div>';
    h += todos.length ? '<div class="v51-todos">' + todos.map(function (e) {
      return '<div class="v51-todo' + (e.status === 'done' ? ' done' : '') + '"><i></i><span>' + esc(e.title || String(e.body || '').slice(0, 40)) + '</span></div>';
    }).join('') + '</div>' : '<div class="v51-muted">今天还没有待办。去「今天」页随手记一条，或点上面的快速记录。</div>';
    h += '</div>';

    h += '<div class="v51-grid2">';
    h += '<div class="v51-sec"><div class="v51-sec-t">那年今日 <span>' + otd.length + '</span></div>' +
      (otd.length ? '<div class="v51-otd">' + otd.slice(0, 6).map(function (x) {
        return '<div class="v51-otd-row"><b>' + esc(x.y) + '</b><span>' + esc(x.t) + '</span></div>';
      }).join('') + '</div>' : '<div class="v51-muted">往年的今天还没有记录。时间会替你留着。</div>') + '</div>';
    h += '<div class="v51-sec"><div class="v51-sec-t">最近发生 <span>' + recent.length + '</span></div>' +
      (recent.length ? '<div class="v51-otd">' + recent.map(function (e) {
        return '<div class="v51-otd-row"><b>' + esc(String(e.occurred_at).slice(5, 10).replace('-', '/')) + '</b><span>' + esc(e.title || String(e.body || '').split('\n')[0].slice(0, 28)) + '</span></div>';
      }).join('') + '</div>' : '<div class="v51-muted">还没有带日期的记录。</div>') + '</div>';
    h += '</div>';

    h += '<div class="v51-sec"><div class="v51-sec-t">继续构建自己 <span>六大系统</span></div><div class="v51-sysgrid">' +
      SYSTEMS.map(function (x) {
        return '<div class="v51-sys" data-v51sys="' + x.k + '"><div class="v51-sys-h"><i>' + x.i + '</i><b>' + x.n + '</b></div>' +
          '<div class="v51-sys-links">' + x.pages.slice(0, 3).map(function (p) {
            return '<button data-v51go="' + p[0] + '">' + esc(p[1]) + '</button>';
          }).join('') + '</div></div>';
      }).join('') + '</div></div>';

    h += '<div class="v51-summary"><b>近期值得关注</b><span>已记录 ' + s.entries + ' 条、本年新增 ' + s.yearEntries + ' 条、' + s.notes + ' 篇日记、' + s.goals + ' 个人生目标、' + s.events + ' 个重要事件。</span>' +
      '<em>以上为真实数据摘要，不是 AI 结论。AI 人生副驾将在下一阶段接入模型后开放。</em></div>';
    box.insertAdjacentHTML('beforeend', h);

    const q = $('#v51Quick', box); if (q) q.onclick = function () { if (L.openQuick) L.openQuick(); else L.goto('today'); };
    const j = $('#v51Journal', box); if (j) j.onclick = function () { L.goto('journal'); };
    $$('[data-v51go]', box).forEach(function (b) { b.onclick = function () { L.goto(b.dataset.v51go); }; });
    $$('.v51-sys', box).forEach(function (c) { c.onclick = function (e) {
      if (e.target.dataset && e.target.dataset.v51go) return;
      const s2 = SYSTEMS.find(function (x) { return x.k === c.dataset.v51sys; }); if (s2) L.goto(s2.to);
    }; });
  }

  /* ---------------- 导航：六大系统成为一级导航（零删除零重排） ---------------- */
  function enhanceNav() {
    const nav = $('.nav'); if (!nav || nav.querySelector('.v51-sysnav')) return;
    const chips = SYSTEMS.map(function (x) { return '<button data-v51sys="' + x.k + '" title="' + x.n + '">' + x.i + ' ' + x.n + '</button>'; }).join('');
    const div = document.createElement('div');
    div.className = 'v51-sysnav';
    div.innerHTML = '<div class="v51-sysnav-t">六大核心系统</div><div class="v51-sysnav-c">' + chips + '</div>';
    nav.insertBefore(div, nav.firstChild);
    $$('[data-v51sys]', div).forEach(function (b) { b.onclick = function () {
      const x = SYSTEMS.find(function (y) { return y.k === b.dataset.v51sys; }); if (x) L.goto(x.to);
    }; });
    // 现有分组标题加上系统归属标签，不改链接顺序（v4_1 applyNav 仍可正常工作）
    // 注意：v3 层会给所有 .nav-h 加 v3-navh class，不能用 :not(.v3-navh) 过滤；按标题文本匹配更稳。
    const NAV_LABEL = [['L1', '人生记录'], ['L2', '人生记录'], ['L3', '认知成长 · 个人资产'], ['L4', '人生规划 · 人生作品']];
    $$('.nav-h', nav).forEach(function (h) {
      if (h.dataset.v51 === '1') return;
      const t = h.textContent.trim();
      const hit = NAV_LABEL.find(function (x) { return t.indexOf(x[0]) === 0; });
      if (!hit) return;
      h.dataset.v51 = '1'; h.textContent = hit[1] + ' · ' + t;
    });
  }

  /* ---------------- 人生作品系统（真实记录聚合，不编造） ---------------- */
  const WORKS = [
    { k: 'annual', n: '我的年度人生报告', d: '按本年真实记录、日记、已读书与重要事件汇总' },
    { k: 'manual', n: '我的人生说明书', d: '以现有说明书章节与记录分布为骨架' },
    { k: 'values', n: '我的价值观档案', d: '从记录类型、标签与主题分布提取线索' },
    { k: 'growth', n: '我的成长档案', d: '按年度与月份呈现记录累积' },
    { k: 'letter', n: '写给未来自己的信', d: '以真实近况与未竟目标为素材的起始稿' }
  ];
  function workItems() { return (E.state.manual || []).filter(function (m) { return m && m.workType; }); }
  function listLines(arr, n) { return arr.slice(0, n).map(function (x) { return '- ' + x; }).join('\n'); }

  function aggregate(key) {
    const s = E.state, s0 = snapshot();
    const ent = s.entries || [];
    const yearEnt = ent.filter(function (e) { return String(e.occurred_at || '').slice(0, 4) === YEAR; });
    const months = {}; yearEnt.forEach(function (e) { const m = String(e.occurred_at).slice(5, 7); months[m] = (months[m] || 0) + 1; });
    const monthLines = Object.keys(months).sort().map(function (m) { return '- ' + Number(m) + ' 月：' + months[m] + ' 条'; }).join('\n');
    const titles = function (a, n) { return listLines(a.filter(function (e) { return e.title; }).map(function (e) { return e.title; }), n); };
    const head = '# ' + (WORKS.find(function (w) { return w.k === key; }) || {}).n + '\n\n生成于 ' + new Date().toLocaleString('zh-CN') +
      '　|　依据：' + s0.entries + ' 条人生记录、' + s0.notes + ' 篇日记、' + s0.books + ' 本书目、' + s0.persons + ' 位人物、' + s0.goals + ' 个目标。\n\n' +
      '> 本文由你的真实记录自动聚合，不包含任何推测或编造的经历；请自行编辑补充。\n\n';
    if (key === 'annual') {
      return head + '## 一、这一年的记录\n\n本年共留下 ' + yearEnt.length + ' 条记录。\n\n' + (monthLines || '- 本年暂无带日期记录') + '\n\n' +
        '## 二、写下的日记\n\n' + listLines((s.dailyNotes || []).map(function (n) { return n.date; }), 40) + '\n\n' +
        '## 三、读过与在读的书\n\n' + listLines((s.books || []).map(function (b) { return b.title + '（' + (b.status || '未标注') + '）'; }), 40) + '\n\n' +
        '## 四、重要事件（真实标题）\n\n' + (titles(yearEnt.filter(function (e) { return e.type === 'event'; }), 30) || '- 本年暂无事件记录') + '\n\n' +
        '## 五、人生目标\n\n' + listLines((s.goals || []).map(function (g) { return g.title || g.name || ''; }).filter(Boolean), 20) + '\n';
    }
    if (key === 'manual') return head + '## 说明书已有章节\n\n' +
      listLines((s.manual || []).filter(function (m) { return !m.workType; }).map(function (m) { return m.chapter + '：' + String(m.content || '').slice(0, 60); }), 30) +
      '\n\n## 记录分布（真实数据）\n\n' + listLines(typeDist(ent).map(function (x) { return x[0] + '：' + x[1] + ' 条'; }), 20) + '\n';
    if (key === 'values') return head + '## 从记录中看到的关注点（统计线索，不是价值判断）\n\n' +
      listLines(tagDist(ent).map(function (x) { return x[0] + '：出现 ' + x[1] + ' 次'; }), 30) +
      '\n\n## 记录类型分布\n\n' + listLines(typeDist(ent).map(function (x) { return x[0] + '：' + x[1] + ' 条'; }), 20) +
      '\n\n（以上只是词频与分布；真正的价值观需要你自己确认、修改、删除。）\n';
    if (key === 'growth') {
      const years = {}; ent.forEach(function (e) { const y = String(e.occurred_at || '').slice(0, 4); if (y) years[y] = (years[y] || 0) + 1; });
      return head + '## 逐年累积\n\n' + listLines(Object.keys(years).sort().map(function (y) { return y + ' 年：' + years[y] + ' 条记录'; }), 30) +
        '\n\n## 本年逐月\n\n' + (monthLines || '- 暂无') + '\n\n## 最近记录（真实标题）\n\n' + (titles(recentEvents(), 20) || '- 暂无') + '\n';
    }
    return head + '## 现在的我（真实近况摘要）\n\n' +
      '已经留下 ' + s0.entries + ' 条记录、' + s0.notes + ' 篇日记、读过 ' + s0.read + ' 本书，认识并记录 ' + s0.persons + ' 位重要的人。\n\n' +
      '## 还没走完的方向\n\n' + listLines((s.goals || []).map(function (g) { return g.title || g.name || ''; }).filter(Boolean), 20) + '\n\n' +
      '## 待读的书\n\n' + listLines((s.books || []).filter(function (b) { return b.status !== '已读'; }).map(function (b) { return b.title; }), 20) +
      '\n\n（以下留白给你自己写，不从任何记录里替你编话。）\n\n\n';
  }
  function typeDist(ent) { const m = {}; ent.forEach(function (e) { m[e.type || '未分类'] = (m[e.type || '未分类'] || 0) + 1; }); return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1]; }); }
  function tagDist(ent) { const m = {}; ent.forEach(function (e) { (e.tags || []).forEach(function (t) { m[t] = (m[t] || 0) + 1; }); }); return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1]; }); }

  function renderWorks() {
    const box = $('#worksBody'); if (!box) return;
    const items = workItems(), s0 = snapshot();
    let h = '<div class="page-head"><div><h1>人生作品</h1><p>由真实记录长出来的东西 · ' + items.length + ' 份草稿 · ' + s0.entries + ' 条原始记录</p></div></div>';
    h += '<div class="v51-notice">所有内容由你的真实记录自动聚合，<b>不含 AI 推测、不编造经历</b>；生成后可自由编辑、存版本、导出。AI 辅助生成将在下一阶段接入模型后开放。</div>';
    h += '<div class="v51-works">' + WORKS.map(function (w) {
      const mine = items.filter(function (m) { return m.workType === w.k; });
      return '<div class="v51-work"><div class="v51-work-h"><b>' + esc(w.n) + '</b><span>' + esc(w.d) + '</span></div>' +
        '<div class="v51-work-a"><button class="btn sm" data-v51gen="' + w.k + '">＋ 生成草稿</button>' +
        (mine.length ? '<span class="v51-ver">已有 ' + mine.length + ' 版</span>' : '') + '</div>' +
        (mine.length ? '<div class="v51-work-list">' + mine.sort(function (a, b) { return String(b.updated_at || '').localeCompare(String(a.updated_at || '')); }).map(function (m) {
          return '<div class="v51-work-row"><span>' + esc(String(m.updated_at || '').slice(0, 10)) + ' · ' + esc(m.chapter) + '</span>' +
            '<button class="btn ghost sm" data-v51view="' + esc(m.id) + '">查看 / 编辑</button>' +
            '<button class="btn ghost sm" data-v51md="' + esc(m.id) + '">导出 MD</button>' +
            '<button class="btn ghost sm" data-v51del="' + esc(m.id) + '">删除</button></div>';
        }).join('') + '</div>' : '') + '</div>';
    }).join('') + '</div>';
    box.innerHTML = h;
    $$('[data-v51gen]', box).forEach(function (b) { b.onclick = async function () { await genWork(b.dataset.v51gen); }; });
    $$('[data-v51view]', box).forEach(function (b) { b.onclick = function () { editWork(b.dataset.v51view); }; });
    $$('[data-v51md]', box).forEach(function (b) { b.onclick = function () { exportMd(b.dataset.v51md); }; });
    $$('[data-v51del]', box).forEach(function (b) { b.onclick = function () { delWork(b.dataset.v51del); }; });
  }
  async function genWork(key) {
    const w = WORKS.find(function (x) { return x.k === key; }); if (!w) return;
    const now = new Date().toISOString();
    try {
      await E.saveManual({ id: E.uid(), chapter: '作品 · ' + w.n, content: aggregate(key),
        source: '由真实记录自动聚合 · ' + now.slice(0, 10), updated_at: now, created_at: now,
        history: [], workType: key });
      toast('已生成《' + w.n + '》草稿'); L.renderAll();
    } catch (e) { toast('生成失败：' + (e && e.message ? e.message : ''), true); }
  }
  function findWork(id) { return (E.state.manual || []).find(function (m) { return m.id === id; }); }
  function editWork(id) {
    const m = findWork(id); if (!m) return;
    L.modal('<h3>' + esc(m.chapter) + '</h3>' +
      '<p class="muted" style="margin-bottom:8px">编辑保存会保留上一版到历史，随时可回看。</p>' +
      '<div class="field"><label>正文</label><textarea class="inp" id="v51Edit" style="min-height:300px">' + esc(m.content || '') + '</textarea></div>' +
      '<div class="modal-foot"><button class="btn ghost" id="v51Cancel">取消</button><button class="btn" id="v51Save">保存新版本</button></div>');
    $('#v51Cancel').onclick = L.closeModal;
    $('#v51Save').onclick = async function () {
      const txt = $('#v51Edit').value;
      const hist = Array.isArray(m.history) ? m.history.slice() : [];
      hist.push({ content: m.content || '', at: m.updated_at || '' });
      try {
        await E.saveManual(Object.assign({}, m, { content: txt, updated_at: new Date().toISOString(), history: hist }));
        L.closeModal(); toast('已保存新版本（共 ' + (hist.length + 1) + ' 版）'); L.renderAll();
      } catch (e) { toast('保存失败', true); }
    };
  }
  function exportMd(id) {
    const m = findWork(id); if (!m) return;
    const blob = new Blob([m.content || ''], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = m.chapter.replace(/[\\/:*?"<>|]/g, '_') + '.md';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('已导出 Markdown');
  }
  function delWork(id) {
    const m = findWork(id); if (!m) return;
    L.modal('<h3>删除这份作品？</h3><p class="muted">' + esc(m.chapter) + ' · 仅删除本级作品条目，不影响任何原始记录。</p>' +
      '<div class="modal-foot"><button class="btn ghost" id="v51Cancel">取消</button><button class="btn danger" id="v51DelYes">确认删除</button></div>');
    $('#v51Cancel').onclick = L.closeModal;
    $('#v51DelYes').onclick = async function () {
      await E.removeFrom('manual', id); L.closeModal(); toast('已删除'); L.renderAll();
    };
  }

  /* ---------------- 数据主权卡片 ---------------- */
  function mountSovereignty() {
    const page = $('#page-settings'); if (!page || $('#v51Own')) return;
    const card = document.createElement('div');
    card.className = 'card'; card.id = 'v51Own'; card.style.marginTop = '14px';
    card.innerHTML = '<div class="card-t">🪷 我的数据我做主</div>' +
      '<p class="muted" style="margin-bottom:12px">所有记录都属于你。完整结构化数据可随时导出；附件照片为独立文件，升级前已全量备份。</p>' +
      '<div class="row"><button class="btn sm" id="v51Export">⬇ 完整 JSON 导出</button>' +
      '<button class="btn ghost sm" id="v51ToBackup">打开数据保险箱</button></div>' +
      '<div class="v51-own-note">导出的是结构化记录（不含照片二进制）。照片在私有数据仓 <code>att/</code> 与本地备份中；恢复方法见《代码与数据架构审计暨 v5.1 改造方案》与备份目录 BACKUP_MANIFEST.md。「删除账户」需后端能力，本版尚未提供。</div>';
    page.appendChild(card);
    $('#v51Export').onclick = function () {
      const pack = E.serialize('full');
      const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'life-os-full-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      toast('已导出完整结构化数据');
    };
    $('#v51ToBackup').onclick = function () { const b = $('#bkCard'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  }

  /* ---------------- 一次性注入与注册 ---------------- */
  function injectWorksPage() {
    const content = $('.content');
    if (content && !$('#page-works')) {
      const sec = document.createElement('section'); sec.className = 'page'; sec.id = 'page-works';
      sec.innerHTML = '<div id="worksBody"></div>'; content.appendChild(sec);
    }
    const nav = $('.nav'), grp = $('.nav-h:last-of-type', nav);
    if (nav && !$('[data-page="works"]', nav)) {
      const a = document.createElement('a'); a.dataset.page = 'works';
      a.innerHTML = '<span class="ic">❧</span><span class="tx">人生作品</span>';
      const anchor = nav.querySelector('[data-page="capsules"]') || grp;
      if (anchor && anchor.nextSibling) nav.insertBefore(a, anchor.nextSibling); else nav.appendChild(a);
      a.onclick = function () { L.goto('works'); };
    }
  }
  function init() {
    L = window.LifeOS; E = window.Engine; M = window.LifeOSModules;
    if (!L || !E || !M || !M.today) return false;
    injectWorksPage();
    enhanceNav();
    L.PAGE_META.works = ['人生作品', '由真实记录长出来的传记、报告与信件'];
    M.works = renderWorks;
    const orig = M.today;
    M.today = function () { orig.apply(this, arguments); enhanceHome(); };
    mountSovereignty();
    // 若启动即落在 today，补齐一次新区块（其余层已就绪）
    setTimeout(function () { if (L.curPage === 'today') L.renderAll(); }, 60);
    return true;
  }
  function boot(tries) {
    if (init()) return;
    if (tries < 40) setTimeout(function () { boot(tries + 1); }, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot(0); });
  else boot(0);
})();
