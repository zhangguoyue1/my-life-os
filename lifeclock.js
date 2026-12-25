/* ============================================================
 * Life OS · 此间光阴（v4.2 增量增强层，原名「生命计时器」）
 * 出生：农历乙亥年正月廿七 · 丑时（凌晨 02:15）
 *       公历 1995-02-26 02:15:00（本地时间）
 * 纯展示、零依赖、不写库、不联网；每秒刷新，页面重绘后自愈挂载。
 * ============================================================ */
(function () {
  'use strict';

  var BIRTH = new Date(1995, 1, 26, 2, 15, 0);
  var BIRTH_SOLAR = '1995年2月26日 02:15';
  var BIRTH_LUNAR = '乙亥年正月廿七 · 丑时';
  // 农历每年正月廿七对应的公历日期（1995–2060，由农历万年历推算，离线可用）
  var LUNAR_BDAYS = ('1995-02-26,1996-03-16,1997-03-05,1998-02-23,1999-03-14,2000-03-02,' +
    '2001-02-19,2002-03-10,2003-02-27,2004-02-17,2005-03-07,2006-02-24,2007-03-16,2008-03-04,' +
    '2009-02-21,2010-03-12,2011-03-01,2012-02-18,2013-03-08,2014-02-26,2015-03-17,2016-03-05,' +
    '2017-02-23,2018-03-14,2019-03-03,2020-02-20,2021-03-10,2022-02-27,2023-02-17,2024-03-07,' +
    '2025-02-24,2026-03-15,2027-03-04,2028-02-21,2029-03-11,2030-03-01,2031-02-18,2032-03-08,' +
    '2033-02-26,2034-03-17,2035-03-06,2036-02-23,2037-03-13,2038-03-02,2039-02-19,2040-03-09,' +
    '2041-02-27,2042-02-17,2043-03-08,2044-02-25,2045-03-15,2046-03-04,2047-02-21,2048-03-11,' +
    '2049-02-28,2050-02-18,2051-03-09,2052-02-27,2053-03-17,2054-03-06,2055-02-23,2056-03-12,' +
    '2057-03-02,2058-02-19,2059-03-10,2060-02-28').split(',');
  var CENTURY = new Date(2095, 1, 26, 2, 15, 0); // 百岁刻度：公历满 100 周年
  var DAY = 24 * 60 * 60 * 1000;
  var HOUR = 60 * 60 * 1000;
  var MIN = 60 * 1000;
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];

  var $ = function (id) { return document.getElementById(id); };
  var pad = function (n) { return n < 10 ? '0' + n : String(n); };
  var num = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var set = function (id, v) { var e = $(id); if (e && e.textContent !== v) e.textContent = v; };

  /* 日历式分解：先数满的周年，再数满的月，再数满的天，余下才是时分秒 */
  function anniversary(y) {
    return new Date(BIRTH.getFullYear() + y, BIRTH.getMonth(), BIRTH.getDate(), 2, 15, 0);
  }
  function plusMonths(d, k) {
    return new Date(d.getFullYear(), d.getMonth() + k, d.getDate(), d.getHours(), d.getMinutes(), 0);
  }
  function parts(now) {
    var y = now.getFullYear() - BIRTH.getFullYear();
    var a = anniversary(y);
    if (a > now) { y--; a = anniversary(y); }
    var m = 0;
    while (m < 12 && plusMonths(a, m + 1) <= now) m++;
    var rest = now - plusMonths(a, m);
    var d = Math.floor(rest / DAY); rest -= d * DAY;
    var h = Math.floor(rest / HOUR); rest -= h * HOUR;
    var mi = Math.floor(rest / MIN); rest -= mi * MIN;
    return { y: y, m: m, d: d, h: h, mi: mi, s: Math.floor(rest / 1000) };
  }
  function nextLunarBirthday(now) {
    for (var i = 0; i < LUNAR_BDAYS.length; i++) {
      var p = LUNAR_BDAYS[i].split('-');
      var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 2, 15, 0);
      if (dt > now) return { label: LUNAR_BDAYS[i], date: dt };
    }
    return null;
  }

  var CARD_HTML =
    '<div class="lc-card" id="lcCard">' +
      '<div class="lc-head"><span class="lc-ic">◷</span><div class="lc-hd-t"><b>此间光阴</b>' +
      '<small>自 ' + BIRTH_SOLAR + ' 起 · ' + BIRTH_LUNAR + ' · 一寸一寸，都算数</small></div>' +
      '<span class="lc-age" id="lcAge">—</span></div>' +
      '<div class="lc-main">' +
        '<span class="lc-u"><b id="lcY">0</b><i>年</i></span>' +
        '<span class="lc-u"><b id="lcMo">0</b><i>月</i></span>' +
        '<span class="lc-u"><b id="lcD">0</b><i>天</i></span>' +
        '<span class="lc-clock"><b id="lcH">00</b><i>:</i><b id="lcMi">00</b><i>:</i><b id="lcS">00</b></span>' +
      '</div>' +
      '<div class="lc-sub">已经走过 <b id="lcDays">0</b> 天 · <b id="lcSecs">0</b> 秒 · 此刻仍在继续</div>' +
      '<div class="lc-foot"><div class="lc-next"><span class="lc-k">下一个农历生日</span>' +
        '<b id="lcNextDate">—</b><span>还有</span><b id="lcNextIn">—</b></div>' +
        '<div class="lc-progress"><div class="lc-ph"><span>若以百岁为刻度</span><b id="lcPct">—</b></div>' +
        '<div class="lc-bar"><i id="lcBar"></i></div></div></div>' +
    '</div>';

  var MINI_HTML = '<div class="lc-mini" id="lcMini"><span class="lc-mini-t">◷ 此间光阴</span>' +
    '<b id="lcMiniDays">0</b><i>天</i><b id="lcMiniClock">00:00:00</b>' +
    '<small>自 ' + BIRTH_SOLAR + '</small></div>';

  var NOW_HTML = '<span class="lc-now" id="lcNow"><b id="lcNowTime">--:--:--</b>' +
    '<small id="lcNowSub">—</small></span>';

  function mount() {
    // 1) 顶栏实时时间
    var right = document.querySelector('.topbar .right');
    if (right && !$('lcNow')) right.insertAdjacentHTML('afterbegin', NOW_HTML);
    // 2) 首页仪表盘 hero-band 的紧凑计时
    var actions = document.querySelector('#page-home .hero-actions');
    if (actions && !$('lcMini')) actions.insertAdjacentHTML('afterend', MINI_HTML);
    // 3)「今天」行动台顶部主卡片（放在 #todayBody 之前，不受 renderAll 重绘影响）
    var today = $('page-today');
    if (today && !$('lcCard')) today.insertAdjacentHTML('afterbegin', CARD_HTML);
  }

  function tick() {
    mount(); // 自愈：任何一层重建 DOM 后，下一秒自动补回
    var now = new Date();
    var p = parts(now);
    var diff = now - BIRTH;
    var days = Math.floor(diff / DAY);
    var secs = Math.floor(diff / 1000);
    var clock = pad(p.h) + ':' + pad(p.mi) + ':' + pad(p.s);

    // 顶栏
    set('lcNowTime', pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds()));
    var dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var dayPct = ((now - dayStart) / DAY * 100).toFixed(1);
    set('lcNowSub', (now.getMonth() + 1) + '月' + now.getDate() + '日 周' + WEEK[now.getDay()] + ' · 今日已过 ' + dayPct + '%');
    // 紧凑条
    set('lcMiniDays', num(days));
    set('lcMiniClock', clock);
    // 主卡片
    set('lcAge', p.y + ' 岁');
    set('lcY', String(p.y)); set('lcMo', String(p.m)); set('lcD', String(p.d));
    set('lcH', pad(p.h)); set('lcMi', pad(p.mi)); set('lcS', pad(p.s));
    set('lcDays', num(days)); set('lcSecs', num(secs));
    var nb = nextLunarBirthday(now);
    if (nb) {
      var left = nb.date - now;
      var ld = Math.floor(left / DAY);
      var lh = Math.floor((left - ld * DAY) / HOUR);
      set('lcNextDate', nb.label + '（农历正月廿七）');
      set('lcNextIn', ld + ' 天 ' + lh + ' 小时');
    }
    var pct = Math.max(0, Math.min(100, diff / (CENTURY - BIRTH) * 100));
    set('lcPct', pct.toFixed(1) + '%');
    var bar = $('lcBar'); if (bar) bar.style.width = pct.toFixed(2) + '%';
  }

  function init() {
    try {
      tick();
      setInterval(tick, 1000);
      window.LifeClock = {
        ready: true,
        birth: BIRTH,
        birthSolar: BIRTH_SOLAR,
        birthLunar: BIRTH_LUNAR,
        parts: parts,
        nextLunarBirthday: nextLunarBirthday,
        tick: tick,
      };
    } catch (err) { console.error('[LifeClock] init failed', err); }
  }
  setTimeout(init, 400);
})();
