/* Life OS v5.5.0 · 人生编年（末位增量层）
 * 把真实记录按 occurred_at 的年月串成可连续浏览的编年轴，补上「日记好维护且能连续看」的叙事视角。
 * 数据来源：Engine.state 真实记录（entries / dailyNotes / books），全部确定性排序与计数。
 * 明确标注：不是 AI 结论 / 不补写任何经历 / 不推断因果。
 * 边界：零新增 store / 零 DB_VER / 不写 E.state / 不动 cloudsync 主循环 /
 *      不改 document.title / 不新增常驻定时器 / 不覆盖任何既有渲染器（含 v54 的网络 tab）。
 */
(function () {
  'use strict';

  let L = null, E = null, M = null;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  const toast = function (m) { if (L && L.toast) L.toast(m); };
  const TAB = 'chronicle';
  const MAX_YEARS = 40, MAX_MONTHS = 24, MAX_TITLES = 3;

  /* ---------------- 真实数据 → 确定性编年 ---------------- */
  function ym(e) { return String((e && e.occurred_at) || '').slice(0, 7); }
  function y(e) { return ym(e).slice(0, 4); }
  function m(e) { return ym(e).slice(5, 7); }
  function titleOf(e) {
    return String((e && e.title) || String((e && e.body) || '').split('\n')[0] || '（无标题）').trim().slice(0, 42);
  }
  function sortedEnt() {
    return (E.state.entries || []).slice().sort(function (a, b) {
      return String(a.occurred_at || '').localeCompare(String(b.occurred_at || ''));
    });
  }
  /* 每月代表性标题：优先非照片类（有文字的记录更适合回看），仍只取真实 title */
  function repTitles(list) {
    const pref = list.filter(function (e) { return e.type !== 'photo' && titleOf(e); });
    const src = pref.length ? pref : list.filter(function (e) { return titleOf(e); });
    const seen = {}, out = [];
    for (let i = 0; i < src.length && out.length < MAX_TITLES; i++) {
      const t = titleOf(src[i]);
      if (!t || seen[t]) continue;
      seen[t] = 1; out.push({ title: t, date: String(src[i].occurred_at || '').slice(0, 10) });
    }
    return out;
  }
  function years() {
    const byY = {}, byYM = {};
    sortedEnt().forEach(function (e) {
      const yy = y(e), k = ym(e);
      if (!/^\d{4}-\d{2}$/.test(k)) return;
      if (!byY[yy]) byY[yy] = 0; byY[yy]++;
      if (!byYM[k]) byYM[k] = []; byYM[k].push(e);
    });
    return Object.keys(byY).sort().slice(0, MAX_YEARS).map(function (yy) {
      const months = Object.keys(byYM).filter(function (k) { return k.slice(0, 4) === yy; }).sort()
        .slice(0, MAX_MONTHS).map(function (k) {
          return { m: k, n: byYM[k].length, titles: repTitles(byYM[k]) };
        });
      return { y: yy, n: byY[yy], months: months };
    });
  }
  function milestones() {
    return sortedEnt().filter(function (e) { return e.type === 'event'; }).map(function (e) {
      return { title: titleOf(e), date: String(e.occurred_at || '').slice(0, 10),
        cat: String(e.event_cat || '').trim(), y: y(e) };
    });
  }
  function span() {
    const ys = years(), mi = milestones();
    const first = ys.length ? ys[0].y : '', last = ys.length ? ys[ys.length - 1].y : '';
    return {
      from: first, to: last,
      years: ys.length,
      months: ys.reduce(function (a, x) { return a + x.months.length; }, 0),
      events: mi.length,
      notes: (E.state.dailyNotes || []).length,
      books: (E.state.books || []).length,
      entries: (E.state.entries || []).length
    };
  }

  /* ---------------- 视图 ---------------- */
  function q(tag, text, cls) {
    return '<' + tag + ' class="' + (cls || '') + '" data-v55q="' + esc(text) + '" title="在全部记录里检索">' + esc(text) + '</' + tag + '>';
  }
  function view() {
    const s = span(), ys = years(), mi = milestones();
    let h = '<div class="v53-lead"><b>人生编年</b><span>按每条记录的 <code>occurred_at</code> 真实日期排列，从最早的一年走到最近的一年；只做排序与计数，<b>不是 AI 结论，不补写任何经历、不推断因果</b>。点标题可跳「全部记录」检索原文。</span></div>';
    h += '<div class="v53-nums"><span><b>' + esc(s.from || '—') + '</b> 起始年</span><span><b>' + esc(s.to || '—') + '</b> 最近年</span>' +
      '<span><b>' + s.years + '</b> 个年份</span><span><b>' + s.months + '</b> 个有记录的月份</span>' +
      '<span><b>' + s.events + '</b> 条重要事件</span><span><b>' + s.notes + '</b> 篇日记</span></div>';

    h += '<div class="v53-sub">重要事件 · 真实标题与日期</div>';
    if (!mi.length) h += '<div class="v55-muted">暂无事件类记录。</div>';
    else {
      h += '<div class="v55-miles">' + mi.map(function (x) {
        return '<div class="v55-mile"><span class="v55-mile-d">' + esc(x.date || x.y) + '</span>' +
          (x.cat ? '<span class="v55-mile-c">' + esc(x.cat) + '</span>' : '') +
          q('span', x.title, 'v55-mile-t') + '</div>';
      }).join('') + '</div>';
    }

    h += '<div class="v53-sub">年月编年轴 · 每月条数与代表记录</div>';
    if (!ys.length) h += '<div class="v55-muted">暂无带日期的记录。</div>';
    else {
      h += '<div class="v55-timeline">' + ys.map(function (yy) {
        return '<div class="v55-year"><div class="v55-year-h"><b>' + esc(yy.y) + '</b><span>' + yy.n + ' 条 · ' + yy.months.length + ' 个月</span></div>' +
          yy.months.map(function (mo) {
            return '<div class="v55-month"><div class="v55-month-h"><i></i><b>' + Number(mo.m.slice(5, 7)) + ' 月</b><span>' + mo.n + ' 条</span></div>' +
              (mo.titles.length ? '<div class="v55-month-t">' + mo.titles.map(function (t) {
                return q('span', t.title, 'v55-t') + '<em>' + esc(t.date) + '</em>';
              }).join('') + '</div>' : '') + '</div>';
          }).join('') + '</div>';
      }).join('') + '</div>';
    }

    const notes = (E.state.dailyNotes || []).map(function (n) { return String(n.date || ''); }).filter(Boolean).sort();
    const doneBooks = (E.state.books || []).filter(function (b) { return b.status === '已读' && String(b.end_at || '').trim(); });
    h += '<div class="v53-sub">日记与读完的书 · 真实日期标记</div>';
    h += '<div class="v55-marks">' +
      '<div class="v55-mark"><b>日记</b><span>' + (notes.length ? notes.map(function (d) { return esc(d); }).join(' · ') : '暂无') + '</span></div>' +
      '<div class="v55-mark"><b>读完</b><span>' + (doneBooks.length ? doneBooks.map(function (b) {
        return esc(String(b.end_at).slice(0, 10)) + ' ' + esc(b.title);
      }).join(' · ') : '暂无带结束日期的已读书') + '</span></div></div>';

    h += '<div class="v53-note">以上全部由你的真实记录按日期确定性排列与计数，<b>不是 AI 结论</b>；没有的年份不会补写，空缺就是空缺。</div>';
    return h;
  }

  /* ---------------- 追加第 7 个 tab（不覆盖 v53/v54 的渲染器） ---------------- */
  function paintChronicle() {
    const box = $('#systemsBody'), panel = $('#v53Panel'); if (!box || !panel) return;
    $$('[data-v53tab]', box).forEach(function (b) { b.classList.toggle('on', b.dataset.v53tab === TAB); });
    panel.innerHTML = view();
    $$('[data-v55q]', panel).forEach(function (g) { g.onclick = function () {
      const text = g.dataset.v55q; if (!text) return;
      L.goto('all');
      setTimeout(function () { const i = $('#searchInput'); if (i) { i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); } }, 120);
      toast('已在全部记录里检索「' + text + '」');
    }; });
  }
  function injectTab() {
    const box = $('#systemsBody'); if (!box) return;
    const tabs = $('.v53-tabs', box); if (!tabs || $('[data-v53tab="' + TAB + '"]', tabs)) return;
    const b = document.createElement('button');
    b.dataset.v53tab = TAB; b.textContent = '人生编年';
    tabs.appendChild(b);
    b.onclick = paintChronicle;
  }
  function init() {
    L = window.LifeOS; E = window.Engine; M = window.LifeOSModules;
    if (!L || !E || !M || !M.systems || !window.LifeOSSystems || !window.LifeOSNetwork) return false;
    const orig = M.systems;
    M.systems = function () { orig.apply(this, arguments); injectTab(); };
    window.LifeOSChronicle = { span: span, years: years, milestones: milestones, view: view };
    return true;
  }
  function boot(tries) {
    if (init()) return;
    if (tries < 40) setTimeout(function () { boot(tries + 1); }, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot(0); });
  else boot(0);
})();
