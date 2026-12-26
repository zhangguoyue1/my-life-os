/* Life OS v4.5 · 全局 Ctrl+S 保存层
 * 拦截浏览器「另存为」，按当前上下文找到主保存动作并触发。
 * 不再渲染任何常驻浮动按钮（「已存本机」类提示已清理），只保留键盘快捷键本身。
 */
(function () {
'use strict';
var L = null, E = null;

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

/* 按优先级判定「此刻 Ctrl+S 该保存什么」 */
function context() {
  if (cmdOpen()) return { kind: 'cmd', btn: null };
  if (modalOpen()) {
    var box = $('#modalBox');
    var foot = box && $('.modal-foot', box);
    var b = (foot ? $$('button', foot) : []).filter(isSave)[0] ||
            (box ? $$('button', box).filter(isSave)[0] : null);
    if (b) return { kind: 'modal', btn: b };
  }
  if (quickOpen()) {
    var q = $('#quickSave');
    if (visible(q)) return { kind: 'quick', btn: q };
  }
  var page = activePage();
  if (page) {
    var cands = $$('button', page).filter(isSave);
    if (cands.length) {
      var a = document.activeElement;
      var near = a && a.closest && a.closest('.card,.block,.v3-capture,.v42-focus-card,.page-head');
      var n = near && $$('button', near).filter(isSave)[0];
      var pick = n || cands[0];
      if (pick.id === 'v3CapSave') {
        var cap = document.getElementById('v3Cap');
        if (!cap || !cap.value.trim()) return { kind: 'none', btn: null };
      }
      return { kind: 'inline', btn: pick };
    }
  }
  var ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.closest && ae.closest('.page.on')) {
    return { kind: 'flush', btn: null };
  }
  return { kind: 'none', btn: null };
}

function flushFocused() {
  var a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
    try { a.blur(); return true; } catch (e) {}
  }
  return false;
}
/* 把所有挂了 blur 保存的输入主动落盘一次（幂等） */
function flushAutosave() {
  var page = activePage() || document;
  $$('textarea[data-dn], .v4-sched-actual', page).forEach(function (el) {
    try { el.dispatchEvent(new Event('blur')); } catch (e) {}
  });
  flushFocused();
}

function save() {
  var c = context();
  if (c.kind === 'cmd') return 'cmd';
  if (c.btn) {
    flushFocused();
    var c2 = context();
    var b = (c2.btn && c2.btn.isConnected) ? c2.btn : c.btn;
    if (b && b.isConnected) b.click();
    return c.kind;
  }
  if (c.kind === 'flush') { flushAutosave(); return 'flush'; }
  try { if (E) E.persistMeta(); } catch (e) {}
  return 'none';
}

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

function onKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  var k = (e.key || '').toLowerCase();
  if (k !== 's' && e.keyCode !== 83) return;
  e.preventDefault(); // 拦掉浏览器「另存为网页」
  save();
}

function init() {
  L = window.LifeOS; E = window.Engine;
  if (!L || !E) { setTimeout(init, 80); return; }
  document.addEventListener('keydown', onKey, true); // 捕获阶段，先于各层快捷键
  document.addEventListener('focusin', injectHints);
  document.addEventListener('click', injectHints, true);
  window.LifeOSShortcuts = { ready: true, save: save, context: context };
}
setTimeout(init, 60);
})(window);
