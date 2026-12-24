/* MY LIFE OS · 应用逻辑
 * 数据全部存于本机 localStorage / IndexedDB，默认私密，不上传任何服务器。
 * 对外主页只渲染标记 visibility:'public' 的内容。
 */
(function(){
"use strict";
const KEY = "my-life-os-v1";
const today = () => new Date().toISOString().slice(0,10);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())+Math.random().toString(16).slice(2));

function load(){
  try{
    const raw = localStorage.getItem(KEY);
    if(raw) return JSON.parse(raw);
  }catch(e){}
  const s = JSON.parse(JSON.stringify(window.SEED));
  s.settings = {publicEnabled:true, seededAt:today()};
  return s;
}
let S = load();
function save(){ localStorage.setItem(KEY, JSON.stringify(S)); }
function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function nl(s){ return esc(s).replace(/\n/g,"<br>"); }

const MODS = [
  {id:"home",   name:"年度驾驶舱", ico:"◎"},
  {id:"journal",name:"每日运行", ico:"✎"},
  {id:"goals",  name:"人生方向", ico:"✦"},
  {id:"books",  name:"知识成长", ico:"▤"},
  {id:"memories",name:"人生记忆", ico:"◷"},
  {id:"people", name:"人际关系", ico:"♡"},
  {id:"health", name:"健康生活", ico:"♧"},
  {id:"finance",name:"财富管理", ico:"◇"},
  {id:"work",   name:"事业与作品", ico:"❖"},
  {id:"system", name:"系统迭代", ico:"⚙"}
];
let cur = "home";
let searchQ = "";
let db = null; // IndexedDB for raw archive

/* ---------- IndexedDB 原文只读归档 ---------- */
function openDB(){
  return new Promise((res,rej)=>{
    const r = indexedDB.open("my-life-os-archive",1);
    r.onupgradeneeded = ()=>{ r.result.createObjectStore("docs",{keyPath:"id"}); };
    r.onsuccess = ()=>res(r.result);
    r.onerror = ()=>rej(r.error);
  });
}
async function idbAll(){
  if(!db) db = await openDB();
  return new Promise((res,rej)=>{
    const req = db.transaction("docs","readonly").objectStore("docs").getAll();
    req.onsuccess = ()=>res(req.result||[]);
    req.onerror = ()=>rej(req.error);
  });
}
async function idbPut(doc){
  if(!db) db = await openDB();
  return new Promise((res,rej)=>{
    const req = db.transaction("docs","readwrite").objectStore("docs").put(doc);
    req.onsuccess = ()=>res();
    req.onerror = ()=>rej(req.error);
  });
}
async function idbDel(id){
  if(!db) db = await openDB();
  return new Promise((res,rej)=>{
    const req = db.transaction("docs","readwrite").objectStore("docs").delete(id);
    req.onsuccess = ()=>res();
    req.onerror = ()=>rej(req.error);
  });
}

/* ---------- 渲染框架 ---------- */
const $ = id => document.getElementById(id);
function toast(msg){
  const t=$("toast"); t.textContent=msg; t.classList.add("show");
  clearTimeout(t._t); t._t=setTimeout(()=>t.classList.remove("show"),2200);
}
function renderNav(){
  $("nav").innerHTML = MODS.map(m=>`<button class="nav-item ${cur===m.id?'active':''}" data-mod="${m.id}"><span class="ico">${m.ico}</span>${m.name}${m.id==='journal'&&S.journal.length?`<span class="num">${S.journal.length}</span>`:''}</button>`).join("");
}
function pageHead(eyebrow,title,sub,extra=""){
  return `<div class="page-head"><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${sub}</p>${extra}</div>`;
}
function render(){
  if(document.body.classList.contains("public-mode")){ renderPublic(); return; }
  $("topbarDate").textContent = new Intl.DateTimeFormat("zh-CN",{dateStyle:"full"}).format(new Date());
  renderNav();
  const fn = ({home:viewHome,journal:viewJournal,goals:viewGoals,books:viewBooks,memories:viewMemories,people:viewPeople,health:viewHealth,finance:viewFinance,work:viewWork,system:viewSystem})[cur];
  $("content").innerHTML = fn ? fn() : "";
  bindView();
  if(cur==="system") refreshArchive();
}
function go(mod){ cur=mod; closeModal(); render(); window.scrollTo(0,0); }

/* ---------- 01 年度驾驶舱 / 首页 ---------- */
function viewHome(){
  const doneHabits = S.habits.filter(h=>h.checkins.includes(today())).length;
  const streak = calcStreak();
  const ahaCount = S.ahas.length;
  const todoOpen = S.todos.filter(t=>!t.done).length;
  const recent = [...S.journal].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3);
  return `
  <div class="hero">
    <div><div class="eyebrow">A LIFE, INTENTIONALLY LIVED</div>
      <h2>早上好，<em>今天也向前一步。</em></h2>
      <p>记录当下，连接目标，看见长期的自己。</p></div>
    <div class="hero-orb">MY<br>LIFE</div>
  </div>
  <div class="stats">
    <div class="stat"><div class="ico">✦</div><small>正在推进的目标</small><b class="mono-num">${S.goals.filter(g=>g.status==='in_progress').length}</b><p>人生 / 五年 / 年度</p></div>
    <div class="stat"><div class="ico">✓</div><small>今日完成</small><b class="mono-num">${doneHabits}</b><p>习惯打卡 ${S.habits.length} 项</p></div>
    <div class="stat"><div class="ico">♧</div><small>习惯连续记录</small><b class="mono-num">${streak}</b><p>天 · 从今天建立节奏</p></div>
    <div class="stat"><div class="ico">✧</div><small>啊哈时刻</small><b class="mono-num">${ahaCount}</b><p>认知突破的瞬间</p></div>
  </div>
  <div class="section-label">今日工作台 · TODAY</div>
  <div class="grid g2">
    <div class="panel">
      <h3>今日待办 <span class="muted" style="font-weight:400;font-size:12px">（${todoOpen} 项未完成）</span></h3>
      <p class="sub">一次只盯一个重点，完成比完美重要。</p>
      <div id="todoList">${todoListHTML()}</div>
      <div class="row" style="margin-top:12px"><input id="newTodo" placeholder="输入一个今天要做的最小动作…" style="flex:1;border:1px solid var(--line-2);border-radius:9px;padding:8px 11px;outline:none"><button class="btn primary sm" id="addTodo">添加</button></div>
    </div>
    <div class="panel">
      <h3>今日习惯打卡</h3>
      <p class="sub">勾选即可，断了一天也没关系，继续就好。</p>
      ${S.habits.map(h=>{const d=h.checkins.includes(today());return `<div class="check-row ${d?'done':''}"><input type="checkbox" data-habit="${h.id}" ${d?'checked':''}><span>${esc(h.name)}</span><span class="tag gray">${esc(h.domain)}</span></div>`}).join("")}
      <div class="row" style="margin-top:12px"><input id="newHabit" placeholder="新增一个习惯…" style="flex:1;border:1px solid var(--line-2);border-radius:9px;padding:8px 11px;outline:none"><button class="btn ghost sm" id="addHabit">添加</button></div>
    </div>
  </div>
  <div class="section-label">墙上六句话 · 长期愿景</div>
  <div class="card">
    <div class="wall-six">${S.profile.wallSix.map(w=>`<span>${esc(w)}</span>`).join("")}</div>
    <div class="divider"></div>
    <div class="row" style="font-size:13px;color:var(--ink-2);gap:22px;flex-wrap:wrap">
      <div><b>人生底色：</b>${esc(S.profile.bottomLine)}</div>
      <div><b>主方向：</b>${esc(S.profile.mainPath)}</div>
      <div style="width:100%;color:var(--primary)"><b>底层能力：</b>${esc(S.profile.coreAbility)}</div>
    </div>
  </div>
  <div class="section-label">最近日记 · RECENT</div>
  ${recent.length?`<div class="entry-list">${recent.map(entryHTML).join("")}</div>`:emptyBlock("✎","今天的故事，还没开始写","不需要写得完整，先记录一个真实的瞬间。",`<button class="btn primary sm" data-act="new-journal">写下第一篇日记 →</button>`)}
  `;
}
function todoListHTML(){
  return S.todos.length? S.todos.map(t=>`<div class="check-row ${t.done?'done':''}"><input type="checkbox" data-todo="${t.id}" ${t.done?'checked':''}><span>${esc(t.text)}</span><button class="del" data-deltodo="${t.id}">×</button></div>`).join("") : `<div class="muted" style="font-size:13px;padding:8px 0">还没有待办，写下今天唯一要做的一件事。</div>`;
}
function calcStreak(){
  const set = new Set();
  S.habits.forEach(h=>h.checkins.forEach(d=>set.add(d)));
  let n=0, d=new Date();
  if(!set.has(d.toISOString().slice(0,10))) d.setDate(d.getDate()-1);
  while(set.has(d.toISOString().slice(0,10))){ n++; d.setDate(d.getDate()-1); }
  return n;
}
function emptyBlock(ico,title,sub,btn=""){
  return `<div class="card empty"><div class="big">${ico}</div><b>${title}</b><p>${sub}</p>${btn?`<div style="margin-top:14px">${btn}</div>`:''}</div>`;
}
function entryHTML(e){
  return `<article class="entry"><div class="entry-top"><span class="entry-date">${esc(e.date)}</span>${(e.tags||[]).map(t=>`<span class="tag">${esc(t)}</span>`).join("")}<span class="tag gray">${e.visibility==='public'?'公开':'私密'}</span><span class="entry-actions"><button class="link-btn" data-editjournal="${e.id}">编辑</button><button class="link-btn" data-deljournal="${e.id}">删除</button></span></div><h3>${esc(e.title||"未命名日记")}</h3>${e.body?`<p class="body">${nl(e.body)}</p>`:''}${e.gratitude?`<div style="margin-top:10px;font-size:12.5px;color:var(--gold)">感恩：${nl(e.gratitude)}</div>`:''}${e.aha?`<div style="margin-top:6px;font-size:12.5px;color:var(--primary)">✧ 啊哈：${nl(e.aha)}</div>`:''}</article>`;
}

/* ---------- 03 每日运行 / 日记 ---------- */
function viewJournal(){
  const q = searchQ.trim().toLowerCase();
  const list = [...S.journal].sort((a,b)=>b.date.localeCompare(a.date)).filter(e=>!q||(e.title+e.body+e.gratitude+e.aha+(e.tags||[]).join("")).toLowerCase().includes(q));
  return pageHead("DAILY RUNNING","每日运行","自由写作与结构化记录并存，所有字段可选填，空字段不阻止保存。")+
  `<div class="row" style="margin-bottom:16px"><button class="btn primary" data-act="new-journal">＋ 写今天</button><button class="btn ghost" data-act="new-quick">＋ 快速记录</button><span class="spacer"></span><span class="muted" style="font-size:12.5px">共 ${S.journal.length} 篇</span></div>
   <div class="section-label">日历 · 有记录的日期</div>
   ${calendarHTML()}
   <div class="section-label">日记档案 · ${list.length}</div>
   ${list.length?`<div class="entry-list">${list.map(entryHTML).join("")}</div>`:emptyBlock("✎","这里将成为你的人生档案","写下第一篇，未来的你会感谢今天的记录。",`<button class="btn primary sm" data-act="new-journal">开始写 →</button>`)}`;
}
function calendarHTML(){
  const now=new Date(), y=now.getFullYear(), m=now.getMonth();
  const first=new Date(y,m,1).getDay(), days=new Date(y,m+1,0).getDate();
  const has=new Set(S.journal.map(e=>e.date));
  let cells = ["日","一","二","三","四","五","六"].map(d=>`<div class="dow">${d}</div>`).join("");
  for(let i=0;i<first;i++) cells+=`<div class="day empty"></div>`;
  for(let d=1;d<=days;d++){
    const ds=`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    cells+=`<div class="day ${has.has(ds)?'has':''} ${ds===today()?'today':''}" ${has.has(ds)?`data-caldate="${ds}"`:''}>${d}</div>`;
  }
  return `<div class="card"><div style="font-family:var(--serif);font-size:15px;margin-bottom:12px;color:var(--primary)">${y} 年 ${m+1} 月</div><div class="cal">${cells}</div></div>`;
}

/* ---------- 02 人生方向 / 目标 ---------- */
function viewGoals(){
  const order={life:0,five_year:1,annual:2,stage:3};
  const kinds=[["life","人生目标"],["five_year","五年目标"],["annual","年度目标"],["stage","阶段目标"]];
  let html = pageHead("DIRECTION & PURPOSE","人生方向","把长期愿景变成今天的行动；目标可拆解、可关联，进度由你确认。")+
    `<div class="notice private">墙上六句话已作为人生愿景预置。新增目标默认私密，可选择公开到对外主页。</div>
     <div class="row"><button class="btn primary" data-act="new-goal">＋ 新建目标</button></div>`;
  kinds.forEach(([k,label])=>{
    const arr=S.goals.filter(g=>g.horizon===k).sort((a,b)=>(b.progress||0)-(a.progress||0));
    html+=`<div class="section-label">${label} · ${arr.length}</div>`;
    html+= arr.length? `<div class="grid g2">${arr.map(g=>goalCard(g)).join("")}</div>` : emptyBlock("✦","还没有"+label,"从一个真正重要的目标开始。");
  });
  return html;
}
function goalCard(g){
  const statusMap={not_started:"未开始",in_progress:"进行中",completed:"已完成",paused:"暂停",cancelled:"取消"};
  return `<div class="card"><div class="row" style="margin-bottom:6px"><span class="tag gold">${esc(g.domain||"人生")}</span><span class="tag gray">${statusMap[g.status]||"进行中"}</span><span class="spacer"></span><span class="tag ${g.visibility==='public'?'':'gray'}">${g.visibility==='public'?'公开':'私密'}</span></div>
    <h3 style="margin:4px 0;font-size:16px">${esc(g.title)}</h3>
    ${g.desc?`<p class="muted" style="margin:0;font-size:13px">${nl(g.desc)}</p>`:''}
    <div class="prog"><i style="width:${g.progress||0}%"></i></div>
    <div class="row" style="margin-top:9px;font-size:11.5px;color:var(--muted)"><span>进度 ${g.progress||0}%</span>${g.targetDate?`<span>· 目标日期 ${esc(g.targetDate)}</span>`:''}<span class="spacer"></span><button class="link-btn" data-editgoal="${g.id}">编辑</button><button class="link-btn" data-delgoal="${g.id}">删除</button></div></div>`;
}

/* ---------- 04 知识成长 / 读书 ---------- */
function viewBooks(){
  const st=[["want","想读"],["reading","在读"],["done","已读"],["paused","暂缓"]];
  let html=pageHead("KNOWLEDGE & GROWTH","知识成长","读书档案、书单、阅读进度与摘录，可关联日记与啊哈时刻。")+
    `<div class="row"><button class="btn primary" data-act="new-book">＋ 添加书籍</button></div>`;
  if(!S.books.length) return html + emptyBlock("▤","书架还是空的","记录下想读、在读、已读的书，慢慢积累。","");
  st.forEach(([k,label])=>{
    const arr=S.books.filter(b=>b.status===k);
    if(!arr.length) return;
    html+=`<div class="section-label">${label} · ${arr.length}</div><div class="grid g3">${arr.map(b=>`<div class="card"><div class="row"><span class="tag gold">${label}</span>${b.rating?`<span class="muted" style="font-size:12px">${'★'.repeat(b.rating)}</span>`:''}</div><h3 style="margin:8px 0 2px">${esc(b.title)}</h3><div class="muted" style="font-size:12.5px">${esc(b.author||"")}</div>${b.notes?`<p style="font-size:13px;color:var(--ink-2);margin:10px 0 0">${nl(b.notes)}</p>`:''}<div class="row" style="margin-top:10px"><span class="spacer"></span><button class="link-btn" data-editbook="${b.id}">编辑</button><button class="link-btn" data-delbook="${b.id}">删除</button></div></div>`).join("")}</div>`;
  });
  return html;
}

/* ---------- 05 人生记忆 ---------- */
let memTab="timeline";
function viewMemories(){
  const tabs=[["timeline","人生时间线"],["aha","啊哈时刻"],["quotes","名言警句"],["trips","旅行足迹"]];
  let html=pageHead("LIFE MEMORIES","人生记忆","重要大事、醍醐灌顶的瞬间、打动你的句子与走过的山河。")+
    `<div class="tabs">${tabs.map(([k,l])=>`<button class="tab ${memTab===k?'active':''}" data-memtab="${k}">${l}</button>`).join("")}</div>`;
  if(memTab==="timeline"){
    html+=`<div class="row" style="margin-bottom:16px"><button class="btn primary" data-act="new-memory">＋ 记录大事</button></div>`;
    const arr=[...S.memories].sort((a,b)=>b.date.localeCompare(a.date));
    html+= arr.length? `<div class="timeline">${arr.map(m=>`<div class="tl-item"><div class="tl-year">${esc(m.date)} <span class="tag ${m.visibility==='public'?'':'gray'}">${m.visibility==='public'?'公开':'私密'}</span></div><h4>${esc(m.title)}</h4><p>${nl(m.body||"")}</p><div class="row" style="margin-top:6px"><button class="link-btn" data-editmemory="${m.id}">编辑</button><button class="link-btn" data-delmemory="${m.id}">删除</button></div></div>`).join("")}</div>` : emptyBlock("◷","还没有记录大事","把人生的重要节点串成一条线。");
  } else if(memTab==="aha"){
    html+=`<div class="row" style="margin-bottom:16px"><button class="btn primary" data-act="new-aha">＋ 记录啊哈时刻</button></div>
      <div class="notice">啊哈时刻 = 醍醐灌顶、突然想通的瞬间。这是最有价值、也最容易散落的内容。</div>`;
    html+= S.ahas.length? `<div class="grid g2">${[...S.ahas].reverse().map(a=>`<div class="card" style="border-left:3px solid var(--primary-2)"><div class="entry-date">${esc(a.date)}</div><h3 style="margin:6px 0;font-family:var(--serif);font-size:16px">${esc(a.insight)}</h3>${a.trigger?`<p class="muted" style="font-size:12.5px;margin:0">触发：${nl(a.trigger)}</p>`:''}${a.change?`<p style="font-size:13px;color:var(--primary);margin:8px 0 0">→ ${nl(a.change)}</p>`:''}<div class="row" style="margin-top:10px"><span class="spacer"></span><button class="link-btn" data-delaha="${a.id}">删除</button></div></div>`).join("")}</div>` : emptyBlock("✧","还没有啊哈时刻","记下那些突然想通的瞬间。");
  } else if(memTab==="quotes"){
    html+=`<div class="row" style="margin-bottom:16px"><button class="btn primary" data-act="new-quote">＋ 收藏名言</button></div>`;
    html+= S.quotes.length? `<div class="grid g2">${S.quotes.map(q=>`<div class="quote-card"><div class="q">“${esc(q.text)}”</div><div class="src">— ${esc(q.source||"")}${q.note?` · ${esc(q.note)}`:''}</div><div class="row" style="margin-top:8px"><span class="spacer"></span><button class="link-btn" data-delquote="${q.id}">删除</button></div></div>`).join("")}</div>` : emptyBlock("❝","还没有收藏","把打动过你的句子留下来。");
  } else {
    html+=`<div class="notice">旅行足迹与照片记忆：遵守隐私权限，公开前逐项授权。当前可先在「人生时间线」记录旅行大事，照片功能将在后续版本接入。</div>`;
    const trips=S.memories.filter(m=>m.type==="trip");
    html+= trips.length? `<div class="grid g2">${trips.map(t=>`<div class="card"><div class="entry-date">${esc(t.date)}</div><h3>${esc(t.title)}</h3><p style="font-size:13px">${nl(t.body||"")}</p></div>`).join("")}</div>` : emptyBlock("◈","还没有旅行记录","拉萨、五台山、新疆……走过的地方都值得记下。");
  }
  return html;
}

/* ---------- 06 人际关系 ---------- */
function viewPeople(){
  return pageHead("PEOPLE & RELATIONSHIPS","人际关系","记录喜欢、认可、欣赏的人。默认仅自己可见，绝不默认公开他人隐私。")+
    `<div class="notice private">全部内容默认私密，公开主页不会展示此模块的任何信息。</div>
     <div class="row" style="margin-bottom:16px"><button class="btn primary" data-act="new-person">＋ 添加人物</button></div>`+
    (S.people.length? `<div class="grid g2">${S.people.map(p=>`<div class="card"><div class="row"><span class="tag">${esc(p.relation||"认可的人")}</span><span class="spacer"></span><button class="link-btn" data-delperson="${p.id}">删除</button></div><h3 style="margin:8px 0 4px">${esc(p.name)}</h3>${p.appreciation?`<p style="font-size:13px;color:var(--ink-2);margin:0">${nl(p.appreciation)}</p>`:''}${p.notes?`<p class="muted" style="font-size:12.5px;margin:8px 0 0">${nl(p.notes)}</p>`:''}</div>`).join("")}</div>` : emptyBlock("♡","还没有人物档案","记下那些对你有正面影响的人。"));
}

/* ---------- 07 健康生活 ---------- */
function viewHealth(){
  return pageHead("HEALTH & WELLBEING","健康生活","习惯打卡、体重与作息趋势。全部为高敏感私人信息，仅存本机。")+
    `<div class="notice private">健康数据默认私密，不进入对外主页。</div>
     <div class="grid g2">
       <div class="panel"><h3>习惯打卡</h3><p class="sub">连续 ${calcStreak()} 天有打卡记录</p>
         ${S.habits.map(h=>`<div class="check-row ${h.checkins.includes(today())?'done':''}"><input type="checkbox" data-habit="${h.id}" ${h.checkins.includes(today())?'checked':''}><span>${esc(h.name)}</span><span class="tag gray">${esc(h.domain)}</span></div>`).join("")}
       </div>
       <div class="panel"><h3>体重 / 健康记录</h3><p class="sub">由你主动录入，不自动接入任何设备</p>
         <div class="row" style="margin-bottom:12px"><input id="hWeight" type="number" step="0.1" placeholder="体重(斤)" style="width:110px;border:1px solid var(--line-2);border-radius:9px;padding:8px 10px"><input id="hNote" placeholder="备注（可选）" style="flex:1;border:1px solid var(--line-2);border-radius:9px;padding:8px 10px"><button class="btn primary sm" id="addHealth">记录</button></div>
         ${S.health.length? S.health.slice().reverse().slice(0,8).map(h=>`<div class="check-row"><span class="entry-date">${esc(h.date)}</span><span>${h.weight?h.weight+" 斤":""}</span><span class="muted" style="font-size:12px">${esc(h.note||"")}</span><button class="del" data-delhealth="${h.id}">×</button></div>`).join("") : `<div class="muted" style="font-size:12.5px">暂无记录</div>`}
       </div>
     </div>`;
}

/* ---------- 08 财富管理 ---------- */
function viewFinance(){
  return pageHead("FINANCE MILESTONES","财富管理","财务目标与人生财务里程碑。默认私密，本期不接入任何银行/证券账户。")+
    `<div class="notice private">财务信息高度敏感，仅存本机，绝不公开、绝不上传。</div>
     <div class="row" style="margin-bottom:16px"><button class="btn primary" data-act="new-finance">＋ 记录里程碑</button></div>`+
    (S.finance.length? `<div class="entry-list">${S.finance.slice().reverse().map(f=>`<article class="entry"><div class="entry-top"><span class="entry-date">${esc(f.date)}</span><span class="tag gold">${esc(f.type||"里程碑")}</span><span class="spacer"></span><button class="link-btn" data-delfinance="${f.id}">删除</button></div><h3>${esc(f.title)}</h3>${f.note?`<p class="body">${nl(f.note)}</p>`:''}</article>`).join("")}</div>` : emptyBlock("◇","还没有财务里程碑","例如：还清房贷、达成某个储蓄目标。只记你愿意记的。"));
}

/* ---------- 09 事业与作品 ---------- */
function viewWork(){
  return pageHead("WORK & CREATION","事业与作品","工作经历、项目、副业探索与成果作品。静远藏式美学的长期阵地。")+
    `<div class="notice">此模块可选择性公开，用于对外展示造像学习与作品。编辑时逐条选择可见性。</div>
     <div class="row" style="margin-bottom:16px"><button class="btn primary" data-act="new-work">＋ 添加项目 / 作品</button></div>`+
    (S.work.length? `<div class="grid g2">${S.work.map(w=>`<div class="card"><div class="row"><span class="tag">${esc(w.type||"项目")}</span><span class="tag ${w.visibility==='public'?'':'gray'}">${w.visibility==='public'?'公开':'私密'}</span><span class="spacer"></span><button class="link-btn" data-delwork="${w.id}">删除</button></div><h3 style="margin:8px 0 4px">${esc(w.title)}</h3><p style="font-size:13px;color:var(--ink-2);margin:0">${nl(w.desc||"")}</p>${w.period?`<div class="muted" style="font-size:12px;margin-top:8px">${esc(w.period)}</div>`:''}</div>`).join("")}</div>` : emptyBlock("❖","还没有作品记录","记录造像学习、内容产出与事业里程碑。"));
}

/* ---------- 10 系统迭代 / 数据管理 ---------- */
let archiveCount=0;
function viewSystem(){
  return pageHead("SYSTEM & DATA","系统迭代","隐私权限、原始日志只读归档、导出备份。你永远拥有自己的全部数据。")+
  `<div class="grid g2">
    <div class="panel"><h3>隐私与公开权限</h3><p class="sub">默认拒绝公开；公开内容由你逐条授权。</p>
      <div class="check-row"><span>启用对外个人主页</span><input type="checkbox" id="pubToggle" ${S.settings.publicEnabled?'checked':''}></div>
      <p class="muted" style="font-size:12px;margin-top:10px">对外主页只展示标记为「公开」的个人介绍、愿景、目标、大事记、啊哈时刻、名言与作品。日记、财务、健康、人际关系默认不可见。</p>
      <button class="btn ghost sm" id="btnOpenPublic" style="margin-top:8px">预览对外主页 ↗</button>
    </div>
    <div class="panel"><h3>数据导出 / 备份</h3><p class="sub">一键导出全部结构化数据为 JSON，可随时恢复。</p>
      <div class="row"><button class="btn primary sm" id="btnExport">导出结构化数据</button><button class="btn ghost sm" id="btnImportJSON">导入 JSON 备份</button></div>
      <div class="divider"></div>
      <p class="muted" style="font-size:12px;margin:0">当前存储：日记 ${S.journal.length} · 目标 ${S.goals.length} · 记忆 ${S.memories.length} · 啊哈 ${S.ahas.length} · 名言 ${S.quotes.length} · 原文归档 ${archiveCount} 份</p>
    </div>
  </div>
  <div class="section-label">原始日志只读归档 · SOURCE ARCHIVE</div>
  <div class="panel">
    <h3>331 份历史原文，只读归档</h3>
    <p class="sub">按需求书 §5：原文永久保留、不覆盖不润色；导入时记录文件名、来源路径与哈希，重复文件标记而非静默删除。文件只存于本机浏览器 IndexedDB，绝不上传。</p>
    <div class="row"><label class="btn primary sm" for="fileInput">选择 .txt 原文导入</label><input type="file" id="fileInput" accept=".txt" multiple style="display:none"><button class="btn ghost sm" id="btnClearArchive">清空归档</button></div>
    <div id="archiveList" style="margin-top:16px"></div>
  </div>`;
}
async function refreshArchive(){
  try{
    const docs=await idbAll();
    archiveCount=docs.length;
    const el=$("archiveList"); if(!el) return;
    el.innerHTML = docs.length? `<div style="font-size:12px;color:var(--muted);margin-bottom:8px">已归档 ${docs.length} 份 · 点击文件名只读查看</div>`+docs.slice(0,100).map(d=>`<div class="check-row"><span class="entry-date" style="font-size:11px">${esc(d.name)}</span><span class="muted" style="font-size:11px">${d.size} B${d.dup?' · 重复标记':''}</span><button class="link-btn" data-viewdoc="${d.id}">查看原文</button><button class="link-btn" data-deldoc="${d.id}">移除</button></div>`).join("") + (docs.length>100?`<div class="muted" style="font-size:12px;margin-top:8px">仅显示前 100 份，共 ${docs.length} 份</div>`:'')
      : `<div class="muted" style="font-size:13px">尚未导入原文。点击上方按钮，选择 E:\\笔记\\ 下导出的 txt 文件，即可在本机建立只读档案。</div>`;
  }catch(e){}
}

/* ---------- 对外公开主页 ---------- */
function renderPublic(){
  const p=S.profile;
  const pubGoals=S.goals.filter(g=>g.visibility==='public');
  const pubMem=[...S.memories].filter(m=>m.visibility==='public').sort((a,b)=>b.date.localeCompare(a.date));
  const pubAha=S.ahas.filter(a=>a.visibility==='public');
  const pubQuotes=S.quotes.filter(q=>q.visibility==='public');
  const pubWork=S.work.filter(w=>w.visibility==='public');
  $("content").innerHTML=`<div class="public-shell">
    <a class="pub-back" href="#home" id="pubBack">← 返回私人工作台</a>
    <div class="pub-hero"><div class="mono">M</div><h1>${esc(p.name)}</h1><div class="tagline">${esc(p.tagline)}</div><div class="intro">${nl(p.intro)}</div></div>
    <div class="section-label">长期愿景 · 墙上六句话</div>
    <div class="card" style="text-align:center"><div class="wall-six" style="justify-content:center">${p.wallSix.map(w=>`<span>${esc(w)}</span>`).join("")}</div><div class="divider"></div><div class="muted" style="font-size:13px">${esc(p.bottomLine)}</div><div style="color:var(--primary);font-size:13px;margin-top:6px">${esc(p.coreAbility)}</div></div>
    ${pubWork.length?`<div class="section-label">事业与作品</div><div class="grid g2">${pubWork.map(w=>`<div class="card"><h3>${esc(w.title)}</h3><p class="muted" style="font-size:13px">${nl(w.desc||"")}</p></div>`).join("")}</div>`:''}
    ${pubGoals.length?`<div class="section-label">人生方向</div><div class="grid g2">${pubGoals.map(g=>`<div class="card"><span class="tag gold">${esc(g.horizon==='life'?'人生目标':g.horizon==='five_year'?'五年目标':'年度目标')}</span><h3 style="margin:8px 0 4px">${esc(g.title)}</h3><p class="muted" style="font-size:13px;margin:0">${nl(g.desc||"")}</p></div>`).join("")}</div>`:''}
    ${pubMem.length?`<div class="section-label">人生时间线</div><div class="timeline">${pubMem.map(m=>`<div class="tl-item"><div class="tl-year">${esc(m.date)}</div><h4>${esc(m.title)}</h4><p>${nl(m.body||"")}</p></div>`).join("")}</div>`:''}
    ${pubAha.length?`<div class="section-label">啊哈时刻</div><div class="grid g2">${pubAha.map(a=>`<div class="quote-card"><div class="q">${esc(a.insight)}</div><div class="src">${esc(a.date)}</div></div>`).join("")}</div>`:''}
    ${pubQuotes.length?`<div class="section-label">喜欢的句子</div><div class="grid g2">${pubQuotes.map(q=>`<div class="quote-card"><div class="q">“${esc(q.text)}”</div><div class="src">— ${esc(q.source||"")}</div></div>`).join("")}</div>`:''}
    <div style="text-align:center;color:var(--muted);font-size:12px;margin-top:50px;border-top:1px solid var(--line);padding-top:20px">MY LIFE OS · 记录人生，管理人生，优化人生</div>
  </div>`;
}

/* ---------- 快速记录 / 表单弹窗 ---------- */
function openModal(html){ $("modal").innerHTML=html; $("overlay").classList.add("show"); $("modal").classList.add("show"); }
function closeModal(){ $("overlay").classList.remove("show"); $("modal").classList.remove("show"); }

let quickKind="日记";
function quickModal(){
  const kinds=["日记","啊哈时刻","感恩","待办","名言警句"];
  openModal(`<div class="modal-head"><h2>快速记录</h2><button class="x" data-close>×</button></div>
    <div class="chip-row">${kinds.map(k=>`<button class="chip ${quickKind===k?'active':''}" data-qkind="${k}">${k}</button>`).join("")}</div>
    <div class="field"><label>写下此刻值得留下的内容</label><textarea id="qBody" rows="7" placeholder="不必写完整，先记下一个真实的瞬间……"></textarea></div>
    <div class="form-actions"><small>默认私密，仅存本机</small><button class="btn primary" id="qSave">保存</button></div>`);
  $("qBody").focus();
}
function saveQuick(){
  const b=$("qBody").value.trim(); if(!b) return toast("先写点什么吧");
  const d=today();
  if(quickKind==="日记") S.journal.unshift({id:uid(),date:d,title:"",body:b,gratitude:"",aha:"",tags:[],visibility:"private"});
  else if(quickKind==="啊哈时刻") S.ahas.push({id:uid(),date:d,trigger:"",insight:b,change:"",visibility:"private"});
  else if(quickKind==="名言警句") S.quotes.push({id:uid(),text:b,source:"",note:"",visibility:"private"});
  else if(quickKind==="待办") S.todos.unshift({id:uid(),text:b,done:false});
  else { // 感恩 -> 存为日记的感恩字段或单独？建一条轻日记
    S.journal.unshift({id:uid(),date:d,title:"感恩",body:"",gratitude:b,aha:"",tags:["感恩"],visibility:"private"});
  }
  save(); closeModal(); render(); toast("已保存到本机");
}

function formModal(title, fields, onSave, init={}){
  const body=fields.map(f=>{
    const v=init[f.k]!=null?init[f.k]:"";
    let ctl;
    if(f.t==="textarea") ctl=`<textarea rows="${f.rows||3}" data-f="${f.k}" placeholder="${esc(f.ph||"")}">${esc(v)}</textarea>`;
    else if(f.t==="select") ctl=`<select data-f="${f.k}">${f.opts.map(o=>`<option value="${esc(o[0])}" ${String(v)===o[0]?'selected':''}>${esc(o[1])}</option>`).join("")}</select>`;
    else ctl=`<input type="${f.t||"text"}" data-f="${f.k}" value="${esc(v)}" placeholder="${esc(f.ph||"")}">`;
    return `<div class="field ${f.half?'half':''}"><label>${f.label}</label>${ctl}</div>`;
  }).join("");
  openModal(`<div class="modal-head"><h2>${title}</h2><button class="x" data-close>×</button></div><form id="modalForm">${body}
    <div class="form-actions"><small>默认私密，可稍后修改</small><button type="submit" class="btn primary">保存</button></div></form>`);
  $("modalForm").onsubmit=(e)=>{
    e.preventDefault();
    const obj={}; $("modalForm").querySelectorAll("[data-f]").forEach(el=>obj[el.dataset.f]=el.value);
    onSave(obj); save(); closeModal(); render(); toast("已保存");
  };
}

function openJournalForm(id){
  const e=id?S.journal.find(x=>x.id===id):null;
  formModal(e?"编辑日记":"写今天",[
    {k:"date",label:"日期",t:"date"},
    {k:"title",label:"标题（可选）",ph:"给今天一个标题"},
    {k:"schedule",label:"今日日程 / 发生了什么",t:"textarea",rows:3,ph:"时间轴或流水……"},
    {k:"done",label:"完成情况 / 做得好",t:"textarea",rows:2},
    {k:"todo",label:"待办 / 明日计划（不等于已完成）",t:"textarea",rows:2},
    {k:"gratitude",label:"感恩",t:"textarea",rows:2,ph:"感恩的人、事、物"},
    {k:"body",label:"自由写作",t:"textarea",rows:5,ph:"不受模板限制，随便写点什么"},
    {k:"aha",label:"啊哈时刻 / 反思",t:"textarea",rows:2},
    {k:"visibility",label:"可见性",t:"select",opts:[["private","私密（仅自己）"],["public","公开（进入对外主页，不含正文）"]]}
  ],obj=>{
    obj.tags=(e&&e.tags)||[];
    if(e) Object.assign(e,obj); else S.journal.unshift({id:uid(),...obj});
  }, e||{date:today(),visibility:"private"});
}
function openGoalForm(id){
  const g=id?S.goals.find(x=>x.id===id):null;
  formModal(g?"编辑目标":"新建目标",[
    {k:"title",label:"目标名称",ph:"例如：建立稳定的个人事业"},
    {k:"horizon",label:"目标层级",t:"select",opts:[["life","人生目标"],["five_year","五年目标"],["annual","年度目标"],["stage","阶段目标"]]},
    {k:"domain",label:"所属领域",ph:"健康 / 事业 / 学习 / 关系 / 财富 / 修行"},
    {k:"desc",label:"描述与衡量标准",t:"textarea",rows:3},
    {k:"progress",label:"进度（0–100）",t:"number"},
    {k:"status",label:"状态",t:"select",opts:[["not_started","未开始"],["in_progress","进行中"],["completed","已完成"],["paused","暂停"],["cancelled","取消"]]},
    {k:"targetDate",label:"目标日期（可选）",t:"date"},
    {k:"visibility",label:"可见性",t:"select",opts:[["private","私密"],["public","公开"]]}
  ],obj=>{obj.progress=Math.max(0,Math.min(100,Number(obj.progress)||0)); if(g)Object.assign(g,obj); else S.goals.unshift({id:uid(),...obj});}, g||{horizon:"annual",status:"in_progress",progress:0,visibility:"private"});
}
function openBookForm(id){
  const b=id?S.books.find(x=>x.id===id):null;
  formModal(b?"编辑书籍":"添加书籍",[
    {k:"title",label:"书名"},{k:"author",label:"作者"},
    {k:"status",label:"阅读状态",t:"select",opts:[["want","想读"],["reading","在读"],["done","已读"],["paused","暂缓"]]},
    {k:"rating",label:"评分（1–5，可选）",t:"number"},
    {k:"notes",label:"笔记 / 摘录 / 感想",t:"textarea",rows:4}
  ],obj=>{ if(b)Object.assign(b,obj); else S.books.unshift({id:uid(),...obj}); }, b||{status:"want"});
}
function openMemoryForm(id){
  const m=id?S.memories.find(x=>x.id===id):null;
  formModal(m?"编辑大事":"记录大事",[
    {k:"date",label:"日期 / 年份",t:"date"},
    {k:"title",label:"标题"},
    {k:"type",label:"类型",t:"select",opts:[["event","重要事件"],["trip","旅行足迹"],["letter","给未来自己的信"]]},
    {k:"body",label:"内容",t:"textarea",rows:5},
    {k:"visibility",label:"可见性",t:"select",opts:[["private","私密"],["public","公开"]]}
  ],obj=>{ if(m)Object.assign(m,obj); else S.memories.unshift({id:uid(),...obj}); }, m||{date:today(),type:"event",visibility:"public"});
}
function openSimpleForm(title,arr,onSave,init={}){
  formModal(title,arr,obj=>{Object.assign(obj,init.__id?{id:init.__id}:{}); onSave(obj);},init);
}
function openAhaForm(){ openSimpleForm("记录啊哈时刻",[
  {k:"date",label:"日期",t:"date"},{k:"trigger",label:"触发事件",t:"textarea",rows:2},
  {k:"insight",label:"顿悟（一句话）",t:"textarea",rows:2},{k:"change",label:"后来的改变",t:"textarea",rows:2},
  {k:"visibility",label:"可见性",t:"select",opts:[["private","私密"],["public","公开"]]}
  ],o=>S.ahas.push({id:uid(),...o}),{date:today(),visibility:"public"}); }
function openQuoteForm(){ openSimpleForm("收藏名言",[
  {k:"text",label:"原句",t:"textarea",rows:2},{k:"source",label:"出处 / 分享人"},
  {k:"note",label:"为什么打动我"},{k:"visibility",label:"可见性",t:"select",opts:[["private","私密"],["public","公开"]]}
  ],o=>S.quotes.push({id:uid(),...o}),{visibility:"public"}); }
function openPersonForm(){ openSimpleForm("添加人物",[
  {k:"name",label:"称呼 / 姓名"},{k:"relation",label:"关系类别",ph:"家人 / 贵人 / 朋友 / 师长"},
  {k:"appreciation",label:"认可之处",t:"textarea",rows:3},{k:"notes",label:"重要互动 / 备注",t:"textarea",rows:2}
  ],o=>S.people.unshift({id:uid(),...o}),{}); }
function openFinanceForm(){ openSimpleForm("记录财务里程碑",[
  {k:"date",label:"日期",t:"date"},{k:"title",label:"里程碑标题"},
  {k:"type",label:"类型",t:"select",opts:[["目标","目标"],["里程碑","里程碑"],["阶段记录","阶段记录"]]},
  {k:"note",label:"说明（可选）",t:"textarea",rows:3}
  ],o=>S.finance.unshift({id:uid(),...o}),{date:today()}); }
function openWorkForm(){ openSimpleForm("添加项目 / 作品",[
  {k:"title",label:"名称"},{k:"type",label:"类型",ph:"内容 / 作品 / 项目 / 经历"},
  {k:"period",label:"时间"},
  {k:"desc",label:"描述",t:"textarea",rows:4},
  {k:"visibility",label:"可见性",t:"select",opts:[["private","私密"],["public","公开"]]}
  ],o=>S.work.unshift({id:uid(),...o}),{visibility:"private"}); }

/* ---------- 事件绑定 ---------- */
function bindView(){
  const c=$("content");
  c.querySelectorAll("[data-mod]").forEach(b=>b.onclick=()=>go(b.dataset.mod));
  c.querySelectorAll("[data-act]").forEach(b=>b.onclick=()=>{
    const a=b.dataset.act;
    if(a==="new-journal")openJournalForm();
    else if(a==="new-quick")quickModal();
    else if(a==="new-goal")openGoalForm();
    else if(a==="new-book")openBookForm();
    else if(a==="new-memory")openMemoryForm();
    else if(a==="new-aha")openAhaForm();
    else if(a==="new-quote")openQuoteForm();
    else if(a==="new-person")openPersonForm();
    else if(a==="new-finance")openFinanceForm();
    else if(a==="new-work")openWorkForm();
  });
  // 待办
  const addT=$("addTodo"); if(addT)addT.onclick=()=>{const v=$("newTodo").value.trim();if(!v)return;S.todos.unshift({id:uid(),text:v,done:false});save();render();};
  c.querySelectorAll("[data-todo]").forEach(el=>el.onchange=()=>{const t=S.todos.find(x=>x.id===el.dataset.todo);if(t){t.done=el.checked;save();render();}});
  c.querySelectorAll("[data-deltodo]").forEach(el=>el.onclick=()=>{S.todos=S.todos.filter(x=>x.id!==el.dataset.deltodo);save();render();});
  // 习惯
  const addH=$("addHabit"); if(addH)addH.onclick=()=>{const v=$("newHabit").value.trim();if(!v)return;S.habits.push({id:uid(),name:v,frequency:"每天",domain:"习惯",checkins:[]});save();render();};
  c.querySelectorAll("[data-habit]").forEach(el=>el.onchange=()=>{const h=S.habits.find(x=>x.id===el.dataset.habit);if(!h)return;const i=h.checkins.indexOf(today());if(el.checked&&i<0)h.checkins.push(today());if(!el.checked&&i>=0)h.checkins.splice(i,1);save();render();});
  // 健康
  const addHe=$("addHealth"); if(addHe)addHe.onclick=()=>{const w=$("hWeight").value.trim(),n=$("hNote").value.trim();if(!w&&!n)return;S.health.push({id:uid(),date:today(),weight:w,note:n});save();render();};
  // 记忆 tab
  c.querySelectorAll("[data-memtab]").forEach(b=>b.onclick=()=>{memTab=b.dataset.memtab;render();});
  // 编辑/删除
  const del=(arr,id)=>{S[arr]=S[arr].filter(x=>x.id!==id);save();render();toast("已删除");};
  c.querySelectorAll("[data-editjournal]").forEach(b=>b.onclick=()=>openJournalForm(b.dataset.editjournal));
  c.querySelectorAll("[data-deljournal]").forEach(b=>b.onclick=()=>del("journal",b.dataset.deljournal));
  c.querySelectorAll("[data-editgoal]").forEach(b=>b.onclick=()=>openGoalForm(b.dataset.editgoal));
  c.querySelectorAll("[data-delgoal]").forEach(b=>b.onclick=()=>del("goals",b.dataset.delgoal));
  c.querySelectorAll("[data-editbook]").forEach(b=>b.onclick=()=>openBookForm(b.dataset.editbook));
  c.querySelectorAll("[data-delbook]").forEach(b=>b.onclick=()=>del("books",b.dataset.delbook));
  c.querySelectorAll("[data-editmemory]").forEach(b=>b.onclick=()=>openMemoryForm(b.dataset.editmemory));
  c.querySelectorAll("[data-delmemory]").forEach(b=>b.onclick=()=>del("memories",b.dataset.delmemory));
  c.querySelectorAll("[data-delaha]").forEach(b=>b.onclick=()=>del("ahas",b.dataset.delaha));
  c.querySelectorAll("[data-delquote]").forEach(b=>b.onclick=()=>del("quotes",b.dataset.delquote));
  c.querySelectorAll("[data-delperson]").forEach(b=>b.onclick=()=>del("people",b.dataset.delperson));
  c.querySelectorAll("[data-delhealth]").forEach(b=>b.onclick=()=>del("health",b.dataset.delhealth));
  c.querySelectorAll("[data-delfinance]").forEach(b=>b.onclick=()=>del("finance",b.dataset.delfinance));
  c.querySelectorAll("[data-delwork]").forEach(b=>b.onclick=()=>del("work",b.dataset.delwork));
  c.querySelectorAll("[data-caldate]").forEach(d=>d.onclick=()=>{const e=S.journal.find(x=>x.date===d.dataset.caldate);if(e)openJournalForm(e.id);});
  // 系统页
  if($("pubToggle"))$("pubToggle").onchange=e=>{S.settings.publicEnabled=e.target.checked;save();toast("已更新");};
  if($("btnOpenPublic"))$("btnOpenPublic").onclick=()=>togglePublic(true);
  if($("btnExport"))$("btnExport").onclick=exportData;
  if($("btnImportJSON"))$("btnImportJSON").onclick=()=>$("jsonInput").click();
  if($("fileInput"))$("fileInput").onchange=e=>importTxt(e.target.files);
  if($("btnClearArchive"))$("btnClearArchive").onclick=async()=>{if(!confirm("确定清空本机原文归档？此操作只影响本机浏览器，不改变你的原始文件。"))return;const docs=await idbAll();for(const d of docs)await idbDel(d.id);refreshArchive();toast("已清空归档");};
  c.querySelectorAll("[data-viewdoc]").forEach(b=>b.onclick=async()=>{const docs=await idbAll();const d=docs.find(x=>x.id===b.dataset.viewdoc);if(d)openModal(`<div class="modal-head"><h2>${esc(d.name)}</h2><button class="x" data-close>×</button></div><div class="muted" style="font-size:12px;margin-bottom:10px">${esc(d.path||"")} · 只读原文</div><pre style="white-space:pre-wrap;font-size:13px;line-height:1.7;max-height:60vh;overflow:auto;background:var(--bg);padding:16px;border-radius:10px">${esc(d.content)}</pre>`);});
  c.querySelectorAll("[data-deldoc]").forEach(b=>b.onclick=async()=>{await idbDel(b.dataset.deldoc);refreshArchive();});
}

/* ---------- 导入导出 ---------- */
function exportData(){
  const blob=new Blob([JSON.stringify(S,null,2)],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="my-life-os-backup-"+today()+".json";a.click();
  toast("已导出备份");
}
async function importTxt(files){
  if(!files||!files.length)return;
  const hashes=new Map(); const existing=await idbAll();
  existing.forEach(d=>hashes.set(d.hash,d.id));
  let n=0;
  for(const f of files){
    const text=await f.text();
    let h=0;for(let i=0;i<text.length;i++)h=((h<<5)-h+text.charCodeAt(i))|0;
    const hash=String(h)+"-"+text.length;
    const dup=hashes.has(hash);
    await idbPut({id:uid(),name:f.name,path:(f.webkitRelativePath||f.name),size:f.size,hash,importedAt:new Date().toISOString(),content:text,dup});
    if(!dup)hashes.set(hash,1);
    n++;
  }
  toast(`已归档 ${n} 份原文（仅存本机）`);
  refreshArchive();
}

/* ---------- 公开模式切换 ---------- */
function togglePublic(on){
  if(on && !S.settings.publicEnabled){ toast("对外主页未启用"); return; }
  document.body.classList.toggle("public-mode",on);
  render();
}
function bindGlobal(){
  $("nav").addEventListener("click",e=>{const b=e.target.closest("[data-mod]");if(b)go(b.dataset.mod);});
  $("btnQuick").onclick=quickModal;
  $("btnMenu").onclick=()=>$("sidebar").classList.toggle("open");
  $("btnPublicView").onclick=()=>togglePublic(true);
  $("overlay").onclick=closeModal;
  $("modal").addEventListener("click",e=>{
    if(e.target.dataset.close!=null)closeModal();
    const qk=e.target.closest("[data-qkind]"); if(qk){quickKind=qk.dataset.qkind;quickModal();}
  });
  $("modal").addEventListener("submit",e=>{});
  $("globalSearch").addEventListener("input",e=>{
    searchQ=e.target.value;
    if(searchQ.trim() && cur!=="journal"){ go("journal"); }
    else render();
  });
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"){closeModal(); if(document.body.classList.contains("public-mode"))togglePublic(false);}
  });
  // 委托模态框内按钮
  document.addEventListener("click",e=>{
    if(e.target.id==="qSave")saveQuick();
    if(e.target.id==="pubBack"){e.preventDefault();togglePublic(false);}
    if(e.target.id==="jsonInput")return;
  });
  // JSON 导入
  const ji=document.createElement("input");ji.type="file";ji.id="jsonInput";ji.accept=".json";ji.style.display="none";
  document.body.appendChild(ji);
  ji.onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{const obj=JSON.parse(await f.text());if(!obj.profile)throw 0;S=obj;save();render();toast("备份已恢复");}catch(err){toast("备份格式无效");}
    e.target.value="";
  };
}
bindGlobal();
render();
})();
