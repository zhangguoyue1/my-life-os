/* Life OS v4.2.1 · 一键保存层
 * 目标：任何「保存」入口都能用 Ctrl+S / ⌘S 触发，并有一个常驻快捷按钮同效。
 * 纯增量：不改原逻辑，只按当前上下文找到主保存按钮并点击；
 *         「失焦即存」型输入先 blur 落盘，再点保存，避免读到旧值。
 * 依赖：window.LifeOS / window.Engine（与 v3/v4 各增强层同款延迟启动）。
 */
(function () {
'use strict';
var L = null, E = null, fab = null, topBtn = null;
var okTimer = null, refreshTimer = null;

function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function visible(el) {
  if (!el) return false;
  if (el.classList && el.classList.contains('hidden')) return false;
  if (el.disabled) return false;
  if (getComputedStyle && getComputedStyle(el).display === 'none') return false;
  var r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}
function isSave(b) {
  if (!b || b.tagName !== 'BUTTON' || !visible(b)) return false;
  if (b.classList.contains('ghost') || b.classList.contains('danger')) return false;
  var id = b.id || '';
  var t = (b.textContent || '').trim();
  if (id === 'mCancel' || /取消|关闭|删除|恢复预置/.test(t)) return false;
  return /Save$/i.test(id) || /保存|存一下/.test(t);
}
function modalOpen() { var m = $('#modal'); return !!(m && !m.classList.contains('hidden')); }
function quickOpen() { var q = $('#quickOverlay'); return !!(q && !q.classList.contains('hidden')); }
function cmdOpen() { var c = document.getElementById('cmdOverlay'); return !!(c && !c.classList.contains('hidden')); }
function activePage() { return $('.page.on'); }
function shortLabel(s) { return String(s || '').replace(/[↵›]/g, '').replace(/\s+/g, ' ').trim().slice(0, 10); }

/* 按优先级判定「此刻 Ctrl+S 该保存什么」 */
function context() {
  if (cmdOpen()) return { kind: 'cmd', btn: null, label: '' };

  // ① 弹窗：只认底部的主保存按钮，绝不误触「确认恢复」这类破坏性按钮
  if (modalOpen()) {
    var box = $('#modalBox');
    var foot = box && $('.modal-foot', box);
    var b = (foot ? $$('button', foot) : []).filter(isSave)[0] ||
            (box ? $$('button', box).filter(isSave)[0] : null);
    if (b) return { kind: 'modal', btn: b, label: '保存' };
  }

  // ② 快速记录面板
  if (quickOpen()) {
    var q = $('#quickSave');
    if (visible(q)) return { kind: 'quick', btn: q, label: '保存这条' };
  }

  // ③ 当前页行内保存按钮（随手记一条 / 周复盘 / 各类维护表单）
  var page = activePage();
  if (page) {
    var cands = $$('button', page).filter(isSave);
    if (cands.length) {
      var a = document.activeElement;
      var near = a && a.closest && a.closest('.card,.block,.v3-capture,.v42-focus-card,.page-head');
      var n = near && $$('button', near).filter(isSave)[0];
      var pick = n || cands[0];
      // 「随手记一条」是常驻按钮：输入框空着时不伪装成有待保存内容
      if (pick.id === 'v3CapSave') {
        var cap = document.getElementById('v3Cap');
        if (!cap || !cap.value.trim()) return { kind: 'none', btn: null, label: '已存本机' };
        return { kind: 'inline', btn: pick, label: '存这条' };
      }
      return { kind: 'inline', btn: pick, label: shortLabel(pick.textContent) || '保存' };
    }
  }

  // ④ 失焦即存型输入（日记 7 区块 / 日程实际完成情况 / 各类 onchange 输入）
  var ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.closest && ae.closest('.page.on')) {
    return { kind: 'flush', btn: null, label: '存下输入' };
  }

  return { kind: 'none', btn: null, label: '已存本机' };
}

function flushFocused() {
  var a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
    try { a.blur(); return true; } catch (e) {}
  }
  return false;
}
/* 把所有挂了 blur 保存的输入主动落盘一次（幂等，重复写同一条无害） */
function flushAutosave() {
  var page = activePage() || document;
  var n = 0;
  $$('textarea[data-dn], .v4-sched-actual', page).forEach(function (el) {
    try { el.dispatchEvent(new Event('blur')); n++; } catch (e) {}
  });
  flushFocused(); // 原生 blur 会自动补发 change，覆盖 onchange 型行内编辑
  return n;
}

function flash(text) {
  if (!fab) return;
  fab.classList.add('sc-ok');
  var tx = $('.sc-tx', fab);
  var old = tx ? tx.textContent : '';
  if (tx) tx.textContent = text || '✓ 已保存';
  clearTimeout(okTimer);
  okTimer = setTimeout(function () {
    fab.classList.remove('sc-ok');
    if (tx) tx.textContent = old;
    refresh();
  }, 950);
}

function save() {
  var c = context();
  if (c.kind === 'cmd') return 'cmd';
  if (c.btn) {
    flushFocused();
    var c2 = context();
    var b = (c2.btn && c2.btn.isConnected) ? c2.btn : c.btn;
    if (b && b.isConnected) b.click();
    flash();
    return c.kind;
  }
  if (c.kind === 'flush') {
    flushAutosave();
    if (L && L.toast) L.toast('已保存到本机 · Ctrl+S');
    flash();
    return 'flush';
  }
  try { if (E) E.persistMeta(); } catch (e) {}
  if (L && L.toast) L.toast('数据本来就在本机 · 无需另存');
  flash('✓ 已在本机');
  return 'none';
}

/* 弹窗底部注入一次快捷键提示，不影响原有按钮绑定 */
function injectHints() {
  if (!modalOpen()) return;
  var foot = $('#modalBox .modal-foot');
  if (!foot || $('.sc-hint', foot)) return;
  if (!$$('button', foot).filter(isSave).length) return;
  var s = document.createElement('span');
  s.className = 'sc-hint';
  s.innerHTML = '按 <kbd>Ctrl+S</kbd> 也可保存';
  foot.insertBefore(s, foot.firstChild);
}

function refresh() {
  if (!fab) return;
  injectHints();
  if (fab.classList.contains('sc-ok')) return;
  var c = context();
  var armed = !!(c.btn || c.kind === 'flush');
  fab.classList.toggle('sc-armed', armed);
  var tx = $('.sc-tx', fab);
  if (tx) tx.textContent = c.label || '已存本机';
  fab.title = armed
    ? (c.kind === 'flush' ? '立即存下当前输入（Ctrl+S）' : '保存：' + (c.label || '当前内容') + ' · Ctrl+S')
    : '数据已在本机 · 按 Ctrl+S 不会弹「另存为」';
}
function queueRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 60);
}

function onKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  var k = (e.key || '').toLowerCase();
  if (k !== 's' && e.keyCode !== 83) return;
  e.preventDefault(); // 拦掉浏览器「另存为网页」
  save();
}

function init() {
  L = window.LifeOS; E = window.Engine;
  fab = document.getElementById('scSaveBtn');
  topBtn = document.getElementById('scTopBtn');
  if (!L || !E || !fab) { setTimeout(init, 80); return; }
  fab.onclick = function () { save(); };
  if (topBtn) topBtn.onclick = function () { save(); };
  document.addEventListener('keydown', onKey, true); // 捕获阶段，先于各层快捷键
  document.addEventListener('focusin', queueRefresh);
  document.addEventListener('focusout', queueRefresh);
  document.addEventListener('click', queueRefresh, true);
  window.addEventListener('hashchange', queueRefresh);
  if (window.MutationObserver) {
    new MutationObserver(queueRefresh).observe(document.body,
      { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  setInterval(refresh, 900);
  refresh();
  window.LifeOSShortcuts = { ready: true, save: save, context: context, refresh: refresh };
}
setTimeout(init, 60);
})(window);
