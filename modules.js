/* Life OS · M2/M3 模块页面（16 个）
 * 同源纪律：每个模块只是 Entry 的新 type 或独立实体的新视图，通过 Link 引用，不复制正文。
 * 由 app.js 的 goto / renderAll 通过 window.LifeOSModules 注册表调用。
 */
(function () {
'use strict';
// v5.0.1 修复：无参 IIFE 内不可直接引用 global.AttStore（原会抛 ReferenceError）。
// 与 engine.js / cloudsync.js / attstore.js 的 (function (global) { ... })(window) 约定一致。
const global = window;
window.LifeOSModules = {};
function U() { return window.LifeOS; }
const M = window.LifeOSModules;

/* ============ 通用工具 ============ */
function head(title, desc, actions) {
  return '<div class="page-head"><div><h1>' + title + '</h1><p>' + desc + '</p></div>' +
    '<div class="row">' + (actions || '') + '</div></div>';
}
function esc(s) { return U().esc(s); }
function btn(id, label, cls) { return '<button class="btn ' + (cls || '') + ' sm" data-act="' + id + '">' + label + '</button>'; }
function noData(title, hint, actionLabel, act) {
  return '<div class="empty"><b>' + esc(title) + '</b><br>' + esc(hint) +
    (actionLabel ? '<br><button class="go" data-act="' + act + '">' + esc(actionLabel) + '</button>' : '') + '</div>';
}
function dateOf(e) { return U().E.dayKey(e.occurred_at); }
function entryCard(e, opts) {
  opts = opts || {};
  const L = U(), E = L.E;
  const m = E.TYPE_META[e.type] || { label: e.type, tag: 'gray' };
  const body = (e.body || '').replace(/\n/g, ' ').slice(0, opts.len || 150);
  return '<div class="rec-item" data-entry="' + e.id + '">' +
    '<div class="h"><span class="tag ' + m.tag + '">' + m.label + '</span><b>' + esc(e.title) + '</b>' +
    '<span class="muted">' + esc(dateOf(e)) + '</span></div>' +
    (body ? '<div class="b">' + esc(body) + '</div>' : '') +
    '<div class="m">' + (e.tags || []).slice(0, 4).map(function (t) { return '<span class="tag gray">' + esc(t) + '</span>'; }).join('') +
    (opts.extra || '') + '</div></div>';
}
function bindEntries(box, opts) {
  const L = U();
  L.$$('[data-entry]', box).forEach(function (el) {
    el.onclick = function (ev) {
      if (ev.target.dataset.act) return;
      L.openEditModal(el.dataset.entry);
    };
  });
  if (opts && opts.onAct) {
    L.$$('[data-act]', box).forEach(function (el) { el.onclick = function (ev) { ev.stopPropagation(); opts.onAct(el.dataset.act, el); }; });
  }
}
function sortDesc(arr) { return arr.slice().sort(function (a, b) { return (b.occurred_at || '').localeCompare(a.occurred_at || ''); }); }

/* 通用「新建条目」弹窗：支持各模块扩展字段 */
function addModal(type, cfg) {
  cfg = cfg || {};
  const L = U(), E = L.E;
  const fields = cfg.fields || [];
  const today = E.todayKey();
  let h = '<h3>' + (cfg.title || ('新增 · ' + (E.TYPE_META[type] || {}).label || type)) + '</h3>';
  h += '<div class="field"><label>标题</label><input class="inp" id="amTitle" placeholder="一句话说清"></div>';
  h += '<div class="field"><label>正文（可留空，只写标题也能存）</label><textarea class="inp" id="amBody" style="min-height:100px"></textarea></div>';
  h += '<div class="row"><div class="field grow"><label>发生日期</label><input type="date" class="inp" id="amDate" value="' + today + '"></div>';
  h += '<div class="field grow"><label>标签（逗号分隔）</label><input class="inp" id="amTags" value="' + esc((cfg.tags || []).join('，')) + '"></div></div>';
  fields.forEach(function (f) {
    h += '<div class="field"><label>' + esc(f.label) + '</label>';
    if (f.type === 'select') h += '<select class="inp" id="am_' + f.key + '">' + f.options.map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select>';
    else if (f.type === 'textarea') h += '<textarea class="inp" id="am_' + f.key + '"></textarea>';
    else h += '<input class="inp" id="am_' + f.key + '"' + (f.type === 'date' ? ' type="date"' : '') + ' placeholder="' + esc(f.ph || '') + '">';
    h += '</div>';
  });
  h += '<div class="modal-foot"><button class="btn ghost" id="amCancel">取消</button><button class="btn" id="amSave">保存</button></div>';
  L.modal(h);
  L.$('#amCancel').onclick = L.closeModal;
  L.$('#amSave').onclick = async function () {
    const title = L.$('#amTitle').value.trim(), body = L.$('#amBody').value.trim();
    if (!title && !body) { L.toast('写点什么再保存吧', null, true); return; }
    const patch = {
      title: title || body.split('\n')[0].slice(0, 20),
      occurred_at: L.$('#amDate').value + 'T12:00:00.000Z',
      tags: L.$('#amTags').value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean),
    };
    fields.forEach(function (f) {
      const el = L.$('#am_' + f.key);
      if (el) patch[f.key] = (f.type === 'date' ? el.value : el.value.trim());
    });
    if (cfg.before) cfg.before(patch);
    await E.addEntry(type, body || title, patch);
    L.closeModal(); L.toast('已保存'); L.renderAll();
  };
}
function addBtn(id, label, cfg, type) {
  return '<button class="btn sm" data-act="' + id + '">＋ ' + label + '</button>';
}

/* ============ 1. 啊哈时刻（Topic 认知时间线，不自动合成结论） ============ */
M.ahas = function () {
  const L = U(), E = L.E, box = L.$('#ahasBody');
  const ahas = sortDesc(E.state.entries.filter(function (e) { return e.type === 'aha'; }));
  const topics = E.state.topics || [];
  const byYear = {};
  ahas.forEach(function (a) { const y = (a.occurred_at || '').slice(0, 4); (byYear[y] = byYear[y] || []).push(a); });
  let h = head('啊哈时刻', '想明白的事不被埋在日记里；同一议题按年份排成认知变化线',
    '<button class="btn sm" data-act="addAha">＋ 记一个啊哈</button><button class="btn ghost sm" data-act="addTopic">＋ 新建议题</button>');
  h += '<div class="card" style="margin-bottom:14px"><div class="card-t">认知议题 · 只显示「核心观点 + 年份」，结论由你自己下</div>';
  if (!topics.length) h += noData('还没有议题', '建一个想长期追问的问题');
  else h += '<div class="row">' + topics.map(function (t) {
    const n = E.ahaByTopic(t.id).length;
    return '<button class="btn ghost sm" data-act="topic" data-id="' + t.id + '">' + esc(t.question) + (n ? ' · ' + n : '') + '</button>';
  }).join('') + '</div>';
  h += '</div>';
  Object.keys(byYear).sort().reverse().forEach(function (y) {
    h += '<div style="margin:16px 0 6px;font-size:12px;font-weight:700;color:var(--gold-d)">' + y + ' 年 · ' + byYear[y].length + ' 条</div>';
    h += byYear[y].map(function (e) { return entryCard(e); }).join('');
  });
  if (!ahas.length) h += noData('还没有啊哈记录', '记下今天突然想明白的一件事', '记一个啊哈', 'addAha');
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = function () {
    if (b.dataset.act === 'addAha') L.openQuick('aha');
    if (b.dataset.act === 'topic') showTopic(b.dataset.id);
    if (b.dataset.act === 'addTopic') {
      L.modal('<h3>新建认知议题</h3><div class="field"><label>想长期追问的问题</label><input class="inp" id="tpQ" placeholder="例如：什么才算稳定"></div>' +
        '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="tpSave">保存</button></div>');
      L.$('#mCancel').onclick = L.closeModal;
      L.$('#tpSave').onclick = async function () {
        const q = L.$('#tpQ').value.trim(); if (!q) return;
        await E.saveTopic({ id: E.uid(), question: q, category: '认知成长' });
        L.closeModal(); L.toast('议题已建'); L.renderAll();
      };
    }
  };});
  bindEntries(box);
};
function showTopic(id) {
  const L = U(), E = L.E;
  const t = (E.state.topics || []).find(function (x) { return x.id === id; });
  if (!t) return;
  const list = E.ahaByTopic(id);
  let h = '<h3>认知变化线 · ' + esc(t.question) + '</h3>';
  h += '<p class="muted" style="margin-bottom:12px">按发生年份排列，只显示核心观点 + 年份；系统不替你合成结论。</p>';
  if (!list.length) h += noData('这个议题下还没有啊哈', '可在编辑条目时通过「属于议题」关联');
  else h += list.map(function (e) {
    return '<div class="ev-item"><div class="ev-date">' + (e.occurred_at || '').slice(0, 4) + '</div><div class="ev-body"><b>' + esc(e.title) + '</b><div class="desc">' + esc(e.body.split('\n')[0]) + '</div></div></div>';
  }).join('');
  h += '<div class="modal-foot"><button class="btn ghost" id="mCancel">关闭</button></div>';
  L.modal(h); L.$('#mCancel').onclick = L.closeModal;
}

/* ============ 2. 名言警句 ============ */
M.quotes = function () {
  const L = U(), E = L.E, box = L.$('#quotesBody');
  const qs = E.state.entries.filter(function (e) { return e.type === 'quote'; });
  let h = head('名言警句', '收藏的话能随机回来提醒自己 · 与首页洗牌袋同源',
    '<button class="btn sm" data-act="addQ">＋ 记一条名言</button>');
  h += '<div class="grid g2">' + qs.map(function (e) {
    const lines = (e.body || '').split('\n');
    return '<div class="card"><div class="quote" style="font-size:14px">「' + esc(lines[0]) + '」</div>' +
      '<div class="card-sub">' + esc(lines.slice(1).join(' · ').slice(0, 90)) + '</div>' +
      '<div class="m" style="margin-top:8px">' + (e.tags || []).map(function (t) { return '<span class="tag y">' + esc(t) + '</span>'; }).join('') +
      '<span class="tag gray" style="margin-left:auto" data-entry="' + e.id + '">编辑</span></div></div>';
  }).join('') + '</div>';
  if (!qs.length) h += noData('还没有名言', '快速记一条', '记一条名言', 'addQ');
  box.innerHTML = h;
  L.$$('[data-act="addQ"]', box).forEach(function (b) { b.onclick = function () {
    addModal('quote', { title: '新增名言', tags: ['名言'], fields: [
      { key:'quote_author', label:'作者 / 出处' }, { key:'quote_source', label:'来源（书／视频／聊天）' },
      { key:'quote_cat', label:'分类', type:'select', options:['人生','行动','修心','投资','愿景','未分类'] },
    ]});
  };});
  bindEntries(box);
};

/* ============ 3. 读书档案（Book 实体 + excerpt 同源引用） ============ */
M.books = function () {
  const L = U(), E = L.E, box = L.$('#booksBody');
  const books = E.state.books || [], exs = E.state.entries.filter(function (e) { return e.type === 'excerpt'; });
  let h = head('读书档案', '读过的书、摘录、读后感分开存；摘录引为名言时两处指向同一内容源',
    '<button class="btn sm" data-act="addBook">＋ 新增书</button><button class="btn ghost sm" data-act="addExcerpt">＋ 记摘录</button>');
  h += '<div class="stat-row">' + [['书目', books.length], ['摘录与读后感', exs.length],
    ['已读', books.filter(function (b) { return b.status === '已读'; }).length],
    ['待读', books.filter(function (b) { return b.status === '待读' || b.status === '想读'; }).length]]
    .map(function (x) { return '<div class="stat"><div class="n">' + x[1] + '</div><div class="l">' + x[0] + '</div></div>'; }).join('') + '</div>';
  h += '<div class="grid g2">' + books.map(function (b) {
    const linked = exs.filter(function (e) { return e.book_id === b.id; });
    return '<div class="card"><div class="card-t">' + esc(b.category || '读书') +
      '<span class="lnk">' + esc(b.status || '未分类') + '</span></div>' +
      '<div class="card-big" style="font-size:16px">' + esc(b.title) + '</div>' +
      '<div class="card-sub">' + esc(b.author || '佚名') + (b.rating ? ' · 评分 ' + esc(b.rating) : '') + '</div>' +
      (b.note ? '<div class="card-sub">' + esc(b.note) + '</div>' : '') +
      '<div style="margin-top:9px"><button class="btn ghost sm" data-act="book" data-id="' + b.id + '">查看摘录 ' + linked.length + ' 条</button> ' +
      '<button class="btn ghost sm" data-act="editBook" data-id="' + b.id + '">编辑</button></div></div>';
  }).join('') + '</div>';
  if (!books.length) h += noData('还没有书目', '新增一本正在读的书', '＋ 新增书', 'addBook');
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = function () {
    const act = b.dataset.act, id = b.dataset.id;
    if (act === 'addBook') bookModal();
    if (act === 'editBook') bookModal(id);
    if (act === 'addExcerpt') addModal('excerpt', { title:'新增摘录 / 读后感', tags:['读书摘录'], fields:[
      { key:'book_id', label:'所属书目（可留空）', ph:'书名' },
    ]});
    if (act === 'book') showBook(id);
  };});
};
function bookModal(id) {
  const L = U(), E = L.E;
  const b = id ? (E.state.books || []).find(function (x) { return x.id === id; }) : null;
  L.modal('<h3>' + (b ? '编辑书目' : '新增书目') + '</h3>' +
    '<div class="field"><label>书名</label><input class="inp" id="bkTitle" value="' + esc(b ? b.title : '') + '"></div>' +
    '<div class="row"><div class="field grow"><label>作者</label><input class="inp" id="bkAuthor" value="' + esc(b ? b.author : '') + '"></div>' +
    '<div class="field grow"><label>分类</label><input class="inp" id="bkCat" value="' + esc(b ? b.category : '') + '"></div></div>' +
    '<div class="row"><div class="field grow"><label>状态</label><select class="inp" id="bkStatus"><option>待读</option><option>在读</option><option>已读</option><option>弃读</option></select></div>' +
    '<div class="field grow"><label>评分</label><input class="inp" id="bkRating" value="' + esc(b ? b.rating : '') + '"></div></div>' +
    '<div class="field"><label>一句话备注</label><input class="inp" id="bkNote" value="' + esc(b ? b.note : '') + '"></div>' +
    '<div class="modal-foot">' + (b ? '<button class="btn danger sm" id="bkDel">删除</button>' : '') +
    '<button class="btn ghost" id="mCancel">取消</button><button class="btn" id="bkSave">保存</button></div>');
  if (b) L.$('#bkStatus').value = b.status || '待读';
  L.$('#mCancel').onclick = L.closeModal;
  L.$('#bkSave').onclick = async function () {
    const obj = Object.assign({}, b || { id: E.uid(), start_at:'', end_at:'', linked_entries: [] }, {
      title: L.$('#bkTitle').value.trim(), author: L.$('#bkAuthor').value.trim(),
      category: L.$('#bkCat').value.trim(), status: L.$('#bkStatus').value,
      rating: L.$('#bkRating').value.trim(), note: L.$('#bkNote').value.trim(),
    });
    if (!obj.title) return;
    await E.saveBook(obj); L.closeModal(); L.toast('已保存'); L.renderAll();
  };
  if (b) L.$('#bkDel').onclick = async function () { await E.removeFrom('books', b.id); L.closeModal(); L.toast('已删除'); L.renderAll(); };
}
function showBook(id) {
  const L = U(), E = L.E;
  const b = (E.state.books || []).find(function (x) { return x.id === id; });
  const list = E.state.entries.filter(function (e) { return e.type === 'excerpt' && e.book_id === id; });
  let h = '<h3>' + esc(b.title) + ' · 摘录与读后感</h3>';
  h += list.length ? list.map(function (e) { return entryCard(e); }).join('') : noData('这本书还没有摘录', '在读书档案里点「记摘录」');
  h += '<div class="modal-foot"><button class="btn ghost" id="mCancel">关闭</button></div>';
  L.modal(h); L.$('#mCancel').onclick = L.closeModal;
  L.$$('[data-entry]', L.$('#modalBox')).forEach(function (el) { el.onclick = function () { L.closeModal(); L.openEditModal(el.dataset.entry); }; });
}

/* ============ 4. 灵感收集箱（转化保留原条目 + Link） ============ */
M.ideas = function () {
  const L = U(), E = L.E, box = L.$('#ideasBody');
  const all = E.state.entries.filter(function (e) { return e.type === 'idea'; });
  const cur = box.dataset.state || '未整理';
  const list = sortDesc(all.filter(function (e) { return (e.idea_state || '未整理') === cur; }));
  let h = head('灵感收集箱', '临时想法先收进来，之后再整理或转化；转化后原灵感仍在箱内并标记「已转化」',
    '<button class="btn sm" data-act="addIdea">＋ 记一个想法</button>');
  h += '<div class="filter-bar">' + ['未整理','已整理','已转化'].map(function (s) {
    const n = all.filter(function (e) { return (e.idea_state || '未整理') === s; }).length;
    return '<button class="btn ' + (cur === s ? '' : 'ghost') + ' sm" data-act="state" data-s="' + s + '">' + s + ' ' + n + '</button>';
  }).join('') + '<span class="muted">共 ' + all.length + ' 条</span></div>';
  h += list.map(function (e) {
    return entryCard(e, { extra: '<span style="margin-left:auto;display:flex;gap:4px">' +
      '<button class="btn ghost sm" data-act="toTodo" data-id="' + e.id + '">转待办</button>' +
      '<button class="btn ghost sm" data-act="toEvent" data-id="' + e.id + '">转事件</button>' +
      '<button class="btn ghost sm" data-act="markIdea" data-id="' + e.id + '">标已整理</button></span>' });
  }).join('') || noData('这个状态下还没有灵感', '换个状态看看，或记一个新想法', '＋ 记一个想法', 'addIdea');
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = async function (ev) {
    ev.stopPropagation();
    const act = b.dataset.act;
    if (act === 'state') { box.dataset.state = b.dataset.s; M.ideas(); }
    if (act === 'addIdea') L.openQuick('idea');
    if (act === 'toTodo' || act === 'toEvent') {
      await E.convertIdea(b.dataset.id, act === 'toTodo' ? 'todo' : 'event');
      L.toast('已转化，原灵感保留并标记「已转化」'); L.renderAll();
    }
    if (act === 'markIdea') { await E.updateEntry(b.dataset.id, { idea_state: '已整理' }); L.toast('已标记'); L.renderAll(); }
  };});
  bindEntries(box);
};

/* ============ 5. 遗憾与教训（复查日期 / 到期提醒） ============ */
M.lessons = function () {
  const L = U(), E = L.E, box = L.$('#lessonsBody');
  const list = E.state.entries.filter(function (e) { return e.type === 'lesson'; });
  const due = list.filter(function (e) { return e.review_at && e.review_at <= E.todayKey() && e.lesson_state !== '已处理'; });
  let h = head('遗憾与教训', '错在哪、为什么、下次怎么避；可设复查日期，到期在首页提示',
    '<button class="btn sm" data-act="addLesson">＋ 记一条教训</button>');
  if (due.length) h += '<div class="draft-banner" style="margin-bottom:14px"><span>⏰ 有 <b>' + due.length + '</b> 条教训该复查了</span><button class="btn gold sm" data-act="showDue">查看</button></div>';
  h += '<div class="stat-row">' + [['全部教训', list.length], ['待复查', list.filter(function (e) { return e.lesson_state !== '已处理'; }).length],
    ['已处理', list.filter(function (e) { return e.lesson_state === '已处理'; }).length], ['到期', due.length]]
    .map(function (x) { return '<div class="stat"><div class="n">' + x[1] + '</div><div class="l">' + x[0] + '</div></div>'; }).join('') + '</div>';
  h += list.map(function (e) {
    return entryCard(e, { extra: '<span class="tag ' + (e.lesson_state === '已处理' ? 'g' : 'y') + '">' + esc(e.lesson_state || '待复查') + '</span>' +
      (e.review_at ? '<span class="tag gray">复查 ' + esc(e.review_at) + '</span>' : '') +
      '<span style="margin-left:auto"><button class="btn ghost sm" data-act="setReview" data-id="' + e.id + '">设复查日</button> ' +
      '<button class="btn ghost sm" data-act="doneLesson" data-id="' + e.id + '">标已处理</button></span>' });
  }).join('') || noData('还没有教训记录', '把一次错题沉淀成可复查的一条', '＋ 记一条教训', 'addLesson');
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = async function (ev) {
    ev.stopPropagation(); const act = b.dataset.act, id = b.dataset.id;
    if (act === 'addLesson') addModal('lesson', { title:'记一条遗憾与教训', tags:['遗憾与教训'], fields:[
      { key:'lesson_cat', label:'分类', type:'select', options:['高频错题','最大长期模式','总开关','副业收敛','人际资产','精神骨架','其他'] },
      { key:'review_at', label:'复查日期（到期提醒）', type:'date' },
      { key:'lesson_state', label:'状态', type:'select', options:['待复查','已处理'] },
    ]});
    if (act === 'setReview') {
      const e = E.getEntry(id);
      L.modal('<h3>设置复查日期</h3><div class="field"><label>复查日期</label><input type="date" class="inp" id="rvDate" value="' + esc(e.review_at || '') + '"></div>' +
        '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="rvSave">保存</button></div>');
      L.$('#mCancel').onclick = L.closeModal;
      L.$('#rvSave').onclick = async function () { await E.updateEntry(id, { review_at: L.$('#rvDate').value }); L.closeModal(); L.toast('已设置'); L.renderAll(); };
    }
    if (act === 'doneLesson') { await E.updateEntry(id, { lesson_state: '已处理' }); L.toast('已标记，不再提醒'); L.renderAll(); }
    if (act === 'showDue') L.toast(due.map(function (e) { return e.title; }).join(' / '));
  };});
  bindEntries(box);
};

/* ============ 6. 决策档案（预期回填日 / 待回填列表） ============ */
M.decisions = function () {
  const L = U(), E = L.E, box = L.$('#decisionsBody');
  const list = E.state.entries.filter(function (e) { return e.type === 'decision'; });
  const pending = list.filter(function (e) { return e.expect_at && e.expect_at <= E.todayKey() && !e.actual_result; });
  let h = head('决策档案', '重大决定留住当时的判断依据，事后能验对错；「实际结果」允许留空，回填后才算闭环',
    '<button class="btn sm" data-act="addDecision">＋ 新建决策</button>');
  if (pending.length) h += '<div class="draft-banner" style="margin-bottom:14px"><span>📌 待回填列表：<b>' + pending.length + '</b> 条决策到了预期回填日</span></div>';
  h += '<div class="stat-row">' + [['决策总数', list.length], ['已闭环', list.filter(function (e) { return e.actual_result; }).length],
    ['待回填', pending.length], ['未设预期', list.filter(function (e) { return !e.expect_at; }).length]]
    .map(function (x) { return '<div class="stat"><div class="n">' + x[1] + '</div><div class="l">' + x[0] + '</div></div>'; }).join('') + '</div>';
  h += list.map(function (e) {
    return entryCard(e, { extra: '<span class="tag ' + (e.actual_result ? 'g' : 'y') + '">' + (e.actual_result ? '已闭环' : '待回填') + '</span>' +
      (e.expect_at ? '<span class="tag gray">预期 ' + esc(e.expect_at) + '</span>' : '') +
      '<span style="margin-left:auto"><button class="btn ghost sm" data-act="fillDecision" data-id="' + e.id + '">回填实际结果</button></span>' });
  }).join('') || noData('还没有决策档案', '把一次重大决定连同当时的判断依据存下来', '＋ 新建决策', 'addDecision');
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = function (ev) {
    ev.stopPropagation(); const act = b.dataset.act, id = b.dataset.id;
    if (act === 'addDecision') addModal('decision', { title:'新建决策档案', tags:['决策档案'], fields:[
      { key:'options', label:'当时可选方案', type:'textarea' },
      { key:'basis', label:'判断依据', type:'textarea' },
      { key:'expected', label:'预期结果', type:'textarea' },
      { key:'expect_at', label:'预期回填日', type:'date' },
      { key:'actual_result', label:'实际结果（可留空，后补才算闭环）', type:'textarea' },
    ]});
    if (act === 'fillDecision') {
      const e = E.getEntry(id);
      L.modal('<h3>回填实际结果 · ' + esc(e.title) + '</h3><div class="field"><label>实际结果</label><textarea class="inp" id="dcActual">' + esc(e.actual_result || '') + '</textarea></div>' +
        '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="dcSave">保存并闭环</button></div>');
      L.$('#mCancel').onclick = L.closeModal;
      L.$('#dcSave').onclick = async function () { await E.updateEntry(id, { actual_result: L.$('#dcActual').value.trim() }); L.closeModal(); L.toast('已回填，决策闭环'); L.renderAll(); };
    }
  };});
  bindEntries(box);
};

/* ============ 7. 习惯追踪（每周 N 次，独立计数） ============ */
M.habits = function () {
  const L = U(), E = L.E, box = L.$('#habitsBody');
  const habits = E.state.habits || [];
  const wk = E.habitWeekDone(habits[0] ? habits[0].id : '');
  const days = [];
  for (let i = 0; i < 7; i++) days.push(E.shiftDay(wk.monday, i));
  let h = head('习惯追踪', '支持「每周 N 次」；打卡与日记连续天数是两套独立计数，互不影响',
    '<button class="btn sm" data-act="addHabit">＋ 新建习惯</button>');
  h += '<div class="card" style="margin-bottom:14px"><div class="card-t">本周打卡 · ' + esc(wk.monday) + ' 起' +
    '<span class="lnk">同一天同习惯不重复打卡</span></div>';
  if (!habits.length) h += noData('还没有习惯', '新建一个每周 N 次的习惯', '＋ 新建习惯', 'addHabit');
  else {
    h += '<div class="hb-grid"><div class="hb-row hb-head"><div class="hb-name">习惯</div>' +
      days.map(function (d) { return '<div class="hb-cell">周' + '一二三四五六日'[(E.parseDay(d).getDay()+6)%7] + '<br><span>' + d.slice(5) + '</span></div>'; }).join('') +
      '<div class="hb-sum">本周</div></div>';
    habits.forEach(function (hb) {
      const info = E.habitWeekDone(hb.id);
      const ok = info.done >= info.target;
      h += '<div class="hb-row"><div class="hb-name"><b>' + esc(hb.name) + '</b><small>目标 ' + info.target + ' 次/周</small></div>' +
        days.map(function (d) {
          const done = E.state.entries.some(function (e) { return e.type === 'habit_log' && e.habit_id === hb.id && E.dayKey(e.occurred_at) === d; });
          return '<div class="hb-cell"><span class="hb-dot ' + (done ? 'on' : '') + '" data-act="log" data-id="' + hb.id + '" data-d="' + d + '">' + (done ? '✓' : '·') + '</span></div>';
        }).join('') +
        '<div class="hb-sum ' + (ok ? 'ok' : '') + '" data-act="log" data-id="' + hb.id + '">' + info.done + '/' + info.target + '</div></div>';
    });
    h += '</div><div class="muted" style="margin-top:9px">点圆点即可补打卡；达到目标次数后不再额外奖励，仅显示达标。</div>';
  }
  h += '</div>';
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = async function () {
    if (b.dataset.act === 'addHabit') habitModal();
    if (b.dataset.act === 'log') {
      const r = await E.logHabit(b.dataset.id, b.dataset.d);
      L.toast(r ? '打卡成功' : '这天已经打过卡了', null, !r);
      L.renderAll();
    }
  };});
};
function habitModal() {
  const L = U(), E = L.E;
  L.modal('<h3>新建习惯</h3><div class="field"><label>习惯名（写成可触发动作）</label><input class="inp" id="hbName" placeholder="例如：22:30 手机出卧室"></div>' +
    '<div class="row"><div class="field grow"><label>每周目标次数</label><input type="number" class="inp" id="hbFreq" value="7" min="1" max="7"></div>' +
    '<div class="field grow"><label>备注</label><input class="inp" id="hbNote"></div></div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="hbSave">保存</button></div>');
  L.$('#mCancel').onclick = L.closeModal;
  L.$('#hbSave').onclick = async function () {
    const n = L.$('#hbName').value.trim(); if (!n) return;
    await E.saveHabit({ id: E.uid(), name: n, target_freq: +L.$('#hbFreq').value || 7,
      active: true, effective_range: '', note: L.$('#hbNote').value.trim(), baseline_done: 0 });
    L.closeModal(); L.toast('已保存'); L.renderAll();
  };
}

/* ============ 8. 人物档案（6 类身份 + 榜样清单去重） ============ */
M.people = function () {
  const L = U(), E = L.E, box = L.$('#peopleBody');
  const ps = E.state.persons || [], cur = box.dataset.idt || '';
  const list = cur ? ps.filter(function (p) { return p.identity === cur; }) : ps;
  const traitMap = {};
  ps.forEach(function (p) { (p.traits || []).forEach(function (t) { if (!t) return; (traitMap[t] = traitMap[t] || []).push(p.name); }); });
  let h = head('人物档案', '认可的人留下可复用的品质 · 6 类身份枚举',
    '<button class="btn sm" data-act="addPerson">＋ 新增人物</button>');
  h += '<div class="filter-bar"><button class="btn ' + (!cur ? '' : 'ghost') + ' sm" data-act="idt" data-v="">全部 ' + ps.length + '</button>' +
    E.PERSON_IDENTITIES.map(function (i) { return '<button class="btn ' + (cur === i ? '' : 'ghost') + ' sm" data-act="idt" data-v="' + esc(i) + '">' + esc(i) + '</button>'; }).join('') + '</div>';
  h += '<div class="card" style="margin-bottom:14px"><div class="card-t">榜样清单 · 不同人物的可学品质汇总去重，每条可反查来源</div>';
  const traits = Object.keys(traitMap);
  h += traits.length ? '<div class="row">' + traits.map(function (t) {
    return '<span class="tag y" title="' + esc(traitMap[t].join('、')) + '">' + esc(t) + ' <span style="opacity:.7">← ' + esc(traitMap[t].join('/')) + '</span></span>';
  }).join('') + '</div>' : noData('还没有品质标签', '编辑人物时填写可学品质');
  h += '</div>';
  h += '<div class="grid g2">' + list.map(function (p) {
    return '<div class="card"><div class="card-t">' + esc(p.identity || p.role_type) + '<span class="lnk">' + esc(p.role_type) + '</span></div>' +
      '<div class="card-big" style="font-size:16px">' + esc(p.name) + '</div>' +
      '<div class="card-sub">' + esc(p.why_respect) + '</div>' +
      (p.summary ? '<div class="card-sub">' + esc(p.summary) + '</div>' : '') +
      '<div style="margin-top:9px"><button class="btn ghost sm" data-act="editPerson" data-id="' + p.id + '">编辑</button></div></div>';
  }).join('') + '</div>';
  if (!list.length) h += noData('这一类还没有人物', '新增一位', '＋ 新增人物', 'addPerson');
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = function () {
    const a = b.dataset.act;
    if (a === 'idt') { box.dataset.idt = b.dataset.v; M.people(); }
    if (a === 'addPerson') personModal();
    if (a === 'editPerson') personModal(b.dataset.id);
  };});
};
function personModal(id) {
  const L = U(), E = L.E;
  const p = id ? (E.state.persons || []).find(function (x) { return x.id === id; }) : null;
  L.modal('<h3>' + (p ? '编辑人物' : '新增人物') + '</h3>' +
    '<div class="row"><div class="field grow"><label>姓名 / 称呼</label><input class="inp" id="psName" value="' + esc(p ? p.name : '') + '"></div>' +
    '<div class="field grow"><label>关系</label><input class="inp" id="psRole" value="' + esc(p ? p.role_type : '') + '"></div></div>' +
    '<div class="field"><label>身份分类</label><select class="inp" id="psIdt">' + E.PERSON_IDENTITIES.map(function (i) { return '<option ' + (p && p.identity === i ? 'selected' : '') + '>' + esc(i) + '</option>'; }).join('') + '</select></div>' +
    '<div class="field"><label>为何认可</label><textarea class="inp" id="psWhy">' + esc(p ? p.why_respect : '') + '</textarea></div>' +
    '<div class="field"><label>可学品质（逗号分隔，供榜样清单去重）</label><input class="inp" id="psTraits" value="' + esc(p ? (p.traits || []).join('，') : '') + '"></div>' +
    '<div class="field"><label>共同经历 / 备注</label><input class="inp" id="psSum" value="' + esc(p ? p.summary : '') + '"></div>' +
    '<div class="modal-foot">' + (p ? '<button class="btn danger sm" id="psDel">删除</button>' : '') +
    '<button class="btn ghost" id="mCancel">取消</button><button class="btn" id="psSave">保存</button></div>');
  L.$('#mCancel').onclick = L.closeModal;
  L.$('#psSave').onclick = async function () {
    const obj = Object.assign({}, p || { id: E.uid(), quotes: [], learn_target: '', links: [] }, {
      name: L.$('#psName').value.trim(), role_type: L.$('#psRole').value.trim(),
      identity: L.$('#psIdt').value, why_respect: L.$('#psWhy').value.trim(),
      traits: L.$('#psTraits').value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean),
      summary: L.$('#psSum').value.trim(),
    });
    if (!obj.name) return;
    await E.upsert('persons', obj); L.closeModal(); L.toast('已保存'); L.renderAll();
  };
  if (p) L.$('#psDel').onclick = async function () { await E.removeFrom('persons', p.id); L.closeModal(); L.toast('已删除'); L.renderAll(); };
}

/* ============ 9. 人际关系档案（共用同一 Person，交往记录引用 Entry） ============ */
M.relations = function () {
  const L = U(), E = L.E, box = L.$('#relationsBody');
  const ps = E.state.persons || [];
  const relLinks = (E.state.links || []).filter(function (l) { return l.relation === '关联人物'; });
  let h = head('人际关系档案', '与人物档案共用同一 Person，不重复建档；交往记录引用条目，两边同步可见',
    '<button class="btn sm" data-act="addRel">＋ 记一条交往</button>');
  h += '<div class="stat-row">' + [['重要的人', ps.length], ['交往记录', relLinks.length],
    ['关系类型', new Set(ps.map(function (p) { return p.role_type; })).size], ['数据来源', '同一 Person']]
    .map(function (x) { return '<div class="stat"><div class="n">' + x[1] + '</div><div class="l">' + x[0] + '</div></div>'; }).join('') + '</div>';
  h += '<div class="grid g2">' + ps.map(function (p) {
    const meet = relLinks.filter(function (l) { return l.to_id === p.id; });
    return '<div class="card"><div class="card-t">' + esc(p.role_type) + '<span class="lnk">来自人物档案</span></div>' +
      '<div class="card-big" style="font-size:16px">' + esc(p.name) + '</div>' +
      '<div class="card-sub">' + esc(p.summary || p.why_respect) + '</div>' +
      '<div class="card-sub">交往记录 ' + meet.length + ' 条</div>' +
      '<div style="margin-top:8px"><button class="btn ghost sm" data-act="meet" data-id="' + p.id + '">查看 / 添加交往</button></div></div>';
  }).join('') + '</div>';
  if (!ps.length) h += noData('还没有人物', '先去人物档案新增');
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = function () {
    if (b.dataset.act === 'addRel') { L.$('#relationsBody').dataset.person = ''; relationModal(); }
    if (b.dataset.act === 'meet') relationModal(b.dataset.id);
  };});
};
function relationModal(pid) {
  const L = U(), E = L.E, ps = E.state.persons || [];
  L.modal('<h3>交往记录</h3><div class="field"><label>人物（与人物档案共用）</label><select class="inp" id="rlPerson">' +
    ps.map(function (p) { return '<option value="' + p.id + '" ' + (pid === p.id ? 'selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></div>' +
    '<div class="field"><label>发生了什么 / 值得感谢的事</label><textarea class="inp" id="rlBody"></textarea></div>' +
    '<div class="row"><div class="field grow"><label>日期</label><input type="date" class="inp" id="rlDate" value="' + E.todayKey() + '"></div></div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">关闭</button><button class="btn" id="rlSave">保存记录</button></div>');
  L.$('#mCancel').onclick = L.closeModal;
  L.$('#rlSave').onclick = async function () {
    const body = L.$('#rlBody').value.trim(); if (!body) return;
    const e = await E.addEntry('idea', body, { occurred_at: L.$('#rlDate').value + 'T12:00:00.000Z', tags: ['交往记录'] });
    await E.addLink(e.id, L.$('#rlPerson').value, '关联人物');
    L.closeModal(); L.toast('已保存，人物档案同样可见'); L.renderAll();
  };
}

/* ============ 10. 年度总结与复盘（12 项查询草稿，可下钻） ============ */
M.review = function () {
  const L = U(), E = L.E, box = L.$('#reviewBody');
  const year = +(box.dataset.year || new Date().getFullYear());
  const draft = E.reviewDraft(year);
  const years = [];
  E.state.entries.forEach(function (e) { const y = +((e.occurred_at || '').slice(0, 4)); if (y && years.indexOf(y) < 0) years.push(y); });
  [new Date().getFullYear(), 2026, 2025].forEach(function (y) { if (years.indexOf(y) < 0) years.push(y); });
  years.sort(function (a, b) { return b - a; });
  let h = head('年度总结与复盘', '12 项草稿全部由查询生成，每条可下钻到原始条目；查不到就写「本年度没有相关记录」，绝不编造');
  h += '<div class="filter-bar"><select class="inp" id="rvYear" style="width:auto;padding:7px 9px">' +
    years.map(function (y) { return '<option ' + (y === year ? 'selected' : '') + '>' + y + '</option>'; }).join('') + '</select>' +
    '<span class="tag y">草稿 · 非模型生成</span></div>';
  h += '<div class="grid g2">' + draft.map(function (d, i) {
    return '<div class="card"><div class="card-t">' + (i + 1) + '. ' + esc(d.name) +
      '<span class="lnk">' + (d.empty ? '本年度没有相关记录' : d.items.length + ' 条候选') + '</span></div>' +
      (d.empty ? '<div class="muted">本年度没有相关记录（系统不会替你补写）</div>' :
        d.items.map(function (it) {
          return '<div class="todo-item"><span class="tx" data-act="drill" data-id="' + esc(it.id) + '" data-kind="' + it.kind + '">' + esc(it.title) + '</span><span class="muted">↗</span></div>';
        }).join('')) + '</div>';
  }).join('') + '</div>';
  box.innerHTML = h;
  L.$('#rvYear').onchange = function () { box.dataset.year = L.$('#rvYear').value; M.review(); };
  L.$$('[data-act="drill"]', box).forEach(function (el) { el.onclick = function () {
    if (el.dataset.kind === 'entry') L.openEditModal(el.dataset.id);
    else if (el.dataset.kind === 'person') L.toast('来自人物档案：' + el.textContent);
    else L.goto('goals');
  };});
};

/* ============ 11. 人生说明书（10 章独立编辑 + 版本历史） ============ */
M.manual = function () {
  const L = U(), E = L.E, box = L.$('#manualBody');
  const list = E.state.manual || [];
  let h = head('人生说明书', '10 章各自独立编辑、随时更新；保留修改历史与日期，可回看自己的变化');
  h += '<div class="grid g2">' + (E.MANUAL_CHAPTERS || []).map(function (ch, i) {
    const m = list.find(function (x) { return x.chapter === ch; }) || { id:'', content:'', source:'', history:[] };
    return '<div class="card"><div class="card-t">' + (i + 1) + '. ' + esc(ch) +
      '<span class="lnk">' + esc(m.updated_at ? m.updated_at.slice(0, 10) : '未编辑') + '</span></div>' +
      '<div class="muted" style="white-space:pre-wrap;max-height:110px;overflow:hidden">' + esc((m.content || '这一章还没有内容').slice(0, 300)) + '</div>' +
      '<div class="card-sub">' + esc(m.source || '') + ' · 历史 ' + (m.history || []).length + ' 版</div>' +
      '<div style="margin-top:8px"><button class="btn ghost sm" data-act="chapter" data-ch="' + esc(ch) + '">编辑 / 看历史</button></div></div>';
  }).join('') + '</div>';
  box.innerHTML = h;
  L.$$('[data-act="chapter"]', box).forEach(function (b) { b.onclick = function () { manualModal(b.dataset.ch); }; });
};
function manualModal(ch) {
  const L = U(), E = L.E;
  const m = (E.state.manual || []).find(function (x) { return x.chapter === ch; }) ||
    { id: E.uid(), chapter: ch, content: '', source: '人工撰写', updated_at: '', history: [] };
  L.modal('<h3>人生说明书 · ' + esc(ch) + '</h3>' +
    '<div class="field"><label>本章内容（独立编辑，保存后旧版进入历史）</label><textarea class="inp" id="mnBody" style="min-height:180px">' + esc(m.content || '') + '</textarea></div>' +
    '<div class="card" style="background:var(--sage-ll);border:none"><div class="card-t">版本历史</div>' +
    ((m.history || []).length ? (m.history).slice().reverse().map(function (x) {
      return '<div class="muted">· ' + esc(x.at.slice(0, 10)) + '　' + esc((x.content || '').slice(0, 60)) + '</div>';
    }).join('') : '<div class="muted">还没有历史版本</div>') + '</div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="mnSave">保存这一章</button></div>');
  L.$('#mCancel').onclick = L.closeModal;
  L.$('#mnSave').onclick = async function () {
    const c = L.$('#mnBody').value;
    const hist = (m.history || []).slice();
    if (m.content && m.content !== c) hist.push({ at: m.updated_at || E.nowIso(), content: m.content });
    await E.saveManual(Object.assign({}, m, { content: c, updated_at: E.nowIso(), history: hist }));
    L.closeModal(); L.toast('已保存，旧版已入历史'); L.renderAll();
  };
}

/* ============ 12. 写给未来的自己（时间胶囊锁定） ============ */
M.capsules = function () {
  const L = U(), E = L.E, box = L.$('#capsulesBody');
  const cs = E.state.capsules || [];
  let h = head('写给未来的自己', '解锁前正文不可见、不可搜索、不进任何统计；唯一判据是本地时间 ≥ 解锁时间',
    '<button class="btn sm" data-act="addCap">＋ 写一封给未来的信</button>');
  h += '<div class="card" style="margin-bottom:14px"><div class="card-t">时间胶囊 ' + cs.length + ' 封' +
    '<span class="lnk">列表只显示标题与解锁日期</span></div>';
  h += cs.length ? cs.map(function (c) {
    const locked = E.capsuleLocked(c);
    return '<div class="ev-item"><div class="ev-date">' + esc(c.open_at) + '</div><div class="ev-body">' +
      '<div class="row"><b>' + (locked ? '🔒 ' : '✉ ') + esc(c.title) + '</b><span class="tag ' + (locked ? 'y' : 'g') + '">' + (locked ? '未解锁' : '已解锁') + '</span>' +
      (locked ? '' : '<button class="btn ghost sm" data-act="openCap" data-id="' + c.id + '" style="margin-left:auto">读这封信</button>') + '</div>' +
      '<div class="desc">' + (locked ? '正文不可见 · 不进检索与统计' : esc((E.getEntry(c.payload_entry_id) || {}).title || '')) + '</div></div></div>';
  }).join('') : noData('还没有时间胶囊', '给一年后、五年后或四十岁的自己写封信', '＋ 写一封', 'addCap');
  h += '</div>';
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = function () {
    if (b.dataset.act === 'addCap') capModal();
    if (b.dataset.act === 'openCap') {
      const c = cs.find(function (x) { return x.id === b.dataset.id; });
      const e = E.getEntry(c.payload_entry_id);
      L.modal('<h3>✉ ' + esc(c.title) + '</h3><div style="white-space:pre-wrap;line-height:1.8">' + esc(e ? e.body : '') + '</div>' +
        '<div class="card-sub">解锁于 ' + esc(c.open_at) + ' · 致 ' + esc(c.addressee || '未来的自己') + '</div>' +
        '<div class="modal-foot"><button class="btn ghost" id="mCancel">关闭</button></div>');
      L.$('#mCancel').onclick = L.closeModal;
    }
  };});
};
function capModal() {
  const L = U(), E = L.E;
  const future = E.shiftDay(E.todayKey(), 365);
  L.modal('<h3>写给未来的自己</h3>' +
    '<div class="field"><label>标题</label><input class="inp" id="cpTitle" placeholder="给一年后的自己"></div>' +
    '<div class="field"><label>信的内容（解锁前不可见、不可搜索）</label><textarea class="inp" id="cpBody" style="min-height:170px"></textarea></div>' +
    '<div class="row"><div class="field grow"><label>解锁日期</label><input type="date" class="inp" id="cpOpen" value="' + future + '"></div>' +
    '<div class="field grow"><label>称谓对象</label><select class="inp" id="cpTo"><option>一年后</option><option>五年后</option><option>十年后</option><option>四十岁</option></select></div></div>' +
    '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn" id="cpSave">封存</button></div>');
  L.$('#mCancel').onclick = L.closeModal;
  L.$('#cpSave').onclick = async function () {
    const title = L.$('#cpTitle').value.trim(), body = L.$('#cpBody').value.trim();
    if (!body) { L.toast('信的内容不能为空', null, true); return; }
    const e = await E.addEntry('diary', body, { title: title || '给未来的信', tags: ['时间胶囊'], visibility: 'private' });
    await E.saveCapsule({ id: E.uid(), title: title || '给未来的信', open_at: L.$('#cpOpen').value,
      payload_entry_id: e.id, locked: true, addressee: L.$('#cpTo').value, created_at: E.nowIso() });
    L.closeModal(); L.toast('已封存，到期自动解锁'); L.renderAll();
  };
}

/* ============ 13. 旅行足迹（城市清单 + 时间轴，不做地图） ============ */
M.travel = function () {
  const L = U(), E = L.E, box = L.$('#travelBody');
  const all = E.state.entries.filter(function (e) { return e.type === 'travel' || (e.tags || []).indexOf('旅行足迹') >= 0; });
  const year = box.dataset.year || '';
  const list = sortDesc(year ? all.filter(function (e) { return (e.occurred_at || '').slice(0, 4) === year; }) : all);
  const years = Array.from(new Set(all.map(function (e) { return (e.occurred_at || '').slice(0, 4); }))).sort().reverse();
  let h = head('旅行足迹', '不做地图展示，用城市清单 + 时间轴 + 照片墙表达；按年份切换看该年去过的城市',
    '<button class="btn sm" data-act="addTravel">＋ 记一段旅程</button>');
  h += '<div class="filter-bar"><button class="btn ' + (!year ? '' : 'ghost') + ' sm" data-act="yr" data-v="">全部</button>' +
    years.map(function (y) { return '<button class="btn ' + (year === y ? '' : 'ghost') + ' sm" data-act="yr" data-v="' + y + '">' + y + '</button>'; }).join('') +
    '<span class="muted">共 ' + all.length + ' 段旅程 · ' + new Set(list.map(function (e) { return e.city || e.title; })).size + ' 个城市</span></div>';
  h += list.length ? list.map(function (e) { return entryCard(e, { extra: (e.city ? '<span class="tag g">📍 ' + esc(e.city) + '</span>' : '') }); }).join('')
    : noData('这一年还没有旅行记录', '记一段去过的城市与当时的感受', '＋ 记一段旅程', 'addTravel');
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = function (ev) {
    ev.stopPropagation();
    if (b.dataset.act === 'yr') { box.dataset.year = b.dataset.v; M.travel(); }
    if (b.dataset.act === 'addTravel') addModal('travel', { title:'记一段旅程', tags:['旅行足迹'], fields:[
      { key:'city', label:'城市 / 国家' }, { key:'with_whom', label:'同行人' }, { key:'feeling', label:'当时感受', type:'textarea' },
    ]});
  };});
  bindEntries(box);
};

/* ============ 14. 财务里程碑（只记里程碑，金额不默认导出） ============ */
M.finance = function () {
  const L = U(), E = L.E, box = L.$('#financeBody');
  const all = E.state.entries.filter(function (e) { return e.type === 'finance' || (e.tags || []).indexOf('财务里程碑') >= 0; });
  let h = head('财务里程碑', '只记录里程碑，不做记账；金额默认本地存储，不在导出摘要中默认包含（需显式勾选）',
    '<button class="btn sm" data-act="addFin">＋ 记一个里程碑</button>');
  h += '<div class="draft-banner" style="margin-bottom:14px"><span>💰 金额随数据同步；Markdown / 摘要导出默认不含具体金额</span>' +
    '<label style="font-size:12px;display:flex;align-items:center;gap:5px"><input type="checkbox" id="finExportAmount"> 显式勾选才导出金额</label></div>';
  h += sortDesc(all).map(function (e) { return entryCard(e); }).join('') ||
    noData('还没有财务里程碑', '记一个关键节点（不记账）', '＋ 记一个', 'addFin');
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = function (ev) {
    ev.stopPropagation();
    if (b.dataset.act === 'addFin') addModal('finance', { title:'记一个财务里程碑', tags:['财务里程碑'], fields:[
      { key:'amount_note', label:'金额差（可选，默认不进导出）' }, { key:'judgement', label:'当时的判断', type:'textarea' },
    ]});
  };});
  bindEntries(box);
};

/* ============ 15. 健康生活记录（按周趋势，缺失标空，不做诊断） ============ */
M.health = function () {
  const L = U(), E = L.E, box = L.$('#healthBody');
  const all = E.state.entries.filter(function (e) { return e.type === 'health' || (e.tags || []).indexOf('健康记录') >= 0; });
  const days = []; for (let i = 6; i >= 0; i--) days.push(E.shiftDay(E.todayKey(), -i));
  let h = head('健康生活记录', '只记录与按周趋势查看，不做诊断、不给健康建议；缺失日期明显标空',
    '<button class="btn sm" data-act="addHealth">＋ 记一条</button>');
  h += '<div class="card" style="margin-bottom:14px"><div class="card-t">近 7 天记录点 <span class="lnk">空 = 当天没有记录</span></div>' +
    '<div class="hb-grid"><div class="hb-row hb-head"><div class="hb-name">日期</div>' +
    days.map(function (d) { return '<div class="hb-cell">周' + '一二三四五六日'[(E.parseDay(d).getDay()+6)%7] + '<br><span>' + d.slice(5) + '</span></div>'; }).join('') + '</div>' +
    '<div class="hb-row"><div class="hb-name"><b>记录点</b><small>体重 / 运动 / 睡眠</small></div>' +
    days.map(function (d) {
      const n = all.filter(function (e) { return E.dayKey(e.occurred_at) === d; }).length;
      return '<div class="hb-cell"><span class="hb-dot ' + (n ? 'on' : '') + '">' + (n || '·') + '</span></div>';
    }).join('') + '</div></div></div>';
  h += sortDesc(all).map(function (e) { return entryCard(e); }).join('') ||
    noData('还没有健康记录', '记一条体重、运动或睡眠（仅记录，不做诊断）', '＋ 记一条', 'addHealth');
  box.innerHTML = h;
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = function (ev) {
    ev.stopPropagation();
    if (b.dataset.act === 'addHealth') addModal('health', { title:'记一条健康记录', tags:['健康记录'], fields:[
      { key:'weight', label:'体重（可选）' }, { key:'exercise', label:'运动' }, { key:'sleep', label:'睡眠' }, { key:'feeling', label:'身体状态备注', type:'textarea' },
    ]});
  };});
  bindEntries(box);
};

/* ============ 16. 照片记忆（私有目录 / 删除事件不自动删照片） ============ */
M.photos = function () {
  const L = U(), E = L.E, box = L.$('#photosBody');
  const photos = E.state.entries.filter(function (e) { return e.type === 'photo'; });
  const atts = E.state.attachments || [];
  let h = head('照片记忆', '照片复制进私有目录并压缩；删除关联事件不自动删除照片，需确认并提示「所属事件已删除」',
    '<button class="btn sm" data-act="upload">＋ 添加照片</button><input type="file" id="photoFile" accept="image/*" multiple class="hidden">');
  if (!photos.length) h += noData('还没有照片', '选几张生活照片，按日期回看', '＋ 添加照片', 'upload');
  else {
    h += '<div class="photo-grid">' + photos.map(function (e) {
      const a = atts.find(function (x) { return x.owner_id === e.id; });
      const orphan = e.event_id && !E.getEntry(e.event_id);
      const imgHtml = a && (a.attPath || a.data)
        ? '<img ' + (a.attPath ? 'data-att-path="' + esc(a.attPath) + '" ' : '') + (a.data ? 'src="' + a.data + '" ' : '') + 'alt="' + esc(e.title) + '">'
        : '<div class="photo-ph">▣</div>';
      return '<div class="photo-card">' + imgHtml +
        '<div class="ph-body"><b>' + esc(e.title) + '</b><div class="muted">' + esc(dateOf(e)) + (e.place ? ' · ' + esc(e.place) : '') + '</div>' +
        (orphan ? '<div class="tag r" style="margin-top:5px">所属事件已删除</div>' : '') +
        '<button class="btn ghost sm" data-act="delPhoto" data-id="' + e.id + '" style="margin-top:7px">删除</button></div></div>';
    }).join('') + '</div>';
  }
  box.innerHTML = h;
  if (global.AttStore && AttStore.hydrate) AttStore.hydrate(box);
  L.$$('[data-act]', box).forEach(function (b) { b.onclick = async function (ev) {
    ev.stopPropagation();
    if (b.dataset.act === 'upload') L.$('#photoFile').click();
    if (b.dataset.act === 'delPhoto') {
      const id = b.dataset.id;
      L.modal('<h3>删除这张照片？</h3><p class="muted">照片与关联事件相互独立，删除照片不会影响事件；删除事件也不会自动删除照片。</p>' +
        '<div class="modal-foot"><button class="btn ghost" id="mCancel">取消</button><button class="btn danger" id="phDel">确认删除</button></div>');
      L.$('#mCancel').onclick = L.closeModal;
      L.$('#phDel').onclick = async function () {
        const a = (E.state.attachments || []).filter(function (x) { return x.owner_id === id; });
        for (const x of a) await E.removeFrom('attachments', x.id);
        await E.removeEntry(id); L.closeModal(); L.toast('照片已删除'); L.renderAll();
      };
    }
  };});
  const file = L.$('#photoFile');
  file.onchange = function () {
    const fs = Array.prototype.slice.call(file.files || []);
    if (!fs.length) return;
    let done = 0;
    fs.forEach(function (f) {
      const r = new FileReader();
      r.onload = async function () {
        // 压缩到最长边 1000px，存为 dataURL 于私有附件区（本地，不上传）
        const img = new Image();
        img.onload = async function () {
          const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const data = c.toDataURL('image/jpeg', 0.78);
          const e = await E.addEntry('photo', f.name, { tags: ['照片记忆'], title: f.name.replace(/\.[^.]+$/, '') });
          const hash = global.AttStore ? AttStore.contentHash(data) : (String(data.length) + '-' + f.name);
          let meta = { hash: hash, size: data.length, attV: 1 };
          if (global.AttStore) {
            try { const r = await AttStore.push(data, hash); meta = Object.assign(meta, r); }
            catch (err) { meta.data = data; }
          } else meta.data = data;
          await E.saveAttachment(Object.assign({ id: E.uid(), owner_id: e.id, kind: 'image', local_path: 'OPFS/private/' + f.name }, meta));
          done++; if (done === fs.length) { L.toast('已添加 ' + done + ' 张照片（自动同步）'); L.renderAll(); }
        };
        img.src = r.result;
      };
      r.readAsDataURL(f);
    });
    file.value = '';
  };
};

})();
