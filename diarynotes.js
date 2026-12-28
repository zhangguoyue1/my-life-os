/* ============================================================
 * Life OS v4.2.2 · 每日日记 → 笔记流 自动智能合成层
 * 目标：日记「好维护」完全不变；写过的每一天自动长成笔记流里的一篇，
 *       打开笔记流就能一路看下去，不用选日期、不用手动搬运。
 *
 * 边界（重要）：只在运行时把合成条目并入 window.LifeOSNotes.items；
 *   绝不改写公开的 notes.js（脱敏静态包），也不写任何后端。
 *   用户新写的日记与合成笔记随数据一起自动同步。
 * ============================================================ */
(function () {
'use strict';
var L = null, E = null, D = null, V = null;
var lastFp = '', baseline = null;

// 与 v4.js 的 DN_V4 七区块保持一一对应（标签错位会导致「待改进」被贴成「感恩」等）
var BLOCKS = [
  { k: 'B', t: '今日日常' },
  { k: 'C', t: '做得好' },
  { k: 'D', t: '待改进' },
  { k: 'E', t: '明日唯一必做' },
  { k: 'F', t: '感恩清单' },
  { k: 'G', t: '今日一句话' },
];
// 取主题时优先「最像在讲一件事」的区块
var TOPIC_ORDER = ['B', 'C', 'D', 'F', 'G', 'E'];
var WEEK = ['日', '一', '二', '三', '四', '五', '六'];

function hasContent(n) {
  return !!n && BLOCKS.some(function (b) { return String(n[b.k] || '').trim().length > 0; });
}
function text(n, k) { return String(n[k] || '').trim(); }
function cleanLine(s) {
  return String(s || '')
    .replace(/^\s*(?:[①②③④⑤⑥⑦⑧⑨⑩]|[-•*·>]|\d+[.、)）]|[一二三四五六七八九十]+[、.]|#+)\s*/, '')
    .replace(/^\[[ xX]\]\s*/, '').trim();
}
function firstMeaningful(s) {
  var lines = String(s || '').split(/\n+/).map(cleanLine).filter(function (x) {
    return x && x.length >= 4 && !/^(日期|今天|明天|无|暂无|同上|…|\.{3})$/.test(x);
  });
  if (!lines.length) return '';
  var t = lines[0].replace(/\s+/g, ' ');
  // 优先在句读处收尾，避免半个长句变成标题
  var cut = t.search(/[。！？；!?;]/);
  if (cut >= 6 && cut <= 30) t = t.slice(0, cut);
  else { var c2 = t.indexOf('，'); if (c2 >= 10 && c2 <= 24) t = t.slice(0, c2); }
  return t.length > 22 ? t.slice(0, 22) + '…' : t;
}
function dateLabel(d) {
  var p = String(d || '').split('-');
  if (p.length !== 3) return d || '';
  var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  return Number(p[1]) + '月' + Number(p[2]) + '日 · 周' + WEEK[dt.getDay()];
}
/* 规则化归类：单区块主导时按其性质归类；多区块时用关键词强度，弱信号一律归「每日日记」 */
function pickCat(n, present, body) {
  if (present.length === 1) {
    var k = present[0];
    if (k === 'E') return 'plan';       // 明日唯一必做
    if (k === 'D' || k === 'F') return 'reflect'; // 待改进 / 感恩清单
    if (k === 'B' || k === 'C') return 'life';    // 今日日常 / 做得好
  }
  var rules = [
    { k: 'reading', re: /读书|书单|摘录|读后感|阅读|章节|笔记整理/g },
    { k: 'art', re: /造像|佛像|唐卡|藏式|尼泊尔|工艺师|擦擦|寺院/g },
    { k: 'content', re: /口播|文案|小红书|公众号|选题|脚本|剪辑/g },
    { k: 'plan', re: /计划|待办|清单|明日|明天要|排期/g },
    { k: 'reflect', re: /复盘|反思|认知|教训|啊哈|想明白|错在/g },
  ];
  var best = null, bestN = 0;
  rules.forEach(function (r) {
    var m = body.match(r.re);
    var c = m ? m.length : 0;
    if (c > bestN) { bestN = c; best = r.k; }
  });
  return bestN >= 2 ? best : 'diary';
}

function buildItem(n) {
  var present = BLOCKS.filter(function (b) { return text(n, b.k); }).map(function (b) { return b.k; });
  var body = BLOCKS.filter(function (b) { return text(n, b.k); })
    .map(function (b) { return '【' + b.t + '】\n' + text(n, b.k); }).join('\n\n');
  var topic = '';
  TOPIC_ORDER.forEach(function (k) { if (!topic && text(n, k)) topic = firstMeaningful(text(n, k)); });
  var label = dateLabel(n.date);
  var cat = pickCat(n, present, body);
  return {
    id: 'dn-' + n.date,
    date: n.date,
    title: '日记｜' + label + ' · ' + (topic || '随手记'),
    cat: cat,
    words: body.replace(/\s/g, '').length,
    body: body,
    local: true,
    blocks: present.length,
  };
}

function fingerprint() {
  var a = E.state.dailyNotes || [];
  var parts = a.map(function (n) {
    return n.date + ':' + BLOCKS.map(function (b) { return (n[b.k] || '').length; }).join(',');
  });
  return a.length + '|' + parts.join('|');
}
function sortItems() {
  D.items.sort(function (a, b) {
    var x = a.date || '', y = b.date || '';
    if (x === y) return (b.local ? 1 : 0) - (a.local ? 1 : 0); // 同日本机日记在前
    if (!x) return 1;
    if (!y) return -1;
    return x < y ? 1 : -1;
  });
}
function captureBaseline() {
  var st = D.stats || {};
  baseline = {
    total: st.total || 0, dated: st.dated || 0, words: st.words || 0,
    cats: Object.assign({}, st.cats || {}),
  };
}
function updateStats(locals) {
  var st = D.stats || (D.stats = {});
  if (!baseline) captureBaseline();
  st.total = baseline.total + locals.length;
  st.dated = baseline.dated + locals.filter(function (n) { return !!n.date; }).length;
  st.words = baseline.words + locals.reduce(function (a, n) { return a + (n.words || 0); }, 0);
  st.cats = Object.assign({}, baseline.cats);
  locals.forEach(function (n) { st.cats[n.cat] = (st.cats[n.cat] || 0) + 1; });
  var months = {};
  D.items.forEach(function (n) { if (n.date) months[n.date.slice(0, 7)] = 1; });
  st.months = Object.keys(months).length;
  (D.cats || []).forEach(function (c) { c.n = st.cats[c.k] || 0; });
}
function refreshView() {
  // 工具条/统计只构建一次，合成条目变化后清标记让下次进入自动重建
  ['nvMonth', 'nvCats', 'nvStats'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) delete el.dataset.built;
  });
  if (V && V.render && L && L.curPage === 'notes') V.render();
}

function sync(force) {
  if (!E || !D || !D.items) return false;
  var fp = fingerprint();
  if (!force && fp === lastFp) return false;
  lastFp = fp;
  if (!baseline) captureBaseline();
  for (var i = D.items.length - 1; i >= 0; i--) {
    if (D.items[i].local) D.items.splice(i, 1);
  }
  var locals = (E.state.dailyNotes || []).filter(hasContent).map(buildItem);
  Array.prototype.push.apply(D.items, locals);
  sortItems();
  updateStats(locals);
  refreshView();
  return true;
}

function init() {
  L = window.LifeOS; E = window.Engine; D = window.LifeOSNotes; V = window.LifeOSNotesView;
  if (!L || !E || !D || !V || !V.ready || !E.state) { setTimeout(init, 90); return; }
  try {
    captureBaseline();
    // 保存日记后立即合成，不必等轮询
    var orig = E.saveDailyNote;
    E.saveDailyNote = function () {
      return orig.apply(E, arguments).then(function (r) { sync(); return r; });
    };
    // 导入 / 回滚 / 恢复预置档案等绕过 saveDailyNote 的情况由轻量指纹轮询兜底
    setInterval(function () { try { sync(); } catch (e) {} }, 1500);
    window.addEventListener('focus', function () { try { sync(); } catch (e) {} });
    sync(true);
    window.LifeOSDiaryNotes = {
      ready: true, sync: sync, buildItem: buildItem,
      count: function () { return D.items.filter(function (n) { return n.local; }).length; },
      items: function () { return D.items.filter(function (n) { return n.local; }); },
    };
  } catch (err) { console.error('[DiaryNotes] init failed', err); }
}
setTimeout(init, 500);
})(window);
