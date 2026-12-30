/* Life OS v5.4.0 · 关系与认知可视化网络（末位增量层）
 * 把 v5.3.0 算出来的关联「画出来」：纯 SVG、零依赖、确定性环形布局。
 * 数据来源：Engine.state 真实记录；人名做字面匹配、标签做同条共现计数。
 * 明确标注：确定性布局 / 不是 AI 结论 / 不推断关系亲疏。
 * 边界：零新增 store / 零 DB_VER / 不写 E.state / 不动 cloudsync 主循环 /
 *      不改 document.title / 不新增常驻定时器 / 不覆盖任何既有渲染器。
 */
(function () {
  'use strict';

  let L = null, E = null, M = null;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  const toast = function (m) { if (L && L.toast) L.toast(m); };
  const TAB = 'network';

  /* ---------------- 真实数据 → 节点与边 ---------------- */
  function personGraph() {
    const S = window.LifeOSSystems;
    const links = S ? S.personLinks() : [];
    const nodes = [], edges = [], seen = {};
    links.forEach(function (x) {
      nodes.push({ id: 'p:' + x.name, label: x.name, cls: 'person', q: x.name, tip: x.name + ' · ' + x.hits.length + ' 条关联记录' });
      x.hits.slice(0, 12).forEach(function (e) {
        const id = 'e:' + e.id;
        if (!seen[id]) {
          seen[id] = 1;
          nodes.push({ id: id, label: String(e.title || String(e.body || '').split('\n')[0] || '（无标题）').slice(0, 9),
            cls: 'entry', q: String(e.title || '').slice(0, 12), tip: String(e.title || String(e.body || '').split('\n')[0]).slice(0, 50) });
        }
        edges.push({ a: 'p:' + x.name, b: id, w: 1 });
      });
    });
    return { nodes: nodes, edges: edges, people: links.length, hits: edges.length, solo: links.filter(function (x) { return x.hits.length === 0; }).length };
  }
  function tagGraph() {
    const ent = E.state.entries || [], m = {}, cnt = {};
    ent.forEach(function (e) {
      const t = (e.tags || []).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).slice(0, 8);
      t.forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; });
      for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
        const k = [t[i], t[j]].sort().join('\u0001');
        m[k] = (m[k] || 0) + 1;
      }
    });
    const top = Object.keys(m).map(function (k) { return { pair: k.split('\u0001'), w: m[k] }; })
      .sort(function (a, b) { return b.w - a.w; }).slice(0, 14);
    const ids = {}, nodes = [];
    top.forEach(function (x) { x.pair.forEach(function (t) { if (!ids[t]) { ids[t] = 1; nodes.push({ id: 't:' + t, label: t.length > 7 ? t.slice(0, 7) + '…' : t, cls: 'tag', q: t, tip: t + ' · 出现 ' + (cnt[t] || 0) + ' 次' }); } }); });
    return { nodes: nodes, edges: top.map(function (x) { return { a: 't:' + x.pair[0], b: 't:' + x.pair[1], w: x.w }; }), pairs: top.length };
  }

  /* ---------------- 纯 SVG 确定性环形布局 ---------------- */
  function svgGraph(g, label) {
    if (!g.nodes.length) return '<div class="v54-muted">暂无可绘制的关联。</div>';
    const W = 760, H = 380, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 58;
    const pos = {};
    g.nodes.forEach(function (n, i) {
      const a = -Math.PI / 2 + 2 * Math.PI * i / g.nodes.length;
      pos[n.id] = { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) };
    });
    let h = '<svg class="v54-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + '">';
    h += '<circle class="v54-ring" cx="' + cx + '" cy="' + cy + '" r="' + R + '"/>';
    g.edges.forEach(function (e) {
      const p = pos[e.a], q = pos[e.b]; if (!p || !q) return;
      h += '<line class="v54-edge" x1="' + p.x.toFixed(1) + '" y1="' + p.y.toFixed(1) + '" x2="' + q.x.toFixed(1) + '" y2="' + q.y.toFixed(1) +
        '" stroke-width="' + (1 + Math.min(6, e.w * 0.9)).toFixed(1) + '"><title>' + esc(e.w) + ' 次共现 / 关联</title></line>';
    });
    g.nodes.forEach(function (n) {
      const p = pos[n.id], r = n.cls === 'person' ? 13 : (n.cls === 'entry' ? 8 : 7);
      h += '<g class="v54-node ' + n.cls + '" data-v54q="' + esc(n.q) + '">' +
        '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r + '"/>' +
        '<text x="' + p.x.toFixed(1) + '" y="' + (p.y - r - 6).toFixed(1) + '" text-anchor="middle">' + esc(n.label) + '</text>' +
        '<title>' + esc(n.tip) + '</title></g>';
    });
    return h + '</svg>';
  }
  function legend(items) {
    return '<div class="v54-legend">' + items.map(function (x) { return '<span><i class="' + x[0] + '"></i>' + esc(x[1]) + '</span>'; }).join('') + '</div>';
  }

  /* ---------------- 视图 ---------------- */
  function networkView() {
    const pg = personGraph(), tg = tagGraph();
    let h = '<div class="v53-lead"><b>关系与认知网络</b><span>人名按字面在记录里检索，标签按「出现在同一条记录」计数；节点环形排布、连线粗细只代表次数。<b>确定性布局，不是 AI 结论，也不推断关系亲疏。</b></span></div>';
    h += '<div class="v53-nums"><span><b>' + pg.people + '</b> 位人物</span><span><b>' + pg.hits + '</b> 条人名命中</span>' +
      '<span><b>' + pg.solo + '</b> 位暂无命中</span><span><b>' + tg.nodes.length + '</b> 个标签节点</span><span><b>' + tg.pairs + '</b> 组共现</span></div>';
    h += '<div class="v53-sub">人物 — 记录关联 <span class="v54-t">点节点可在「全部记录」里检索</span></div>' + svgGraph(pg, '人物与记录关联网络') +
      legend([['person', '人物档案'], ['entry', '命中记录']]) +
      '<div class="v54-cap">只画真实字面命中；没有命中的人物仍保留节点，不替你补任何关系。</div>';
    h += '<div class="v53-sub">认知标签共现网络（前 14 组）</div>' + svgGraph(tg, '标签共现网络') +
      legend([['tag', '标签节点']]) +
      '<div class="v54-cap">线越粗＝两个标签在同一条记录里一起出现得越多；这是词频统计，不是知识图谱推理。</div>';
    h += '<div class="v53-note">以上全部由你的真实记录做确定性计算与绘制，<b>不是 AI 结论</b>；图形不含任何推测的关系、情感或因果。</div>';
    return h;
  }

  /* ---------------- 追加第 6 个 tab（不覆盖 v53 的渲染器） ---------------- */
  function paintNetwork() {
    const box = $('#systemsBody'), panel = $('#v53Panel'); if (!box || !panel) return;
    $$('[data-v53tab]', box).forEach(function (b) { b.classList.toggle('on', b.dataset.v53tab === TAB); });
    panel.innerHTML = networkView();
    $$('[data-v54q]', panel).forEach(function (g) { g.onclick = function () {
      const q = g.dataset.v54q; if (!q) return;
      L.goto('all');
      setTimeout(function () { const i = $('#searchInput'); if (i) { i.value = q; i.dispatchEvent(new Event('input', { bubbles: true })); } }, 120);
      toast('已在全部记录里检索「' + q + '」');
    }; });
  }
  function injectTab() {
    const box = $('#systemsBody'); if (!box) return;
    const tabs = $('.v53-tabs', box); if (!tabs || $('[data-v53tab="' + TAB + '"]', tabs)) return;
    const b = document.createElement('button');
    b.dataset.v53tab = TAB; b.textContent = '关系网络';
    tabs.appendChild(b);
    b.onclick = paintNetwork;
  }
  function init() {
    L = window.LifeOS; E = window.Engine; M = window.LifeOSModules;
    if (!L || !E || !M || !M.systems || !window.LifeOSSystems) return false;
    const orig = M.systems;
    M.systems = function () { orig.apply(this, arguments); injectTab(); };
    window.LifeOSNetwork = { personGraph: personGraph, tagGraph: tagGraph, view: networkView };
    return true;
  }
  function boot(tries) {
    if (init()) return;
    if (tries < 40) setTimeout(function () { boot(tries + 1); }, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot(0); });
  else boot(0);
})();
