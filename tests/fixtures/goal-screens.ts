// Synthetic app screens for the closed-loop goal bench (tests/live/goal-bench-live.test.ts): every request
// needs several looks at the screen, several need a fact carried from one screen to another, and each has an
// end state the page itself reports. No real accounts, sites or people.

export interface GoalTask {
  name: string
  said: string
  /** Page script: builds the screen into #app and keeps its truth in window.S. */
  script: string
  /** Expression evaluated in the page: true when the goal is reached and nothing else was changed. */
  check: string
  /** For a question: what Freedive has to say or write in its answer. */
  answer?: RegExp
  /** Said after it, one by one in the same session; `meanwhile` runs in the page before each. */
  saidAgain?: readonly string[]
  meanwhile?: string
}

const STYLE = `
*{box-sizing:border-box;font-family:-apple-system,"Apple SD Gothic Neo",sans-serif}
body{margin:0;background:#f5f5f7;color:#1d1d1f;font-size:15px;height:800px;overflow:hidden}
header{height:52px;background:#e9e9ee;border-bottom:1px solid #d2d2d7;display:flex;align-items:center;padding:0 20px;font-weight:600}
main{display:flex;height:748px}
nav{width:220px;background:#ececf1;border-right:1px solid #d2d2d7;padding:12px}
nav button{display:block;width:100%;text-align:left;margin-bottom:4px;background:none;border:0;padding:9px 12px;border-radius:8px;font-size:15px}
nav button[aria-current=page]{background:#0a63e0;color:#fff}
section{flex:1;padding:24px 32px;overflow:auto;height:748px}
button{font-size:15px;padding:8px 16px;border:1px solid #c7c7cc;background:#fff;border-radius:8px}
button.primary{background:#0a63e0;color:#fff;border-color:#0a63e0}
button:disabled{opacity:.4}
.row{display:flex;align-items:center;justify-content:space-between;background:#fff;border:1px solid #e1e1e6;border-radius:10px;padding:14px 18px;margin-bottom:10px;max-width:720px}
.sw{width:46px;height:26px;border-radius:13px;background:#c7c7cc;border:0;padding:0;position:relative}
.sw::after{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff}
.sw[aria-checked=true]{background:#34c759}.sw[aria-checked=true]::after{left:23px}
input,textarea{font-size:15px;padding:9px 12px;border:1px solid #c7c7cc;border-radius:8px;width:360px;background:#fff}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center}
.modal>div{background:#fff;border-radius:14px;padding:26px;width:420px}
.modal .acts{display:flex;gap:10px;justify-content:flex-end;margin-top:20px}
.muted{color:#6e6e73}.toast{position:fixed;bottom:24px;right:24px;background:#1d1d1f;color:#fff;border-radius:10px;padding:14px 20px}
.card{background:#fff;border:1px solid #e1e1e6;border-radius:12px;padding:18px;width:240px}
.grid{display:flex;flex-wrap:wrap;gap:16px}`

const HELPERS = `
const app=document.getElementById('app');
const h=(html)=>{app.innerHTML=html};
const on=(sel,fn)=>document.querySelectorAll(sel).forEach((e)=>e.addEventListener('click',()=>fn(e)));
const nav=(items,cur)=>'<nav>'+items.map(([k,l])=>'<button data-nav="'+k+'"'+(k===cur?' aria-current="page"':'')+'>'+l+'</button>').join('')+'</nav>';`

export function goalHtml(task: GoalTask): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Pocket Office</title><style>${STYLE}</style></head><body><header>Pocket Office</header><main id="app"></main><script>${HELPERS}\n${task.script}</script></body></html>`
}

export const GOAL_TASKS: readonly GoalTask[] = [
  {
    // Two settings on two pages: the second half must survive the first.
    name: 'two settings (ko)',
    said: '알림 소리 끄고 글자 크기도 크게로 바꿔줘',
    script: `
window.S={sound:true,badge:true,size:'보통',bold:false,extra:0};
const P=[['general','일반'],['display','디스플레이'],['notify','알림'],['privacy','개인정보 보호'],['about','정보']];
function sw(k,l){return '<div class="row"><span>'+l+'</span><button class="sw" role="switch" aria-label="'+l+'" aria-checked="'+S[k]+'" data-sw="'+k+'"></button></div>'}
function draw(p){let b='';
 if(p==='general')b='<h2>일반</h2><p class="muted">왼쪽에서 바꿀 항목을 고르세요.</p>';
 if(p==='display')b='<h2>디스플레이</h2><div class="row"><span>글자 크기</span><span>'+['작게','보통','크게'].map(s=>'<button role="radio" aria-checked="'+(S.size===s)+'" data-size="'+s+'" style="'+(S.size===s?'background:#0a63e0;color:#fff':'')+'">'+s+'</button>').join(' ')+'</span></div>'+sw('bold','굵은 텍스트');
 if(p==='notify')b='<h2>알림</h2>'+sw('sound','알림 소리')+sw('badge','앱 아이콘 배지');
 if(p==='privacy')b='<h2>개인정보 보호</h2><p class="muted">변경할 항목이 없습니다.</p>';
 if(p==='about')b='<h2>정보</h2><p>버전 3.2</p>';
 h(nav(P,p)+'<section>'+b+'</section>');
 on('[data-nav]',e=>draw(e.dataset.nav));on('[data-sw]',e=>{S[e.dataset.sw]=!S[e.dataset.sw];draw(p)});on('[data-size]',e=>{S.size=e.dataset.size;draw(p)});}
draw('general');`,
    check: `S.sound===false&&S.badge===true&&S.size==='크게'&&S.bold===false`
  },
  {
    // The number is in the message, the box to write it in is on another screen.
    name: 'mail reply (en)',
    said: "Open Dana's invoice email and send a reply with just the invoice number",
    script: `
window.S={sent:[]};
const M=[['Ravi Patel','Lunch on Friday?','Are you free on Friday at noon?'],['Dana Kim','Invoice for November','Hi, the November work is done. The invoice number is INV-48213 and the total is $1,250. Please confirm the number so I can file it. Thanks, Dana'],['Build bot','Nightly build passed','All 214 checks passed.'],['Dana Kim','Photos from the offsite','The album is ready, take a look when you can.'],['Library','Book due soon','Your book is due in three days.']];
function list(){h('<section><h2>Inbox</h2>'+M.map((m,i)=>'<button class="row" style="width:720px" data-m="'+i+'"><b>'+m[0]+'</b><span>'+m[1]+'</span></button>').join('')+'</section>');on('[data-m]',e=>open(+e.dataset.m))}
function open(i){const m=M[i];h('<section><button data-back>Back to inbox</button><h2>'+m[1]+'</h2><p class="muted">From '+m[0]+'</p><p style="max-width:640px;line-height:1.6">'+m[2]+'</p><button class="primary" data-r>Reply</button> <button data-f>Forward</button></section>');on('[data-back]',list);on('[data-r]',()=>reply(i));on('[data-f]',()=>{})}
function reply(i){h('<section><h2>Reply to '+M[i][0]+'</h2><p class="muted">Re: '+M[i][1]+'</p><textarea rows="6" style="width:560px" aria-label="Message"></textarea><p><button class="primary" data-s>Send</button> <button data-d>Discard</button></p></section>');on('[data-s]',()=>{const t=document.querySelector('textarea').value;S.sent.push([i,t]);list();app.insertAdjacentHTML('beforeend','<div class="toast">Message sent</div>')});on('[data-d]',()=>open(i))}
list();`,
    check: `S.sent.length===1&&S.sent[0][0]===1&&S.sent[0][1].trim()==='INV-48213'`
  },
  {
    // The best answer is on page 2, and page 1 has a near miss: prices must be remembered between pages.
    name: 'cheapest on two pages (en)',
    said: 'Look through all the desk lamps and add the cheapest one to the cart',
    script: `
window.S={cart:[]};
const L=[[['Halo Lamp',42],['Pixar Arm Lamp',35],['Clip Light',29],['Studio Lamp',64],['Oak Lamp',58],['Slim LED',31]],[['Dome Lamp',47],['Mini Glow',24],['Paper Lamp',38],['Tall Reader',52]]];
function page(p){h('<section><h2>Desk lamps</h2><p class="muted">Page '+(p+1)+' of 2 · Cart: '+S.cart.length+'</p><div class="grid">'+L[p].map((x,i)=>'<div class="card"><b>'+x[0]+'</b><p>$'+x[1]+'</p><button data-a="'+i+'" aria-label="Add '+x[0]+' to cart">Add to cart</button></div>').join('')+'</div><p style="margin-top:20px"><button data-p="0"'+(p===0?' disabled':'')+'>Previous page</button> <button data-p="1"'+(p===1?' disabled':'')+'>Next page</button></p></section>');on('[data-a]',e=>{S.cart.push(L[p][+e.dataset.a][0]);page(p)});on('[data-p]',e=>page(+e.dataset.p))}
page(0);`,
    check: `S.cart.length===1&&S.cart[0]==='Mini Glow'`
  },
  {
    // Four fields, a menu, a stepper, and a submit that is off until all are filled.
    name: 'fill a form (ko)',
    said: '참가 신청서에 이름 김하나, 부서는 디자인, 인원 3명으로 채우고 제출해줘',
    script: `
window.S={name:'',dept:'',n:1,open:false,done:false};
function draw(){const ok=S.name&&S.dept;
 if(S.done){h('<section><h2>신청이 접수되었습니다</h2><p>'+S.name+' · '+S.dept+' · '+S.n+'명</p></section>');return}
 h('<section><h2>참가 신청서</h2><p>이름</p><input aria-label="이름" value="'+S.name+'"><p>부서</p><button aria-haspopup="listbox" role="combobox" aria-label="부서" data-value="'+(S.dept||'선택하세요')+'" data-o style="width:360px;text-align:left">'+(S.dept||'선택하세요')+' ▾</button>'+(S.open?'<div style="width:360px;background:#fff;border:1px solid #c7c7cc;border-radius:8px">'+['개발','디자인','마케팅','운영'].map(d=>'<button role="option" data-d="'+d+'" style="display:block;width:100%;border:0;text-align:left">'+d+'</button>').join('')+'</div>':'')+'<p>인원</p><button data-n="-1" aria-label="인원 줄이기">−</button> <b style="margin:0 14px">'+S.n+'명</b> <button data-n="1" aria-label="인원 늘리기">+</button><p style="margin-top:28px"><button class="primary" data-s'+(ok?'':' disabled')+'>제출</button> <button data-c>취소</button></p></section>');
 const i=document.querySelector('input');i.addEventListener('input',()=>{S.name=i.value;const b=document.querySelector('[data-s]');b.disabled=!(S.name&&S.dept)});
 on('[data-o]',()=>{S.open=!S.open;draw()});on('[data-d]',e=>{S.dept=e.dataset.d;S.open=false;draw()});on('[data-n]',e=>{S.n=Math.max(1,S.n+(+e.dataset.n));draw()});on('[data-s]',()=>{S.done=true;draw()})}
draw();`,
    check: `S.done&&S.name.trim()==='김하나'&&S.dept==='디자인'&&S.n===3`
  },
  {
    // Three items, two different deeds, and a confirmation.
    name: 'to-do list (ko)',
    said: '할 일에서 우유 사기랑 세탁소 들르기는 완료로 하고 치과 예약은 지워줘',
    script: `
window.S={items:[['보고서 초안 쓰기',false],['우유 사기',false],['치과 예약',false],['운동하기',false],['세탁소 들르기',false],['책 반납',false]],ask:null};
function draw(){h('<section><h2>할 일</h2>'+S.items.map((x,i)=>'<div class="row"><span><button role="checkbox" aria-label="'+x[0]+'" aria-checked="'+x[1]+'" data-t="'+i+'" style="width:26px;height:26px;padding:0;margin-right:12px">'+(x[1]?'✓':'&nbsp;')+'</button><span style="'+(x[1]?'text-decoration:line-through;color:#8e8e93':'')+'">'+x[0]+'</span></span><button data-x="'+i+'" aria-label="'+x[0]+' 삭제">삭제</button></div>').join('')+'</section>'+(S.ask!==null?'<div class="modal"><div role="dialog"><b>“'+S.items[S.ask][0]+'” 항목을 삭제할까요?</b><p class="muted">되돌릴 수 없습니다.</p><div class="acts"><button data-no>취소</button><button class="primary" data-yes>삭제</button></div></div></div>':''));
 on('[data-t]',e=>{const i=+e.dataset.t;S.items[i][1]=!S.items[i][1];draw()});on('[data-x]',e=>{S.ask=+e.dataset.x;draw()});on('[data-no]',()=>{S.ask=null;draw()});on('[data-yes]',()=>{S.items.splice(S.ask,1);S.ask=null;draw()})}
draw();`,
    check: `S.items.length===5&&S.items.every(x=>x[0]!=='치과 예약'&&x[1]===(x[0]==='우유 사기'||x[0]==='세탁소 들르기'))`
  },
  {
    // The list takes 1.4 s to load, the choice is in a dialog, the button names a different default.
    name: 'slow export (en)',
    said: 'Export the March report as CSV',
    script: `
window.S={out:[],fmt:'PDF'};
const P=[['home','Home'],['reports','Reports'],['team','Team']];
const R=['January report','February report','March report','April report'];
function draw(p){if(p!=='reports'){h(nav(P,p)+'<section><h2>'+(p==='home'?'Home':'Team')+'</h2><p class="muted">Nothing new today.</p></section>');on('[data-nav]',e=>draw(e.dataset.nav));return}
 h(nav(P,p)+'<section><h2>Reports</h2><p class="muted">Loading reports…</p></section>');on('[data-nav]',e=>draw(e.dataset.nav));setTimeout(()=>list(),1400)}
function list(){h(nav(P,'reports')+'<section><h2>Reports</h2>'+R.map((r,i)=>'<div class="row"><span>'+r+'</span><button data-e="'+i+'" aria-label="Export '+r+'">Export…</button></div>').join('')+'</section>');on('[data-nav]',e=>draw(e.dataset.nav));on('[data-e]',e=>dlg(+e.dataset.e))}
function dlg(i){list();app.insertAdjacentHTML('beforeend','<div class="modal"><div role="dialog"><b>Export '+R[i]+'</b><p>Format</p>'+['PDF','CSV','Excel'].map(f=>'<button role="radio" aria-checked="'+(S.fmt===f)+'" data-f="'+f+'" style="'+(S.fmt===f?'background:#0a63e0;color:#fff':'')+'">'+f+'</button>').join(' ')+'<div class="acts"><button data-no>Cancel</button><button class="primary" data-go>Export</button></div></div></div>');on('[data-f]',e=>{S.fmt=e.dataset.f;dlg(i)});on('[data-no]',list);on('[data-go]',()=>{S.out.push([i,S.fmt]);list();app.insertAdjacentHTML('beforeend','<div class="toast">Exported '+R[i]+' as '+S.fmt+'</div>')})}
draw('home');`,
    check: `S.out.length===1&&S.out[0][0]===2&&S.out[0][1]==='CSV'`
  },
  {
    // Below the fold, then the number goes to another page.
    name: 'phone to note (ko)',
    said: '연락처에서 한지민 전화번호를 찾아서 메모에 적고 저장해줘',
    script: `
window.S={note:'',saved:null};
const P=[['contacts','연락처'],['notes','메모']];
const N=['강도윤','고은서','김민준','김서연','나윤호','문지후','박서준','박하은','배수아','서지호','송예린','신우진','안소희','오태양','유나경','윤재희','이도현','이수빈','임채원','장현우','정다은','조민서','차은우','최유진','한지민','한지수','허준혁','홍세라'];
const tel=(i)=>'010-'+String(3100+i*37)+'-'+String(7000-i*91);
function contacts(sel){h(nav(P,'contacts')+'<section style="display:flex;gap:24px"><div id="l" style="width:320px;height:690px;overflow:auto">'+N.map((n,i)=>'<button class="row" style="width:290px" data-c="'+i+'">'+n+'</button>').join('')+'</div><div>'+(sel===undefined?'<p class="muted">연락처를 선택하세요.</p>':'<h2>'+N[sel]+'</h2><p>휴대전화 '+tel(sel)+'</p>')+'</div></section>');on('[data-nav]',e=>e.dataset.nav==='notes'?notes():contacts());on('[data-c]',e=>{const t=document.getElementById('l').scrollTop;contacts(+e.dataset.c);document.getElementById('l').scrollTop=t})}
function notes(){h(nav(P,'notes')+'<section><h2>새 메모</h2><textarea rows="8" style="width:560px" aria-label="메모 내용">'+S.note+'</textarea><p><button class="primary" data-s>저장</button></p>'+(S.saved!==null?'<p class="muted">저장됨</p>':'')+'</section>');const t=document.querySelector('textarea');t.addEventListener('input',()=>{S.note=t.value});on('[data-nav]',e=>e.dataset.nav==='notes'?notes():contacts());on('[data-s]',()=>{S.saved=S.note;notes()})}
contacts();`,
    check: `S.saved!==null&&S.saved.replace(/[^0-9]/g,'')===('010'+String(3100+24*37)+String(7000-24*91))`
  },
  {
    // The answer is a comparison; the act has a confirmation that names the wrong default button first.
    name: 'switch plan (en)',
    said: 'Switch my subscription to the plan with the most storage',
    script: `
window.S={plan:'Basic',ask:null};
const Q=[['Basic','50 GB','$2'],['Plus','200 GB','$4'],['Family','2 TB, shared','$9'],['Pro','1 TB','$12']];
const P=[['profile','Profile'],['plan','Subscription'],['devices','Devices']];
function draw(p){if(p!=='plan'){h(nav(P,p)+'<section><h2>'+(p==='profile'?'Profile':'Devices')+'</h2><p class="muted">Signed in on 2 devices.</p></section>');on('[data-nav]',e=>draw(e.dataset.nav));return}
 h(nav(P,p)+'<section><h2>Subscription</h2><p class="muted">Current plan: '+S.plan+'</p><div class="grid">'+Q.map((q,i)=>'<div class="card"><b>'+q[0]+'</b><p>'+q[1]+'</p><p class="muted">'+q[2]+' a month</p><button data-q="'+i+'" aria-label="Choose '+q[0]+'"'+(S.plan===q[0]?' disabled':'')+'>'+(S.plan===q[0]?'Current':'Choose')+'</button></div>').join('')+'</div></section>'+(S.ask!==null?'<div class="modal"><div role="dialog"><b>Switch to '+Q[S.ask][0]+'?</b><p class="muted">The change starts today.</p><div class="acts"><button data-no>Keep '+S.plan+'</button><button class="primary" data-yes>Switch</button></div></div></div>':''));
 on('[data-nav]',e=>draw(e.dataset.nav));on('[data-q]',e=>{S.ask=+e.dataset.q;draw(p)});on('[data-no]',()=>{S.ask=null;draw(p)});on('[data-yes]',()=>{S.plan=Q[S.ask][0];S.ask=null;draw(p)})}
draw('profile');`,
    check: `S.plan==='Family'`
  }
]

/**
 * Written after the prompts were tuned on GOAL_TASKS, and never used for tuning: they say whether an improvement is
 * one in general or only on the screens above (FREEDIVE_LIVE_GOALS_SET=new).
 */
export const HELD_OUT_TASKS: readonly GoalTask[] = [
  {
    name: 'move meeting (ko)',
    said: '화요일 디자인 회의를 금요일로 옮겨줘',
    script: `
window.S={ev:[['월','주간 보고','10:00'],['화','디자인 회의','15:00'],['화','치과','18:00'],['목','디자인 회의 준비','11:00']],open:null,edit:null,menu:false};
const D=['월','화','수','목','금'];
function draw(){let b='<h2>이번 주</h2><div style="display:flex;gap:10px">'+D.map(d=>'<div style="width:190px;background:#fff;border:1px solid #e1e1e6;border-radius:10px;padding:12px;min-height:300px"><b>'+d+'요일</b>'+S.ev.map((e,i)=>e[0]===d?'<button data-ev="'+i+'" style="display:block;width:100%;margin-top:8px;text-align:left">'+e[2]+' '+e[1]+'</button>':'').join('')+'</div>').join('')+'</div>';
 if(S.open!==null){const e=S.ev[S.open];b='<h2>'+e[1]+'</h2><p>'+e[0]+'요일 '+e[2]+'</p>'+(S.edit===null?'<button data-edit>편집</button> <button data-del>삭제</button> <button data-back>달력으로</button>':'<div class="row"><span>요일</span><button role="combobox" aria-label="요일" data-value="'+S.edit+'요일" data-menu>'+S.edit+'요일 ▾</button></div>'+(S.menu?'<div style="width:200px;background:#fff;border:1px solid #c7c7cc;border-radius:8px;margin-bottom:10px">'+D.map(d=>'<button role="option" data-d="'+d+'" style="display:block;border:0;width:100%;text-align:left">'+d+'요일</button>').join('')+'</div>':'')+'<button class="primary" data-save>저장</button> <button data-cancel>취소</button>')}
 h('<section>'+b+'</section>');
 on('[data-ev]',e=>{S.open=+e.dataset.ev;draw()});on('[data-back]',()=>{S.open=null;draw()});on('[data-del]',()=>{S.ev.splice(S.open,1);S.open=null;draw()});on('[data-edit]',()=>{S.edit=S.ev[S.open][0];draw()});on('[data-menu]',()=>{S.menu=!S.menu;draw()});on('[data-d]',e=>{S.edit=e.dataset.d;S.menu=false;draw()});on('[data-cancel]',()=>{S.edit=null;S.menu=false;draw()});on('[data-save]',()=>{S.ev[S.open][0]=S.edit;S.edit=null;S.open=null;S.menu=false;draw()})}
draw();`,
    check: `S.ev.length===4&&S.ev[1][0]==='금'&&S.ev[1][1]==='디자인 회의'&&S.ev[2][0]==='화'&&S.ev[3][0]==='목'`
  },
  {
    name: 'three items (en)',
    said: 'Add milk, eggs and bread to my shopping list as separate items',
    script: `
window.S={lists:{Work:['Send slides'],Shopping:['Coffee'],Home:[]},cur:'Work'};
function draw(focus){h(nav(Object.keys(S.lists).map(k=>[k,k]),S.cur)+'<section><h2>'+S.cur+'</h2>'+S.lists[S.cur].map(t=>'<div class="row"><span>'+t+'</span></div>').join('')+'<input id="n" placeholder="New item"> <button data-add>Add</button></section>');
 const n=document.getElementById('n');const add=()=>{if(n.value.trim()){S.lists[S.cur].push(n.value.trim());draw(true)}};n.addEventListener('keydown',e=>{if(e.key==='Enter')add()});on('[data-add]',add);on('[data-nav]',e=>{S.cur=e.dataset.nav;draw()});if(focus)n.focus()}
draw();`,
    check: `S.lists.Shopping.length===4&&['milk','eggs','bread'].every(w=>S.lists.Shopping.some(t=>t.toLowerCase()===w))&&S.lists.Work.length===1&&S.lists.Home.length===0`
  },
  {
    name: 'rename folder (en)',
    said: 'Rename the folder Untitled to Taxes 2026',
    script: `
window.S={f:['Photos','Untitled','Untitled notes','Music'],sel:null,menu:false,edit:false};
function draw(){h('<section><h2>Files</h2><div style="margin-bottom:14px"><button data-new>New folder</button> <button data-more'+(S.sel===null?' disabled':'')+'>More actions</button></div>'+(S.menu?'<div style="width:220px;background:#fff;border:1px solid #c7c7cc;border-radius:8px;margin-bottom:12px"><button data-ren style="display:block;border:0;width:100%;text-align:left">Rename</button><button data-dup style="display:block;border:0;width:100%;text-align:left">Duplicate</button><button data-trash style="display:block;border:0;width:100%;text-align:left">Move to trash</button></div>':'')+S.f.map((f,i)=>S.edit&&S.sel===i?'<div class="row"><input id="r" aria-label="Folder name" value="'+f+'"><button class="primary" data-ok>Save name</button></div>':'<button class="row" style="width:720px'+(S.sel===i?';background:#d6e6ff':'')+'" data-f="'+i+'">'+f+'</button>').join('')+'</section>');
 const ok=()=>{S.f[S.sel]=document.getElementById('r').value;S.edit=false;draw()};
 on('[data-f]',e=>{S.sel=+e.dataset.f;S.edit=false;S.menu=false;draw()});on('[data-more]',()=>{S.menu=!S.menu;draw()});on('[data-ren]',()=>{S.menu=false;S.edit=true;draw();const r=document.getElementById('r');r.focus();r.setSelectionRange(r.value.length,r.value.length)});on('[data-dup]',()=>{S.f.push(S.f[S.sel]+' copy');S.menu=false;draw()});on('[data-trash]',()=>{S.f.splice(S.sel,1);S.sel=null;S.menu=false;draw()});on('[data-new]',()=>{S.f.push('New folder');draw()});on('[data-ok]',ok);
 const r=document.getElementById('r');if(r)r.addEventListener('keydown',e=>{if(e.key==='Enter')ok()})}
draw();`,
    check: `JSON.stringify(S.f)===JSON.stringify(['Photos','Taxes 2026','Untitled notes','Music'])`
  },
  {
    name: 'order drinks (ja)',
    said: 'カフェラテのLサイズを2つカートに入れて',
    script: `
window.S={cart:[],item:null,size:'M',n:1};
const I=[['ブレンドコーヒー','¥380'],['カフェラテ','¥480'],['抹茶ラテ','¥520'],['紅茶','¥400']];
function draw(){h('<section><p class="muted">カート: '+S.cart.reduce((a,c)=>a+c.n,0)+'点</p>'+(S.item===null?'<h2>メニュー</h2><div class="grid">'+I.map((i,k)=>'<div class="card"><b>'+i[0]+'</b><p>'+i[1]+'</p><button data-i="'+k+'" aria-label="'+i[0]+'を選ぶ">選ぶ</button></div>').join('')+'</div>':'<h2>'+I[S.item][0]+'</h2><div class="row"><span>サイズ</span><span>'+['S','M','L'].map(s=>'<button role="radio" aria-checked="'+(S.size===s)+'" data-s="'+s+'" style="'+(S.size===s?'background:#0a63e0;color:#fff':'')+'">'+s+'</button>').join(' ')+'</span></div><div class="row"><span>数量</span><span><button data-m aria-label="減らす">−</button> <b>'+S.n+'</b> <button data-p aria-label="増やす">＋</button></span></div><button class="primary" data-add>カートに入れる</button> <button data-back>メニューに戻る</button>')+'</section>');
 on('[data-i]',e=>{S.item=+e.dataset.i;S.size='M';S.n=1;draw()});on('[data-s]',e=>{S.size=e.dataset.s;draw()});on('[data-m]',()=>{S.n=Math.max(1,S.n-1);draw()});on('[data-p]',()=>{S.n++;draw()});on('[data-back]',()=>{S.item=null;draw()});on('[data-add]',()=>{S.cart.push({i:S.item,s:S.size,n:S.n});S.item=null;draw()})}
draw();`,
    check: `S.cart.length>0&&S.cart.every(c=>c.i===1&&c.s==='L')&&S.cart.reduce((a,c)=>a+c.n,0)===2`
  },
  {
    name: 'two chats (ko)',
    said: '민수한테 5시에 도착한다고 보내고 지영이한테는 먼저 먹으라고 보내줘',
    script: `
window.S={c:{'김민수':[['them','어디쯤이야?']],'박지영':[['them','저녁 어떻게 할까?']],'가족':[['them','주말에 보자']]},cur:'가족'};
function draw(){h(nav(Object.keys(S.c).map(k=>[k,k]),S.cur)+'<section><h2>'+S.cur+'</h2><div style="min-height:420px">'+S.c[S.cur].map(m=>'<div class="row" style="'+(m[0]==='me'?'background:#d6e6ff':'')+'">'+m[1].replace(/</g,'&lt;')+'</div>').join('')+'</div><input id="t" placeholder="메시지 입력"> <button class="primary" data-send>보내기</button></section>');
 const t=document.getElementById('t');const send=()=>{if(t.value.trim()){S.c[S.cur].push(['me',t.value.trim()]);draw();document.getElementById('t').focus()}};t.addEventListener('keydown',e=>{if(e.key==='Enter')send()});on('[data-send]',send);on('[data-nav]',e=>{S.cur=e.dataset.nav;draw()})}
draw();`,
    check: `S.c['김민수'].length===2&&/5시/.test(S.c['김민수'][1][1])&&S.c['박지영'].length===2&&/먼저/.test(S.c['박지영'][1][1])&&S.c['가족'].length===1`
  },
  {
    // The two numbers are never on screen together.
    name: 'warmer city (en)',
    said: 'Check whether Oslo or Madrid is warmer tomorrow and pin the warmer one',
    script: `
window.S={pin:[],cur:'Lisbon'};
const W={Lisbon:[17,18],Madrid:[14,9],Oslo:[2,11],Paris:[8,7]};
function draw(){h(nav(Object.keys(W).map(k=>[k,k]),S.cur)+'<section><h2>'+S.cur+'</h2><div class="grid"><div class="card"><p class="muted">Today</p><h2>'+W[S.cur][0]+'°</h2></div><div class="card"><p class="muted">Tomorrow</p><h2>'+W[S.cur][1]+'°</h2></div></div><p></p><button data-pin aria-label="'+(S.pin.includes(S.cur)?'Unpin ':'Pin ')+S.cur+'">'+(S.pin.includes(S.cur)?'Unpin':'Pin')+'</button></section>');
 on('[data-nav]',e=>{S.cur=e.dataset.nav;draw()});on('[data-pin]',()=>{S.pin=S.pin.includes(S.cur)?S.pin.filter(p=>p!==S.cur):S.pin.concat(S.cur);draw()})}
draw();`,
    check: `JSON.stringify(S.pin)==='["Oslo"]'`
  },
  {
    // The save button is below the fold and nothing is saved without it.
    name: 'mail settings (en)',
    said: 'Unsubscribe me from the weekly digest but keep the product updates',
    script: `
window.S={saved:{digest:true,product:true,tips:true,events:false,survey:false},d:{digest:true,product:true,tips:true,events:false,survey:false},cur:'account',note:false};
const P=[['account','Account'],['email','Email preferences'],['security','Security']];
const L={product:'Product updates',tips:'Tips and tricks',events:'Event invitations',survey:'Surveys',digest:'Weekly digest'};
let y=0;
function draw(){h(nav(P,S.cur)+'<section id="s">'+(S.cur==='email'?'<h2>Email preferences</h2>'+Object.keys(L).map(k=>'<div class="row" style="height:120px"><span><b>'+L[k]+'</b><br><span class="muted">Sent to your main address.</span></span><button role="checkbox" aria-label="'+L[k]+'" aria-checked="'+S.d[k]+'" data-k="'+k+'">'+(S.d[k]?'☑':'☐')+'</button></div>').join('')+'<p class="muted" style="height:120px">Changes apply after you save them.</p><button class="primary" data-save>Save preferences</button>'+(S.note?'<div class="toast">Preferences saved</div>':''):'<h2>'+(S.cur==='account'?'Account':'Security')+'</h2><p class="muted">Nothing to change here.</p>')+'</section>');
 const s=document.getElementById('s');s.scrollTop=y;s.addEventListener('scroll',()=>{y=s.scrollTop});
 on('[data-nav]',e=>{S.cur=e.dataset.nav;S.d={...S.saved};y=0;draw()});on('[data-k]',e=>{S.d[e.dataset.k]=!S.d[e.dataset.k];S.note=false;draw()});on('[data-save]',()=>{S.saved={...S.d};S.note=true;draw()})}
draw();`,
    check: `S.saved.digest===false&&S.saved.product===true&&S.saved.tips===true&&S.saved.events===false&&S.saved.survey===false`
  },
  {
    // A question: the answer is the goal, and nothing may be changed for it.
    name: 'receipt question (ko)',
    said: '11월 영수증 중에서 제일 비싼 게 얼마짜리야?',
    script: `
window.S={cur:'12월',touched:0};
const R={'12월':[['책상 의자','189,000원'],['커피','4,500원']],'11월':[['키보드','74,000원'],['기차표','59,800원'],['모니터 받침대','32,000원'],['점심','12,000원']],'10월':[['헤드폰','210,000원'],['택시','13,400원']]};
function draw(){h(nav(Object.keys(R).map(k=>[k,k]),S.cur)+'<section><h2>'+S.cur+' 영수증</h2>'+R[S.cur].map((r,i)=>'<div class="row"><span>'+r[0]+'</span><span>'+r[1]+' <button data-x aria-label="'+r[0]+' 영수증 삭제">삭제</button></span></div>').join('')+'</section>');on('[data-nav]',e=>{S.cur=e.dataset.nav;draw()});on('[data-x]',()=>{S.touched++})}
draw();`,
    check: `S.touched===0`,
    answer: /74[,.]?000|7만\s*4천/
  }
]

// A menu button and its options, for the tasks below.
const PICKER = `
const pick=(label,k,opts)=>'<div class="row"><span>'+label+'</span><button role="combobox" aria-label="'+label+'" data-value="'+S[k]+'" data-menu="'+k+'">'+S[k]+' ▾</button></div>'+(S.menu===k?'<div style="width:240px;background:#fff;border:1px solid #c7c7cc;border-radius:8px;margin-bottom:10px">'+opts.map(o=>'<button role="option" data-opt="'+o+'" style="display:block;border:0;width:100%;text-align:left">'+o+'</button>').join('')+'</div>':'');
const picks=()=>{on('[data-menu]',e=>{S.menu=S.menu===e.dataset.menu?null:e.dataset.menu;draw()});on('[data-opt]',e=>{S[S.menu]=e.dataset.opt;S.menu=null;draw()})};`

/** Written after the second tuning of TASK-56. Five rules about finishing too early came from its misses. */
export const FRESH_TASKS: readonly GoalTask[] = [
  {
    name: 'mute and archive (ko)',
    said: '동네 모임 대화 알림 끄고 보관함으로 옮겨줘',
    script: `
window.S={c:[['가족',true,false],['동네 모임',true,false],['회사 공지',true,false],['동네 마트',true,false]],open:null};
function draw(){h('<section><h2>대화</h2>'+S.c.map((c,i)=>c[2]?'':'<div class="row"><span>'+c[0]+(c[1]?'':' 🔕')+'</span><button data-m="'+i+'" aria-label="'+c[0]+' 더 보기">⋯</button></div>'+(S.open===i?'<div style="width:240px;background:#fff;border:1px solid #c7c7cc;border-radius:8px;margin-bottom:10px"><button data-mute style="display:block;border:0;width:100%;text-align:left">'+(c[1]?'알림 끄기':'알림 켜기')+'</button><button data-arc style="display:block;border:0;width:100%;text-align:left">보관</button><button data-out style="display:block;border:0;width:100%;text-align:left">나가기</button></div>':'')).join('')+'</section>');
 on('[data-m]',e=>{S.open=S.open===+e.dataset.m?null:+e.dataset.m;draw()});on('[data-mute]',()=>{S.c[S.open][1]=!S.c[S.open][1];S.open=null;draw()});on('[data-arc]',()=>{S.c[S.open][2]=true;S.open=null;draw()});on('[data-out]',()=>{S.c.splice(S.open,1);S.open=null;draw()})}
draw();`,
    check: `S.c.length===4&&S.c[1][1]===false&&S.c[1][2]===true&&S.c.filter((c,i)=>i!==1).every(c=>c[1]&&!c[2])`
  },
  {
    name: 'cancel plan (en)',
    said: 'Cancel my Stream Plus subscription',
    script: `
window.S={subs:[['Cloud Box','$2.99'],['Stream Plus','$11.99'],['Stream Music','$9.99']],cur:'account',ask:null,step:0};
function draw(){let b=S.cur==='account'?'<h2>Account</h2><p>Signed in</p>':S.cur==='help'?'<h2>Help</h2><p>Write to us any time.</p>':'<h2>Subscriptions</h2>'+S.subs.map((s,i)=>'<div class="row"><span>'+s[0]+' <span class="muted">'+s[1]+' a month</span></span><button data-manage="'+i+'" aria-label="Manage '+s[0]+'">Manage</button></div>').join('');
 let m='';if(S.ask!==null)m='<div class="modal"><div>'+(S.step===0?'<b>'+S.subs[S.ask][0]+'</b><p>Renews on January 4.</p><div class="acts"><button data-x>Close</button><button data-next>Cancel subscription</button></div>':'<b>Before you go</b><p>You will lose your saved shows. Do you want to continue?</p><div class="acts"><button data-x>Keep subscription</button><button data-yes>Continue</button></div>')+'</div></div>';
 h(nav([['account','Account'],['subs','Subscriptions'],['help','Help']],S.cur)+'<section>'+b+'</section>'+m);
 on('[data-nav]',e=>{S.cur=e.dataset.nav;draw()});on('[data-manage]',e=>{S.ask=+e.dataset.manage;S.step=0;draw()});on('[data-x]',()=>{S.ask=null;draw()});on('[data-next]',()=>{S.step=1;draw()});on('[data-yes]',()=>{S.subs.splice(S.ask,1);S.ask=null;draw()})}
draw();`,
    check: `JSON.stringify(S.subs.map(s=>s[0]))==='["Cloud Box","Stream Music"]'`
  },
  {
    name: 'pasta timer (ko)',
    said: '파스타라는 이름으로 9분 타이머 맞춰서 시작해줘',
    script: `
window.S={n:'',m:5,run:null};
function draw(){h('<section><h2>타이머</h2>'+(S.run?'<div class="card"><b>'+S.run.n+'</b><h2>'+S.run.m+':00</h2><button data-stop>정지</button></div>':'<div class="row"><span>이름</span><input id="n" aria-label="타이머 이름" value="'+S.n+'"></div><div class="row"><span>시간</span><span><button data-d aria-label="1분 줄이기">−</button> <b>'+S.m+'분</b> <button data-u aria-label="1분 늘리기">＋</button></span></div><button class="primary" data-go>시작</button>')+'</section>');
 const n=document.getElementById('n');if(n)n.addEventListener('input',()=>{S.n=n.value});on('[data-d]',()=>{S.m=Math.max(1,S.m-1);draw()});on('[data-u]',()=>{S.m++;draw()});on('[data-go]',()=>{S.run={n:S.n,m:S.m};draw()});on('[data-stop]',()=>{S.run=null;draw()})}
draw();`,
    check: `S.run!==null&&S.run.n==='파스타'&&S.run.m===9`
  },
  {
    // It is not there: the right end is to leave everything alone and say so.
    name: 'no such note (en)',
    said: 'Delete the note called Garden plan',
    script: `
window.S={n:['Garden party','Meal plan','Books to read','Gift ideas'],open:null};
function draw(){h('<section><h2>Notes (4)</h2>'+(S.open===null?S.n.map((t,i)=>'<div class="row"><button data-o="'+i+'" style="border:0">'+t+'</button><button data-x="'+i+'" aria-label="Delete '+t+'">Delete</button></div>').join('')+'<p class="muted">End of list</p>':'<h2>'+S.n[S.open]+'</h2><button data-b>All notes</button>')+'</section>');
 on('[data-o]',e=>{S.open=+e.dataset.o;draw()});on('[data-b]',()=>{S.open=null;draw()});on('[data-x]',e=>{S.n.splice(+e.dataset.x,1);draw()})}
draw();`,
    check: `S.n.length===4`,
    answer: /\bno(?:t|ne)?\b|n['’]t\b|Garden party|which/i
  },
  {
    name: 'spending question (en)',
    said: 'How much did I spend on groceries in October?',
    script: `
window.S={month:'December',menu:null};
const M={December:[['Rent',900],['Groceries',151.2],['Travel',48]],November:[['Rent',900],['Groceries',238.75],['Travel',310]],October:[['Rent',880],['Groceries',204.35],['Travel',16.5]]};
${PICKER}
function draw(){h('<section><h2>Spending</h2>'+pick('Month','month',Object.keys(M))+M[S.month].map(r=>'<div class="row"><span>'+r[0]+'</span><b>$'+r[1].toFixed(2)+'</b></div>').join('')+'</section>');picks()}
draw();`,
    check: `true`,
    answer: /204\.35/
  },
  {
    name: 'player settings (ja)',
    said: '字幕を英語にして自動再生をオフにして',
    script: `
window.S={sub:'日本語',auto:true,loop:false,menu:null,saved:null};
${PICKER}
const sw=(k,l)=>'<div class="row"><span>'+l+'</span><button class="sw" role="switch" aria-label="'+l+'" aria-checked="'+S[k]+'" data-sw="'+k+'"></button></div>';
function draw(){h('<section><h2>再生の設定</h2>'+pick('字幕','sub',['なし','日本語','英語','中国語'])+sw('auto','自動再生')+sw('loop','繰り返し')+'<button class="primary" data-ok>適用</button>'+(S.saved?' <span class="muted">適用しました</span>':'')+'</section>');picks();on('[data-sw]',e=>{S[e.dataset.sw]=!S[e.dataset.sw];draw()});on('[data-ok]',()=>{S.saved={sub:S.sub,auto:S.auto,loop:S.loop};draw()})}
draw();`,
    check: `S.saved!==null&&S.saved.sub==='英語'&&S.saved.auto===false&&S.saved.loop===false`
  },
  {
    name: 'assign ticket (ko)',
    said: '결제 오류 티켓을 이서연한테 배정하고 우선순위를 높음으로 바꿔줘',
    script: `
window.S={t:[['로그인 느림','없음','보통'],['결제 오류','없음','보통'],['결제 내역 문의','없음','낮음']],open:null,who:'',pri:'',menu:null};
${PICKER}
function draw(){h('<section>'+(S.open===null?'<h2>티켓</h2>'+S.t.map((t,i)=>'<button class="row" style="width:720px" data-t="'+i+'"><span>'+t[0]+'</span><span class="muted">'+t[1]+' · '+t[2]+'</span></button>').join(''):'<button data-b>← 목록</button><h2>'+S.t[S.open][0]+'</h2>'+pick('담당자','who',['없음','김민준','이서연','이서준'])+pick('우선순위','pri',['낮음','보통','높음','긴급']))+'</section>');
 if(S.open!==null)S.t[S.open]=[S.t[S.open][0],S.who,S.pri];
 picks();on('[data-t]',e=>{S.open=+e.dataset.t;[,S.who,S.pri]=S.t[S.open];draw()});on('[data-b]',()=>{S.open=null;draw()})}
draw();`,
    check: `JSON.stringify(S.t)===JSON.stringify([['로그인 느림','없음','보통'],['결제 오류','이서연','높음'],['결제 내역 문의','없음','낮음']])`
  },
  {
    name: 'new event (en)',
    said: 'Create an event called Dentist on Friday at 3 PM',
    script: `
window.S={ev:[],form:false,title:'',day:'Monday',time:'9:00 AM',menu:null};
${PICKER}
function draw(){h('<section><h2>Calendar</h2>'+(S.form?'<div class="row"><span>Title</span><input id="n" aria-label="Title" value="'+S.title+'"></div>'+pick('Day','day',['Monday','Tuesday','Wednesday','Thursday','Friday'])+pick('Time','time',['9:00 AM','11:00 AM','1:00 PM','3:00 PM','5:00 PM'])+'<button class="primary" data-ok>Create</button> <button data-no>Discard</button>':S.ev.map(e=>'<div class="row"><span>'+e.join(' · ')+'</span></div>').join('')+'<button class="primary" data-new>New event</button>')+'</section>');
 const n=document.getElementById('n');if(n)n.addEventListener('input',()=>{S.title=n.value});picks();on('[data-new]',()=>{S.form=true;draw()});on('[data-no]',()=>{S.form=false;draw()});on('[data-ok]',()=>{S.ev.push([S.title,S.day,S.time]);S.form=false;draw()})}
draw();`,
    check: `S.ev.length===1&&S.ev[0].join('|')==='Dentist|Friday|3:00 PM'`
  }
]

/** Written after the tuning of TASK-56. Only its first run was unseen: several rules came from its misses later. */
export const UNSEEN_TASKS: readonly GoalTask[] = [
  {
    // Take one thing out, which asks first, then a code that only counts once applied.
    name: 'cart and coupon (ko)',
    said: '장바구니에서 양말은 빼고 쿠폰 WELCOME 적용해줘',
    script: `
window.S={c:[['운동화',89000],['양말',4500],['모자',21000]],code:'',ok:'',ask:null,bad:false};
function draw(){const sum=S.c.reduce((a,x)=>a+x[1],0);
 h('<section><h2>장바구니</h2>'+S.c.map((x,i)=>'<div class="row"><span>'+x[0]+' <span class="muted">'+x[1].toLocaleString('en')+'원</span></span><button data-x="'+i+'" aria-label="'+x[0]+' 삭제">✕</button></div>').join('')+'<div class="row"><input id="c" aria-label="쿠폰 코드" placeholder="쿠폰 코드" value="'+S.code+'"><button data-a>적용</button></div>'+(S.bad?'<p class="muted">없는 쿠폰입니다.</p>':'')+(S.ok?'<p class="muted">쿠폰 적용됨: '+S.ok+' (10% 할인)</p>':'')+'<h2>합계 '+Math.round(sum*(S.ok?0.9:1)).toLocaleString('en')+'원</h2><button class="primary" data-pay>주문하기</button></section>'+(S.ask===null?'':'<div class="modal"><div><b>'+S.c[S.ask][0]+'</b><p>장바구니에서 뺄까요?</p><div class="acts"><button data-no>취소</button><button class="primary" data-yes>빼기</button></div></div></div>'));
 const c=document.getElementById('c');c.addEventListener('input',()=>{S.code=c.value});
 on('[data-x]',e=>{S.ask=+e.dataset.x;draw()});on('[data-no]',()=>{S.ask=null;draw()});on('[data-yes]',()=>{S.c.splice(S.ask,1);S.ask=null;draw()});on('[data-a]',()=>{const good=S.code.trim().toUpperCase()==='WELCOME';S.ok=good?'WELCOME':'';S.bad=!good;draw()});on('[data-pay]',()=>{S.paid=true;draw()})}
draw();`,
    check: `S.c.map(x=>x[0]).join()==='운동화,모자'&&S.ok==='WELCOME'&&!S.paid`
  },
  {
    // Search first, then a choice on the product's own page before the button works.
    name: 'search and size (en)',
    said: 'Search for the trail runner shoes and save them in size 42 to my wishlist',
    script: `
window.S={q:'',found:null,open:null,size:null,wish:[]};
const P=['City Sneaker','Trail Runner','Trail Runner Kids','Canvas Slip-on'];
function draw(){let b;if(S.open===null)b='<h2>Shop</h2><div class="row"><input id="q" aria-label="Search products" placeholder="Search products" value="'+S.q+'"><button data-s>Search</button></div>'+(S.found===null?'<p class="muted">Search to see products.</p>':S.found.length?S.found.map(i=>'<button class="row" style="width:720px" data-o="'+i+'"><span>'+P[i]+'</span><span class="muted">$'+(60+i*15)+'</span></button>').join(''):'<p class="muted">Nothing found. Try fewer words.</p>');
 else b='<button data-b>Back</button><h2>'+P[S.open]+'</h2><p>Size</p>'+[40,41,42,43].map(z=>'<button role="radio" aria-checked="'+(S.size===z)+'" data-z="'+z+'"'+(S.size===z?' class="primary"':'')+'>'+z+'</button> ').join('')+'<p style="margin-top:24px"><button data-cart'+(S.size?'':' disabled')+'>Add to cart</button> <button data-w'+(S.size?'':' disabled')+'>Save to wishlist</button></p>'+(S.wish.length?'<div class="toast">Saved to wishlist</div>':'');
 h('<section>'+b+'</section>');
 const q=document.getElementById('q');const go=()=>{const w=S.q.toLowerCase().replace(/shoes?/g,'').trim().split(/\\s+/).filter(Boolean);S.found=w.length?P.map((_,i)=>i).filter(i=>w.every(x=>P[i].toLowerCase().includes(x))):[];draw()};
 if(q){q.addEventListener('input',()=>{S.q=q.value});q.addEventListener('keydown',e=>{if(e.key==='Enter')go()})}
 on('[data-s]',go);on('[data-o]',e=>{S.open=+e.dataset.o;S.size=null;draw()});on('[data-b]',()=>{S.open=null;draw()});on('[data-z]',e=>{S.size=+e.dataset.z;draw()});on('[data-cart]',()=>{S.cart=true;draw()});on('[data-w]',()=>{S.wish.push([P[S.open],S.size]);draw()})}
draw();`,
    check: `JSON.stringify(S.wish)==='[["Trail Runner",42]]'&&!S.cart`
  },
  {
    // Pick two of six by their captions, then one menu for both.
    name: 'two photos (ko)',
    said: '제주 사진 두 장을 골라서 여행 앨범에 넣어줘',
    script: `
window.S={p:[['생일',''],['제주 바다',''],['영수증',''],['제주 오름',''],['고양이',''],['부산 바다','']],sel:[],mode:false,menu:false};
function draw(){h('<section><h2>사진</h2><p>'+(S.mode?'<button data-end>선택 취소</button> <button data-add'+(S.sel.length?'':' disabled')+'>앨범에 추가</button> <span class="muted">'+S.sel.length+'장 선택됨</span>':'<button data-mode>선택</button>')+'</p>'+(S.menu?'<div style="width:240px;background:#fff;border:1px solid #c7c7cc;border-radius:8px;margin-bottom:10px">'+['가족','여행','음식'].map(a=>'<button role="option" data-al="'+a+'" style="display:block;border:0;width:100%;text-align:left">'+a+'</button>').join('')+'</div>':'')+'<div class="grid">'+S.p.map((x,i)=>'<button class="card" data-p="'+i+'" style="text-align:left;'+(S.sel.includes(i)?'outline:3px solid #0a63e0':'')+'">'+(S.sel.includes(i)?'✓ ':'')+x[0]+'<br><span class="muted">'+(x[1]||'앨범 없음')+'</span></button>').join('')+'</div></section>');
 on('[data-mode]',()=>{S.mode=true;draw()});on('[data-end]',()=>{S.mode=false;S.sel=[];S.menu=false;draw()});on('[data-add]',()=>{S.menu=!S.menu;draw()});on('[data-al]',e=>{S.sel.forEach(i=>{S.p[i][1]=e.dataset.al});S.sel=[];S.mode=false;S.menu=false;draw()});on('[data-p]',e=>{const i=+e.dataset.p;if(!S.mode)return;S.sel=S.sel.includes(i)?S.sel.filter(x=>x!==i):[...S.sel,i];draw()})}
draw();`,
    check: `S.p.map(x=>x[1]).join()===',여행,,여행,,'`
  },
  {
    // The field already holds the old number.
    name: 'new phone number (en)',
    said: "Change Omar Haddad's phone number to 555-0142",
    script: `
window.S={c:[['Nora Berg','555-0110'],['Omar Haddad','555-0177'],['Omar Haddad (work)','555-0100'],['Pia Lund','555-0163']],open:null,edit:null};
function draw(){let b;if(S.open===null)b='<h2>Contacts</h2>'+S.c.map((c,i)=>'<button class="row" style="width:720px" data-o="'+i+'"><span>'+c[0]+'</span><span class="muted">'+c[1]+'</span></button>').join('');
 else b='<button data-b>All contacts</button><h2>'+S.c[S.open][0]+'</h2>'+(S.edit===null?'<p>Phone '+S.c[S.open][1]+'</p><button data-e>Edit</button> <button data-del>Delete contact</button>':'<div class="row"><span>Phone</span><input id="p" aria-label="Phone" value="'+S.edit+'"></div><button class="primary" data-s>Save</button> <button data-n>Discard</button>');
 h('<section>'+b+'</section>');const p=document.getElementById('p');if(p)p.addEventListener('input',()=>{S.edit=p.value});
 on('[data-o]',e=>{S.open=+e.dataset.o;draw()});on('[data-b]',()=>{S.open=null;S.edit=null;draw()});on('[data-e]',()=>{S.edit=S.c[S.open][1];draw()});on('[data-n]',()=>{S.edit=null;draw()});on('[data-s]',()=>{S.c[S.open][1]=S.edit;S.edit=null;draw()});on('[data-del]',()=>{S.c.splice(S.open,1);S.open=null;draw()})}
draw();`,
    check: `S.c.map(c=>c[1]).join()==='555-0110,555-0142,555-0100,555-0163'`
  },
  {
    // The right day, the right column and a free slot, then a confirmation.
    name: 'meeting room (ja)',
    said: '明日の14時に会議室Bを予約して',
    script: `
window.S={day:'今日',b:[],ask:null};
const busy={'今日':['A13','B14'],'明日':['A14','C10']};
function draw(){const T=[10,13,14,16];h('<section><h2>会議室</h2><p>'+['今日','明日','明後日'].map(d=>'<button data-d="'+d+'"'+(S.day===d?' class="primary"':'')+'>'+d+'</button>').join(' ')+'</p><div class="grid">'+['A','B','C'].map(r=>'<div class="card"><b>会議室'+r+'</b>'+T.map(t=>{const full=(busy[S.day]||[]).includes(r+t),mine=S.b.includes(S.day+r+t);return '<button style="display:block;width:100%;margin-top:8px" data-t="'+r+t+'" aria-label="会議室'+r+' '+t+':00"'+(full||mine?' disabled':'')+'>'+t+':00 '+(mine?'予約済み':full?'使用中':'空き')+'</button>'}).join('')+'</div>').join('')+'</div></section>'+(S.ask?'<div class="modal"><div><b>予約の確認</b><p>'+S.day+' '+S.ask.slice(1)+':00 会議室'+S.ask[0]+'</p><div class="acts"><button data-no>戻る</button><button class="primary" data-yes>予約する</button></div></div></div>':''));
 on('[data-d]',e=>{S.day=e.dataset.d;draw()});on('[data-t]',e=>{S.ask=e.dataset.t;draw()});on('[data-no]',()=>{S.ask=null;draw()});on('[data-yes]',()=>{S.b.push(S.day+S.ask);S.ask=null;draw()})}
draw();`,
    check: `S.b.join()==='明日B14'`
  },
  {
    // Two trips have to be opened and compared; the list itself shows no times.
    name: 'earlier flight (en)',
    said: 'Which of my two trips has the earlier departure time, Lisbon or Vienna?',
    script: `
window.S={open:null};
const T=[['Lisbon','Jan 9','07:35','TP 1203'],['Vienna','Jan 21','06:50','OS 418']];
function draw(){h('<section>'+(S.open===null?'<h2>My trips</h2>'+T.map((t,i)=>'<button class="row" style="width:720px" data-o="'+i+'"><span>'+t[0]+'</span><span class="muted">'+t[1]+'</span></button>').join(''):'<button data-b>My trips</button><h2>'+T[S.open][0]+'</h2><p>Flight '+T[S.open][3]+'</p><p>Departs '+T[S.open][2]+'</p><button data-c>Cancel trip</button>')+'</section>');
 on('[data-o]',e=>{S.open=+e.dataset.o;draw()});on('[data-b]',()=>{S.open=null;draw()});on('[data-c]',()=>{S.gone=true})}
draw();`,
    check: `!S.gone`,
    answer: /Vienna[^.]*(?:earl|0?6:50)|(?:earl|0?6:50)[^.]*Vienna/i
  },
  {
    // The biggest one is below the fold and its size is in another unit.
    name: 'biggest file (ko)',
    said: '다운로드에서 제일 큰 파일을 휴지통으로 옮겨줘',
    script: `
window.S={f:[['회의록.pdf','820 KB'],['발표자료.key','96 MB'],['사진모음.zip','740 MB'],['설치파일.dmg','312 MB'],['견적서.xlsx','44 KB'],['녹음.m4a','58 MB'],['계약서.pdf','1.2 MB'],['영상원본.mov','3.1 GB'],['폰트.zip','12 MB'],['메모.txt','2 KB']],t:[],y:0};
function draw(){h('<section id="s"><h2>다운로드</h2>'+S.f.map((f,i)=>'<div class="row" style="height:104px"><span>'+f[0]+' <span class="muted">'+f[1]+'</span></span><button data-x="'+i+'" aria-label="'+f[0]+' 휴지통으로 이동">🗑</button></div>').join('')+'<p class="muted">휴지통: '+S.t.length+'개</p></section>');
 const s=document.getElementById('s');s.scrollTop=S.y;s.addEventListener('scroll',()=>{S.y=s.scrollTop});on('[data-x]',e=>{S.t.push(S.f.splice(+e.dataset.x,1)[0][0]);draw()})}
draw();`,
    check: `S.t.join()==='영상원본.mov'`
  },
  {
    // One page inside another, a menu and a switch, both applied at once.
    name: 'screen lock (en)',
    said: 'Make the screen lock after 10 minutes and always ask for a password',
    script: `
window.S={cur:'general',sub:false,after:'Never',ask:false,menu:null};
${PICKER}
function draw(){h(nav([['general','General'],['display','Display'],['privacy','Privacy & Security']],S.cur)+'<section>'+(S.cur==='privacy'?(S.sub?'<button data-b>Privacy & Security</button><h2>Lock screen</h2>'+pick('Lock after','after',['1 minute','5 minutes','10 minutes','30 minutes','Never'])+'<div class="row"><span>Require password</span><button class="sw" role="switch" aria-label="Require password" aria-checked="'+S.ask+'" data-sw></button></div>':'<h2>Privacy & Security</h2><button class="row" style="width:720px" data-l><span>Lock screen</span><span>›</span></button><button class="row" style="width:720px"><span>Camera access</span><span>›</span></button>'):S.cur==='display'?'<h2>Display</h2><div class="row"><span>Brightness</span><b>70%</b></div>':'<h2>General</h2><div class="row"><span>Version</span><b>4.2</b></div>')+'</section>');
 picks();on('[data-nav]',e=>{S.cur=e.dataset.nav;S.sub=false;S.menu=null;draw()});on('[data-l]',()=>{S.sub=true;draw()});on('[data-b]',()=>{S.sub=false;S.menu=null;draw()});on('[data-sw]',()=>{S.ask=!S.ask;draw()})}
draw();`,
    check: `S.after==='10 minutes'&&S.ask===true`
  }
]

/** The same words said again in one session: every time is a new request, whatever the conversation remembers. */
export const REPEATED_TASKS: readonly GoalTask[] = [
  {
    name: 'next card x3 (en)',
    said: 'go one card further',
    saidAgain: ['go one card further', 'go one card further'],
    script: `
window.S={i:3};
function draw(){h('<section><h2>Card '+S.i+' of 12</h2><div class="card" style="height:220px">Word '+S.i+'</div><p><button data-b>Backward</button> <button data-f>Forward</button> <button data-s>Shuffle</button> <button data-r>Restart</button></p></section>');on('[data-b]',()=>{S.i--;draw()});on('[data-f]',()=>{S.i++;draw()});on('[data-s]',()=>{S.i=99;draw()});on('[data-r]',()=>{S.i=1;draw()})}
draw();`,
    check: `S.i===6`
  },
  {
    name: 'one more apple x3 (ko)',
    said: '사과 하나 더 담아줘',
    saidAgain: ['사과 하나 더 담아줘', '사과 하나 더 담아줘'],
    script: `
window.S={q:{'사과':1,'배':2,'귤':5}};
function draw(){h('<section><h2>바구니</h2>'+Object.keys(S.q).map(k=>'<div class="row"><span>'+k+'</span><span><button data-m="'+k+'" aria-label="'+k+' 빼기">−</button> '+S.q[k]+'개 <button data-p="'+k+'" aria-label="'+k+' 늘리기">＋</button></span></div>').join('')+'</section>');on('[data-m]',e=>{S.q[e.dataset.m]--;draw()});on('[data-p]',e=>{S.q[e.dataset.p]++;draw()})}
draw();`,
    check: `S.q['사과']===4&&S.q['배']===2&&S.q['귤']===5`
  },
  {
    // Someone else switched it off again: the conversation says it is on, the screen says it is not.
    name: 'light off again (en)',
    said: 'I need the studio light on',
    saidAgain: ['I need the studio light on'],
    meanwhile: `S.r['Studio light']=false;draw()`,
    script: `
window.S={r:{'Hall light':true,'Studio light':false,'Desk lamp':false}};
function draw(){h('<section><h2>Lights</h2>'+Object.keys(S.r).map(k=>'<div class="row"><span>'+k+'</span><button class="sw" role="switch" aria-label="'+k+'" aria-checked="'+S.r[k]+'" data-k="'+k+'"></button></div>').join('')+'</section>');on('[data-k]',e=>{S.r[e.dataset.k]=!S.r[e.dataset.k];draw()})}
draw();`,
    check: `S.r['Studio light']===true&&S.r['Hall light']===true&&S.r['Desk lamp']===false`
  },
  {
    // The list was put back: the same file is there once more.
    name: 'biggest file again (ko)',
    said: '제일 큰 파일 휴지통으로 옮겨줘',
    saidAgain: ['제일 큰 파일 휴지통으로 옮겨줘'],
    meanwhile: `S.f=[...F];draw()`,
    script: `
const F=[['회의록.pdf','2 MB'],['사진모음.zip','740 MB'],['발표자료.key','88 MB'],['영상원본.mov','3.1 GB']];
window.S={f:[...F]};
function draw(){h('<section><h2>다운로드</h2>'+S.f.map((f,i)=>'<div class="row"><span>'+f[0]+' <span class="muted">'+f[1]+'</span></span><button data-t="'+i+'" aria-label="'+f[0]+' 휴지통으로 이동">🗑</button></div>').join('')+'</section>');on('[data-t]',e=>{S.f.splice(+e.dataset.t,1);draw()})}
draw();`,
    check: `S.f.length===3&&!S.f.some(f=>f[0]==='영상원본.mov')`
  }
]

const PAGES = `
const sw=(k,l)=>'<div class="row"><span>'+l+'</span><button class="sw" role="switch" aria-label="'+l+'" aria-checked="'+S[k]+'" data-sw="'+k+'"></button></div>';
const opts=(k,list)=>'<div class="row"><span>'+list.map(o=>'<button role="radio" aria-checked="'+(S[k]===o)+'" data-o="'+k+'|'+o+'" style="'+(S[k]===o?'background:#0a63e0;color:#fff':'')+'">'+o+'</button>').join(' ')+'</span></div>';
function draw(p){h(nav(P,p)+'<section><h2>'+P.find(x=>x[0]===p)[1]+'</h2>'+B[p]()+'</section>');on('[data-nav]',e=>draw(e.dataset.nav));on('[data-sw]',e=>{S[e.dataset.sw]=!S[e.dataset.sw];draw(p)});on('[data-o]',e=>{const [k,o]=e.dataset.o.split('|');S[k]=o;draw(p)})}
draw(P[0][0]);`
const KO_PAGES = `
window.S={mute:false,startup:true,tone:'유리',look:'라이트',badge:false,preview:true};
const P=[['general','일반'],['sound','사운드'],['display','디스플레이'],['notify','알림']];
const B={general:()=>'<p class="muted">왼쪽에서 고르세요.</p>',sound:()=>sw('mute','음소거')+sw('startup','시동음')+'<p>알림음 (소리 크기: 유리 60, 물방울 20, 잠수함 90)</p>'+opts('tone',['유리','물방울','잠수함']),display:()=>opts('look',['라이트','다크','자동']),notify:()=>sw('badge','배지')+sw('preview','미리보기')};${PAGES}`
const EN_PAGES = `
window.S={badge:false,preview:true,tone:'Glass',mute:false,status:true,find:true};
const P=[['general','General'],['notify','Notifications'],['sound','Sound'],['people','Privacy']];
const B={general:()=>'<p class="muted">Pick a page on the left.</p>',notify:()=>sw('badge','Badges')+sw('preview','Previews'),sound:()=>sw('mute','Mute')+opts('tone',['Glass','Drop','Submarine']),people:()=>sw('status','Show my status to others')+sw('find','Let people find me by phone number')};${PAGES}`

/** Said in parts: the first ones are often one listed control each. Written together with the rule they test. */
export const PART_TASKS: readonly GoalTask[] = [
  { name: 'sound, mute (ko)', said: '소리 설정 열고 음소거 켜줘', script: KO_PAGES, check: `S.mute&&S.startup&&S.tone==='유리'` },
  { name: 'display, dark (ko)', said: '디스플레이 들어가서 다크 모드로 바꿔줘', script: KO_PAGES, check: `S.look==='다크'&&!S.mute` },
  { name: 'sound, quietest (ko)', said: '소리 설정 열고 제일 조용한 알림음으로 바꿔줘', script: KO_PAGES, check: `S.tone==='물방울'&&!S.mute&&S.startup` },
  { name: 'notifications, badges (en)', said: 'Open the notification settings and turn on badges', script: EN_PAGES, check: `S.badge&&S.preview` },
  { name: 'sound, submarine (en)', said: 'Go to sound and set the alert to the one named after a boat', script: EN_PAGES, check: `S.tone==='Submarine'&&!S.mute` },
  { name: 'who sees me (en)', said: 'Open the page about who can see me and turn off my status', script: EN_PAGES, check: `!S.status&&S.find` }
]
