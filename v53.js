/* Life OS v5.3.0 · 六大系统深化（末位增量层）
 * 把 v5.1.0 建立的「六大系统导航」推进为「有真实数据、能走进去」的系统全景。
 * 一切统计/关联均由 Engine.state 真实记录确定性计算，明确标注不是 AI 结论。
 * 边界：零新增 store / 零 DB_VER / 不写 E.state / 不动 cloudsync 主循环 /
 *       不改 document.title / 不新增常驻定时器 / 不覆盖任何既有渲染器。
 */
(function () {
  'use strict';

  let L = null, E = null, M = null;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  const toast = function (m, bad) { if (L && L.toast) L.toast(m, null, !!bad); };
  const YEAR = String(new Date().getFullYear());

  /* ---------------- 六大系统：归属页 + 真实数据规模 ---------------- */
  const SYSTEMS = [
    { k: 'record', n: '人生记录', i: '◈', to: 'today', d: '把日子留下来',
      pages: [['today', '今天'], ['journal', '每日日记'], ['notes', '笔记流'], ['calendar', '人生日历'], ['health', '健康生活'], ['photos', '照片记忆'], ['travel', '旅行足迹'], ['all', '全部记录']] },
    { k: 'mind', n: '认知成长', i: '✦', to: 'ahas', d: '想明白的东西',
      pages: [['ahas', '啊哈时刻'], ['quotes', '名言警句'], ['books', '读书档案'], ['ideas', '灵感收集箱'], ['lessons', '遗憾与教训'], ['decisions', '决策档案'], ['copilot', '人生副驾']] },
    { k: 'asset', n: '个人资产', i: '◉', to: 'finance', d: '攒下来的能力与目标',
      pages: [['finance', '财务 · 价值账本'], ['career', '能力与职业证据'], ['goals', '人生目标'], ['manual', '人生说明书']] },
    { k: 'people', n: '人际关系', i: '♧', to: 'people', d: '重要的人与痕迹',
      pages: [['people', '人物档案'], ['relations', '人际关系档案'], ['profile', '关于我 · 自我画像']] },
    { k: 'plan', n: '人生规划', i: '◎', to: 'goals', d: '从愿景走到下周动作',
      pages: [['goals', '人生目标'], ['weekly', '周复盘'], ['review', '年度总结与复盘'], ['career', '能力与职业证据']] },
    { k: 'works', n: '人生作品', i: '❧', to: 'works', d: '由记录长出来的东西',
      pages: [['works', '人生作品'], ['capsules', '写给未来的自己'], ['manual', '人生说明书']] }
  ];
  function counts() {
    const s = E.state, ent = s.entries || [];
    const byType = function (t) { return ent.filter(function (e) { return e.type === t; }).length; };
    return {
      entries: ent.length, notes: (s.dailyNotes || []).length, photos: byType('photo'), events: byType('event'),
      ahas: byType('aha'), excerpts: byType('excerpt'), quotes: byType('quote'), lessons: byType('lesson'), ideas: byType('idea'),
      books: (s.books || []).length, read: (s.books || []).filter(function (b) { return b.status === '已读'; }).length,
      persons: (s.persons || []).length, goals: (s.goals || []).length, projects: (s.projects || []).length,
      career: (s.career || []).length, weekly: (s.weeklyReviews || []).length,
      manual: (s.manual || []).length, works: (s.manual || []).filter(function (m) { return m && m.workType; }).length,
      financePlan: (s.financePlan || []).length, financeTx: (s.financeTx || []).length, debts: (s.debts || []).length,
      capsules: (s.capsules || []).length,
      yearEntries: ent.filter(function (e) { return String(e.occurred_at || '').slice(0, 4) === YEAR; }).length
    };
  }
  function sysStats(k) {
    const c = counts();
    if (k === 'record') return [['人生记录', c.entries + ' 条'], ['每日日记', c.notes + ' 篇'], ['照片', c.photos + ' 张'], ['重要事件', c.events + ' 个']];
    if (k === 'mind') return [['啊哈时刻', c.ahas + ' 条'], ['读书摘录', c.excerpts + ' 条'], ['书目', c.books + ' 本'], ['灵感', c.ideas + ' 条']];
    if (k === 'asset') return [['职业证据', c.career + ' 条'], ['人生目标', c.goals + ' 个'], ['说明书', c.manual + ' 章'], ['财务计划', c.financePlan + ' 项']];
    if (k === 'people') return [['人物档案', c.persons + ' 位'], ['人物画像标签', tagCount('关于我·人物画像') + ' 条']];
    if (k === 'plan') return [['人生目标', c.goals + ' 个'], ['在途项目', c.projects + ' 个'], ['周复盘', c.weekly + ' 篇'], ['本年记录', c.yearEntries + ' 条']];
    return [['人生作品', c.works + ' 份'], ['说明书', c.manual + ' 章'], ['未来信件', c.capsules + ' 封']];
  }
  function tagCount(t) { return (E.state.entries || []).filter(function (e) { return (e.tags || []).indexOf(t) >= 0; }).length; }
  function lastActivity() {
    const ent = (E.state.entries || []).filter(function (e) { return e.occurred_at; });
    if (!ent.length) return '';
    return ent.sort(function (a, b) { return String(b.occurred_at).localeCompare(String(a.occurred_at)); })[0].occurred_at.slice(0, 10);
  }

  /* ---------------- 人际关系：按姓名在真实记录里检索（确定性，不是 AI 推断） ---------------- */
  function personLinks() {
    const ent = E.state.entries || [];
    return (E.state.persons || []).map(function (p) {
      const name = String(p.name || '').trim();
      const hits = name ? ent.filter(function (e) {
        return (String(e.title || '') + ' ' + String(e.body || '') + ' ' + (e.tags || []).join(' ')).indexOf(name) >= 0;
      }) : [];
      const dated = hits.filter(function (e) { return e.occurred_at; })
        .sort(function (a, b) { return String(b.occurred_at).localeCompare(String(a.occurred_at)); });
      return { p: p, name: name, hits: hits, last: dated.length ? String(dated[0].occurred_at).slice(0, 10) : '',
        titles: hits.slice(0, 3).map(function (e) { return e.title || String(e.body || '').split('\n')[0].slice(0, 30); }) };
    }).sort(function (a, b) { return b.hits.length - a.hits.length; });
  }
  function planLoop() {
    const goals = E.state.goals || [], ent = E.state.entries || [];
    return goals.map(function (g) {
      const todos = ent.filter(function (e) { return e.type === 'todo' && e.goal_id === g.id; });
      return { g: g, todos: todos.length, done: todos.filter(function (e) { return e.status === 'done'; }).length,
        progress: Number(g.progress == null ? 0 : g.progress) || 0, next: g.next_action || '', tags: g.tags || [] };
    }).sort(function (a, b) { return b.progress - a.progress; });
  }
  function mindTimeline() {
    const m = {};
    (E.state.entries || []).filter(function (e) { return e.type === 'aha'; }).forEach(function (e) {
      const y = String(e.occurred_at || e.created_at || '').slice(0, 4) || '未标日期';
      m[y] = (m[y] || 0) + 1;
    });
    return Object.keys(m).sort().map(function (k) { return [k, m[k]]; });
  }
  function topTags(n) {
    const m = {};
    (E.state.entries || []).forEach(function (e) { (e.tags || []).forEach(function (t) { m[t] = (m[t] || 0) + 1; }); });
    return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n || 10);
  }
  function bars(rows, unit) {
    if (!rows.length) return '<div class="v53-muted">暂无数据</div>';
    const max = Math.max.apply(null, rows.map(function (r) { return r[1]; })) || 1;
    return '<div class="v53-bars">' + rows.map(function (r) {
      return '<div class="v53-bar"><span>' + esc(r[0]) + '</span><i style="width:' + Math.max(3, Math.round(r[1] / max * 100)) + '%"></i><b>' + r[1] + (unit || '') + '</b></div>';
    }).join('') + '</div>';
  }
  function statRow(rows) {
    return '<div class="v53-nums">' + rows.map(function (r) { return '<span><b>' + esc(r[1]) + '</b> ' + esc(r[0]) + '</span>'; }).join('') + '</div>';
  }
  const NOTE = '<div class="v53-note">以上全部由你的真实记录做确定性统计与检索，<b>不是 AI 结论</b>，也不替你做任何价值判断。</div>';

  /* ---------------- 各视图 ---------------- */
  function viewSystems() {
    const c = counts();
    let h = '<div class="v53-lead"><b>六大核心系统</b><span>从「27 个平铺功能页」到「六套属于自己的系统」：每个系统下面有哪些页面、装了多少真实数据。</span></div>';
    h += statRow([['条记录', c.entries], ['篇日记', c.notes], ['本书', c.books], ['位人物', c.persons], ['个目标', c.goals], ['份作品', c.works]]);
    h += '<div class="v53-sysgrid">' + SYSTEMS.map(function (s) {
      return '<div class="v53-sys" data-v53sys="' + s.k + '"><div class="v53-sys-h"><i>' + s.i + '</i><div><b>' + s.n + '</b><span>' + esc(s.d) + '</span></div></div>' +
        '<div class="v53-sys-stats">' + sysStats(s.k).map(function (x) { return '<span>' + esc(x[0]) + ' <b>' + esc(x[1]) + '</b></span>'; }).join('') + '</div>' +
        '<div class="v53-sys-links">' + s.pages.slice(0, 4).map(function (p) { return '<button data-v53go="' + p[0] + '">' + esc(p[1]) + '</button>'; }).join('') + '</div>' +
        '<div class="v53-sys-f">共 ' + s.pages.length + ' 个入口　·　最近记录 ' + esc(lastActivity() || '暂无') + '</div></div>';
    }).join('') + '</div>' + NOTE;
    return h;
  }
  function viewPeople() {
    const links = personLinks(), c = counts();
    let h = '<div class="v53-lead"><b>人际关系 · 真实关联</b><span>按人物档案里的姓名，在你的全部记录中做字面检索；命中多少、最近哪天、哪些标题，都是算出来的。</span></div>';
    h += statRow([['位人物档案', c.persons], ['条人物画像记录', tagCount('关于我·人物画像')], ['条有姓名的命中', links.reduce(function (a, x) { return a + x.hits.length; }, 0)]]);
    h += '<div class="v53-people">' + links.map(function (x, i) {
      const traits = (x.p.traits || []).join(' · ');
      return '<div class="v53-person"><div class="v53-ph"><b>' + esc(x.name) + '</b><span>' + esc(x.p.identity || '未标注身份') + '</span>' +
        '<em>' + x.hits.length + ' 条关联</em></div>' +
        (traits ? '<div class="v53-traits">' + esc(traits) + '</div>' : '') +
        (x.p.why_respect ? '<div class="v53-why">' + esc(String(x.p.why_respect).replace(/\s+/g, ' ').slice(0, 90)) + '</div>' : '') +
        '<div class="v53-pf">最近 ' + esc(x.last || '无日期记录') + (x.titles.length ? '　·　' + esc(x.titles.join(' / ').slice(0, 70)) : '') + '</div>' +
        '<button class="btn ghost sm" data-v53person="' + i + '">在全部记录里查看</button></div>';
    }).join('') + '</div>' + NOTE;
    return h;
  }
  function viewPlan() {
    const loop = planLoop(), c = counts();
    const avg = loop.length ? Math.round(loop.reduce(function (a, x) { return a + x.progress; }, 0) / loop.length) : 0;
    let h = '<div class="v53-lead"><b>人生规划 · 闭环</b><span>目标 → 关联待办 → 周复盘 → 在途项目，把「想过」和「做过」放在同一屏。</span></div>';
    h += statRow([['个目标', c.goals], ['平均进度', avg + '%'], ['篇周复盘', c.weekly], ['个在途项目', c.projects], ['条关联待办', loop.reduce(function (a, x) { return a + x.todos; }, 0)]]);
    h += '<div class="v53-loop">' + loop.map(function (x) {
      return '<div class="v53-goal"><div class="v53-gh"><b>' + esc(x.g.title || '未命名目标') + '</b><em>' + x.progress + '%</em></div>' +
        '<div class="v53-prog"><i style="width:' + Math.min(100, Math.max(2, x.progress)) + '%"></i></div>' +
        '<div class="v53-gf">关联待办 ' + x.todos + ' 条（已完成 ' + x.done + '）　·　' + esc(x.g.status || '') +
        (x.tags.length ? '　·　' + esc(x.tags.join(' / ')) : '') + '</div>' +
        (x.next ? '<div class="v53-next">下一步：' + esc(x.next) + '</div>' : '') +
        '<button class="btn ghost sm" data-v53go="goals">去人生目标</button></div>';
    }).join('') + '</div>';
    h += '<div class="v53-sub">在途项目</div><div class="v53-projects">' + (E.state.projects || []).map(function (p) {
      return '<div class="v53-pj"><b>' + esc(p.name || '') + '</b><span>' + esc(p.status || '') + '　·　' + esc(p.current || '未填当前值') + (p.target ? ' → ' + esc(p.target) : '') + '</span></div>';
    }).join('') + '</div>' + NOTE;
    return h;
  }
  function viewMind() {
    const c = counts();
    let h = '<div class="v53-lead"><b>认知成长 · 想明白的东西</b><span>啊哈、摘录、名言、教训、灵感与书目，按真实类型与年份归位。</span></div>';
    h += statRow([['条啊哈', c.ahas], ['条摘录', c.excerpts], ['条名言', c.quotes], ['条教训', c.lessons], ['条灵感', c.ideas], ['本已读', c.read]]);
    h += '<div class="v53-sub">啊哈时刻按年份</div>' + bars(mindTimeline(), ' 条');
    h += '<div class="v53-sub">最常出现的标签</div>' + bars(topTags(10), ' 次');
    h += '<div class="v53-sub">书架状态</div><div class="v53-books">' + (E.state.books || []).map(function (b) {
      return '<span class="' + (b.status === '已读' ? 'done' : '') + '">' + esc(b.title) + '<i>' + esc(b.status || '未标注') + '</i></span>';
    }).join('') + '</div>' + NOTE;
    return h;
  }
  function viewAsset() {
    const c = counts();
    let h = '<div class="v53-lead"><b>个人资产 · 全景</b><span>能力证据、目标、说明书、财务与项目，攒下来的东西一次看清。</span></div>';
    h += statRow([['条职业证据', c.career], ['个目标', c.goals], ['章说明书', c.manual], ['个在途项目', c.projects], ['项财务计划', c.financePlan], ['笔流水', c.financeTx]]);
    h += '<div class="v53-sub">能力与职业证据</div><div class="v53-career">' + (E.state.career || []).map(function (x) {
      return '<div class="v53-cr"><b>' + esc(x.title || '') + '</b><span>' + esc(x.ability || '') + '</span>' +
        '<em>' + esc(x.type || '') + '</em></div>';
    }).join('') + '</div>' + NOTE;
    return h;
  }
  const VIEWS = [
    { k: 'systems', n: '六大系统', f: viewSystems },
    { k: 'people', n: '人际关系', f: viewPeople },
    { k: 'plan', n: '规划闭环', f: viewPlan },
    { k: 'mind', n: '认知成长', f: viewMind },
    { k: 'asset', n: '资产全景', f: viewAsset }
  ];
  let cur = 'systems';

  function renderSystems() {
    const box = $('#systemsBody'); if (!box) return;
    const c = counts();
    let h = '<div class="page-head"><div><h1>六大系统 · 我的孤本地图</h1>' +
      '<p>' + c.entries + ' 条记录、' + c.notes + ' 篇日记、' + c.books + ' 本书、' + c.persons + ' 位人物 · 六套系统，都是你自己的</p></div></div>';
    h += '<div class="v53-tabs">' + VIEWS.map(function (v) {
      return '<button data-v53tab="' + v.k + '"' + (v.k === cur ? ' class="on"' : '') + '>' + v.n + '</button>';
    }).join('') + '</div><div id="v53Panel"></div>';
    box.innerHTML = h;
    $$('[data-v53tab]', box).forEach(function (b) { b.onclick = function () { cur = b.dataset.v53tab; paint(); }; });
    paint();
  }
  function paint() {
    const box = $('#systemsBody'), panel = $('#v53Panel'); if (!box || !panel) return;
    $$('[data-v53tab]', box).forEach(function (b) { b.classList.toggle('on', b.dataset.v53tab === cur); });
    const v = VIEWS.find(function (x) { return x.k === cur; }) || VIEWS[0];
    panel.innerHTML = v.f();
    $$('[data-v53go]', panel).forEach(function (b) { b.onclick = function () { L.goto(b.dataset.v53go); }; });
    $$('[data-v53sys]', panel).forEach(function (c) { c.onclick = function (e) {
      if (e.target.dataset && e.target.dataset.v53go) return;
      const s = SYSTEMS.find(function (x) { return x.k === c.dataset.v53sys; }); if (s) L.goto(s.to);
    }; });
    $$('[data-v53person]', panel).forEach(function (b) { b.onclick = function () {
      const x = personLinks()[Number(b.dataset.v53person)]; if (!x) return;
      L.goto('all');
      setTimeout(function () { const i = $('#searchInput'); if (i) { i.value = x.name; i.dispatchEvent(new Event('input', { bubbles: true })); } }, 120);
      toast('已在全部记录里检索「' + x.name + '」');
    }; });
  }

  /* ---------------- 注入与注册 ---------------- */
  function inject() {
    const content = $('.content');
    if (content && !$('#page-systems')) {
      const sec = document.createElement('section'); sec.className = 'page'; sec.id = 'page-systems';
      sec.innerHTML = '<div id="systemsBody"></div>'; content.appendChild(sec);
    }
    const nav = $('.nav');
    if (nav && !$('[data-page="systems"]', nav)) {
      const a = document.createElement('a'); a.dataset.page = 'systems';
      a.innerHTML = '<span class="ic">◇</span><span class="tx">六大系统 · 全景</span>';
      const anchor = nav.querySelector('[data-page="copilot"]');
      if (anchor && anchor.nextSibling) nav.insertBefore(a, anchor.nextSibling); else nav.appendChild(a);
      a.onclick = function () { L.goto('systems'); };
    }
  }
  function init() {
    L = window.LifeOS; E = window.Engine; M = window.LifeOSModules;
    if (!L || !E || !M || !M.copilot) return false;
    inject();
    L.PAGE_META.systems = ['六大系统 · 全景', '六套系统里的真实数据与关联，都不是 AI 结论'];
    M.systems = renderSystems;
    window.LifeOSSystems = { counts: counts, personLinks: personLinks, planLoop: planLoop, mindTimeline: mindTimeline, topTags: topTags };
    return true;
  }
  function boot(tries) {
    if (init()) return;
    if (tries < 40) setTimeout(function () { boot(tries + 1); }, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot(0); });
  else boot(0);
})();
