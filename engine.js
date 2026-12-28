/* Life OS M1 · 数据层与核心算法
 * 严格对应《Life OS 详细设计方案》3.2 / 6.x / 7.x
 * 架构：内存单一真源 state + IndexedDB 持久化（file:// 降级 localStorage）
 * 同源硬规则：任一 Entry 只存一份正文，Repository 不提供复制正文接口
 */
(function (global) {
'use strict';

const DB_NAME = 'lifeos-m1';
const DB_VER = 4;
const SCHEMA_VERSION = 4;
const LS_FALLBACK = 'lifeos-m1-fallback';
const ALL_STORES = ['entries','dailyNotes','goals','persons','links','meta','books','habits','topics','manual','capsules','attachments','projects','focus','career','weeklyReviews','schedule','scheduleLog','financePlan','financeTx','debts','photoGroups','dict'];
const DAY = 86400000;

const TYPE_META = {
  idea:      { label: '一个想法',   tag: 'g',  emoji: '💡', layer: 'L3' },
  todo:      { label: '一个待办',   tag: 'g',  emoji: '☑', layer: 'L1' },
  aha:       { label: '一个啊哈',   tag: 'y',  emoji: '✦', layer: 'L3' },
  gratitude: { label: '一件感恩',   tag: 'y',  emoji: '♡', layer: 'L1' },
  quote:     { label: '一条名言',   tag: 'b',  emoji: '❝', layer: 'L3' },
  event:     { label: '一件人生大事', tag: 'y', emoji: '◆', layer: 'L2' },
  diary:     { label: '流水账',     tag: 'gray', emoji: '✎', layer: 'L1' },
  lesson:    { label: '遗憾与教训', tag: 'r',  emoji: '⚑', layer: 'L3' },
  excerpt:   { label: '读书摘录',   tag: 'b',  emoji: '❧', layer: 'L3' },
  decision:  { label: '决策档案',   tag: 'y',  emoji: '◈', layer: 'L3' },
  travel:    { label: '旅行足迹',   tag: 'g',  emoji: '✈', layer: 'L2' },
  finance:   { label: '财务里程碑', tag: 'y',  emoji: '◉', layer: 'L2' },
  health:    { label: '健康记录',   tag: 'g',  emoji: '♥', layer: 'L2' },
  photo:     { label: '照片记忆',   tag: 'b',  emoji: '▣', layer: 'L2' },
  habit_log: { label: '习惯打卡',   tag: 'g',  emoji: '✓', layer: 'L2' },
};
const QUICK_TYPES = ['idea', 'todo', 'aha', 'gratitude', 'quote', 'event'];
// 并集：PRD 九类 + 预置档案原有分类，避免编辑预置大事时静默丢分类
const EVENT_CATS = ['人生转折','工作事业','财富积累','人际关系','旅行生活','成长突破','遗憾教训','荣誉成就',
  '学习','起点','成长','心理','健康','习惯','投资','修心','事业','梳理','作息','愿景','未分类'];
const PERSON_IDENTITIES = ['人生导师','企业家','思想家','科学家','作家','身边值得尊敬的人'];
const MANUAL_CHAPTERS = ['我是谁','成长经历','工作经历','性格','价值观','喜欢与不喜欢','优势与不足','重视的人与关系','希望成为的人','人生原则'];

function uid() {
  return 'e-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}
function pad(n) { return String(n).padStart(2, '0'); }
function dayKey(d) {
  const x = d instanceof Date ? d : new Date(d);
  return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
}
function todayKey() { return dayKey(new Date()); }
function parseDay(s) { return new Date((s || todayKey()) + 'T12:00:00'); }
function shiftDay(s, delta) { const d = parseDay(s); d.setDate(d.getDate() + delta); return dayKey(d); }
function nowIso() { return new Date().toISOString(); }
const WEEK = ['星期日','星期一','星期二','星期三','星期四','星期五','星期六'];

/* ============ 内存单一真源 ============ */
const state = {
  entries: [], dailyNotes: [], goals: [], persons: [], links: [],
  books: [], habits: [], topics: [], manual: [], capsules: [], attachments: [],
  projects: [], focus: [], career: [], weeklyReviews: [],
  schedule: [], scheduleLog: [], financePlan: [], financeTx: [], debts: [], photoGroups: [], dict: null,
  meta: { schemaVersion: SCHEMA_VERSION, seeded: false, quoteBag: [], lastShownQuote: null, draft: null, snapshots: [], openedModules: {}, reviews: {}, lastExportAt: null, onboarded: false },
};

/* ============ IndexedDB 封装（带超时兜底，避免受限环境挂起） ============ */
let idb = null;
// v4.9：启动完整性信号。ready 之前禁止任何全量覆写/同步推送；loadFailed 时绝不覆盖主存。
let ready = false, loadFailed = false;
let _readyWaiters = [];
const readyPromise = new Promise(function (res) { _readyWaiters.push(res); });
function markReady() { ready = true; const w = _readyWaiters; _readyWaiters = []; w.forEach(function (f) { try { f(state); } catch (e) {} }); }
function isReady() { return ready; }
function whenReady() { return readyPromise; }
function storageHealth() {
  return { ready: ready, loadFailed: loadFailed, idb: !!idb,
           entries: state.entries.length, dailyNotes: state.dailyNotes.length,
           metaSeeded: !!state.meta.seeded, schemaVersion: SCHEMA_VERSION };
}
function withTimeout(p, ms, fallback) {
  return Promise.race([p, new Promise(function (resolve) { setTimeout(function () { resolve(fallback); }, ms); })]);
}
function openDB() {
  return withTimeout(new Promise(function (resolve) {
    if (!global.indexedDB) return resolve(null);
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VER); } catch (e) { return resolve(null); }
    req.onupgradeneeded = function (e) {
      const db = e.target.result;
      ['entries','dailyNotes','goals','persons','links','meta','books','habits','topics','manual','capsules','attachments','projects','focus','career','weeklyReviews','schedule','scheduleLog','financePlan','financeTx','debts','photoGroups','dict'].forEach(function (s) {
        if (!db.objectStoreNames.contains(s)) {
          const key = (s === 'dailyNotes') ? 'date' : (s === 'meta' ? 'key' : 'id');
          db.createObjectStore(s, { keyPath: key });
        }
      });
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { resolve(null); };
    req.onblocked = function () { resolve(null); };
  }), 1200, null);
}
function tx(store, mode, fn) {
  return new Promise(function (resolve, reject) {
    if (!idb) return resolve(null);
    try {
      const t = idb.transaction(store, mode);
      const os = t.objectStore(store);
      const out = fn(os);
      t.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
      t.onerror = function () { reject(t.error); };
    } catch (e) { reject(e); }
  });
}
function putAll(store, arr, keyField) {
  return new Promise(function (resolve, reject) {
    if (!idb) return resolve();
    try {
      const t = idb.transaction(store, 'readwrite');
      const os = t.objectStore(store);
      arr.forEach(function (o) { os.put(o); });
      t.oncomplete = function () { resolve(); };
      t.onerror = function () { reject(t.error); };
    } catch (e) { reject(e); }
  });
}
function clearStore(store) {
  return new Promise(function (resolve, reject) {
    if (!idb) return resolve();
    try {
      const t = idb.transaction(store, 'readwrite');
      t.objectStore(store).clear();
      t.oncomplete = function () { resolve(); };
      t.onerror = function () { reject(t.error); };
    } catch (e) { reject(e); }
  });
}
function persistMeta() {
  return tx('meta', 'readwrite', function (os) {
    os.put({ key: 'state', value: state.meta });
  });
}
function persistAll() {
  // v4.1：IndexedDB 唯一主存；localStorage 只留轻量 meta，避免照片正文撑爆配额
  writeFallbackMeta();
  if (!idb) { emergencyFull(); return Promise.resolve(); }
  const jobs = [
    persistMeta(),
    clearStore('entries').then(function () { return putAll('entries', state.entries); }),
    clearStore('dailyNotes').then(function () { return putAll('dailyNotes', state.dailyNotes); }),
    clearStore('goals').then(function () { return putAll('goals', state.goals); }),
    clearStore('persons').then(function () { return putAll('persons', state.persons); }),
    clearStore('links').then(function () { return putAll('links', state.links); }),
    clearStore('books').then(function () { return putAll('books', state.books); }),
    clearStore('habits').then(function () { return putAll('habits', state.habits); }),
    clearStore('topics').then(function () { return putAll('topics', state.topics); }),
    clearStore('manual').then(function () { return putAll('manual', state.manual); }),
    clearStore('capsules').then(function () { return putAll('capsules', state.capsules); }),
    clearStore('attachments').then(function () { return putAll('attachments', state.attachments); }),
    clearStore('projects').then(function () { return putAll('projects', state.projects); }),
    clearStore('focus').then(function () { return putAll('focus', state.focus); }),
    clearStore('career').then(function () { return putAll('career', state.career); }),
    clearStore('weeklyReviews').then(function () { return putAll('weeklyReviews', state.weeklyReviews); }),
    clearStore('schedule').then(function () { return putAll('schedule', state.schedule); }),
    clearStore('scheduleLog').then(function () { return putAll('scheduleLog', state.scheduleLog); }),
    clearStore('financePlan').then(function () { return putAll('financePlan', state.financePlan); }),
    clearStore('financeTx').then(function () { return putAll('financeTx', state.financeTx); }),
    clearStore('debts').then(function () { return putAll('debts', state.debts); }),
    clearStore('photoGroups').then(function () { return putAll('photoGroups', state.photoGroups); }),
    clearStore('dict').then(function () { return putAll('dict', state.dict ? [state.dict] : []); }),
  ];
  // 超时 ≠ 写失败（IndexedDB 事务超时后仍会继续完成），先异步复查再决定是否降落
  return withTimeout(Promise.all(jobs), 6000, null).then(function (r) {
    if (!r) scheduleVerify(); else clearFallbackDirty();
    return r;
  }).catch(function (e) { emergencyFull(); throw e; });
}
let verifyTimer = null;
function scheduleVerify() {
  if (verifyTimer) return;
  verifyTimer = setTimeout(async function () {
    verifyTimer = null;
    try {
      const n = await withTimeout(tx('entries', 'readonly', function (os) { return os.count(); }), 2500, null);
      if (!idb) { emergencyFull(); return; }
      if (n === null) return;   // 只是读得慢，写队列仍会追上；保留 dirty 标记，不写全量
      clearFallbackDirty();     // IDB 活着即认为主存有效，落后部分由串行写队列补齐
    } catch (e) { if (!idb) emergencyFull(); }
  }, 2500);
}

/* ============ v4.1 存储瘦身：轻量 meta / 异常降落伞 / IDB 全量装载 ============ */
// 回滚快照只留在 IndexedDB 的 meta store；localStorage 的 meta 必须是真正的轻量子集
function liteMeta() {
  const m = Object.assign({}, state.meta);
  delete m.snapshots;
  // v5.0：alignedRev 是「IDB 与 localStorage 同步基线的代际绑定」凭据，
  // 只存于 IndexedDB，绝不进 localStorage 兜底，否则 IDB 被清空时代际检测会失效。
  delete m.alignedRev;
  return m;
}
function writeFallbackMeta() {
  try {
    localStorage.setItem(LS_FALLBACK, JSON.stringify({ __idb: !!idb, meta: liteMeta(), dirty: true }));
  } catch (e) {}
}
function clearFallbackDirty() {
  try {
    const raw = localStorage.getItem(LS_FALLBACK); if (!raw) return;
    const p = JSON.parse(raw);
    if (p && p.__idb === true) { p.dirty = false; localStorage.setItem(LS_FALLBACK, JSON.stringify(p)); }
  } catch (e) {}
}
// 降落伞只在 IDB 确实不可用时启用；IDB 活着时绝不把全量写回 localStorage（否则瘦身形同虚设）
function emergencyFull() {
  if (idb) return;
  try { localStorage.setItem(LS_FALLBACK, JSON.stringify(serialize())); } catch (e) {}
}
function fallbackSave() {
  if (idb) { writeFallbackMeta(); return; }
  try { localStorage.setItem(LS_FALLBACK, JSON.stringify(serialize())); } catch (e) { throw new Error('存储不可写'); }
}
// v4.9：三态结果 ok（确认读到数据或确认空库）/ failed（读超时或异常，禁止据此覆写主存）/ empty
const LOAD_ERR = { __err: true };
async function loadFromIDBAll() {
  const names = ALL_STORES.filter(function (n) { return n !== 'meta' && n !== 'dict'; });
  const rs = await Promise.all(names.map(function (n) {
    return withTimeout(tx(n, 'readonly', function (os) { return os.getAll(); }), 2500, LOAD_ERR).catch(function () { return LOAD_ERR; });
  }));
  // 关键：任一 store 读取超时或抛错，说明 IDB 此刻不可靠；绝不能把「没读到」当成「空库」，
  // 否则 init 会用空/种子 state 调 persistAll() 清空真实数据。
  if (rs.some(function (r) { return r === LOAD_ERR || !Array.isArray(r); })) return { ok: false, failed: true, empty: false };
  const map = {}; names.forEach(function (n, i) { map[n] = rs[i]; });
  const empty = !map.entries || !map.entries.length;
  names.forEach(function (n) { if (map[n]) state[n] = map[n]; });
  try {
    const d = await withTimeout(tx('dict', 'readonly', function (os) { return os.getAll(); }), 1500, LOAD_ERR);
    if (d !== LOAD_ERR && Array.isArray(d)) state.dict = d[0] || null;
    const m = await withTimeout(tx('meta', 'readonly', function (os) { return os.get('state'); }), 1500, LOAD_ERR);
    if (m !== LOAD_ERR && m && m.value) state.meta = Object.assign(state.meta, m.value);
  } catch (e) {}
  return { ok: true, failed: false, empty: empty };
}
// v4.9：allowSeed 仅在「确认是全新空库且无云端数据」时才为 true；
// 启动期绝不因 IDB 未装载完成而误灌种子（这正是 141 条种子覆盖 150 条真实数据的元凶之一）。
function applySeedUpgrade(allowSeed) {
  const S = global.LIFEOS_SEED;
  const CLONE = function (x) { return JSON.parse(JSON.stringify(x)); };
  const KEYS = ['books','habits','topics','manual','capsules','attachments','projects','focus','career','weeklyReviews','schedule','scheduleLog','financePlan','financeTx','debts','photoGroups'];
  if (allowSeed && !state.meta.seeded && state.entries.length === 0 && S) {
    state.entries = CLONE(S.entries || []); state.goals = CLONE(S.goals || []);
    state.persons = CLONE(S.persons || []); state.links = CLONE(S.links || []);
    KEYS.forEach(function (k) { state[k] = CLONE(S[k] || []); });
    state.dict = S.dict ? CLONE(S.dict) : null;
    state.meta.seeded = true;
  }
  // 补齐空缺子表（不动已有 entries/dailyNotes），仅在确认读到真实数据后调用
  if (allowSeed && S && state.entries.length) {
    KEYS.forEach(function (k) {
      const seedArr = S[k] || [];
      if (!state[k] || state[k].length === 0) state[k] = CLONE(seedArr);
      else if (k === 'manual') {
        if (!state.dict && S.dict) state.dict = CLONE(S.dict);
        seedArr.forEach(function (x) {
          const cur = state[k].find(function (y) { return y.chapter === x.chapter; });
          if (!cur) state[k].push(CLONE(x));
          else if (!cur.content && x.content) cur.content = x.content;
        });
      }
    });
  }
}
function storageInfo() {
  let raw = null, p = null;
  try { raw = localStorage.getItem(LS_FALLBACK); p = JSON.parse(raw || 'null'); } catch (e) {}
  return { mode: (p && p.__idb === true) ? 'idb' : 'local', idb: !!idb,
           lsBytes: (raw || '').length, dirty: !!(p && p.__idb === true && p.dirty), schemaVersion: SCHEMA_VERSION };
}

/* ============ 序列化（导出/快照统一格式） ============ */
/* 导出范围：
   * - 'full'          完整备份（可 100% 回导，含全部私密与胶囊全文）
   * - 'full_no_secret' 完整备份但排除 secret 条目与未解锁胶囊正文
   * - 'public'        仅公开范围：只含 visibility==='public' 的条目，胶囊正文占位，不含日记/复盘/画像
   */
function serialize(scope) {
  scope = scope || 'full';
  const isPublic = scope === 'public';
  const noSecret = scope === 'full_no_secret';
  let entries = state.entries.slice();
  if (isPublic) entries = entries.filter(function (e) { return e.visibility === 'public'; });
  else if (noSecret) entries = entries.filter(function (e) { return e.visibility !== 'secret'; });
  // 排除锁定胶囊关联的正文条目
  const lockedIds = {};
  (state.capsules || []).forEach(function (c) { if (capsuleLocked(c) && c.payload_entry_id) lockedIds[c.payload_entry_id] = true; });
  entries = entries.filter(function (e) { return !lockedIds[e.id]; });

  let capsules = (state.capsules || []).map(function (c) {
    const lock = capsuleLocked(c);
    if (isPublic && (lock || c.visibility !== 'public')) return null;
    const copy = Object.assign({}, c);
    if ((isPublic || noSecret) && (lock || c.visibility === 'secret')) copy.content = '【未解锁 / 私密胶囊·正文不导出】';
    return copy;
  }).filter(Boolean);

  return {
    app: 'life-os-m1', schemaVersion: SCHEMA_VERSION, exportedAt: nowIso(), scope: scope,
    counts: { entries: entries.length, dailyNotes: isPublic ? 0 : state.dailyNotes.length, goals: state.goals.length, persons: state.persons.length, links: state.links.length, books: state.books.length, habits: state.habits.length, projects: state.projects.length, focus: state.focus.length, career: state.career.length, weeklyReviews: isPublic ? 0 : state.weeklyReviews.length, capsules: capsules.length,
      schedule: state.schedule.length, financeTx: isPublic ? 0 : state.financeTx.length, debts: isPublic ? 0 : state.debts.length },
    entries: entries,
    dailyNotes: isPublic ? [] : state.dailyNotes,
    goals: isPublic ? state.goals.filter(function (g) { return g.confirmed && g.visibility !== 'secret'; }) : state.goals,
    persons: isPublic ? [] : state.persons,
    links: isPublic ? [] : state.links,
    books: state.books, habits: state.habits, topics: isPublic ? [] : state.topics,
    manual: isPublic ? [] : state.manual, capsules: capsules, attachments: isPublic ? [] : state.attachments,
    projects: state.projects, focus: isPublic ? [] : state.focus, career: isPublic ? [] : state.career,
    weeklyReviews: isPublic ? [] : state.weeklyReviews,
    schedule: state.schedule, scheduleLog: isPublic ? [] : state.scheduleLog,
    financePlan: isPublic ? [] : state.financePlan, financeTx: isPublic ? [] : state.financeTx,
    debts: isPublic ? [] : state.debts, photoGroups: state.photoGroups, dict: state.dict,
    meta: { quoteBag: state.meta.quoteBag, lastShownQuote: state.meta.lastShownQuote, openedModules: state.meta.openedModules, reviews: state.meta.reviews, lastExportAt: state.meta.lastExportAt, onboarded: state.meta.onboarded },
  };
}
function validatePack(p) {
  if (!p || typeof p !== 'object') return '文件不是有效的 JSON 对象';
  if (p.app !== 'life-os-m1') return '不是 Life OS 备份包（app 标识不匹配）';
  if (typeof p.schemaVersion !== 'number') return '备份包缺少 schemaVersion';
  if (p.schemaVersion > SCHEMA_VERSION) return '备份包版本高于当前应用，请升级应用后再导入';
  if (!Array.isArray(p.entries) || !Array.isArray(p.dailyNotes)) return '备份包结构损坏（缺少 entries / dailyNotes）';
  for (let i = 0; i < p.entries.length; i++) {
    const e = p.entries[i];
    if (!e || typeof e.id !== 'string' || typeof e.type !== 'string') return '第 ' + (i + 1) + ' 条条目结构损坏';
  }
  return null;
}
function loadFromPack(p) {
  state.entries = p.entries;
  state.dailyNotes = p.dailyNotes || [];
  state.goals = p.goals || [];
  state.persons = p.persons || [];
  state.links = p.links || [];
  state.books = p.books || []; state.habits = p.habits || []; state.topics = p.topics || [];
  state.manual = p.manual || []; state.capsules = p.capsules || []; state.attachments = p.attachments || [];
  state.projects = p.projects || []; state.focus = p.focus || []; state.career = p.career || [];
  state.weeklyReviews = p.weeklyReviews || [];
  state.schedule = p.schedule || []; state.scheduleLog = p.scheduleLog || [];
  state.financePlan = p.financePlan || []; state.financeTx = p.financeTx || [];
  state.debts = p.debts || []; state.photoGroups = p.photoGroups || []; state.dict = p.dict || null;
  state.meta.lastExportAt = (p.meta && p.meta.lastExportAt) || null;
  state.meta.onboarded = !!(p.meta && p.meta.onboarded);
  state.meta.quoteBag = (p.meta && p.meta.quoteBag) || [];
  state.meta.lastShownQuote = (p.meta && p.meta.lastShownQuote) || null;
  state.meta.seeded = true;
}

/* ============ 初始化（v4.9 严格分阶段，杜绝「未装载先覆写」） ============ */
async function init() {
  // 阶段 0：读 localStorage。轻量 meta 仅补 meta；旧版全量 pack 优先采信。
  let lsFull = false, raw = null;
  try { raw = localStorage.getItem(LS_FALLBACK); } catch (e) {}
  if (raw) {
    try {
      const p = JSON.parse(raw);
      if (p && p.__idb === true) state.meta = Object.assign(state.meta, p.meta || {});
      else if (validatePack(p)) { loadFromPack(p); lsFull = true; }
    } catch (e) {}
  }
  // 阶段 1：打开 IndexedDB
  idb = await openDB();
  if (!idb) {
    // IDB 打不开：绝不用空 state 覆盖已有 localStorage 全量兜底（v4.1 后兜底可能是唯一副本）。
    // 保持 ready 信号发出（让同步层从云端拉取），并后台重试打开主存。
    loadFailed = true;
    scheduleIDBRetry();
    markReady();
    return state;
  }
  // 阶段 2：从 IDB 全量装载（仅当 localStorage 不是更优先的全量 pack）
  if (lsFull) {
    // localStorage 全量 pack 为较新数据源：写回 IDB 后转轻量 meta
    applySeedUpgrade(true);
    writeFallbackMeta();
    persistAll().catch(function () {});
    markReady();
    return state;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await loadFromIDBAll();
    if (r.ok) {
      // 阶段 3：确认读成功（真数据或真空库）后，才允许 seed 补齐与落盘
      loadFailed = false;
      applySeedUpgrade(r.empty);
      writeFallbackMeta();
      persistAll().catch(function () {});
      markReady();
      return state;
    }
    // 读超时/异常：绝不 seed、绝不 persistAll，短暂后重试一次
    loadFailed = true;
  }
  // 连续两次读失败：标记失败，保持 state 为空，绝不覆写 IDB/localStorage 真实数据。
  // 同步层会等待就绪后强制从云端拉取恢复，恢复时通过 origCommit 一次性写回 IDB。
  loadFailed = true;
  markReady();
  return state;
}
// 启动瞬间 IDB 打开超时（受限/繁忙环境）不代表不可用：延迟重试，恢复后先装载再落盘
let idbRetry = 0;
function scheduleIDBRetry() {
  if (idb || idbRetry >= 3) return;
  idbRetry++;
  setTimeout(async function () {
    if (idb) return;
    idb = await openDB();
    if (!idb) { scheduleIDBRetry(); return; }
    const r = await loadFromIDBAll();
    if (r.ok) {
      loadFailed = false;
      applySeedUpgrade(r.empty);
      writeFallbackMeta();
      persistAll().catch(function () {});
    } else {
      scheduleIDBRetry();
    }
  }, 1200);
}

/* ============ 统一 Repository（不提供复制正文接口） ============ */
function getEntry(id) { return state.entries.find(function (e) { return e.id === id; }) || null; }

function makeEntry(type, body, opts) {
  opts = opts || {};
  const text = (body || '').trim();
  const first = text.split('\n')[0].trim();
  const now = nowIso();
  const e = {
    id: opts.id || uid(),
    type: type,
    title: opts.title || first.slice(0, 20),
    body: text,
    occurred_at: opts.occurred_at || now,
    created_at: opts.created_at || now,
    updated_at: now,
    tags: opts.tags || [],
    source: opts.source || 'manual',
    backdated: !!opts.backdated,
    visibility: opts.visibility || 'private',
    is_milestone: !!opts.is_milestone,
    status: opts.status || '',
    defer_count: opts.defer_count || 0,
    defer_state: opts.defer_state || '',
    goal_id: opts.goal_id || '',
    event_cat: opts.event_cat || '',
  };
  // 各模块扩展字段（review_at / expect_at / book_id / habit_id / city / amount 等）
  Object.keys(opts).forEach(function (k) { if (!(k in e)) e[k] = opts[k]; });
  return e;
}
async function addEntry(type, body, opts) {
  const e = makeEntry(type, body, opts);
  state.entries.push(e);
  await commit();
  return e;
}
async function updateEntry(id, patch) {
  const e = getEntry(id);
  if (!e) return null;
  Object.assign(e, patch, { updated_at: nowIso() });
  await commit();
  return e;
}
async function removeEntry(id) {
  const i = state.entries.findIndex(function (e) { return e.id === id; });
  if (i < 0) return null;
  const e = state.entries.splice(i, 1)[0];
  // 清理关联（不复制正文），但把被删的关联挂在返回值上，供撤销时完整恢复
  const removed = state.links.filter(function (l) { return l.from_id === id || l.to_id === id; });
  state.links = state.links.filter(function (l) { return l.from_id !== id && l.to_id !== id; });
  Object.defineProperty(e, '_removedLinks', { value: removed, enumerable: false, configurable: true });
  await commit();
  return e;
}
/* 撤销删除：条目 + 当时被清掉的关联一起恢复 */
async function restoreEntry(e) {
  if (!e) return null;
  if (!state.entries.some(function (x) { return x.id === e.id; })) state.entries.push(e);
  (e._removedLinks || []).forEach(function (l) {
    if (!state.links.some(function (x) { return x.from_id === l.from_id && x.to_id === l.to_id && x.relation === l.relation; })) state.links.push(l);
  });
  await commit();
  return e;
}
async function addLink(from_id, to_id, relation) {
  if (from_id === to_id) return null;
  const found = state.links.find(function (l) { return l.from_id === from_id && l.to_id === to_id && l.relation === relation; });
  if (found) return found;
  const l = { from_id, to_id, relation };
  state.links.push(l);
  await commit();
  return l;
}
// 串行写队列 + 同步兜底：连续快速写入（如撤销/批量导入）不会因并发全量同步互相 abort。
// localStorage 先行落盘；IndexedDB 失败时降级，不打断用户操作，也不谎报「已保存」数据丢失。
let writeChain = Promise.resolve();
function commit() {
  try { fallbackSave(); } catch (e) { return Promise.reject(new Error('本地存储写入失败')); }
  // v4.9：IDB 装载失败时禁止 persistAll()（它会 clearStore 全库），避免用空 state 清空真实主存。
  // 同步层导入云端真实数据后会先调用 markAdopted() 解除门禁。
  if (!idb || loadFailed) return Promise.resolve();
  const job = writeChain.then(function () { return persistAll(); }).catch(function () { /* 降级：localStorage 已有完整副本 */ });
  writeChain = job.catch(function () {});
  return job;
}
function markAdopted() { loadFailed = false; }

/* ============ DailyNote（7 区块，按 date upsert） ============ */
const DN_BLOCKS = ['A','B','C','D','E','F','G'];
function dnEmpty(date) {
  return { date, createdDay: todayKey(), backdated: false, A:'', B:'', C:'', D:'', E:'', F:'', G:'', edited_date: todayKey(), streak_contributed: false };
}
function getDailyNote(date) {
  return state.dailyNotes.find(function (n) { return n.date === date; }) || null;
}
function dnHasContent(n) { return !!n && DN_BLOCKS.some(function (k) { return (n[k] || '').trim().length > 0; }); }
async function saveDailyNote(date, patch, opts) {
  opts = opts || {};
  let n = getDailyNote(date);
  const isNew = !n;
  if (!n) { n = dnEmpty(date); state.dailyNotes.push(n); }
  Object.assign(n, patch, { edited_date: todayKey() });
  if (isNew) { n.createdDay = todayKey(); n.backdated = date !== todayKey(); }
  n.streak_contributed = !n.backdated && n.createdDay === date && dnHasContent(n);
  // 同源：F 区块的啊哈与 D 区块的感恩，同步为 Entry（正文只存 Entry，区块仅作索引提示）
  syncDiaryEntries(n);
  await commit();
  return n;
}
function syncDiaryEntries(n) {
  // 用固定 source_key 保证同一天同一区块对应唯一 Entry，编辑正文改的是同一份 Entry
  const map = [
    { k: 'D', type: 'gratitude', tag: '来自日记·感恩' },
    { k: 'F', type: 'aha', tag: '来自日记·啊哈' },
  ];
  map.forEach(function (m) {
    const text = (n[m.k] || '').trim();
    const key = 'diary-' + n.date + '-' + m.k;
    let e = state.entries.find(function (x) { return x.source_key === key; });
    if (!text) { if (e) { const i = state.entries.indexOf(e); if (i >= 0) state.entries.splice(i, 1); } return; }
    if (!e) {
      e = makeEntry(m.type, text, { occurred_at: n.date + 'T12:00:00.000Z', tags: [m.tag], source: 'from_diary' });
      e.source_key = key;
      state.entries.push(e);
    } else {
      e.body = text;
      e.title = text.split('\n')[0].trim().slice(0, 20);
      e.updated_at = nowIso();
    }
  });
}

/* ============ 算法 6.1 连续天数 ============ */
function streak() {
  const valid = {};
  state.dailyNotes.forEach(function (n) {
    if (!n.backdated && n.createdDay === n.date && dnHasContent(n)) valid[n.date] = true;
  });
  const today = todayKey();
  let cursor = valid[today] ? today : shiftDay(today, -1);
  let cur = 0;
  while (valid[cursor]) { cur++; cursor = shiftDay(cursor, -1); }
  const sorted = Object.keys(valid).sort();
  let best = 0, run = 0, prev = null;
  sorted.forEach(function (d) {
    run = (prev && shiftDay(prev, 1) === d) ? run + 1 : 1;
    if (run > best) best = run;
    prev = d;
  });
  return { current: cur, longest: best, validDays: valid };
}

/* ============ 算法 6.2 顺延队列 ============ */
function deferQueue() {
  const yest = shiftDay(todayKey(), -1);
  const list = [];
  const yn = getDailyNote(yest);
  if (yn && (yn.G || '').trim()) {
    const resolved = yn.gResolved || [];
    (yn.G || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (line) {
      const key = 'g-' + line;
      if (resolved.indexOf(key) >= 0) return; // 已确认/改期/忽略，不再重复进队列
      list.push({ text: line.replace(/^[-•\d.、)\s]+/, ''), origin: '昨日 G 明日计划', date: yest, key: key, defer_count: 0 });
    });
  }
  state.entries.filter(function (e) {
    return e.type === 'todo' && e.status !== 'done' && e.defer_state !== 'dropped' && dayKey(e.occurred_at) === yest;
  }).forEach(function (e) {
    list.push({ text: e.title, origin: '昨日未完成待办', date: yest, key: 'todo-' + e.id, id: e.id, defer_count: e.defer_count || 0 });
  });
  return list;
}
async function resolveDefer(item, action) {
  // G 区块来源没有 entry id，用 note.gResolved 记录处理状态，避免队列不消减
  if (!item.id && item.key && item.key.indexOf('g-') === 0 && item.date) {
    const n = getDailyNote(item.date);
    if (n) {
      const arr = (n.gResolved || []).slice();
      if (arr.indexOf(item.key) < 0) arr.push(item.key);
      await saveDailyNote(item.date, { gResolved: arr });
    }
  }
  if (action === 'confirm') {
    await addEntry('todo', item.text, { goal_id: item.goal_id || '' });
    if (item.id) await updateEntry(item.id, { defer_state: 'confirmed' });
  } else if (action === 'drop') {
    if (item.id) await updateEntry(item.id, { defer_state: 'dropped' });
  } else if (action === 'defer') {
    if (item.id) await updateEntry(item.id, { defer_count: (item.defer_count || 0) + 1, defer_state: 'deferred' });
  }
}

/* ============ 算法 6.3 洗牌袋随机名言 ============ */
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
function nextQuote() {
  const pool = state.entries.filter(function (e) { return e.type === 'quote' && e.visibility !== 'hidden'; });
  if (!pool.length) return null;
  const ids = {};
  pool.forEach(function (e) { ids[e.id] = true; });
  state.meta.quoteBag = (state.meta.quoteBag || []).filter(function (id) { return ids[id]; });
  if (!state.meta.quoteBag.length) {
    state.meta.quoteBag = shuffle(pool.map(function (e) { return e.id; }));
    if (state.meta.quoteBag.length > 1 && state.meta.quoteBag[0] === state.meta.lastShownQuote) {
      const t = state.meta.quoteBag[0]; state.meta.quoteBag[0] = state.meta.quoteBag[1]; state.meta.quoteBag[1] = t;
    }
  }
  const id = state.meta.quoteBag.pop();
  state.meta.lastShownQuote = id;
  persistMeta();
  return getEntry(id);
}

/* ============ 算法 6.4 检索与空壳率 ============ */
function search(q, type, tag) {
  q = (q || '').trim().toLowerCase();
  let arr = searchableEntries(); // 未解锁胶囊正文不进检索
  if (type) arr = arr.filter(function (e) { return e.type === type; });
  if (tag) arr = arr.filter(function (e) { return (e.tags || []).indexOf(tag) >= 0; });
  if (q) {
    arr = arr.filter(function (e) {
      const hay = ((e.title || '') + ' ' + (e.body || '') + ' ' + (e.tags || []).join(' ')).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  arr.sort(function (a, b) { return (b.occurred_at || '').localeCompare(a.occurred_at || ''); });
  return arr;
}
function allTags() {
  const s = {};
  state.entries.forEach(function (e) { (e.tags || []).forEach(function (t) { s[t] = true; }); });
  return Object.keys(s).sort();
}
function metrics() {
  const days = Object.keys(streak().validDays).length;
  const reviews = Object.keys(state.meta.reviews || {}).length;
  const opened = Object.keys(state.meta.openedModules || {}).length;
  return { totalEntries: state.entries.length, validDays: days, reviews: reviews, openedModules: opened };
}

/* ============ 算法 6.5 相似提示 ============ */
function similarRecent(body) {
  const t = (body || '').trim();
  if (!t) return false;
  const now = Date.now();
  return state.entries.some(function (e) {
    if (e.body.trim() !== t) return false;
    return Math.abs(new Date(e.created_at).getTime() - now) < 60000;
  });
}

/* ============ 快照与备份 ============ */
async function snapshot() {
  state.meta.snapshots = state.meta.snapshots || [];
  state.meta.snapshots.push({ at: nowIso(), data: serialize() });
  if (state.meta.snapshots.length > 3) state.meta.snapshots.shift();
  await persistMeta();
}
async function rollback() {
  const snaps = state.meta.snapshots || [];
  if (!snaps.length) return false;
  const s = snaps.pop();
  loadFromPack(s.data);
  await persistAll();
  return true;
}
async function importPack(p) {
  const err = validatePack(p);
  if (err) return { ok: false, error: err };
  await snapshot();
  loadFromPack(p);
  await persistAll();
  return { ok: true };
}
async function restoreSeed() {
  if (!global.LIFEOS_SEED) return false;
  await snapshot();
  const s = global.LIFEOS_SEED;
  state.entries = JSON.parse(JSON.stringify(s.entries || []));
  state.goals = JSON.parse(JSON.stringify(s.goals || []));
  state.persons = JSON.parse(JSON.stringify(s.persons || []));
  state.links = JSON.parse(JSON.stringify(s.links || []));
  ['books','habits','topics','manual','capsules','attachments'].forEach(function (k) {
    state[k] = JSON.parse(JSON.stringify(s[k] || []));
  });
  state.dailyNotes = [];
  state.meta.quoteBag = [];
  state.meta.seeded = true;
  await persistAll();
  return true;
}

/* ============ M2/M3 实体 CRUD（加字段，不动数据层） ============ */
function upsert(storeName, obj) {
  const arr = state[storeName];
  const i = arr.findIndex(function (x) { return x.id === obj.id; });
  if (i >= 0) arr[i] = obj; else arr.push(obj);
  return commit().then(function () { return obj; });
}
function removeFrom(storeName, id) {
  state[storeName] = state[storeName].filter(function (x) { return x.id !== id; });
  return commit();
}
const saveBook = function (b) { return upsert('books', b); };
const saveHabit = function (h) { return upsert('habits', h); };
const saveTopic = function (t) { return upsert('topics', t); };
const saveCapsule = function (c) { return upsert('capsules', c); };
const saveManual = function (m) { return upsert('manual', m); };
const saveAttachment = function (a) { return upsert('attachments', a); };
const saveSchedule = function (x) { return upsert('schedule', x); };
const saveScheduleLog = function (x) { return upsert('scheduleLog', x); };
const saveFinancePlan = function (x) { return upsert('financePlan', x); };
const saveFinanceTx = function (x) { return upsert('financeTx', x); };
const saveDebt = function (x) { return upsert('debts', x); };
const savePhotoGroup = function (x) { return upsert('photoGroups', x); };
async function saveDict(patch) { state.dict = Object.assign({ id: 'dict' }, state.dict || {}, patch); return commit(); }

/* 习惯打卡：落 Entry(type=habit_log)，与日记连续天数两套独立计数 */
async function logHabit(habitId, day) {
  const h = state.habits.find(function (x) { return x.id === habitId; });
  if (!h) return null;
  const dk = day || todayKey();
  const dup = state.entries.find(function (e) { return e.type === 'habit_log' && e.habit_id === habitId && dayKey(e.occurred_at) === dk; });
  if (dup) return null; // 同日同习惯不重复打卡
  const e = makeEntry('habit_log', h.name, {
    occurred_at: dk + 'T12:00:00.000Z', tags: ['习惯打卡'], source: 'manual',
  });
  e.habit_id = habitId;
  state.entries.push(e);
  await commit();
  return e;
}
function habitWeekDone(habitId) {
  // 本周一至今天，同一习惯打卡次数（每周 N 次，超出不额外奖励）
  const now = parseDay(todayKey());
  const dow = (now.getDay() + 6) % 7; // 周一=0
  const monday = shiftDay(todayKey(), -dow);
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const dk = shiftDay(monday, i);
    if (state.entries.some(function (e) { return e.type === 'habit_log' && e.habit_id === habitId && dayKey(e.occurred_at) === dk; })) n++;
  }
  return { done: n, target: (state.habits.find(function (h) { return h.id === habitId; }) || {}).target_freq || 7, monday };
}

/* 算法 6.6 时间胶囊：唯一判据 localNow >= open_at，只用本地时间 */
function capsuleLocked(c) { return !c || (new Date().getTime() < new Date(c.open_at + 'T00:00:00').getTime()); }
function capsuleVisible(c) { return !capsuleLocked(c); }
function searchableEntries() {
  // 未解锁胶囊正文不进检索索引、不出现在任何聚合视图
  const lockedIds = {};
  (state.capsules || []).forEach(function (c) { if (capsuleLocked(c)) lockedIds[c.payload_entry_id] = true; });
  return state.entries.filter(function (e) { return !lockedIds[e.id]; });
}
function visibilityCounts() {
  const c = { public: 0, private: 0, secret: 0, lockedCapsules: 0 };
  state.entries.forEach(function (e) { const v = e.visibility || 'private'; c[v] = (c[v] || 0) + 1; });
  (state.capsules || []).forEach(function (x) { if (capsuleLocked(x)) c.lockedCapsules++; });
  return c;
}
function rampWeek() {
  // 四周爬坡：从首次启用或 meta.rampStart 起算第几周，用于「第一周只推1条必做」
  const start = state.meta.rampStart || todayKey();
  const diff = Math.floor((parseDay(todayKey()) - parseDay(start)) / DAY);
  return Math.max(1, Math.floor(diff / 7) + 1);
}
function weekSixNumbers() {
  // 周度 6 数字：全部由真实数据计算，绝不编造
  const r = weekRange(0);
  const inW = function (iso) { const d = dayKey(iso); return d >= r.start && d <= r.end; };
  const es = state.entries.filter(function (e) { return inW(e.occurred_at); });
  const ielts = (state.projects || []).find(function (p) { return p.id === 'pj-ielts'; });
  const dayN = (ielts && ielts.start_at) ? Math.max(1, Math.floor((parseDay(todayKey()) - parseDay(ielts.start_at)) / DAY) + 1) : null;
  const diary = state.dailyNotes.filter(function (n) { return n.date >= r.start && n.date <= r.end && dnHasContent(n); }).length;
  const sport = es.filter(function (e) { return e.type === 'habit_log' && e.habit_id === 'seed-h004'; }).length;
  const content = es.filter(function (e) { return (e.tags || []).some(function (t) { return /造像|内容/.test(t); }); }).length;
  const work = es.filter(function (e) { return (e.tags || []).some(function (t) { return /主业|人力系统|1230/.test(t); }); }).length;
  const st = streak().current;
  return [
    { label: '雅思 Day', value: dayN == null ? '—' : dayN, sub: dayN == null ? '未设起始日' : '/ 540 天' },
    { label: '本周日记', value: diary, sub: '天' },
    { label: '运动出门', value: sport, sub: '次' },
    { label: '造像成稿', value: content, sub: '条' },
    { label: '主业节点', value: work, sub: '条' },
    { label: '连续记录', value: st, sub: '天' },
  ];
}

/* ============ v4 算法 ============ */
function weekDates(offset) { const r = weekRange(offset || 0); const out = []; for (let d = r.start; d <= r.end; d = shiftDay(d, 1)) out.push(d); return out; }
function scheduleDayLog(date) { return state.scheduleLog.find(function (x) { return x.date === date; }) || null; }
function scheduleWeekMatrix(offset) { const days = weekDates(offset); const byDay = {}; days.forEach(function (d) { byDay[d] = scheduleDayLog(d); }); return { days: days, byDay: byDay, slots: state.schedule.slice() }; }
function financeStats() {
  const tx = state.financeTx || []; const now = new Date(); const ym = now.getFullYear() + '-' + pad(now.getMonth() + 1);
  const isGift = function (t) { return (t.category || '').indexOf('随礼') >= 0 || (t.category || '').indexOf('份子') >= 0 || t.is_gift; };
  const sum = function (arr) { return arr.reduce(function (a, t) { return a + (Number(t.amount) || 0); }, 0); };
  const monthTx = tx.filter(function (t) { return (t.date || '').slice(0, 7) === ym; });
  const byCat = {}; tx.forEach(function (t) { const k = t.category || '其他'; byCat[k] = (byCat[k] || 0) + (Number(t.amount) || 0); });
  const byMonth = {}; tx.forEach(function (t) { const k = (t.date || '').slice(0, 7); if (k) byMonth[k] = (byMonth[k] || 0) + (Number(t.amount) || 0); });
  const debtTotal = (state.debts || []).reduce(function (a, x) { return a + (Number(x.remaining) || 0); }, 0);
  return { total: sum(tx), monthTotal: sum(monthTx), count: tx.length, monthCount: monthTx.length,
    bigTotal: sum(tx.filter(function (t) { return t.is_big; })), bigCount: tx.filter(function (t) { return t.is_big; }).length,
    giftTotal: sum(tx.filter(isGift)), giftCount: tx.filter(isGift).length, debtTotal: debtTotal,
    byCat: byCat, byMonth: byMonth, ym: ym };
}
function dictList(key) { const d = state.dict || {}; return Array.isArray(d[key]) ? d[key].slice() : []; }
function capsuleUnlocked(c) { return true; } // v4: 不再上锁，正文随时可见；可见范围仍由 visibility 控制
/* 认知对比：同一 Topic 下的 aha 按年排时间线，只显示核心观点 + 年份，不自动合成结论 */
function ahaByTopic(topicId) {
  const ids = {};
  (state.links || []).forEach(function (l) { if (l.to_id === topicId && l.relation === '属于议题') ids[l.from_id] = true; });
  return state.entries.filter(function (e) { return e.type === 'aha' && ids[e.id]; })
    .sort(function (a, b) { return a.occurred_at.localeCompare(b.occurred_at); });
}

/* 年度总结 12 项：由查询生成草稿，每条可下钻原始条目；查不到显示「本年度没有相关记录」 */
const REVIEW_ITEMS = [
  ['十件重要事', 'event'], ['完成的目标', 'goal_done'], ['未完成的目标', 'goal_undone'],
  ['工作收获', 'idea'], ['财富变化', 'finance'], ['关系变化', 'person'],
  ['去过的地方', 'travel'], ['认识的人', 'person'], ['三个重要认知', 'aha'],
  ['最遗憾的事', 'lesson'], ['最值得感谢的人', 'gratitude'], ['明年最想做的事', 'idea'],
];
function reviewDraft(year) {
  const y = String(year);
  const inYear = function (e) { return (e.occurred_at || '').slice(0, 4) === y; };
  const out = [];
  REVIEW_ITEMS.forEach(function (it) {
    const name = it[0], key = it[1];
    let src = [];
    if (key === 'goal_done') src = state.goals.filter(function (g) { return g.status === '已完成'; }).map(function (g) { return { id: g.id, title: g.title, kind: 'goal' }; });
    else if (key === 'goal_undone') src = state.goals.filter(function (g) { return g.status !== '已完成'; }).map(function (g) { return { id: g.id, title: g.title, kind: 'goal' }; });
    else if (key === 'person') src = (state.persons || []).slice(0, 10).map(function (p) { return { id: p.id, title: p.name + ' · ' + p.role_type, kind: 'person' }; });
    else src = state.entries.filter(function (e) {
      if (!inYear(e)) return false;
      if (key === 'event') return e.type === 'event';
      if (key === 'finance') return e.type === 'finance' || (e.tags || []).indexOf('财务里程碑') >= 0;
      if (key === 'travel') return e.type === 'travel' || (e.tags || []).indexOf('旅行足迹') >= 0;
      return e.type === key;
    }).map(function (e) { return { id: e.id, title: e.title, kind: 'entry' }; });
    out.push({ name: name, items: src.slice(0, 10), empty: src.length === 0 });
  });
  return out;
}

/* 灵感转化：保留原条目并标记「已转化」+ 建 Link，不删原灵感 */
async function convertIdea(id, toType) {
  const e = getEntry(id);
  if (!e) return null;
  const created = await addEntry(toType, e.body, { tags: (e.tags || []).slice(), source: 'from_idea' });
  await addLink(id, created.id, '转化为');
  await updateEntry(id, { idea_state: '已转化' });
  return created;
}

/* ============ 目标 ============ */
async function saveGoal(g) {
  const i = state.goals.findIndex(function (x) { return x.id === g.id; });
  if (i >= 0) state.goals[i] = g; else state.goals.push(g);
  await commit();
}
async function removeGoal(id) {
  state.goals = state.goals.filter(function (g) { return g.id !== id; });
  await commit();
}


/* ============ v3 算法：周复盘 / 项目进度 / 备份健康 / 智能识别 ============ */
function weekKey(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const wd = (x.getDay() + 6) % 7;            // 周一 = 0
  x.setDate(x.getDate() - wd);
  return dayKey(x);
}
function weekRange(offset) {
  const today = new Date();
  const wd = (today.getDay() + 6) % 7;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - wd + (offset || 0) * 7);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return { start: dayKey(start), end: dayKey(end), key: dayKey(start),
           label: (start.getMonth() + 1) + '/' + start.getDate() + ' – ' + (end.getMonth() + 1) + '/' + end.getDate() };
}
function inRange(iso, r) { const d = dayKey(iso); return d >= r.start && d <= r.end; }
function weeklySummary(offset) {
  const r = weekRange(offset || 0);
  const es = state.entries.filter(function (e) { return inRange(e.occurred_at, r); });
  const notes = state.dailyNotes.filter(function (n) { return n.date >= r.start && n.date <= r.end && dnHasContent(n); });
  const todos = es.filter(function (e) { return e.type === 'todo'; });
  const logs = es.filter(function (e) { return e.type === 'habit_log'; });
  const cnt = function (t) { return es.filter(function (e) { return e.type === t; }).length; };
  const chars = notes.reduce(function (a, n) { return a + DN_BLOCKS.reduce(function (b, k) { return b + ((n[k] || '').length); }, 0); }, 0)
              + es.reduce(function (a, e) { return a + (e.body || '').length; }, 0);
  return {
    range: r, entries: es.length, diaryDays: notes.length, words: chars,
    todos: todos.length, todosDone: todos.filter(function (e) { return e.status === 'done'; }).length,
    habitLogs: logs.length, ahas: cnt('aha'), lessons: cnt('lesson'), decisions: cnt('decision'),
    gratitude: cnt('gratitude'), quotes: cnt('quote'), events: cnt('event'), ideas: cnt('idea'),
    focusDone: state.focus.filter(function (f) { return f.done; }).length, focusTotal: state.focus.length,
    items: es.slice().sort(function (a, b) { return (b.occurred_at || '').localeCompare(a.occurred_at || ''); }),
  };
}
function projectStats(p) {
  if (!p) return null;
  if (p.start_at && p.total_days) {
    const a = parseDay(p.start_at), b = parseDay(todayKey());
    const day = Math.max(1, Math.floor((b - a) / DAY) + 1);
    const total = p.total_days;
    return { day: day, total: total, remain: Math.max(0, total - day), pct: Math.min(100, Math.round(day / total * 100)),
             text: 'Day ' + day + ' / ' + total + ' · 剩 ' + Math.max(0, total - day) + ' 天' };
  }
  const cur = parseFloat(p.current), tgt = parseFloat(p.target);
  if (!isNaN(cur) && !isNaN(tgt) && tgt !== 0) {
    const pct = Math.max(0, Math.min(100, Math.round(cur / tgt * 100)));
    return { pct: pct, text: (p.current || '—') + ' / ' + p.target + ' ' + (p.unit || '') };
  }
  const pct = Math.max(0, Math.min(100, Number(p.progress) || 0));
  return { pct: pct, text: (p.current || p.status || '进行中') + (p.target ? ' → ' + p.target : '') };
}
function backupHealth() {
  const t = state.meta.lastExportAt;
  if (!t) return { never: true, days: null, warn: true, text: '还没导出过备份' };
  const days = Math.floor((Date.now() - new Date(t).getTime()) / DAY);
  return { never: false, days: days, warn: days >= 7,
           text: days === 0 ? '今天已导出' : (days + ' 天前导出过') };
}
function markExported() { state.meta.lastExportAt = nowIso(); return persistMeta(); }
function smartType(text) {
  const t = (text || '').trim();
  const m = t.match(/^\/(todo|aha|idea|quote|gratitude|event|todo)\b\s*/i);
  if (m) return { type: m[1].toLowerCase(), body: t.slice(m[0].length) };
  if (/^(明天|今天|记得|要 |别忘|待办|搞定|完成|交|约)/.test(t)) return { type: 'todo', body: t };
  if (/(突然明白|原来|想通了|原来如此|啊哈|意识到)/.test(t)) return { type: 'aha', body: t };
  if (/(感恩|感谢|谢谢|多亏)/.test(t)) return { type: 'gratitude', body: t };
  if (/(读到一句话|书中说|「.*」|名言|摘)/.test(t)) return { type: 'quote', body: t };
  if (/(年|月|日).*(第一次|终于|决定|开始)|^(20\d\d)/.test(t)) return { type: 'event', body: t };
  return { type: 'idea', body: t };
}
async function saveProject(p) { await upsert('projects', p); }
async function saveCareer(c) { await upsert('career', c); }
async function saveFocus(f) { await upsert('focus', f); }
async function saveWeeklyReview(r) { await upsert('weeklyReviews', r); }
async function toggleFocus(id) {
  const f = state.focus.find(function (x) { return x.id === id; });
  if (!f) return null;
  f.done = !f.done;
  await upsert('focus', f);
  return f;
}

global.Engine = {
  state, init, commit, TYPE_META, QUICK_TYPES, EVENT_CATS, PERSON_IDENTITIES, MANUAL_CHAPTERS, DN_BLOCKS,
  uid, dayKey, todayKey, parseDay, shiftDay, nowIso, WEEK,
  getEntry, addEntry, updateEntry, removeEntry, restoreEntry, addLink,
  getDailyNote, dnHasContent, saveDailyNote,
  streak, deferQueue, resolveDefer, nextQuote, search, allTags, metrics, similarRecent,
  serialize, validatePack, importPack, snapshot, rollback, restoreSeed,
  saveGoal, removeGoal, persistMeta,
  upsert, removeFrom, saveBook, saveHabit, saveTopic, saveCapsule, saveManual, saveAttachment,
  logHabit, habitWeekDone, capsuleLocked, capsuleVisible, searchableEntries, ahaByTopic,
  REVIEW_ITEMS, reviewDraft, convertIdea,
  weekKey, weekRange, weeklySummary, projectStats, backupHealth, markExported, smartType, visibilityCounts, rampWeek, weekSixNumbers,
  saveProject, saveCareer, saveFocus, saveWeeklyReview, toggleFocus,
  saveSchedule, saveScheduleLog, saveFinancePlan, saveFinanceTx, saveDebt, savePhotoGroup, saveDict,
  weekDates, scheduleDayLog, scheduleWeekMatrix, financeStats, dictList, capsuleUnlocked,
  storageInfo, loadFromIDBAll, ALL_STORES,
  isReady, whenReady, storageHealth, markAdopted,
};
})(window);
