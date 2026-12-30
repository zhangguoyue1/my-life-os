/* Life OS v5.2.0 · AI 人生副驾 阶段 2（末位增量层）
 * 本地智能层 + 真实模型接入契约。
 * 红线：不放假 AI、不放死按钮、不内嵌密钥、不整包外发、失败不兜假文本。
 * 架构：零新增 store / 零 DB_VER / 不写 E.state / 不动 cloudsync 主循环 / 不改 document.title。
 */
(function () {
  'use strict';

  let L = null, E = null, M = null;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  const toast = function (m, bad) { if (L && L.toast) L.toast(m, null, !!bad); };

  const CFG_KEY = 'lifeos.copilot.endpoint.v1';
  const MAX_ITEMS = 8, MAX_CHARS = 220, MAX_TOTAL = 3000;

  /* ---------------- 配置：只存 Worker URL，绝不存任何密钥 ---------------- */
  function config() {
    try {
      const s = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
      return { url: typeof s.url === 'string' ? s.url.trim() : '' };
    } catch (e) { return { url: '' }; }
  }
  function configured() { return /^https:\/\/[^\s]+$/i.test(config().url); }
  function setConfig(url) {
    const u = String(url == null ? '' : url).trim();
    if (!u) { clearConfig(); return true; }
    if (!/^https:\/\/[^\s]+$/i.test(u)) return false;
    try { localStorage.setItem(CFG_KEY, JSON.stringify({ url: u })); return true; }
    catch (e) { return false; }
  }
  function clearConfig() { try { localStorage.removeItem(CFG_KEY); } catch (e) {} }

  /* ---------------- 认识自己：真实数据统计（不是 AI 结论） ---------------- */
  function dist(arr, fn) {
    const m = {};
    arr.forEach(function (x) { const k = fn(x) || '未分类'; m[k] = (m[k] || 0) + 1; });
    return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
  }
  function flatTags(ent) {
    const out = [];
    ent.forEach(function (e) { (e.tags || []).forEach(function (t) { if (t) out.push(t); }); });
    return out;
  }
  function profile() {
    const s = E.state, ent = s.entries || [], notes = s.dailyNotes || [];
    const books = s.books || [], goals = s.goals || [], persons = s.persons || [];
    const dated = ent.filter(function (e) { return e.occurred_at; })
      .sort(function (a, b) { return String(a.occurred_at).localeCompare(String(b.occurred_at)); });
    const years = dist(ent, function (e) { return String(e.occurred_at || '').slice(0, 4) || ''; });
    const months = dist(ent.filter(function (e) { return String(e.occurred_at || '').slice(0, 4) === String(new Date().getFullYear()); }),
      function (e) { return String(e.occurred_at).slice(5, 7) + ' 月'; });
    let prog = 0, progN = 0;
    goals.forEach(function (g) { const v = Number(g.progress != null ? g.progress : g.percent); if (!isNaN(v)) { prog += v; progN++; } });
    return {
      entries: ent.length, notes: notes.length, books: books.length,
      read: books.filter(function (b) { return b.status === '已读'; }).length,
      todoBooks: books.filter(function (b) { return b.status !== '已读'; }).length,
      persons: persons.length, goals: goals.length,
      types: dist(ent, function (e) { return e.type; }).slice(0, 8),
      tags: dist(flatTags(ent), function (t) { return t; }).slice(0, 10),
      years: years.slice(0, 8), months: months.slice(0, 12),
      first: dated.length ? String(dated[0].occurred_at).slice(0, 10) : '',
      last: dated.length ? String(dated[dated.length - 1].occurred_at).slice(0, 10) : '',
      goalAvg: progN ? Math.round(prog / progN) : 0,
      works: (s.manual || []).filter(function (m) { return m && m.workType; }).length
    };
  }

  /* ---------------- 理解人生：本地全文检索（不是 AI 结论） ---------------- */
  function corpus() {
    const s = E.state, out = [];
    (s.entries || []).forEach(function (e) {
      out.push({ src: '人生记录', date: String(e.occurred_at || '').slice(0, 10),
        title: e.title || '', text: String(e.body || ''), tags: (e.tags || []).join(' '), type: e.type || '' });
    });
    (s.dailyNotes || []).forEach(function (n) {
      const t = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(function (k) { return String(n[k] || ''); })
        .filter(Boolean).join(' / ');
      out.push({ src: '每日日记', date: String(n.date || ''), title: '这一天的日记', text: t, tags: '', type: 'diary' });
    });
    (s.books || []).forEach(function (b) {
      out.push({ src: '读书档案', date: String(b.end_at || b.start_at || ''), title: b.title || '',
        text: [b.author, b.category, b.note].filter(Boolean).join(' / '), tags: String(b.status || ''), type: 'book' });
    });
    (s.manual || []).forEach(function (m) {
      out.push({ src: m.workType ? '人生作品' : '人生说明书', date: String(m.updated_at || '').slice(0, 10),
        title: m.chapter || '', text: String(m.content || '').slice(0, 600), tags: '', type: 'manual' });
    });
    (s.capsules || []).forEach(function (c) {
      out.push({ src: '写给未来的自己', date: String(c.created_at || c.open_at || '').slice(0, 10),
        title: c.title || c.label || '', text: String(c.content || c.body || ''), tags: '', type: 'capsule' });
    });
    (s.goals || []).forEach(function (g) {
      out.push({ src: '人生目标', date: String(g.updated_at || g.created_at || '').slice(0, 10),
        title: g.title || g.name || '', text: String(g.note || g.desc || ''), tags: String(g.status || ''), type: 'goal' });
    });
    (s.persons || []).forEach(function (p) {
      out.push({ src: '人物档案', date: '', title: p.name || '',
        text: [p.relation, p.note, p.desc].filter(Boolean).join(' / '), tags: '', type: 'person' });
    });
    return out;
  }
  function grams(q) {
    const s = String(q == null ? '' : q).toLowerCase().replace(/\s+/g, ' ').trim();
    const out = [];
    (s.match(/[a-z0-9]{2,}/g) || []).forEach(function (w) { out.push(w); });
    const zh = s.replace(/[^\u4e00-\u9fa5]/g, '');
    for (let i = 0; i < zh.length - 1; i++) out.push(zh.slice(i, i + 2));
    if (zh.length === 1) out.push(zh);
    return out.slice(0, 24);
  }
  function retrieve(q, limit) {
    const g = grams(q);
    if (!g.length) return [];
    const whole = String(q).toLowerCase().trim();
    const score = function (txt) {
      let n = 0;
      g.forEach(function (k) { let i = 0; while ((i = txt.indexOf(k, i)) >= 0) { n++; i += k.length; } });
      return n;
    };
    return corpus().map(function (d) {
      const hay = (d.title + ' ' + d.text + ' ' + d.tags + ' ' + d.type).toLowerCase();
      return Object.assign({}, d, { score: score(hay) + (whole && d.title.toLowerCase().indexOf(whole) >= 0 ? 3 : 0) });
    }).filter(function (d) { return d.score > 0; })
      .sort(function (a, b) { return b.score - a.score || String(b.date).localeCompare(String(a.date)); })
      .slice(0, limit || MAX_ITEMS);
  }

  /* ---------------- 主动发现：确定性规则提醒 ---------------- */
  function discover() {
    const s = E.state, out = [], ent = s.entries || [], notes = s.dailyNotes || [];
    const today = E.todayKey(), mmdd = today.slice(5), year = today.slice(0, 4);
    const otd = ent.filter(function (e) { const a = String(e.occurred_at || ''); return a.slice(5, 10) === mmdd && a.slice(0, 4) < year; });
    if (otd.length) out.push({ t: '那年今日：' + otd.length + ' 条旧记录', d: '往年的今天留下过 ' + otd.length + ' 条记录，最早在 ' + otd.map(function (e) { return String(e.occurred_at).slice(0, 4); }).sort()[0] + ' 年。', go: 'calendar' });
    const todo = (s.books || []).filter(function (b) { return b.status !== '已读'; });
    if (todo.length) out.push({ t: '还有 ' + todo.length + ' 本书没读完', d: '已读 ' + ((s.books || []).length - todo.length) + ' 本 / 共 ' + (s.books || []).length + ' 本。', go: 'books' });
    const stale = (s.goals || []).filter(function (g) {
      const v = Number(g.progress != null ? g.progress : g.percent);
      return isNaN(v) || v < 100;
    });
    if (stale.length) out.push({ t: stale.length + ' 个目标仍在路上', d: '平均进度 ' + profile().goalAvg + '%，尚未全部走完。', go: 'goals' });
    let gap = 0;
    for (let i = 1; i <= 30; i++) {
      const d = E.shiftDay(today, -i);
      if (!ent.some(function (e) { return E.dayKey(e.occurred_at) === d; })) gap++;
    }
    if (gap > 0) out.push({ t: '最近 30 天有 ' + gap + ' 天没有记录', d: '空白也是人生的一部分；想补就补，不必勉强。', go: 'journal' });
    if (ent.length > notes.length) out.push({ t: '记录 ' + ent.length + ' 条，日记只有 ' + notes.length + ' 篇', d: '有些日子被随手记下了，却还没有写成日记。', go: 'journal' });
    const lastYearSameMonth = ent.filter(function (e) { const a = String(e.occurred_at || ''); return a.slice(0, 7) === (Number(year) - 1) + '-' + today.slice(5, 7); });
    if (lastYearSameMonth.length) out.push({ t: '去年这个月写过 ' + lastYearSameMonth.length + ' 条', d: '同期的痕迹还在，可以回看一遍。', go: 'notes' });
    return out;
  }

  /* ---------------- 外发上下文：可见、可裁剪、有上限 ---------------- */
  function buildContext(items) {
    const out = []; let total = 0;
    (items || []).slice(0, MAX_ITEMS).forEach(function (d) {
      const t = String(d.text == null ? '' : d.text).replace(/\s+/g, ' ').slice(0, MAX_CHARS);
      if (total + t.length > MAX_TOTAL) return;
      total += t.length;
      out.push({ src: d.src, date: d.date, title: String(d.title || '').slice(0, 60), text: t });
    });
    return out;
  }
  /* 唯一的真实模型调用链：只在用户点击并经 #v52Confirm 二次确认后执行 */
  async function ask(question, items) {
    if (!configured()) throw new Error('尚未接入模型服务');
    const body = { question: String(question || '').slice(0, 500), context: buildContext(items) };
    const resp = await fetch(config().url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    if (!resp.ok) throw new Error('模型服务返回 ' + resp.status);
    const j = await resp.json();
    const a = j && (j.answer || (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content));
    if (!a) throw new Error('模型服务未返回内容');
    return String(a);
  }

  /* ---------------- 页面渲染 ---------------- */
  let hits = [], selected = {};
  function bars(rows, unit) {
    if (!rows.length) return '<div class="v52-muted">暂无数据</div>';
    const max = rows[0][1] || 1;
    return '<div class="v52-bars">' + rows.map(function (r) {
      return '<div class="v52-bar"><span>' + esc(r[0]) + '</span><i style="width:' + Math.max(3, Math.round(r[1] / max * 100)) + '%"></i><b>' + r[1] + (unit || '') + '</b></div>';
    }).join('') + '</div>';
  }
  function renderCopilot() {
    const box = $('#copilotBody'); if (!box) return;
    const p = profile(), found = discover();
    let h = '<div class="page-head"><div><h1>人生副驾 · 认识自己</h1>' +
      '<p>先不谈模型：这一页的全部内容都由你自己的记录在本地算出来、检索出来</p></div></div>';
    h += '<div class="v52-state' + (configured() ? ' on' : '') + '">' +
      '<b>' + (configured() ? '🛰 已接入模型服务' : '◌ 模型尚未接入') + '</b>' +
      '<span>' + (configured()
        ? '提问前会先让你看清将要发送的记录片段，确认后才会调用；密钥不在本站。'
        : '以下「认识自己 / 理解人生 / 主动发现 / 辅助记录」均为本地计算与本地检索，<b>不是 AI 结论</b>；不配置任何东西也能正常使用。') + '</span>' +
      '<button class="btn ghost sm" id="v52Contract">查看接入契约</button></div>';

    h += '<div class="v52-grid2">';
    h += '<div class="v52-sec"><div class="v52-sec-t">认识自己 <span>真实数据统计</span></div>' +
      '<div class="v52-nums"><span><b>' + p.entries + '</b> 条记录</span><span><b>' + p.notes + '</b> 篇日记</span>' +
      '<span><b>' + p.read + '</b> 本已读</span><span><b>' + p.persons + '</b> 位人物</span>' +
      '<span><b>' + p.goals + '</b> 个目标</span><span><b>' + p.works + '</b> 份作品</span></div>' +
      '<div class="v52-sub">记录跨度</div><div class="v52-muted">' + (p.first ? esc(p.first) + ' → ' + esc(p.last) : '还没有带日期的记录') + '</div>' +
      '<div class="v52-sub">记录类型分布</div>' + bars(p.types, ' 条') +
      '<div class="v52-sub">最常出现的标签</div>' + bars(p.tags, ' 次') +
      '<div class="v52-sub">逐年记录</div>' + bars(p.years, ' 条') +
      '<div class="v52-sub">本年逐月</div>' + bars(p.months, ' 条') + '</div>';
    h += '<div class="v52-sec"><div class="v52-sec-t">主动发现 <span>规则提醒，不是推测</span></div>' +
      (found.length ? '<div class="v52-found">' + found.map(function (x, i) {
        return '<div class="v52-f" data-v52go="' + esc(x.go) + '"><b>' + esc(x.t) + '</b><span>' + esc(x.d) + '</span></div>';
      }).join('') + '</div>' : '<div class="v52-muted">暂时没有需要提醒的事。</div>') +
      '<div class="v52-note">以上由固定规则与日期计算得出，不含任何模型推断；点任一条可跳到对应页面。</div></div>';
    h += '</div>';

    h += '<div class="v52-sec"><div class="v52-sec-t">理解人生 <span>本地全文检索</span></div>' +
      '<div class="v52-q"><input class="inp" id="v52Q" placeholder="输入一个词或一句话，从记录、日记、书、说明书里找痕迹…" autocomplete="off">' +
      '<button class="btn sm" id="v52Search">检索</button></div>' +
      '<div id="v52Hits"></div>' +
      '<div class="v52-note">检索在本地完成，结果附来源与日期；勾选后可「复制为写作素材」，或在下方作为模型提问的上下文。</div></div>';

    h += '<div class="v52-sec"><div class="v52-sec-t">AI 对话 <span>' + (configured() ? '真实调用' : '阶段 3 开放') + '</span></div>';
    if (!configured()) {
      h += '<div class="v52-off"><b>这里不放一个点了没反应的按钮。</b>' +
        '<p>纯静态 Pages 不能托管模型密钥，也不该让前端拿着密钥直连模型。等把服务端代理部署好，在「设置与备份 → 人生副驾接入」填一次代理地址，这里才会出现提问框。</p>' +
        '<p>届时每次发送前都会先列出将外发的记录片段供你确认，可逐条取消；发送内容只有你勾选的片段与当前问题，不含整包数据、不含照片、不含密钥。</p>' +
        '<button class="btn ghost sm" id="v52ToCfg">去设置里看接入说明</button></div>';
    } else {
      h += '<div class="v52-note">将使用上方检索结果中勾选的片段作为上下文（最多 ' + MAX_ITEMS + ' 条、每条 ' + MAX_CHARS + ' 字）。发送前可核对与取消。</div>' +
        '<div class="v52-q"><input class="inp" id="v52AskQ" placeholder="想问什么？只能基于你勾选的片段回答" autocomplete="off">' +
        '<button class="btn sm" id="v52Send">发送</button></div><div id="v52Answer"></div>';
    }
    h += '</div>';
    box.innerHTML = h;

    $('#v52Contract').onclick = showContract;
    const toCfg = $('#v52ToCfg'); if (toCfg) toCfg.onclick = function () { L.goto('settings'); setTimeout(function () { const c = $('#v52Cfg'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 200); };
    $$('[data-v52go]', box).forEach(function (d) { d.onclick = function () { L.goto(d.dataset.v52go); }; });
    $('#v52Search').onclick = doSearch;
    const qi = $('#v52Q'); if (qi) qi.onkeydown = function (e) { if (e.key === 'Enter') doSearch(); };
    const send = $('#v52Send'); if (send) send.onclick = openConfirm;
    renderHits();
  }
  function doSearch() {
    const q = $('#v52Q'); if (!q) return;
    hits = retrieve(q.value, MAX_ITEMS);
    selected = {};
    hits.forEach(function (d, i) { selected[i] = true; });
    renderHits();
    if (!hits.length) toast('没有找到相关记录，换个词试试');
  }
  function renderHits() {
    const box = $('#v52Hits'); if (!box) return;
    if (!hits.length) { box.innerHTML = '<div class="v52-muted">还没有检索结果。输入一个词，看看这些年留下的痕迹。</div>'; return; }
    box.innerHTML = '<div class="v52-hits">' + hits.map(function (d, i) {
      return '<div class="v52-hit"><label><input type="checkbox" data-v52sel="' + i + '"' + (selected[i] ? ' checked' : '') + '>' +
        '<span class="v52-hsrc">' + esc(d.src) + (d.date ? ' · ' + esc(d.date) : '') + '</span></label>' +
        '<b>' + esc(d.title || '（无标题）') + '</b><p>' + esc(String(d.text || '').replace(/\s+/g, ' ').slice(0, MAX_CHARS)) + '</p></div>';
    }).join('') + '</div>' +
      '<div class="row" style="margin-top:10px"><button class="btn ghost sm" id="v52Copy">复制为写作素材</button>' +
      '<span class="muted" id="v52SelN"></span></div>';
    $$('[data-v52sel]', box).forEach(function (c) { c.onchange = function () { selected[Number(c.dataset.v52sel)] = c.checked; selN(); }; });
    $('#v52Copy').onclick = copyMaterial;
    selN();
  }
  function picked() { return hits.filter(function (d, i) { return selected[i]; }); }
  function selN() { const n = $('#v52SelN'); if (n) n.textContent = '已勾选 ' + picked().length + ' 条（将作为提问上下文）'; }
  function copyMaterial() {
    const items = picked(); if (!items.length) { toast('先勾选几条片段', true); return; }
    const txt = items.map(function (d) { return '【' + d.src + (d.date ? ' ' + d.date : '') + '】' + (d.title || '') + '\n' + String(d.text || ''); }).join('\n\n');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt);
      else { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); }
      toast('已复制 ' + items.length + ' 条素材，去写点什么吧');
    } catch (e) { toast('复制失败：' + (e && e.message ? e.message : ''), true); }
  }
  /* 外发二次确认：逐条列出，可取消，确认按钮 id 为门禁校验点 #v52Confirm */
  function openConfirm() {
    const q = $('#v52AskQ'), question = q ? q.value.trim() : '';
    if (!question) { toast('先写下想问的问题', true); return; }
    const items = picked(), ctx = buildContext(items);
    if (!ctx.length) { toast('先检索并勾选至少一条片段', true); return; }
    let h = '<h3>确认发送这些内容？</h3><p class="muted">只会发送下面的问题与片段；不含整包数据、不含照片、不含密钥。</p>' +
      '<div class="v52-cfm-q">' + esc(question) + '</div><div class="v52-cfm-list">' +
      ctx.map(function (d) { return '<div class="v52-cfm"><b>' + esc(d.src) + (d.date ? ' · ' + esc(d.date) : '') + '　' + esc(d.title) + '</b><span>' + esc(d.text) + '</span></div>'; }).join('') +
      '</div><div class="modal-foot"><button class="btn ghost" id="v52Cancel">取消</button>' +
      '<button class="btn" id="v52Confirm">确认发送</button></div>';
    L.modal(h);
    $('#v52Cancel').onclick = L.closeModal;
    $('#v52Confirm').onclick = async function () {
      const b = this; b.disabled = true; b.textContent = '调用中…';
      const out = $('#v52Answer');
      try {
        const a = await ask(question, items);
        L.closeModal();
        if (out) out.innerHTML = '<div class="v52-answer"><b>模型回答</b><p>' + esc(a) + '</p></div>';
      } catch (e) {
        L.closeModal();
        if (out) out.innerHTML = '<div class="v52-err">调用失败：' + esc(e && e.message ? e.message : '未知错误') + '</div>';
      }
    };
  }
  function showContract() {
    L.modal('<h3>人生副驾接入契约</h3>' +
      '<div class="v52-cfm-list" style="max-height:330px;overflow:auto">' +
      '<div class="v52-cfm"><b>前端 → 代理</b><span>POST 一个 JSON：question（当前问题）+ context（最多 8 条、每条 220 字、总计 3000 字以内的片段数组，含 src / date / title / text）。</span></div>' +
      '<div class="v52-cfm"><b>代理 → 前端</b><span>返回 { "answer": "…" } 或 OpenAI 兼容的 choices[0].message.content。</span></div>' +
      '<div class="v52-cfm"><b>密钥</b><span>只存在服务端环境变量中，永不返回前端；本站代码、云端主包、本机存储都不保存密钥。</span></div>' +
      '<div class="v52-cfm"><b>安全</b><span>代理校验来源、限制单次条数与频率、记录调用审计但不落原文；提示词要求「只能基于给定片段回答，缺证据就说不知道」。</span></div>' +
      '<div class="v52-cfm"><b>本页边界</b><span>密钥零落地、失败不兜假文本、不整包外发、每次发送前二次确认。</span></div>' +
      '</div><div class="modal-foot"><button class="btn" id="v52Cancel">知道了</button></div>');
    $('#v52Cancel').onclick = L.closeModal;
  }

  /* ---------------- 设置页接入卡片 ---------------- */
  function mountSettings() {
    const page = $('#page-settings'); if (!page || $('#v52Cfg')) return;
    const c = document.createElement('div');
    c.className = 'card'; c.id = 'v52Cfg'; c.style.marginTop = '14px';
    c.innerHTML = '<div class="card-t">🛰 人生副驾接入 <span class="v52-tag">可选 · 非同步配置</span></div>' +
      '<p class="muted" style="margin-bottom:10px">不填也能用：认识自己、理解人生、主动发现、辅助记录全在本机完成。填了才会打开真实模型对话。</p>' +
      '<div class="v52-cfgstate">当前状态：<b>' + (configured() ? '已接入（' + esc(config().url) + '）' : '未接入模型服务') + '</b></div>' +
      '<div class="row"><input class="inp" id="v52Url" type="url" placeholder="https://你的-worker 域名/chat" style="flex:1;min-width:220px" autocomplete="off" spellcheck="false">' +
      '<button class="btn sm" id="v52Save">保存</button><button class="btn ghost sm" id="v52Clear">清除</button>' +
      '<button class="btn ghost sm" id="v52CfgContract">接入契约</button></div>' +
      '<div class="v52-own-note">这里只保存一个服务端代理地址，<b>不保存任何密钥</b>；该地址只在本机浏览器，不进云端主包、不会同步到其它设备。代理需自行部署并保管模型密钥（推荐 Cloudflare Worker）。完整契约见《Life OS AI 人生副驾 阶段2 架构与接入契约》。</div>';
    page.appendChild(c);
    $('#v52Save').onclick = function () {
      const u = $('#v52Url').value;
      if (!setConfig(u)) { toast('请填 https 开头的代理地址', true); return; }
      toast(u.trim() ? '已保存代理地址，AI 对话已开放' : '已清除代理地址');
      if (L.curPage === 'copilot') L.renderAll(); else renderCfgState();
    };
    $('#v52Clear').onclick = function () {
      clearConfig(); const i = $('#v52Url'); if (i) i.value = '';
      toast('已清除，本页能力仍是本地计算'); renderCfgState();
      if (L.curPage === 'copilot') L.renderAll();
    };
    $('#v52CfgContract').onclick = showContract;
  }
  function renderCfgState() {
    const el = $('.v52-cfgstate b'); if (!el) return;
    el.textContent = configured() ? '已接入（' + config().url + '）' : '未接入模型服务';
  }

  /* ---------------- 首页入口 ---------------- */
  function homeEntry() {
    const box = $('#todayBody'); if (!box || $('#v52Entry')) return;
    const d = document.createElement('div');
    d.className = 'v52-entry'; d.id = 'v52Entry';
    d.innerHTML = '<span>✧ 想更懂自己一点？看看这些年留下的痕迹</span><button class="btn ghost sm" id="v52Go">打开人生副驾</button>';
    box.appendChild(d);
    $('#v52Go').onclick = function () { L.goto('copilot'); };
  }

  /* ---------------- 注入与注册 ---------------- */
  function inject() {
    const content = $('.content');
    if (content && !$('#page-copilot')) {
      const sec = document.createElement('section'); sec.className = 'page'; sec.id = 'page-copilot';
      sec.innerHTML = '<div id="copilotBody"></div>'; content.appendChild(sec);
    }
    const nav = $('.nav');
    if (nav && !$('[data-page="copilot"]', nav)) {
      const a = document.createElement('a'); a.dataset.page = 'copilot';
      a.innerHTML = '<span class="ic">✧</span><span class="tx">人生副驾 · 认识自己</span>';
      const anchor = nav.querySelector('[data-page="all"]');
      if (anchor) nav.insertBefore(a, anchor); else nav.appendChild(a);
      a.onclick = function () { L.goto('copilot'); };
    }
  }
  function init() {
    L = window.LifeOS; E = window.Engine; M = window.LifeOSModules;
    if (!L || !E || !M || !M.today) return false;
    inject();
    L.PAGE_META.copilot = ['人生副驾 · 认识自己', '本地计算与本地检索，模型接入后才有真实对话'];
    M.copilot = renderCopilot;
    const orig = M.today;
    M.today = function () { orig.apply(this, arguments); homeEntry(); };
    mountSettings();
    setTimeout(function () { if (L.curPage === 'today') L.renderAll(); }, 120);
    return true;
  }
  function boot(tries) {
    if (init()) return;
    if (tries < 40) setTimeout(function () { boot(tries + 1); }, 100);
  }
  window.LifeOSCopilot = {
    config: config, configured: configured, setConfig: setConfig, clearConfig: clearConfig,
    profile: profile, retrieve: retrieve, discover: discover, buildContext: buildContext, ask: ask
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot(0); });
  else boot(0);
})();
