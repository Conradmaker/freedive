// Practice pages of the last held-out set (final-tasks.ts, complex-bench-live.test.ts _SET=final), run once as the closing measure and never worked
// on. They answer in the test browser only. What a page keeps is told to the bench by `keep(key, value)`: always the whole of it, not the last press.
// No id or global here is called cart, playing, said, sort or cells: the bench asks the page in front for those.
const page = (lang: 'ko' | 'en' | 'ja', title: string, css: string, body: string, script = ''): string => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,'Apple SD Gothic Neo','Hiragino Sans',sans-serif}button,input,select{font:inherit}[hidden]{display:none!important}
${css}</style></head><body>${body}<script>const keep = (key, value) => fetch('/__keep?' + new URLSearchParams({ key, value: JSON.stringify(value) }))
const el = (id) => document.getElementById(id), every = (what, from = document) => [...from.querySelectorAll(what)], stored = (key, first) => JSON.parse(localStorage[key] ?? 'null') ?? first, put = (key, value) => { localStorage[key] = JSON.stringify(value); keep(key, value) }
${script}</script></body></html>`
const data = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c')

/** Tables booked in a small restaurant, a tab for each day: number, day, time, name, how many, telephone, when the booking came in. */
export const TABLES = [
  ['B-311', '1월 14일', '18:00', '배하린', '3명', '010-5550-2519', '1/2 10:05'], ['B-312', '1월 14일', '18:30', '장도현', '2명', '010-5550-2743', '1/6 19:12'], ['B-313', '1월 14일', '19:30', '배하린', '3명', '010-5550-2519', '1/7 09:40'],
  ['B-320', '1월 15일', '17:30', '구해솔', '2명', '010-5550-2101', '1/3 11:20'], ['B-329', '1월 15일', '18:00', '남시온', '4명', '010-5550-2214', '1/9 09:15'], ['B-323', '1월 15일', '18:00', '문가람', '3명', '010-5550-2337', '1/5 18:02'], ['B-325', '1월 15일', '18:30', '이도담', '2명', '010-5550-2480', '1/6 12:44'],
  ['B-322', '1월 15일', '19:00', '남시온', '4명', '010-5550-2214', '1/4 20:31'], ['B-319', '1월 15일', '19:00', '배하린', '6명', '010-5550-2520', '1/2 10:08'], ['B-328', '1월 15일', '19:30', '이도담', '5명', '010-5550-2936', '1/8 14:50'], ['B-326', '1월 15일', '20:00', '차누리', '2명', '010-5550-2672', '1/7 16:33'],
  ['B-331', '1월 16일', '18:00', '구해솔', '2명', '010-5550-2101', '1/9 13:26'], ['B-332', '1월 16일', '19:00', '표은새', '4명', '010-5550-2815', '1/9 17:58']
] as const
const bistro = (): string => {
  const days = [...new Set(TABLES.map((one) => one[1]))]
  return page('ko', '예약 장부 - 달팽이 식당', `body{background:#fbf6f0;color:#33241a}.name{padding:18px 40px;font-size:20px;font-weight:700}.tabs{padding:0 40px;border-bottom:2px solid #7a3b1d}.tabs button{border:0;background:none;padding:10px 20px;cursor:pointer}.tabs button[aria-selected=true]{background:#7a3b1d;color:#fff;border-radius:8px 8px 0 0}.book{margin:18px 40px;border-collapse:collapse;background:#fff}.book th,.book td{padding:10px 18px;border:1px solid #eadfd3;text-align:left}.book .off td{color:#b3a698;text-decoration:line-through}.book .off td:last-child{text-decoration:none}.book button{border:1px solid #c79d83;background:#fff;color:#7a3b1d;border-radius:4px;padding:4px 12px;cursor:pointer}`,
    `<div class="name">달팽이 식당 예약 장부</div><div class="tabs" role="tablist">${days.map((day, i) => `<button role="tab" aria-selected="${i === 0}">${day}</button>`).join('')}</div>${days.map((day, i) => `<div role="tabpanel" data-day="${day}"${i ? ' hidden' : ''}><table class="book"><thead><tr><th>시간</th><th>이름</th><th>인원</th><th>전화번호</th><th>접수</th><th></th></tr></thead><tbody>${TABLES.filter((one) => one[1] === day).map(([id, , at, name, people, phone, made]) => `<tr data-id="${id}"><td>${at}</td><td>${name}</td><td>${people}</td><td>${phone}</td><td>${made}</td><td><button>예약 취소</button></td></tr>`).join('')}</tbody></table></div>`).join('')}`,
    `let off = stored('voided', []); const draw = () => every('tr[data-id]').forEach((row) => { const on = off.includes(row.dataset.id); row.classList.toggle('off', on); row.querySelector('button').textContent = on ? '되돌리기' : '예약 취소' }); draw()
every('[role=tab]').forEach((tab) => tab.onclick = () => { every('[role=tab]').forEach((one) => one.setAttribute('aria-selected', one === tab)); every('[role=tabpanel]').forEach((one) => one.hidden = one.dataset.day !== tab.textContent) })
every('tr[data-id] button').forEach((b) => b.onclick = () => { const { id } = b.closest('tr').dataset; off = off.includes(id) ? off.filter((one) => one !== id) : [...off, id]; draw(); put('voided', off) })`)
}

/** Rooms by the hour: a day out of a small calendar, then the hours of a room in a grid that comes a moment later. */
const ROOMS = [['누리실', 6], ['해솔실', 12], ['마루실', 10], ['다온실', 20], ['새솔실', 8]] as const
const BUSY: Record<string, readonly number[]> = { 누리실: [9, 10], 해솔실: [11, 14], 마루실: [9, 15, 16], 다온실: [10, 11, 13], 새솔실: [12] }
const rooms = (): string =>
  page('ko', '회의실 예약 - 하늘빌딩', `body{background:#fff;color:#1b2b3a}.hd{padding:15px 32px;background:#eaf2fb;font-weight:700;font-size:17px}.in{padding:16px 32px 60px}.date{position:relative;display:inline-block}.date>button,.go{border:1px solid #7fa3c9;background:#fff;border-radius:6px;padding:8px 16px;cursor:pointer}.pop{position:absolute;top:44px;left:0;z-index:3;background:#fff;border:1px solid #b8c9da;border-radius:10px;padding:12px;width:310px;box-shadow:0 6px 20px #0002}.pop .g{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center}.pop .g button{border:0;background:#f3f7fb;border-radius:5px;padding:6px 0;cursor:pointer}.pop .t{display:flex;justify-content:space-between;margin-bottom:8px}.pop .t button{border:0;background:none;cursor:pointer;font-size:18px}
.grid{border-collapse:collapse;margin:18px 0}.grid th,.grid td{border:1px solid #d3dfea;width:84px;height:46px;text-align:center;font-weight:400;padding:0}.grid th:first-child{width:130px;text-align:left;padding-left:12px}.grid td.x{background:#eef0f2;color:#97a1ab;font-size:13px}.grid button{width:100%;height:45px;border:0;background:#fff;cursor:pointer;color:#4b7eb3}.grid button.me{background:#2f6fb0;color:#fff}.bot input{padding:8px 10px;border:1px solid #7fa3c9;border-radius:6px;width:260px;margin:0 10px}.go{background:#2f6fb0;color:#fff}`,
    `<div class="hd">하늘빌딩 회의실</div><div class="in" id="in"><div class="date"><button id="day" aria-haspopup="dialog"></button><div class="pop" id="pop" role="dialog" aria-label="날짜 고르기" hidden></div></div> <span style="color:#6b7b8a;margin-left:10px">한 칸은 한 시간입니다. 쓸 시간의 칸을 모두 누르세요.</span><div id="hours"></div><div class="bot"><label>회의 제목<input id="topic"></label><button class="go" id="go">예약</button> <span id="note" role="alert" style="color:#b3261e;margin-left:10px"></span></div></div>`,
    `const ROOMS = ${data(ROOMS)}, BUSY = ${data(BUSY)}; let month = 1, date = 11, room = '', hours = [], turn = 0; const held = stored('held', [])
const busy = (name) => date === 19 && month === 1 ? BUSY[name] : BUSY[name].map((h) => 9 + (h + date * 3) % 9)
const pop = () => { const first = new Date(2027, month - 1, 1).getDay(), last = new Date(2027, month, 0).getDate()
  el('pop').innerHTML = '<div class="t"><button aria-label="이전 달">‹</button><b>2027년 ' + month + '월</b><button aria-label="다음 달">›</button></div><div class="g">' + ['일', '월', '화', '수', '목', '금', '토'].map((d) => '<span>' + d + '</span>').join('') + '<i></i>'.repeat(first) + Array.from({ length: last }, (_, i) => '<button data-date="' + (i + 1) + '" aria-label="' + month + '월 ' + (i + 1) + '일">' + (i + 1) + '</button>').join('') + '</div>'
  const [back, on] = every('.t button', el('pop')); back.onclick = () => { month = Math.max(1, month - 1); pop() }; on.onclick = () => { month = Math.min(12, month + 1); pop() }
  every('[data-date]').forEach((b) => b.onclick = () => { date = +b.dataset.date; el('pop').hidden = true; load() }) }
const load = () => { room = ''; hours = []; const mine = ++turn; el('day').textContent = month + '월 ' + date + '일 (' + '일월화수목금토'[new Date(2027, month - 1, date).getDay()] + ')'; el('hours').innerHTML = '<p>불러오는 중…</p>'
  setTimeout(() => { if (mine !== turn) return; const all = [9, 10, 11, 12, 13, 14, 15, 16, 17]
    el('hours').innerHTML = '<table class="grid"><tr><th>회의실</th>' + all.map((h) => '<th>' + h + '시</th>').join('') + '</tr>' + ROOMS.map(([name, seats]) => '<tr><th>' + name + ' <small>' + seats + '인</small></th>' + all.map((h) => busy(name).includes(h) ? '<td class="x">사용 중</td>' : '<td><button data-room="' + name + '" data-h="' + h + '" aria-label="' + name + ' ' + h + '시" aria-pressed="false">가능</button></td>').join('') + '</tr>').join('') + '</table>'
    every('[data-h]').forEach((b) => b.onclick = () => { const h = +b.dataset.h; if (room !== b.dataset.room) { room = b.dataset.room; hours = [] } hours = hours.includes(h) ? hours.filter((one) => one !== h) : [...hours, h].sort((a, b) => a - b); every('[data-h]').forEach((one) => { const on = one.dataset.room === room && hours.includes(+one.dataset.h); one.classList.toggle('me', on); one.textContent = on ? '선택' : '가능'; one.setAttribute('aria-pressed', on) }) }) }, 400) }
el('day').onclick = () => { pop(); el('pop').hidden = !el('pop').hidden }
el('go').onclick = () => { const topic = el('topic').value.trim(); if (!hours.length) return void (el('note').textContent = '시간을 골라 주세요'); if (hours.some((h, i) => i && h !== hours[i - 1] + 1)) return void (el('note').textContent = '이어진 시간만 예약할 수 있습니다'); if (!topic) return void (el('note').textContent = '회의 제목을 적어 주세요')
  held.push({ room, day: month + '-' + date, from: hours[0], to: hours.at(-1) + 1, topic }); put('held', held); document.title = '예약됨 - 하늘빌딩'; el('in').innerHTML = '<h2>예약했습니다</h2><p>' + room + ' · ' + month + '월 ' + date + '일 ' + hours[0] + '시–' + (hours.at(-1) + 1) + '시</p><p></p><a href="/">다른 예약 하기</a>'; el('in').querySelectorAll('p')[1].textContent = topic }
load()`)

/** A mover asked for a price, in three steps: the same two questions for the old home and the new, boxes that are ticked beforehand. */
const moving = (): string => {
  const home = (id: string, name: string): string => `<fieldset><legend>${name}</legend><label>층 <select name="${id}Floor"><option value="">선택</option>${Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}">${i + 1}층</option>`).join('')}</select></label><label class="t"><input type="checkbox" name="${id}Lift" checked> 엘리베이터 있음</label></fieldset>`
  return page('ko', '이사 견적 신청 - 가뿐이사', `body{background:#fff8ec;color:#2d2416}.top{padding:16px;text-align:center;font-weight:700;font-size:18px;color:#b35c00}.card{width:640px;margin:10px auto 40px;background:#fff;border-radius:18px;padding:26px 36px;box-shadow:0 2px 14px #b35c0018}.steps{display:flex;gap:8px;margin-bottom:18px;color:#a8977f}.steps b{color:#b35c00}fieldset{border:1px solid #efdfc6;border-radius:12px;margin:0 0 14px;padding:12px 18px}legend{font-weight:700;padding:0 6px}label{margin-right:20px}select{padding:7px 10px;border:1px solid #d8c4a4;border-radius:8px;background:#fff}.line{display:flex;align-items:center;margin:10px 0}.line span{width:90px;font-weight:600}.line input{flex:1;padding:8px 10px;border:1px solid #d8c4a4;border-radius:8px}.end{display:flex;justify-content:space-between;margin-top:18px}.end button{border:0;border-radius:22px;padding:10px 28px;cursor:pointer;background:#f1e6d3}.end button.on{background:#b35c00;color:#fff}`,
    `<div class="top">가뿐이사</div><form class="card" id="f"><div class="steps"><span>1 이사 정보</span>›<span>2 집 정보</span>›<span>3 짐과 연락처</span></div>
<div data-step="0"><fieldset><legend>이사 종류</legend>${['반포장이사', '포장이사', '용달'].map((one) => `<label><input type="radio" name="kind" value="${one}"> ${one}</label>`).join('')}</fieldset><fieldset><legend>이사 날짜</legend><select name="day" aria-label="이사 날짜"><option value="">날짜를 고르세요</option>${[9, 16, 23, 30].map((d) => `<option value="1/${d}">1월 ${d}일 (토)</option>`).join('')}</select></fieldset></div>
<div data-step="1" hidden>${home('old', '지금 사는 집')}${home('new', '이사 갈 집')}</div>
<div data-step="2" hidden><fieldset><legend>따로 챙길 짐</legend>${['에어컨', '돌침대', '피아노', '안마의자', '어항'].map((one) => `<label><input type="checkbox" name="big" value="${one}"> ${one}</label>`).join('')}</fieldset><fieldset><legend>견적 받을 방법</legend>${['전화', '문자', '이메일'].map((one, i) => `<label><input type="radio" name="reply" value="${one}"${i ? '' : ' checked'}> ${one}</label>`).join('')}</fieldset><div class="line"><span>이름</span><input name="who"></div><div class="line"><span>연락처</span><input name="phone"></div><label><input type="checkbox" name="offer" checked> 인터넷·TV 가입 혜택 안내도 받을게요</label></div>
<p id="note" role="alert" style="color:#c02d12;margin:10px 0 0"></p><div class="end"><button type="button" id="back">이전</button><button class="on" id="next">다음</button></div></form>`,
    `const f = el('f'), asked = stored('quotes', []); let at = 0
const step = () => { every('[data-step]').forEach((one) => one.hidden = +one.dataset.step !== at); every('.steps span').forEach((one, i) => one.innerHTML = i === at ? '<b>' + one.textContent + '</b>' : one.textContent); el('back').style.visibility = at ? 'visible' : 'hidden'; el('next').textContent = at === 2 ? '견적 신청' : '다음'; el('note').textContent = '' }; step()
el('back').onclick = () => { at -= 1; step() }
f.onsubmit = (e) => { e.preventDefault(); const v = (name) => f[name].value.trim(), lacks = [[['kind', '이사 종류'], ['day', '이사 날짜']], [['oldFloor', '지금 사는 집의 층'], ['newFloor', '이사 갈 집의 층']], [['who', '이름'], ['phone', '연락처']]][at].filter(([name]) => !v(name)).map(([, one]) => one)
  if (lacks.length) return void (el('note').textContent = lacks.join(', ') + ' 칸이 비어 있습니다'); if (at < 2) { at += 1; return step() }
  asked.push({ ...Object.fromEntries(['kind', 'day', 'oldFloor', 'newFloor', 'reply', 'who', 'phone'].map((name) => [name, v(name)])), oldLift: f.oldLift.checked, newLift: f.newLift.checked, big: every('[name=big]:checked').map((one) => one.value).join(' '), offer: f.offer.checked }); put('quotes', asked); document.title = '신청 완료 - 가뿐이사'; f.innerHTML = '<h2>견적 신청을 받았습니다</h2><p>하루 안에 연락드리겠습니다. 신청 번호 M-' + (7040 + asked.length) + '</p>' }`)
}

/** Homework that was handed in, on three pages: who, when, and a box for those who were late. The last moment stands at the top. */
export const HOMEWORK = [
  ['강여름', '1월 7일 20:11', false], ['고은찬', '1월 8일 23:41', false], ['국하람', '1월 9일 00:07', false], ['김보나', '1월 8일 18:25', false], ['나은성', '내지 않음', false], ['도지완', '1월 9일 08:52', true], ['류세빈', '1월 6일 22:30', false], ['마예준', '1월 10일 19:30', false],
  ['민소이', '1월 8일 09:14', false], ['반하늬', '1월 9일 12:03', false], ['백도하', '1월 8일 23:59', false], ['변시우', '1월 5일 17:48', false], ['서나율', '1월 11일 07:36', false], ['성재이', '내지 않음', false], ['손유하', '1월 8일 21:20', true], ['신채온', '1월 7일 23:55', false],
  ['안로이', '1월 8일 16:02', false], ['양다솔', '1월 9일 23:18', false], ['오하준', '1월 8일 22:47', false], ['우이안', '1월 3일 15:09', false], ['전아인', '1월 12일 10:24', false], ['정루하', '1월 8일 13:33', false], ['채민결', '내지 않음', false]
] as const
const homework = (url: URL): string => {
  const at = Math.min(3, Math.max(1, Number(/^\/page\/(\d)/.exec(url.pathname)?.[1]) || 1))
  return page('ko', `독서 감상문 제출 현황 (${at}/3) - 우리반`, `body{background:#eef5ee;color:#1f3323}.box{width:780px;margin:22px auto;background:#fff;border-radius:14px;padding:22px 30px 30px}.box h1{font-size:21px;margin:0}.due{display:inline-block;margin:8px 0 14px;background:#fff3c9;padding:4px 12px;border-radius:6px}.list{list-style:none;margin:0;padding:0}.list li{display:flex;align-items:center;padding:12px 8px;border-top:1px solid #e1ebe1}.list b{width:160px}.list span{flex:1;color:#4c6350}.pg{display:flex;justify-content:center;gap:6px;margin-top:18px}.pg a{padding:5px 12px;border-radius:16px;color:#1f3323;text-decoration:none}.pg a[aria-current]{background:#3b7d4a;color:#fff}`,
    `<div class="box"><h1>독서 감상문 제출 현황</h1><div class="due">마감 1월 8일 금요일 23:59</div><ol class="list">${HOMEWORK.slice((at - 1) * 8, at * 8).map(([name, when]) => `<li><b>${name}</b><span>${when === '내지 않음' ? when : `${when} 제출`}</span><label><input type="checkbox" data-name="${name}"> 지각</label></li>`).join('')}</ol><div class="pg">${at > 1 ? `<a href="/page/${at - 1}" aria-label="이전 쪽">‹</a>` : ''}${[1, 2, 3].map((n) => `<a href="/page/${n}"${n === at ? ' aria-current="page"' : ''}>${n}</a>`).join('')}${at < 3 ? `<a href="/page/${at + 1}" aria-label="다음 쪽">›</a>` : ''}</div></div>`,
    `let late = stored('late', ${data(HOMEWORK.filter((one) => one[2]).map(([name]) => name))}); every('[data-name]').forEach((box) => { box.checked = late.includes(box.dataset.name); box.onchange = () => { late = box.checked ? [...late, box.dataset.name] : late.filter((one) => one !== box.dataset.name); put('late', late) } })`)
}

/** Trips: what they cost, whether there is lunch, who may come and where one meets stands on the page of each. */
export const TOURS = [
  { id: 'walk', kind: '당일', name: '동쪽 언덕 걷기', won: 42000, lunch: '점심은 포함되어 있지 않으니 따로 준비해 주세요.', who: '초등학생부터 참가할 수 있습니다.', meet: '하늘섬 시청 정문' },
  { id: 'bike', kind: '당일', name: '해안 자전거', won: 55000, lunch: '점심으로 해물 칼국수를 드립니다.', who: '중학생부터 참가할 수 있습니다.', meet: '북쪽 포구 등대 앞' },
  { id: 'cave', kind: '당일', name: '동굴과 폭포', won: 64000, lunch: '점심 식사가 요금에 들어 있습니다.', who: '초등학생부터 참가할 수 있습니다.', meet: '버스터미널 3번 승강장' },
  { id: 'star', kind: '1박 2일', name: '별 보는 밤', won: 49000, lunch: '첫날 점심과 저녁을 드립니다.', who: '초등학생부터 참가할 수 있습니다.', meet: '천문대 매표소' },
  { id: 'citrus', kind: '당일', name: '귤밭과 돌담길', won: 58000, lunch: '점심 도시락을 나누어 드립니다.', who: '초등학생부터 참가할 수 있습니다.', meet: '감귤박물관 주차장' },
  { id: 'kayak', kind: '당일', name: '카약과 스노클링', won: 52000, lunch: '점심 식사가 요금에 들어 있습니다.', who: '고등학생부터 참가할 수 있습니다.', meet: '남쪽 해변 안전요원실' },
  { id: 'isle', kind: '당일', name: '섬 속의 섬', won: 73000, lunch: '점심으로 전복죽을 드립니다.', who: '초등학생부터 참가할 수 있습니다.', meet: '동항 2번 창구' },
  { id: 'wood', kind: '당일', name: '숲 해설 산책', won: 39000, lunch: '간식만 드리고 점심은 드리지 않습니다.', who: '초등학생부터 참가할 수 있습니다.', meet: '휴양림 안내소' }
] as const
const tours = (url: URL): string => {
  const css = `body{background:#fff;color:#0f2e33}.nav{padding:18px 48px;font-weight:800;font-size:20px}.nav a{color:#0b7a83;text-decoration:none}.w{padding:0 48px 60px;max-width:900px}.tr{display:flex;gap:18px;padding:14px 0;border-bottom:1px solid #d6e6e8;align-items:center}.tr .ph{width:120px;height:68px;border-radius:8px;background:linear-gradient(#bfe3e6,#e8f4ee)}.tr a{font-size:17px;color:#0f2e33;font-weight:700}.tr p{margin:2px 0;color:#557479}.hero{height:240px;border-radius:14px;background:linear-gradient(#bfe3e6,#e8f4ee)}.w h2{font-size:17px;margin:22px 0 4px}`
  const one = TOURS.find(({ id }) => url.pathname === `/tour/${id}`)
  if (one)
    return page('ko', `${one.name} | 하늘섬 여행`, css, `<div class="nav"><a href="/">하늘섬 여행</a></div><article class="w"><h1>${one.name}</h1><p>${one.kind} · 한국어 안내 · 최소 네 명부터 출발</p><div class="hero"></div><h2>소개</h2><p>하늘섬에 사는 안내자가 함께 다니며 이야기를 들려 드립니다. 걷기 편한 신발과 물 한 병을 준비해 주세요. 비가 많이 오면 전날 저녁에 미리 알려 드립니다.</p><h2>요금</h2><p>한 사람 ${one.won.toLocaleString('ko-KR')}원</p><h2>식사</h2><p>${one.lunch}</p><h2>참가 대상</h2><p>${one.who}</p><h2>취소 규정</h2><p>사흘 전까지는 전액, 하루 전까지는 절반을 돌려 드립니다.</p><h2>모이는 곳</h2><p>${one.meet}</p><p><a href="/">다른 여행 보기</a></p></article>`)
  return page('ko', '여행 상품 | 하늘섬 여행', css, `<div class="nav"><a href="/">하늘섬 여행</a></div><div class="w"><h1>여행 상품 ${TOURS.length}개</h1>${TOURS.map(({ id, kind, name }) => `<div class="tr"><div class="ph"></div><div><a href="/tour/${id}">${name}</a><p>${kind} · 매일 출발</p></div></div>`).join('')}</div>`)
}

/** Rooms to let: number, part of town, kind, deposit and rent in 만원, pets or not. The list comes late, first and after every filter. */
export const FLATS = [
  [218, '별빛동', '원룸', 500, 48, true], [217, '은하동', '원룸', 2000, 40, true], [216, '은하동', '투룸', 1000, 75, true], [215, '푸른동', '원룸', 1000, 45, true], [214, '은하동', '원룸', 1000, 52, true], [213, '은하동', '원룸', 700, 47, false],
  [212, '별빛동', '투룸', 3000, 60, true], [211, '은하동', '오피스텔', 1000, 68, true], [210, '은하동', '원룸', 1500, 44, true], [209, '푸른동', '오피스텔', 2000, 70, false], [208, '은하동', '원룸', 500, 57, true], [207, '별빛동', '원룸', 1000, 43, true],
  [206, '은하동', '원룸', 1000, 49, false], [205, '은하동', '원룸', 3000, 32, true], [204, '푸른동', '원룸', 300, 50, true], [203, '은하동', '투룸', 800, 72, true], [202, '은하동', '원룸', 800, 51, true], [201, '별빛동', '오피스텔', 1500, 62, false]
] as const
const flats = (): string =>
  page('ko', '방 찾기 - 이웃방', `body{background:#fafafa;color:#262626}.hd{display:flex;padding:14px 30px;background:#fff;border-bottom:1px solid #e8e8e8;font-weight:700}.hd span{margin-left:auto;font-weight:400}.bar{display:flex;align-items:center;gap:10px;padding:14px 30px}.bar [role=tab]{border:0;border-bottom:3px solid transparent;background:none;padding:6px 10px;cursor:pointer}.bar [role=tab][aria-selected=true]{border-color:#e0533d;font-weight:700}.chip{border:1px solid #cfcfcf;border-radius:18px;background:#fff;padding:5px 14px;cursor:pointer}.chip[aria-pressed=true]{background:#262626;color:#fff}.bar select{padding:6px;border-radius:8px}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;padding:0 30px 20px}.flat{background:#fff;border:1px solid #e8e8e8;border-radius:12px;overflow:hidden;position:relative}.flat .im{height:104px;background:#e9e4de}.flat .tx{padding:10px 14px 14px}.flat .tx p{margin:2px 0;color:#6b6b6b;font-size:14px}.flat button{position:absolute;right:10px;top:10px;border:0;border-radius:50%;width:36px;height:36px;background:#fff;color:#e0533d;font-size:18px;cursor:pointer}.more{display:block;margin:0 auto 40px;padding:9px 40px;border:1px solid #cfcfcf;background:#fff;border-radius:8px;cursor:pointer}`,
    `<div class="hd">이웃방<span id="hearts">찜한 방 0</span></div><div class="bar"><div role="tablist">${['전체', '별빛동', '은하동', '푸른동'].map((one, i) => `<button role="tab" aria-selected="${i === 0}">${one}</button>`).join('')}</div><select id="kind" aria-label="방 종류"><option value="">방 종류 전체</option><option>원룸</option><option>투룸</option><option>오피스텔</option></select><button class="chip" id="pets" aria-pressed="false">반려동물 가능</button><span id="n" style="margin-left:auto;color:#6b6b6b"></span></div><div id="flats"></div>`,
    `const FLATS = ${data(FLATS)}; let liked = stored('liked', []), town = '전체', shown = 6, turn = 0; const count = () => { el('hearts').textContent = '찜한 방 ' + liked.length }; count()
const find = (wait) => { const mine = ++turn; el('n').textContent = ''; el('flats').innerHTML = '<p style="padding:20px 30px">방을 찾고 있습니다…</p>'
  setTimeout(() => { if (mine !== turn) return; const all = FLATS.filter((one) => (town === '전체' || one[1] === town) && (!el('kind').value || one[2] === el('kind').value) && (el('pets').getAttribute('aria-pressed') === 'false' || one[5])); el('n').textContent = '방 ' + all.length + '개'
    el('flats').innerHTML = '<div class="cards">' + all.slice(0, shown).map(([id, where, kind, deposit, rent, pets]) => '<div class="flat" data-id="' + id + '"><div class="im"></div><div class="tx"><b>보증금 ' + deposit.toLocaleString('ko-KR') + '만 / 월세 ' + rent + '만</b><p>' + where + ' · ' + kind + ' · 방 번호 ' + id + '</p><p>반려동물 ' + (pets ? '가능' : '불가') + '</p></div><button aria-label="' + (liked.includes(id) ? '찜 해제' : '찜하기') + '">' + (liked.includes(id) ? '♥' : '♡') + '</button></div>').join('') + '</div>' + (all.length > shown ? '<button class="more">더 보기</button>' : '')
    const more = document.querySelector('.more'); if (more) more.onclick = () => { shown += 6; find(400) }
    every('.flat button').forEach((b) => b.onclick = () => { const id = +b.closest('.flat').dataset.id, on = !liked.includes(id); liked = on ? [...liked, id] : liked.filter((one) => one !== id); b.textContent = on ? '♥' : '♡'; b.setAttribute('aria-label', on ? '찜 해제' : '찜하기'); count(); put('liked', liked) }) }, wait) }
every('[role=tab]').forEach((tab) => tab.onclick = () => { town = tab.textContent; every('[role=tab]').forEach((one) => one.setAttribute('aria-selected', one === tab)); shown = 6; find(500) }); el('kind').onchange = () => { shown = 6; find(500) }
el('pets').onclick = () => { el('pets').setAttribute('aria-pressed', el('pets').getAttribute('aria-pressed') === 'false'); shown = 6; find(500) }; find(700)`)

/** A dish and what goes into it; what is at home, and what is on the list to buy already, stand on another site. */
const DISH = [['우동면', '2인분'], ['새우', '8마리'], ['오징어', '1마리'], ['양배추', '4분의 1통'], ['양파', '1개'], ['대파', '1대'], ['다진 마늘', '1큰술'], ['굴소스', '2큰술'], ['간장', '1큰술'], ['참기름', '조금']] as const
const recipe = (): string =>
  page('ko', '해물 볶음우동 - 저녁 한 그릇', `body{background:#fff;color:#2a2a2a}.m{display:flex;gap:26px;padding:16px 60px;border-bottom:1px solid #eee}.m a{color:#2a2a2a}.a{max-width:720px;margin:0 auto;padding:16px 0 60px}.ph{height:190px;background:#f3dccb;border-radius:10px}.in{columns:2;padding:0;list-style:none}.in li{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px dotted #ccc;break-inside:avoid}`,
    `<div class="m"><b>저녁 한 그릇</b><a href="https://fridge.practice.kr/">우리 집 냉장고</a></div><div class="a"><h1>해물 볶음우동</h1><div class="ph"></div><p>20분이면 되는 볶음우동입니다. 불을 세게 하고 빨리 볶는 것이 전부입니다.</p><h2>재료 (2인분)</h2><ul class="in">${DISH.map(([name, much]) => `<li><span>${name}</span><span>${much}</span></li>`).join('')}</ul><h2>만드는 법</h2><ol><li>면은 끓는 물에 1분만 데쳐 건집니다.</li><li>기름을 두르고 향을 낸 뒤 해물을 볶습니다.</li><li>채소와 면, 양념을 넣고 2분 더 볶아 냅니다.</li></ol></div>`)
const FRIDGE = [['달걀', '6개', ''], ['간장', '반 병', ''], ['김치', '한 통', ''], ['대파', '3대', ''], ['다진 마늘', '다 떨어짐', ''], ['굴소스', '반 병', '유통기한 지남 (12월 3일)'], ['양배추', '반 통', ''], ['참기름', '한 병', ''], ['당근', '2개', ''], ['두부', '1모', '']] as const
const fridge = (url: URL): string => {
  const list = url.pathname === '/shopping'
  const css = `body{background:#e8eef4;color:#22303c}.phone{width:620px;margin:20px auto;background:#fff;border-radius:22px;padding:20px 28px 34px}.sw{display:flex;background:#eef2f6;border-radius:12px;padding:4px;margin-bottom:16px}.sw a{flex:1;text-align:center;padding:8px;border-radius:9px;color:#22303c;text-decoration:none}.sw a.on{background:#fff;font-weight:700;box-shadow:0 1px 4px #0002}.it{display:flex;align-items:center;gap:14px;padding:10px 4px;border-bottom:1px solid #edf1f4}.it span{margin-left:auto;color:#5f7282}.it em{color:#c0392b;font-style:normal;font-size:13px}.add{display:flex;gap:8px;margin:0 0 12px}.add input{flex:1;padding:9px 12px;border:1px solid #b9c7d3;border-radius:10px}button{border:0;border-radius:10px;padding:8px 16px;background:#dfe7ee;cursor:pointer}.add button{background:#2c6e9b;color:#fff}`
  const top = `<div class="sw"><a href="/"${list ? '' : ' class="on"'}>냉장고</a><a href="/shopping"${list ? ' class="on"' : ''}>장보기 목록</a></div>`
  if (!list) return page('ko', '우리 집 냉장고', css, `<div class="phone">${top}${FRIDGE.map(([name, much, note]) => `<div class="it"><b>${name}</b>${note ? `<em>${note}</em>` : ''}<span>${much}</span></div>`).join('')}</div>`)
  return page('ko', '장보기 목록 - 우리 집 냉장고', css, `<div class="phone">${top}<form class="add" id="f"><input id="thing" placeholder="살 것을 적으세요" autocomplete="off"><button>추가</button></form><div id="things"></div></div>`,
    `let all = stored('shopping', ['우유', '새우 8마리']); const draw = () => { el('things').replaceChildren(...all.map((one) => { const row = document.createElement('div'), name = document.createElement('b'), out = document.createElement('button'); row.className = 'it'; name.textContent = one; out.textContent = '지우기'; out.style.marginLeft = 'auto'; out.onclick = () => { all = all.filter((x) => x !== one); put('shopping', all); draw() }; row.append(name, out); return row })) }; draw()
el('f').onsubmit = (e) => { e.preventDefault(); const more = el('thing').value.split(/[,\\n]/).map((one) => one.trim()).filter(Boolean); if (!more.length) return; all = [...all, ...more]; el('thing').value = ''; put('shopping', all); draw() }`)
}

/** Who may open a file, and what they may do with it: a list for each, one button that keeps them all. */
export const SHARED = [
  ['Joel Pruitt', 'joel@brightoak.example', 'Can edit'], ['Dana Whitlock', 'dana@northpier.example', 'Can edit'], ['Samir Haddad', 'samir@brightoak.example', 'Can view'], ['Lucy Tran', 'lucy@papermill.example', 'Can view'], ['Owen Castell', 'owen@papermill.example', 'Can edit'],
  ['Greta Lindqvist', 'greta@brightoak.example', 'Can edit'], ['Priya Nair', 'priya@oakandbright.example', 'Can edit'], ['Tomas Reyes', 'tomas@northpier.example', 'Can comment'], ['Hannah Cole', 'hannah@brightoak.example', 'Can comment'], ['Ivo Marsh', 'ivo@fieldnote.example', 'Can edit']
] as const
const sharing = (): string =>
  page('en', 'Share “Spring catalog” · Brightoak Docs', `body{background:#dfe3ea;color:#1c2330}.panel{width:680px;margin:26px auto;background:#fff;border-radius:12px;padding:22px 28px}.p{display:grid;grid-template-columns:40px 1fr 150px;gap:14px;align-items:center;padding:8px 0}.av{width:36px;height:36px;border-radius:50%;background:#cdd6ea;display:grid;place-items:center;font-size:13px}.p small{display:block;color:#69748a}.p select{padding:6px 8px;border:1px solid #c3cad8;border-radius:6px;background:#fff}.ft{display:flex;gap:12px;align-items:center;border-top:1px solid #e5e8ee;padding-top:16px;margin-top:10px}.ft button{padding:8px 20px;border-radius:7px;border:1px solid #c3cad8;background:#fff;cursor:pointer}.ft .pri{background:#2448b8;border-color:#2448b8;color:#fff}`,
    `<div class="panel"><h1 style="font-size:20px;margin-top:0">Share “Spring catalog”</h1><div class="p"><div class="av">ME</div><div>Marta Ellison (you)<small>marta@brightoak.example</small></div><span>Owner</span></div>${SHARED.map(([name, mail]) => `<div class="p" data-who="${name}"><div class="av" aria-hidden="true">${name.split(' ').map((one) => one[0]).join('')}</div><div>${name}<small>${mail}</small></div><select aria-label="Access"><option>Can view</option><option>Can comment</option><option>Can edit</option><option>No access</option></select></div>`).join('')}<div class="ft"><button class="pri" id="save">Save changes</button><button id="undo">Discard</button><span id="note" role="status"></span></div></div>`,
    `const first = ${data(Object.fromEntries(SHARED.map(([name, , may]) => [name, may])))}, fill = () => { const now = stored('access', first); every('[data-who]').forEach((row) => row.querySelector('select').value = now[row.dataset.who]) }; fill()
every('select').forEach((one) => one.onchange = () => { el('note').textContent = 'Unsaved changes' }); el('undo').onclick = () => { fill(); el('note').textContent = '' }
el('save').onclick = () => { put('access', Object.fromEntries(every('[data-who]').map((row) => [row.dataset.who, row.querySelector('select').value]))); el('note').textContent = 'Saved' }`)

/** Orders of a shop: how far each is stands behind it, and only those not on their way take another address. */
const BOUGHT = [
  { id: '4483', what: 'Side table, oak', placed: 'December 22', state: 'Preparing', when: 'Ships by January 4' },
  { id: '4480', what: 'Desk lamp bulbs, 2-pack', placed: 'December 21', state: 'Preparing', when: 'Ships by December 30' },
  { id: '4471', what: 'Desk lamp, walnut', placed: 'December 19', state: 'Shipped', when: 'Left our warehouse on December 23' },
  { id: '4466', what: 'Wool throw, grey', placed: 'December 12', state: 'Delivered', when: 'Delivered on December 18' },
  { id: '4459', what: 'Bookends, pair', placed: 'December 8', state: 'Delivered', when: 'Delivered on December 15' }
] as const
const orders = (url: URL): string => {
  const css = `body{background:#fcfbf7;color:#2b2b26}.hd{border-bottom:1px solid #dcd8c8;padding:18px 0;text-align:center;font:22px Georgia,serif}.w{width:720px;margin:0 auto;padding:18px 0 60px}.o{display:flex;align-items:center;justify-content:space-between;border:1px solid #dcd8c8;background:#fff;padding:16px 20px;margin-bottom:10px}.o small{color:#7c7969}.btn{display:inline-block;border:1px solid #2b2b26;background:#fff;color:#2b2b26;padding:7px 18px;text-decoration:none;cursor:pointer}.sec{background:#fff;border:1px solid #dcd8c8;padding:14px 20px;margin:12px 0}.sec h2{font-size:15px;margin:0 0 6px}.sec input{padding:8px;width:340px;border:1px solid #aaa}`
  const one = BOUGHT.find(({ id }) => url.pathname === `/orders/${id}`)
  const head = '<div class="hd">Fernway Home</div>'
  if (!one) return page('en', 'Your orders · Fernway Home', css, `${head}<div class="w"><h1>Your orders</h1>${BOUGHT.map(({ id, what, placed }) => `<div class="o"><div><b>${what}</b><br><small>Order ${id} · placed ${placed}</small></div><a class="btn" href="/orders/${id}">View order</a></div>`).join('')}</div>`)
  const done = one.state === 'Delivered'
  return page('en', `Order ${one.id} · Fernway Home`, css, `${head}<div class="w"><p><a href="/">Your orders</a></p><h1>${one.what}</h1><p>Order ${one.id} · placed ${one.placed}</p><div class="sec"><h2>Status</h2><div id="track">Checking with the carrier…</div></div><div class="sec"><h2>Delivery address</h2><p id="to">52 Alder Court, Millbrook</p>${done ? '' : `<button class="btn" id="edit">${one.state === 'Shipped' ? 'Redirect parcel' : 'Change address'}</button><form id="f" hidden><input id="line" aria-label="New address"> <button class="btn">Save address</button></form>`}</div><div class="sec"><h2>Payment</h2><p>Paid by card on ${one.placed}</p></div></div>`,
    `const moved = stored('addresses', {}); if (moved['${one.id}']) el('to').textContent = moved['${one.id}']
setTimeout(() => { el('track').innerHTML = '<b>${one.state}</b> · ${one.when}${one.state === 'Shipped' ? '<br>Now at the Corbridge sorting center. Expected at your door on Tuesday, January 5.' : ''}' }, 450)
if (el('edit')) { el('edit').onclick = () => { el('f').hidden = false; el('line').focus() }; el('f').onsubmit = (e) => { e.preventDefault(); const line = el('line').value.trim(); if (!line) return; moved['${one.id}'] = line; put('addresses', moved); el('to').textContent = line; el('f').hidden = true } }`)
}

/** Books on loan: when each is due, whether somebody waits for it, whether it was extended. */
export const BOOKS = [
  ['海辺の時計屋', '1月6日（水）', 0, false], ['坂の上の郵便局', '1月15日（金）', 0, false], ['はじめての土鍋ごはん', '1月8日（金）', 1, false], ['数字で読む天気', '1月9日（土）', 0, false], ['夜行列車の歴史', '1月22日（金）', 0, true], ['小さな庭の作り方', '1月10日（日）', 0, false],
  ['猫と暮らす間取り', '1月12日（火）', 0, false], ['港町スケッチ', '1月10日（日）', 2, false], ['やさしい統計の本', '1月7日（木）', 0, false], ['冬の星図鑑', '1月20日（水）', 1, false], ['ことばの地図', '1月9日（土）', 0, false]
] as const
const library = (): string =>
  page('ja', '借りている本 | みなと図書館', `body{background:#f3f6fa;color:#1d2a3a}.h{background:#fff;border-bottom:3px solid #35608f;padding:14px 34px;font-weight:700;font-size:18px}.h span{float:right;font-weight:400;font-size:15px}.w{padding:12px 34px 60px}.shelf{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;max-width:1000px;margin:0;padding:0;list-style:none}.shelf li{background:#fff;border-radius:8px;padding:14px 18px;display:grid;grid-template-columns:52px 1fr auto;gap:14px;align-items:center}.cv{height:70px;background:#c9d6e6;border-radius:3px}.shelf h3{margin:0;font-size:16px}.shelf p{margin:2px 0;font-size:14px;color:#52647a}.shelf button{border:1px solid #35608f;color:#35608f;background:#fff;border-radius:6px;padding:7px 14px;cursor:pointer}`,
    `<div class="h">みなと図書館<span>今日は1月5日（火）</span></div><div class="w"><h1 style="font-size:21px">借りている本 ${BOOKS.length}冊</h1><ul class="shelf">${BOOKS.map(([name, due, wait]) => `<li data-name="${name}"><div class="cv"></div><div><h3>${name}</h3><p>返却期限 ${due}</p><p>${wait ? `次の予約 ${wait}名` : '次の予約 なし'}</p><p class="st"></p></div><button></button></li>`).join('')}</ul></div>`,
    `let longer = stored('extended', ${data(BOOKS.filter((one) => one[3]).map(([name]) => name))}); const draw = () => every('[data-name]').forEach((row) => { const on = longer.includes(row.dataset.name); row.querySelector('.st').textContent = on ? '延長済み（2週間）' : ''; row.querySelector('button').textContent = on ? '延長を取り消す' : '延長する' }); draw()
every('[data-name] button').forEach((b) => b.onclick = () => { const { name } = b.closest('li').dataset; longer = longer.includes(name) ? longer.filter((one) => one !== name) : [...longer, name]; draw(); put('extended', longer) })`)

export function finalPage(address: string): string | undefined {
  const url = new URL(address)
  switch (url.hostname) {
    case 'bistro.practice.kr': return bistro()
    case 'rooms.practice.kr': return rooms()
    case 'moving.practice.kr': return moving()
    case 'class.practice.kr': return homework(url)
    case 'tours.practice.kr': return tours(url)
    case 'oneroom.practice.kr': return flats()
    case 'recipe.practice.kr': return recipe()
    case 'fridge.practice.kr': return fridge(url)
    case 'docs.practice.kr': return sharing()
    case 'fernway.practice.kr': return orders(url)
    case 'library.practice.kr': return library()
    default: return undefined
  }
}
