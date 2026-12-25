/* ============================================================
 * Life OS · 笔记流（v4.1 增量增强层）
 * 目标：日记「好维护」不变，另给一条「好查看」的连续时间线——
 *       不用挨个选日期，打开就是按时间倒序的全部笔记，可搜/筛/展开/回跳维护。
 * 依赖：window.LifeOS（PAGE_META/goto）、window.LifeOSNotes（notes.js 数据）
 * ============================================================ */
(function () {
  'use strict';
  var L = null, D = null;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]; }); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var state = { q: '', cat: '', month: '', onlyDated: false, limit: 60, expanded: {} };
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];

  function catLabel(k) {
    var c = (D.cats || []).find(function (x) { return x.k === k; });
    return c ? c.label : '其它';
  }
  function items() { return (D && D.items) || []; }

  function months() {
    var set = {};
    items().forEach(function (n) { if (n.date) set[n.date.slice(0, 7)] = true; });
    return Object.keys(set).sort().reverse();
  }
  function filtered() {
    var q = state.q.trim().toLowerCase();
    return items().filter(function (n) {
      if (state.cat === '__local') { if (!n.local) return false; }
      else if (state.cat && n.cat !== state.cat) return false;
      if (state.month && n.date.slice(0, 7) !== state.month) return false;
      if (state.onlyDated && !n.date) return false;
      if (q && (n.title + ' ' + n.body).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function excerpt(t, n) {
    var s = t.replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  function dateLabel(d) {
    if (!d) return '';
    var p = d.split('-');
    var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return p[1] + '-' + p[2] + '<small>周' + WEEK[dt.getDay()] + '</small>';
  }

  function card(n) {
    var open = !!state.expanded[n.id];
    var isDiary = !!n.date && (n.cat === 'diary' || !!n.local);
    var localBadge = n.local ? '<span class="nv-local" title="由本机每日日记自动合成，只存这台设备">✎ 本机日记</span>' : '';
    return '<div class="nv-item' + (n.local ? ' nv-generated' : '') + '" data-id="' + esc(n.id) + '">' +
      '<div class="nv-d">' + (n.date ? dateLabel(n.date) : '<span class="nv-nod">—</span>') + '</div>' +
      '<div class="nv-c"><div class="nv-t"><span class="nv-chip c-' + esc(n.cat) + '">' + esc(catLabel(n.cat)) + '</span>' +
        localBadge + '<b>' + esc(n.title) + '</b><i>' + n.words + ' 字</i></div>' +
      '<div class="nv-x">' + esc(excerpt(n.body, 118)) + '</div>' +
      '<div class="nv-f' + (open ? '' : ' hidden') + '">' + esc(n.body) + '</div>' +
      '<div class="nv-o"><button class="nv-b" data-nv="expand">' + (open ? '收起 ↑' : '展开全文 ↓') + '</button>' +
        (isDiary ? '<button class="nv-b" data-nv="jump">去维护这一天 ›</button>' : '') +
      '</div></div></div>';
  }

  function renderList() {
    var box = $('#nvList'); if (!box) return;
    var all = filtered();
    var shown = all.slice(0, state.limit);
    var html = '', lastMonth = null, undated = false;
    shown.forEach(function (n) {
      var m = n.date ? n.date.slice(0, 7) : '';
      if (m && m !== lastMonth) {
        var cnt = all.filter(function (x) { return x.date && x.date.slice(0, 7) === m; }).length;
        html += '<div class="nv-month" id="nvm-' + m + '"><b>' + m.slice(0, 4) + ' 年 ' + Number(m.slice(5)) + ' 月</b><span>' + cnt + ' 篇</span></div>';
        lastMonth = m;
      }
      if (!m && !undated) {
        var uc = all.filter(function (x) { return !x.date; }).length;
        html += '<div class="nv-month nv-und" id="nvm-undated"><b>未标日期 · 专题笔记</b><span>' + uc + ' 篇</span></div>';
        undated = true;
      }
      html += card(n);
    });
    if (!shown.length) {
      html = '<div class="nv-empty"><b>没有匹配的笔记</b><p>换个关键词，或点「清空筛选」回到全部。</p></div>';
    }
    box.innerHTML = html;
    var more = $('#nvMore');
    if (more) {
      more.innerHTML = all.length > state.limit
        ? '<button class="btn" id="nvLoad">继续看更早的（还有 ' + (all.length - state.limit) + ' 篇）</button>'
        : '<span class="nv-end">已到末尾 · 共 ' + all.length + ' 篇</span>';
    }
    var cnt = $('#nvCount');
    if (cnt) cnt.textContent = '当前 ' + all.length + ' 篇 / 全部 ' + items().length + ' 篇';
    $$cv();
  }
  function $$cv() {
    // 分类 chip 选中态
    document.querySelectorAll('#nvCats .nv-chip').forEach(function (b) {
      b.classList.toggle('on', b.dataset.cat === state.cat);
    });
  }

  function buildTools() {
    var sel = $('#nvMonth');
    if (sel && !sel.dataset.built) {
      var o = '<option value="">全部月份</option>';
      months().forEach(function (m) { o += '<option value="' + m + '">' + m.slice(0, 4) + ' 年 ' + Number(m.slice(5)) + ' 月</option>'; });
      sel.innerHTML = o; sel.dataset.built = '1';
    }
    var cats = $('#nvCats');
    if (cats && !cats.dataset.built) {
      var h = '<button class="nv-chip on" data-cat="">全部 <i>' + items().length + '</i></button>';
      var localN = items().filter(function (x) { return x.local; }).length;
      if (localN) h += '<button class="nv-chip c-local" data-cat="__local" title="由本机每日日记自动合成">✎ 本机日记 <i>' + localN + '</i></button>';
      (D.cats || []).forEach(function (c) {
        if (c.n) h += '<button class="nv-chip c-' + c.k + '" data-cat="' + c.k + '">' + esc(c.label) + ' <i>' + c.n + '</i></button>';
      });
      cats.innerHTML = h; cats.dataset.built = '1';
    }
    var st = D.stats || {};
    var head = $('#nvStats');
    if (head && !head.dataset.built) {
      head.innerHTML = '<span><b>' + st.total + '</b> 篇笔记</span><span><b>' + (st.words / 10000).toFixed(1) + '</b> 万字</span>' +
        '<span><b>' + st.months + '</b> 个月份</span><span><b>' + st.dated + '</b> 篇带日期</span>' +
        (items().filter(function (x) { return x.local; }).length
          ? '<span class="nv-sync" title="每日日记保存后自动出现在这里，只存本机、不上传">✎ 本机日记自动同步</span>' : '');
      head.dataset.built = '1';
    }
  }

  function reset(keepQ) {
    state.cat = ''; state.month = ''; state.onlyDated = false; state.limit = 60; state.expanded = {};
    if (!keepQ) { state.q = ''; var q = $('#nvQ'); if (q) q.value = ''; }
    var s = $('#nvMonth'); if (s) s.value = '';
    var c = $('#nvDated'); if (c) c.checked = false;
    renderList();
  }

  function bind() {
    var root = $('#page-notes'); if (!root || root.dataset.bound) return;
    root.dataset.bound = '1';
    root.addEventListener('input', function (e) {
      if (e.target.id === 'nvQ') { state.q = e.target.value; state.limit = 60; state.expanded = {}; renderList(); }
    });
    root.addEventListener('change', function (e) {
      if (e.target.id === 'nvMonth') { state.month = e.target.value; state.limit = 60; state.expanded = {}; renderList(); }
      if (e.target.id === 'nvDated') { state.onlyDated = e.target.checked; state.limit = 60; state.expanded = {}; renderList(); }
    });
    root.addEventListener('click', function (e) {
      var t = e.target;
      var chip = t.closest && t.closest('#nvCats .nv-chip');
      if (chip) { state.cat = chip.dataset.cat || ''; state.limit = 60; state.expanded = {}; renderList(); return; }
      var btn = t.closest && t.closest('[data-nv]');
      if (btn) {
        var item = btn.closest('.nv-item');
        var id = item && item.dataset.id;
        var n = items().find(function (x) { return x.id === id; });
        if (!n) return;
        if (btn.dataset.nv === 'expand') {
          state.expanded[id] = !state.expanded[id];
          var f = item.querySelector('.nv-f'); f.classList.toggle('hidden', !state.expanded[id]);
          btn.textContent = state.expanded[id] ? '收起 ↑' : '展开全文 ↓';
        } else if (btn.dataset.nv === 'jump' && n.date) {
          L.goto('journal', { date: n.date });
        }
        return;
      }
      if (t.id === 'nvLoad') { state.limit += 60; renderList(); return; }
      if (t.id === 'nvClear') { reset(false); return; }
      var m = t.closest && t.closest('.nv-month');
      if (m && m.id === 'nvm-undated') { /* 占位，不做折叠以保持连续浏览 */ }
    });
    document.addEventListener('keydown', function (e) {
      if (L.curPage !== 'notes') return;
      if (e.key === '/' && document.activeElement !== $('#nvQ')) { e.preventDefault(); var q = $('#nvQ'); if (q) q.focus(); }
      if (e.key === 'Escape' && document.activeElement === $('#nvQ')) { reset(false); $('#nvQ').blur(); }
    });
  }

  function render() { buildTools(); bind(); renderList(); }

  function mountEntries() {
    // 「今天」行动台：计时器卡片头部加一个直达入口（自愈，页面重绘后自动补回）
    var head = document.querySelector('#page-today .lc-head');
    if (head && !$('#nvGoToday')) {
      var b = document.createElement('button');
      b.id = 'nvGoToday'; b.className = 'nv-go'; b.dataset.notesGo = '1';
      b.textContent = '📖 笔记流';
      head.appendChild(b);
    }
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-notes-go]');
    if (t && L) { e.preventDefault(); L.goto('notes'); }
  }, true);

  function init() {
    L = window.LifeOS; D = window.LifeOSNotes;
    if (!L || !D || !window.LifeOSModules || !L.PAGE_META) { setTimeout(init, 90); return; }
    try {
      L.PAGE_META.notes = ['笔记流 · 连续浏览', '不用选日期，全部笔记按时间倒序一路看下去'];
      window.LifeOSModules.notes = render;
      render();
      mountEntries();
      setInterval(mountEntries, 1500);
      window.LifeOSNotesView = {
        ready: true, state: state, render: render, filtered: filtered, reset: reset,
        count: function () { return items().length; },
      };
    } catch (err) { console.error('[NotesView] init failed', err); }
  }
  setTimeout(init, 420);
})();
