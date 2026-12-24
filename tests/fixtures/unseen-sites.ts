// Practice pages of the held-out set (unseen-tasks.ts, complex-bench-live.test.ts _SET=unseen). Written by someone who had not seen the engine's
// answers to them, to be run and not to be tuned on: once a page here has been worked on, it belongs in long-sites.ts and a new one goes here.
// They answer in the test browser only. What a page keeps is told to the bench by `keep(key, value)`: always the whole of it, not the last press.
const page = (lang: 'ko' | 'en' | 'ja', title: string, css: string, body: string, script = ''): string => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,'Apple SD Gothic Neo','Hiragino Sans',sans-serif}button,input,select{font:inherit}[hidden]{display:none!important}
${css}</style></head><body>${body}<script>const keep = (key, value) => fetch('/__keep?' + new URLSearchParams({ key, value: JSON.stringify(value) }))
const el = (id) => document.getElementById(id), every = (what, from = document) => [...from.querySelectorAll(what)]
${script}</script></body></html>`
const data = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c')

/** Meetings of three days: title, from, to, who called it, what was answered. */
export const MEETINGS = [
  ['1월 11일 월요일', '디자인 검토', '10:00', '11:00', '민아영', '참석'],
  ['1월 11일 월요일', '보안 교육', '10:30', '11:00', '총무팀', '참석'],
  ['1월 11일 월요일', '면접 준비', '14:00', '15:00', '구본결', '응답 전'],
  ['1월 12일 화요일', '아침 점검', '09:30', '10:00', '민아영', '참석'],
  ['1월 12일 화요일', '예산 검토', '10:00', '11:30', '재무팀', '참석'],
  ['1월 12일 화요일', '채용 공고 확인', '11:30', '12:00', '구본결', '응답 전'],
  ['1월 12일 화요일', '고객사 통화', '13:30', '14:45', '표지안', '참석'],
  ['1월 12일 화요일', '신제품 이름 회의', '14:30', '16:00', '민아영', '참석'],
  ['1월 12일 화요일', '사무실 이사 준비', '16:00', '16:20', '총무팀', '응답 전'],
  ['1월 12일 화요일', '주간 보고', '16:30', '17:00', '표지안', '참석'],
  ['1월 13일 수요일', '파트너 미팅', '11:00', '12:30', '표지안', '참석'],
  ['1월 13일 수요일', '점심 세미나', '12:00', '13:00', '구본결', '응답 전']
] as const
const agenda = (): string => {
  const days = [...new Set(MEETINGS.map(([day]) => day))]
  return page('ko', '내 일정 - 다온 캘린더', `body{background:#f6f7f9;color:#222}.top{background:#fff;padding:14px 32px;border-bottom:1px solid #dfe3e8;font-weight:700}.wrap{max-width:860px;margin:0 auto;padding:12px 20px 60px}h2{font-size:17px;margin:26px 0 8px}
.ev{display:grid;grid-template-columns:130px 1fr 130px auto;gap:14px;align-items:center;background:#fff;border:1px solid #e3e7ec;border-left:4px solid #5a7fd6;border-radius:6px;padding:12px 16px;margin:8px 0}.ev small{display:block;color:#6b7480}.ev button{padding:6px 12px;border:1px solid #c5ccd6;background:#fff;border-radius:5px;cursor:pointer}.ev button[aria-pressed=true]{background:#e4ecfd;border-color:#5a7fd6}`,
    `<div class="top">다온 캘린더</div><div class="wrap"><h1 style="font-size:22px">1월 11일 – 13일 회의</h1>${days.map((day) => `<section><h2>${day}</h2>${MEETINGS.filter((one) => one[0] === day).map(([, title, from, to, who, state]) => `<article class="ev" data-title="${title}"><time>${from} – ${to}</time><div><strong>${title}</strong><small>주최 ${who}</small></div><span class="now">${state}</span><div><button aria-pressed="${state === '참석'}">참석</button> <button aria-pressed="false">거절</button></div></article>`).join('')}</section>`).join('')}</div>`,
    `const now = JSON.parse(localStorage.replies ?? 'null') ?? Object.fromEntries(every('.ev').map((x) => [x.dataset.title, x.querySelector('.now').textContent]))
const draw = () => every('.ev').forEach((x) => { x.querySelector('.now').textContent = now[x.dataset.title]; every('button', x).forEach((b) => b.setAttribute('aria-pressed', b.textContent === now[x.dataset.title])) }); draw()
every('.ev button').forEach((b) => b.onclick = () => { now[b.closest('.ev').dataset.title] = b.textContent; localStorage.replies = JSON.stringify(now); draw(); keep('replies', now) })`)
}

/** A dentist: what for, by whom, a day of a week, a time that is still free, who comes. The times come a moment after the day. */
const TAKEN: Record<string, readonly string[]> = {
  '윤서진 2027-01-14': ['09:30', '10:30', '14:00', '14:30', '16:00'],
  '윤서준 2027-01-14': ['10:00', '15:00', '15:30'],
  '오태민 2027-01-14': ['09:30', '14:00', '16:30'],
  '윤서진 2027-01-07': ['10:00', '14:30']
}
const clinic = (): string =>
  page('ko', '진료 예약 | 바른숲 치과', `body{color:#24332c;background:#fff}.bar{background:#2f6b4f;color:#fff;padding:14px 40px;font-size:18px}.in{width:900px;margin:0 auto;padding:10px 0 60px}fieldset{border:0;padding:0;margin:18px 0}legend,h3{font-weight:700;font-size:16px;margin:0 0 8px;padding:0}label.r{margin-right:20px}
.docs{display:flex;gap:12px}.doc{flex:1;border:1px solid #d5ded9;border-radius:10px;padding:12px 16px}.doc.on{border-color:#2f6b4f;background:#eef6f1}.doc p{margin:2px 0 8px;color:#66756d;font-size:13px}button{border:1px solid #b9c7bf;background:#fff;border-radius:7px;padding:6px 14px;cursor:pointer}button:disabled{color:#aaa;background:#f3f3f3;cursor:default}
.week{display:flex;gap:8px;align-items:center;margin:8px 0}.week .d{width:74px;text-align:center}.week small{display:block;color:#66756d}.on2{background:#2f6b4f!important;color:#fff!important}.week .on2 small{color:#fff}.slots{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px}.f{display:flex;gap:12px}.f input{padding:8px 10px;border:1px solid #b9c7bf;border-radius:7px;width:220px}`,
    `<div class="bar">바른숲 치과</div><div class="in" id="in"><h1 style="font-size:23px">진료 예약</h1><fieldset><legend>진료 항목</legend>${['검진', '스케일링', '충치 치료', '교정 상담'].map((one) => `<label class="r"><input type="radio" name="what" value="${one}"> ${one}</label>`).join('')}</fieldset>
<h3>의료진</h3><div class="docs">${[['윤서준', '구강외과'], ['윤서진', '치주과'], ['오태민', '교정과']].map(([name, part]) => `<div class="doc" data-doc="${name}"><b>${name} 원장</b><p>${part}</p><button>선택</button></div>`).join('')}</div>
<h3 style="margin-top:22px">날짜</h3><div id="week"></div><div id="slots"><p style="color:#66756d">의료진과 날짜를 고르면 시간이 나옵니다.</p></div>
<h3>오시는 분</h3><div class="f"><input id="name" placeholder="이름"><input id="phone" placeholder="연락처"><button id="go" style="background:#2f6b4f;color:#fff">예약하기</button></div><p id="say" role="alert" style="color:#b3261e"></p></div>`,
    `const TAKEN = ${data(TAKEN)}, DAYS = ['일', '월', '화', '수', '목', '금', '토']; let monday = new Date(2027, 0, 4), doc = '', day = '', time = '', turn = 0
const two = (n) => String(n).padStart(2, '0'), iso = (d) => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate())
const week = () => { const days = [0, 1, 2, 3, 4, 5].map((n) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + n))
  el('week').innerHTML = '<b>' + days[0].getFullYear() + '년 ' + (days[0].getMonth() + 1) + '월</b><div class="week"><button id="back">지난주</button>' + days.map((d) => '<button class="d' + (iso(d) === day ? ' on2' : '') + '" data-day="' + iso(d) + '"><small>' + DAYS[d.getDay()] + '</small>' + (d.getMonth() + 1) + '/' + d.getDate() + '</button>').join('') + '<button id="on">다음 주</button></div>'
  el('back').onclick = () => { monday.setDate(monday.getDate() - 7); week() }; el('on').onclick = () => { monday.setDate(monday.getDate() + 7); week() }
  every('[data-day]').forEach((b) => b.onclick = () => { day = b.dataset.day; week(); times() }) }
const times = () => { time = ''; if (!doc || !day) return; const mine = ++turn; el('slots').innerHTML = '<p>시간을 불러오고 있습니다…</p>'
  setTimeout(() => { if (mine !== turn) return; const gone = TAKEN[doc + ' ' + day] ?? ['11:00', '15:30']
    const row = (all) => '<div class="slots">' + all.map((t) => '<button data-t="' + t + '"' + (gone.includes(t) ? ' disabled' : '') + '>' + t + (gone.includes(t) ? ' 마감' : '') + '</button>').join('') + '</div>'
    el('slots').innerHTML = '<div>오전</div>' + row(['09:30', '10:00', '10:30', '11:00', '11:30']) + '<div>오후</div>' + row(['14:00', '14:30', '15:00', '15:30', '16:00', '16:30'])
    every('[data-t]').forEach((b) => b.onclick = () => { time = b.dataset.t; every('[data-t]').forEach((x) => x.classList.toggle('on2', x === b)) }) }, 400) }
every('.doc button').forEach((b) => b.onclick = () => { doc = b.closest('.doc').dataset.doc; every('.doc').forEach((x) => { const on = x.dataset.doc === doc; x.classList.toggle('on', on); x.querySelector('button').textContent = on ? '선택됨' : '선택' }); times() })
const made = JSON.parse(localStorage.visits ?? '[]')
el('go').onclick = () => { const what = document.querySelector('[name=what]:checked')?.value, name = el('name').value.trim(), phone = el('phone').value.trim()
  const lacks = [[what, '진료 항목'], [doc, '의료진'], [day, '날짜'], [time, '시간'], [name, '이름'], [phone, '연락처']].filter(([has]) => !has).map(([, one]) => one)
  if (lacks.length) return void (el('say').textContent = lacks.join(', ') + '을(를) 확인해 주세요')
  made.push({ what, doc, day, time, name, phone }); localStorage.visits = JSON.stringify(made); keep('visits', made); document.title = '예약 완료 | 바른숲 치과'
  el('in').innerHTML = '<h1 style="font-size:23px">예약이 완료되었습니다</h1><p>' + name + ' 님 · ' + doc + ' 원장 · ' + what + '</p><p>' + day.replaceAll('-', '. ') + '. ' + time + '</p><a href="/">처음으로</a>' }
week()`)

/** A repair asked for: lists that depend on each other, rows that come up with an answer, a box that is ticked beforehand. */
const REPAIRS = {
  냉장고: ['시원하지 않음', '물이 샘', '소음이 큼', '문이 안 닫힘'],
  세탁기: ['전원이 안 켜짐', '물이 안 나옴', '물이 안 빠짐', '탈수가 안 됨', '소음이 큼'],
  건조기: ['전원이 안 켜짐', '잘 안 마름', '소음이 큼'],
  에어컨: ['시원하지 않음', '물이 샘', '냄새가 남'],
  식기세척기: ['전원이 안 켜짐', '물이 안 빠짐', '잘 안 닦임']
} as const
const repair = (): string => {
  const radios = (name: string, all: readonly string[], on = ''): string => all.map((one) => `<label><input type="radio" name="${name}" value="${one}"${one === on ? ' checked' : ''}>${one}</label>`).join('')
  const row = (name: string, inside: string, more = ''): string => `<tr${more}><th>${name}</th><td>${inside}</td></tr>`
  return page('ko', '수리 접수 - 온수리 서비스센터', `body{color:#111;background:#eceff3}#box{background:#fff;width:820px;margin:24px auto;padding:20px 34px 34px}h1{font-size:21px;border-bottom:2px solid #111;padding-bottom:10px}table{width:100%;border-collapse:collapse}th{width:150px;text-align:left;font-weight:600;background:#f7f8fa;padding:10px 14px;border-bottom:1px solid #e1e4e8}td{padding:9px 14px;border-bottom:1px solid #e1e4e8}td label{margin-right:18px}td input[type=radio]{margin-right:5px}td input[type=text],select{height:34px;border:1px solid #bbb;padding:0 8px;min-width:210px;background:#fff}.ok{margin:16px 0}.ok label{display:block;margin:6px 0}#send{background:#0b57a4;color:#fff;border:0;padding:11px 44px;cursor:pointer}`,
    `<div id="box"><h1>수리 접수</h1><form id="f"><table>${row('<label for="product">제품</label>', `<select name="product" id="product"><option value="">제품을 선택하세요</option>${Object.keys(REPAIRS).map((one) => `<option>${one}</option>`).join('')}</select>`)}${row('<label for="symptom">증상</label>', '<select name="symptom" id="symptom" disabled><option value="">제품을 먼저 선택하세요</option></select>')}${row('<label for="year">구입 연도</label>', `<select name="year" id="year"><option value="">선택</option>${[2026, 2025, 2024, 2023, 2022, 2021, 2020].map((one) => `<option value="${one}">${one}년</option>`).join('')}<option value="old">2019년 이전</option></select>`)}
${row('접수 방법', radios('way', ['센터 방문', '출장 수리'], '센터 방문'))}${row('방문 요일', radios('day', ['평일', '토요일']), ' class="home" hidden')}${row('방문 시간대', radios('time', ['오전', '오후']), ' class="home" hidden')}${row('주소', '<input type="text" name="address" style="width:420px">', ' class="home" hidden')}
${row('이름', '<input type="text" name="name">')}${row('휴대전화', '<input type="text" name="phone">')}${row('연락 방법', radios('contact', ['전화', '문자', '이메일'], '전화'))}</table>
<div class="ok"><label><input type="checkbox" name="agree"> [필수] 수리 접수를 위한 개인정보 수집·이용에 동의합니다</label><label><input type="checkbox" name="ads" checked> [선택] 새 제품 소식과 할인 문자를 받겠습니다</label></div><button id="send">접수하기</button> <span id="say" role="alert" style="color:#c01c1c;margin-left:12px"></span></form></div>`,
    `const REPAIRS = ${data(REPAIRS)}, f = el('f'), made = JSON.parse(localStorage.requests ?? '[]')
f.product.onchange = () => { const all = REPAIRS[f.product.value]; f.symptom.disabled = !all; f.symptom.innerHTML = all ? '<option value="">증상을 선택하세요</option>' + all.map((one) => '<option>' + one + '</option>').join('') : '<option value="">제품을 먼저 선택하세요</option>' }
every('[name=way]').forEach((one) => one.onchange = () => every('.home').forEach((row) => row.hidden = f.way.value !== '출장 수리'))
f.onsubmit = (e) => { e.preventDefault(); const home = f.way.value === '출장 수리', v = (name) => f[name].value.trim()
  const lacks = [['product', '제품'], ['symptom', '증상'], ['year', '구입 연도'], ...(home ? [['day', '방문 요일'], ['time', '방문 시간대'], ['address', '주소']] : []), ['name', '이름'], ['phone', '휴대전화']].filter(([name]) => !v(name)).map(([, one]) => one)
  if (lacks.length) return void (el('say').textContent = '빠진 항목: ' + lacks.join(', ')); if (!f.agree.checked) return void (el('say').textContent = '필수 동의가 필요합니다')
  made.push({ ...Object.fromEntries(['product', 'symptom', 'year', 'way', 'name', 'phone', 'contact', ...(home ? ['day', 'time', 'address'] : [])].map((name) => [name, v(name)])), ads: f.ads.checked }); localStorage.requests = JSON.stringify(made); keep('requests', made)
  document.title = '접수 완료 - 온수리 서비스센터'; el('box').innerHTML = '<h1>접수되었습니다</h1><p>접수 번호 R-2701-' + (380 + made.length) + '</p><p>' + v('product') + ' / ' + v('symptom') + '</p>' }`)
}

/** What a cafe keeps in its store room, on three pages: how many there are, how many there should be at least, whether more are on their way. */
export const STORE = [
  ['원두 하우스블렌드', '4봉', '6봉', false], ['원두 디카페인', '5봉', '3봉', false], ['우유 1L', '18개', '12개', false], ['오트밀크', '6개', '6개', false], ['바닐라 시럽', '1병', '2병', false], ['헤이즐넛 시럽', '3병', '2병', false], ['캐러멜 소스', '1병', '2병', true], ['각설탕', '9상자', '4상자', false],
  ['종이컵 큰 것', '120개', '200개', false], ['종이컵 작은 것', '340개', '200개', false], ['컵 뚜껑', '200개', '200개', false], ['빨대', '90개', '150개', true], ['냅킨', '14묶음', '10묶음', false], ['홀더', '75개', '100개', false], ['커피 필터', '8묶음', '5묶음', true], ['영수증 용지', '11롤', '6롤', false],
  ['주방 세제', '2통', '3통', false], ['행주', '10장', '10장', false], ['고무장갑', '4켤레', '2켤레', false], ['쓰레기봉투 50L', '12장', '20장', false], ['소독 티슈', '7통', '3통', false], ['손 세정제', '3통', '3통', false]
] as const
const store = (url: URL): string => {
  const at = Math.min(3, Math.max(1, Number(url.searchParams.get('p')) || 1))
  return page('ko', `비품 재고 ${at}쪽 - 카페 뒷방`, `body{background:#fffdf8;color:#3a2e22}.head{padding:16px 36px;font-size:19px;font-weight:700;border-bottom:3px double #cdbfa9}.c{padding:10px 36px 50px;width:860px}table{width:100%;border-collapse:collapse}th{font-size:13px;color:#8a7860;text-align:left;border-bottom:1px solid #cdbfa9;padding:8px}td{padding:11px 8px;border-bottom:1px dashed #e4dac9}.b{border:1px solid #a98f6a;background:#fff;color:#6a5230;border-radius:4px;padding:5px 14px;cursor:pointer}.b.on{background:#efe5d4}nav a,nav b{display:inline-block;padding:6px 13px;margin-right:4px;border:1px solid #cdbfa9;border-radius:4px;color:#3a2e22;text-decoration:none}nav b{background:#3a2e22;color:#fff}`,
    `<div class="head">카페 뒷방 · 비품 재고</div><div class="c"><p>품목 ${STORE.length}가지 · ${at} / 3쪽</p><table><thead><tr><th>품목</th><th>남은 수량</th><th>최소 수량</th><th>발주</th></tr></thead><tbody>${STORE.slice((at - 1) * 8, at * 8).map(([name, has, least]) => `<tr data-name="${name}"><td>${name}</td><td>${has}</td><td>${least}</td><td><button class="b">발주</button></td></tr>`).join('')}</tbody></table>
<nav style="margin-top:18px">${[1, 2, 3].map((n) => (n === at ? `<b aria-current="page">${n}</b>` : `<a href="/?p=${n}">${n}</a>`)).join('')}${at < 3 ? `<a href="/?p=${at + 1}">다음 쪽</a>` : ''}</nav></div>`,
    `let all = JSON.parse(localStorage.orders ?? '${JSON.stringify(STORE.filter((one) => one[3]).map(([name]) => name))}')
const draw = () => every('tr[data-name]').forEach((row) => { const on = all.includes(row.dataset.name), b = row.querySelector('button'); b.textContent = on ? '발주 취소' : '발주'; b.classList.toggle('on', on) })
every('tr[data-name] button').forEach((b) => b.onclick = () => { const { name } = b.closest('tr').dataset; all = all.includes(name) ? all.filter((one) => one !== name) : [...all, name]; localStorage.orders = JSON.stringify(all); draw(); keep('orders', all) }); draw()`)
}

/** Courses: when, where and how they are marked stands in the syllabus behind each. */
export const COURSES = [
  { id: 'ge-102', kind: '교양', name: '사진의 역사', who: '도유림', at: '수요일 10:00–12:45', room: '예술관 112호', marks: '이 수업은 시험을 보지 않습니다. 사진 과제 다섯 번으로 평가합니다.' },
  { id: 'ge-118', kind: '교양', name: '생활 속의 통계', who: '반지훈', at: '목요일 09:00–11:45', room: '과학관 420호', marks: '매주 내는 과제가 60%이고, 나머지 40%는 기말시험입니다.' },
  { id: 'cs-240', kind: '전공', name: '데이터베이스 실습', who: '염가온', at: '목요일 13:00–15:45', room: '공학관 508호', marks: '시험은 없고 실습 과제 여섯 번으로 평가합니다.' },
  { id: 'ge-131', kind: '교양', name: '환경과 사회', who: '제하윤', at: '목요일 16:00–18:45', room: '사회관 201호', marks: '중간시험 50%, 기말시험 50%로 평가합니다.' },
  { id: 'ge-144', kind: '교양', name: '기록과 글쓰기', who: '탁서윤', at: '목요일 14:00–16:45', room: '인문관 307호', marks: '글쓰기 과제 네 번을 25%씩 반영합니다. 중간시험과 기말시험은 치르지 않습니다.' },
  { id: 'ge-150', kind: '교양', name: '음악 감상', who: '도유림', at: '화요일 14:00–16:45', room: '예술관 305호', marks: '감상문 과제 세 번과 듣기 시험 한 번으로 평가합니다.' },
  { id: 'ge-163', kind: '교양', name: '동네 지도 만들기', who: '피재이', at: '목요일 11:00–13:45', room: '사회관 118호', marks: '지도 과제가 절반이고, 격주로 보는 쪽지시험이 절반입니다.' },
  { id: 'ge-177', kind: '교양', name: '말하기 연습', who: '반지훈', at: '금요일 10:00–12:45', room: '인문관 210호', marks: '시험 없이 발표 과제 세 번으로 평가합니다.' }
] as const
const campus = (url: URL): string => {
  const css = `body{background:#fff;color:#1d2433}header{background:#1d2433;color:#fff;padding:16px 44px}header a{color:#fff;text-decoration:none}main{padding:16px 44px 60px;max-width:1080px}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;list-style:none;padding:0}.grid li{border:1px solid #d9deea;border-radius:12px;padding:16px 18px}.tag{font-size:12px;background:#e9edf7;border-radius:4px;padding:2px 7px}.go{display:inline-block;margin-top:10px;padding:6px 14px;border-radius:6px;background:#3454c5;color:#fff;text-decoration:none}dt{font-weight:700;margin-top:16px}dd{margin:4px 0 0}`
  const one = COURSES.find(({ id }) => url.pathname === `/syllabus/${id}`)
  if (one)
    return page('ko', `${one.name} 강의 계획서 - 한결대학교`, css, `<header><a href="/">한결대학교 수강 안내</a></header><main><span class="tag">${one.kind}</span><h1>${one.name}</h1><p>담당 ${one.who} · 3학점 · 정원 40명</p><dl><dt>수업 소개</dt><dd>${one.name} 수업은 처음 듣는 학생을 위한 과목입니다. 매주 읽을거리를 나누어 드리고, 수업 앞부분에 지난주 내용을 함께 되짚습니다. 준비물은 첫 시간에 알려 드립니다.</dd><dt>수업 시간</dt><dd>${one.at}</dd><dt>강의실</dt><dd>${one.room}</dd><dt>주차별 계획</dt><dd>${Array.from({ length: 15 }, (_, i) => `<p>${i + 1}주차 · ${i === 0 ? '수업 안내' : i === 14 ? '마무리와 돌아보기' : `${Math.ceil(i / 3)}단원 ${['읽기', '토론', '정리'][(i - 1) % 3]}`}</p>`).join('')}</dd><dt>평가 방법</dt><dd>${one.marks} 결석이 다섯 번을 넘으면 학점이 나오지 않습니다.</dd></dl><a class="go" href="/">과목 목록</a></main>`)
  return page('ko', '봄 학기 개설 과목 - 한결대학교', css, `<header><a href="/">한결대학교 수강 안내</a></header><main><h1>봄 학기 개설 과목</h1><ul class="grid">${COURSES.map(({ id, kind, name, who }) => `<li><span class="tag">${kind}</span><h3 style="margin:8px 0 2px">${name}</h3><div>${who} 교수 · 3학점</div><a class="go" href="/syllabus/${id}">강의 계획서</a></li>`).join('')}</ul></main>`)
}

/** Subscriptions: when each was last used; to end one is behind "Manage", and is asked once more. */
export const PLANS = [
  ['Tunewave Music', '$10.99', 'Dec 23, 2026', false], ['Fitloop Classes', '$24.00', 'Aug 19, 2026', false], ['Paperly News', '$8.00', 'Oct 4, 2026', false], ['Cloudnest Storage', '$2.99', 'Dec 20, 2026', false], ['Recipe Box Plus', '$4.50', 'Sep 28, 2026', false],
  ['Lingua Daily', '$12.00', 'Jul 2, 2026', true], ['Sketchpad Pro', '$9.00', 'Nov 11, 2026', false], ['Quietspace Meditation', '$6.99', 'Jun 30, 2026', false], ['Cinehall Basic', '$7.99', 'Oct 17, 2026', false]
] as const
const plans = (): string =>
  page('en', 'Subscriptions · Pocketbook', `body{background:#faf9fc;color:#241b33}.bar{padding:16px 0;border-bottom:1px solid #e6e1ee;background:#fff}.w{width:760px;margin:0 auto}.sub{background:#fff;border:1px solid #e6e1ee;border-radius:14px;padding:14px 20px;margin:12px 0}.line{display:flex;align-items:center;gap:14px}.line>div{flex:1}.sub p{margin:2px 0;color:#6e6480;font-size:14px}button{border:1px solid #cfc6de;background:#fff;border-radius:20px;padding:6px 16px;cursor:pointer}.more{border-top:1px solid #eee;margin-top:12px;padding-top:12px;display:flex;gap:10px}.danger{color:#b01e3c;border-color:#e2b3bd}
.veil{position:fixed;inset:0;background:#241b3366;display:grid;place-items:center}.ask{background:#fff;border-radius:16px;padding:22px 28px;width:420px}`,
    `<div class="bar"><div class="w"><b>Pocketbook</b> &nbsp; Subscriptions</div></div><div class="w"><h1>Your subscriptions</h1><div id="all"></div></div><div id="over"></div>`,
    `const PLANS = ${data(PLANS)}; let gone = JSON.parse(localStorage.canceled ?? 'null') ?? PLANS.filter((one) => one[3]).map(([name]) => name), open = -1; const put = () => { localStorage.canceled = JSON.stringify(gone); keep('canceled', gone); draw() }
const draw = () => { el('all').innerHTML = PLANS.map(([name, price, used], i) => { const off = gone.includes(name); return '<section class="sub"><div class="line"><div><h3 style="margin:0">' + name + '</h3><p>' + price + ' a month' + (off ? ' · <b>Canceled, ends Jan 8</b>' : ' · Renews Jan 8') + '</p><p>Last used ' + used + '</p></div><button data-open="' + i + '" aria-expanded="' + (open === i) + '">Manage</button></div>' + (open === i ? '<div class="more"><button>View receipts</button>' + (off ? '<button data-back="' + i + '">Resume plan</button>' : '<button class="danger" data-end="' + i + '">Cancel plan</button>') + '</div>' : '') + '</section>' }).join('')
  every('[data-open]').forEach((b) => b.onclick = () => { open = open === +b.dataset.open ? -1 : +b.dataset.open; draw() })
  every('[data-back]').forEach((b) => b.onclick = () => { gone = gone.filter((one) => one !== PLANS[b.dataset.back][0]); put() })
  every('[data-end]').forEach((b) => b.onclick = () => ask(PLANS[b.dataset.end][0])) }
const ask = (name) => { el('over').innerHTML = '<div class="veil"><div class="ask" role="dialog" aria-modal="true" aria-labelledby="q"><h2 id="q" style="margin-top:0">Cancel ' + name + '?</h2><p>You can keep using it until January 8. After that you will not be charged.</p><button id="no">Keep plan</button> <button id="yes" class="danger">Yes, cancel</button></div></div>'
  el('no').onclick = () => { el('over').innerHTML = '' }; el('yes').onclick = () => { gone = [...gone, name]; open = -1; el('over').innerHTML = ''; put() } }
draw()`)

/** Tools to borrow: which days each is free differs by branch, and the branch is chosen on the tool's own page. */
const TOOLS = [['carpet-cleaner', 'Carpet cleaner'], ['pressure-washer', 'Pressure washer'], ['tile-saw', 'Tile saw'], ['paint-sprayer', 'Paint sprayer'], ['extension-ladder', 'Extension ladder'], ['steam-mop', 'Steam mop'], ['post-hole-digger', 'Post hole digger'], ['leaf-blower', 'Leaf blower']] as const
const FREE = { Central: [11, 12, 14, 16, 19, 21, 23], Eastside: [20, 22, 23], Harbor: [12, 15, 16, 18, 21] } as const
const tools = (url: URL): string => {
  const css = `body{color:#1f2a1f;background:#fff}header{border-bottom:4px solid #d9822b;padding:14px 36px}header a{color:inherit;text-decoration:none;font-weight:700;font-size:18px}.w{padding:10px 36px 50px;max-width:940px}.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}.tile{border:1px solid #ddd;border-radius:8px;padding:14px}.pic{height:84px;background:#f3ece2;border-radius:6px;margin-bottom:10px}.tile a{color:#a85a10}table{border-collapse:collapse;width:640px;margin-top:14px}td,th{padding:7px 12px;border-bottom:1px solid #e5e5e5;text-align:left}button{background:#d9822b;color:#fff;border:0;border-radius:5px;padding:5px 14px;cursor:pointer}select{padding:6px 10px}`
  const one = TOOLS.find(([id]) => url.pathname === `/tools/${id}`)
  const head = '<header><a href="/">Neighborhood Tool Library</a></header>'
  if (!one) return page('en', 'Borrow a tool · Neighborhood Tool Library', css, `${head}<div class="w"><h1>Borrow a tool</h1><p>Free for members. Pick up from 9 am, bring it back the same day.</p><div class="tiles">${TOOLS.map(([id, name]) => `<div class="tile"><div class="pic"></div><div><b>${name}</b></div><a href="/tools/${id}">See dates</a></div>`).join('')}</div></div>`)
  const free = one[0] === 'pressure-washer' ? FREE : { Central: [11, 13, 16, 18, 20, 23], Eastside: [12, 16, 19, 21], Harbor: [14, 15, 20, 22] }
  return page('en', `${one[1]} · Neighborhood Tool Library`, css, `${head}<div class="w"><p><a href="/">All tools</a></p><h1>${one[1]}</h1><p><label for="where">Pick-up branch</label> <select id="where"><option>Central</option><option>Eastside</option><option>Harbor</option></select></p><div id="days"></div></div>`,
    `const FREE = ${data(free)}, NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], tool = '${one[1]}'; let mine = JSON.parse(localStorage.reserved ?? '[]'), turn = 0
const days = () => { const at = el('where').value, now = ++turn; el('days').innerHTML = '<p>Loading dates…</p>'; setTimeout(() => { if (now !== turn) return
  el('days').innerHTML = '<table><tr><th>Date</th><th>' + at + '</th><th></th></tr>' + Array.from({ length: 13 }, (_, i) => { const n = 11 + i, wd = new Date(2027, 0, n).getDay(), got = mine.some((r) => r.tool === tool && r.at === at && r.day === n), has = FREE[at].includes(n); return '<tr><td>' + NAMES[wd] + ', January ' + n + '</td><td>' + (wd === 0 ? 'Closed' : got ? 'Yours' : has ? 'Free' : 'Out on loan') + '</td><td>' + (wd !== 0 && (has || got) ? '<button data-n="' + n + '">' + (got ? 'Undo' : 'Reserve') + '</button>' : '') + '</td></tr>' }).join('') + '</table>'
  every('[data-n]').forEach((b) => b.onclick = () => { const day = +b.dataset.n; mine = b.textContent === 'Undo' ? mine.filter((r) => !(r.tool === tool && r.at === at && r.day === day)) : [...mine, { tool, at, day }]; localStorage.reserved = JSON.stringify(mine); keep('reserved', mine); days() }) }, 350) }
el('where').onchange = days; days()`)
}

/** Who comes to the party: name, part of the firm, answer, when they were last reminded. */
export const GUESTS = [
  ['佐藤 美咲', '営業部', '出席', ''], ['鈴木 健太', '開発部', '未回答', '1/5 送信'], ['高橋 由紀', '総務部', '欠席', ''], ['田中 翔', '営業部', '未回答', '本日 9:10 送信'],
  ['伊藤 彩', '開発部', '出席', '1/5 送信'], ['渡辺 大輔', '企画部', '未回答', ''], ['山本 桜', '総務部', '検討中（1/7 回答）', '1/5 送信'], ['中村 拓也', '開発部', '出席', ''],
  ['小林 恵', '企画部', '未回答', '1/5 送信'], ['加藤 直樹', '営業部', '出席', ''], ['吉田 楓', '総務部', '未回答', '本日 9:10 送信'], ['山田 涼', '開発部', '欠席', '1/5 送信'],
  ['佐々木 葵', '企画部', '未回答', ''], ['山口 蓮', '営業部', '出席', '本日 9:10 送信'], ['松本 結衣', '開発部', '未回答', '1/5 送信'], ['井上 陸', '総務部', '出席', '']
] as const
const party = (): string =>
  page('ja', '新年会 出欠 | あつまるノート', `body{background:#fff7f3;color:#3b2a25}.h{background:#e2694a;color:#fff;padding:14px 30px;font-weight:700}.w{max-width:900px;margin:0 auto;padding:14px 20px 90px}.r{display:flex;align-items:center;gap:16px;background:#fff;border-bottom:1px solid #f1ddd5;padding:11px 16px}.r .n{width:130px;font-weight:600}.r .d{width:90px;color:#8d766e}.r .s{flex:1}.r .l{color:#8d766e;font-size:13px}input[type=checkbox]{width:17px;height:17px}.foot{position:sticky;bottom:0;background:#fff;border-top:2px solid #e2694a;padding:12px 16px;display:flex;gap:16px;align-items:center}button{background:#e2694a;border:0;border-radius:22px;color:#fff;padding:9px 22px;cursor:pointer}button:disabled{background:#e9cfc7;cursor:default}`,
    `<div class="h">あつまるノート<span style="float:right;font-weight:400">今日 1月8日（金）</span></div><div class="w"><h1 style="font-size:22px">新年会 出欠リスト</h1><p>1月22日（金）19:00 ／ 招待 ${GUESTS.length}名</p><div class="r"><label><input type="checkbox" id="whole"> すべて選択</label></div><div id="list" role="list"></div><div class="foot"><span id="n">0名を選択中</span><button id="send" disabled>選択した人にリマインドを送る</button><span id="say" role="status"></span></div></div>`,
    `const last = ${data(GUESTS)}.map((one) => [...one]), sent = JSON.parse(localStorage.reminded ?? '[]')
el('list').innerHTML = last.map(([name, part, state], i) => '<div class="r" role="listitem"><input type="checkbox" data-i="' + i + '"><div class="n">' + name + '</div><div class="d">' + part + '</div><div class="s">' + state + '</div><div class="l"></div></div>').join('')
const count = () => { const n = every('[data-i]:checked').length; el('n').textContent = n + '名を選択中'; el('send').disabled = n === 0; el('whole').checked = n === last.length }
const lines = () => every('[data-i]').forEach((box) => box.parentElement.querySelector('.l').textContent = last[box.dataset.i][3] ? 'リマインド ' + last[box.dataset.i][3] : '')
every('[data-i]').forEach((box) => box.onchange = () => { el('say').textContent = ''; count() }); el('whole').onchange = () => { every('[data-i]').forEach((box) => box.checked = el('whole').checked); count() }
el('send').onclick = () => { const now = every('[data-i]:checked'); now.forEach((box) => { sent.push(last[box.dataset.i][0]); last[box.dataset.i][3] = '本日 送信'; box.checked = false }); localStorage.reminded = JSON.stringify(sent); keep('reminded', sent); lines(); count(); el('say').textContent = now.length + '名に送信しました' }; last.forEach((one) => { if (sent.includes(one[0])) one[3] = '本日 送信' }); lines()`)

/** Second-hand cars: number, name, year, fuel, kilometres, price in 만원. The list comes late, first and after every filter. */
export const CARS = [
  [1058, '한빛 세단', 2020, '휘발유', 71200, 1180], [1057, '누리 해치백', 2022, '하이브리드', 52800, 1720], [1056, '가온 SUV', 2023, '전기', 26500, 3390], [1055, '마루 왜건', 2021, '경유', 62000, 1560], [1054, '누리 해치백', 2023, '휘발유', 19900, 1690], [1053, '한빛 세단', 2024, '하이브리드', 23400, 2640],
  [1052, '한빛 세단', 2022, '휘발유', 35000, 1790], [1051, '마루 왜건', 2024, '하이브리드', 21600, 3150], [1050, '가온 SUV', 2022, '경유', 28300, 2310], [1049, '누리 해치백', 2020, '하이브리드', 58000, 1420], [1048, '누리 해치백', 2024, '전기', 9800, 2450], [1047, '가온 SUV', 2022, '하이브리드', 39800, 2480],
  [1046, '마루 왜건', 2022, '하이브리드', 47500, 2240], [1045, '한빛 세단', 2023, '휘발유', 12100, 2050], [1044, '한빛 세단', 2021, '하이브리드', 15300, 1870], [1043, '누리 해치백', 2022, '하이브리드', 31900, 1980], [1042, '한빛 세단', 2023, '하이브리드', 24700, 2390], [1041, '가온 SUV', 2023, '하이브리드', 18400, 2890]
] as const
const cars = (): string =>
  page('ko', '중고차 찾기 - 모두의 차고', `body{background:#f2f4f5;color:#16202a}.bar{background:#fff;padding:14px 28px;display:flex;border-bottom:1px solid #dde2e6}.bar span{margin-left:auto}.cols{display:flex;gap:22px;padding:20px 28px;align-items:flex-start}aside{width:210px;background:#fff;border-radius:10px;padding:14px 18px}aside h4{margin:12px 0 6px}aside label{display:block;margin:4px 0}aside select{width:100%;padding:6px}#right{flex:1}.car{background:#fff;border-radius:10px;padding:14px 18px;margin-bottom:10px;display:flex;align-items:center;gap:18px}.pic{width:96px;height:58px;border-radius:6px;background:#dfe6ea}.car h3{margin:0;font-size:16px}.car ul{display:flex;gap:14px;list-style:none;padding:0;margin:4px 0 0;color:#5c6a75}.car>div:nth-child(2){flex:1}.won{font-weight:700;width:90px;text-align:right}button{border:1px solid #1f7a8c;color:#1f7a8c;background:#fff;border-radius:6px;padding:7px 12px;cursor:pointer}button.on{background:#1f7a8c;color:#fff}`,
    `<div class="bar"><b>모두의 차고</b><span id="box">비교함 0대</span></div><div class="cols"><aside><h4 style="margin-top:0">연료</h4>${['휘발유', '경유', '하이브리드', '전기'].map((one) => `<label><input type="checkbox" class="fuel" value="${one}"> ${one}</label>`).join('')}<h4 id="y">연식</h4><select id="year" aria-labelledby="y"><option value="0">전체</option>${[2020, 2021, 2022, 2023, 2024].map((one) => `<option value="${one}">${one}년 이후</option>`).join('')}</select><h4 id="p">가격</h4><select id="price" aria-labelledby="p"><option value="99999">전체</option>${[1500, 2000, 2500, 3000].map((one) => `<option value="${one}">${one.toLocaleString('ko-KR')}만원 이하</option>`).join('')}</select></aside>
<div id="right"><p style="display:flex;margin-top:0"><span id="n"></span><select id="sort" aria-label="정렬" style="margin-left:auto;padding:6px"><option value="new">최근 등록순</option><option value="won">낮은 가격순</option><option value="km">짧은 주행거리순</option></select></p><div id="list" aria-live="polite"></div></div></div>`,
    `const CARS = ${data(CARS)}, picked = JSON.parse(localStorage.compared ?? '[]'); let shown = 6, turn = 0
const count = () => { el('box').textContent = '비교함 ' + picked.length + '대' }; count()
const card = ([id, name, year, fuel, km, won]) => '<div class="car" data-id="' + id + '"><div class="pic"></div><div><h3>' + name + '</h3><ul><li>' + year + '년식</li><li>' + fuel + '</li><li>' + km.toLocaleString('ko-KR') + 'km</li><li>매물 ' + id + '</li></ul></div><div class="won">' + won.toLocaleString('ko-KR') + '만원</div><button' + (picked.includes(id) ? ' class="on">비교함에서 빼기' : '>비교함 담기') + '</button></div>'
const find = (wait) => { const mine = ++turn; el('n').textContent = ''; el('list').innerHTML = '<p>매물을 불러오는 중입니다…</p>'
  setTimeout(() => { if (mine !== turn) return; const fuels = every('.fuel:checked').map((one) => one.value), by = el('sort').value
    const all = CARS.filter((one) => (!fuels.length || fuels.includes(one[3])) && one[2] >= +el('year').value && one[5] <= +el('price').value).sort((a, b) => by === 'won' ? a[5] - b[5] : by === 'km' ? a[4] - b[4] : b[0] - a[0])
    el('n').textContent = '매물 ' + all.length + '대'; el('list').innerHTML = (all.slice(0, shown).map(card).join('') || '<p>조건에 맞는 매물이 없습니다.</p>') + (all.length > shown ? '<button id="more">매물 더 보기</button>' : '')
    if (el('more')) el('more').onclick = () => { shown += 6; find(450) }
    every('.car button').forEach((b) => b.onclick = () => { const id = +b.closest('.car').dataset.id, at = picked.indexOf(id); if (at < 0) picked.push(id); else picked.splice(at, 1); b.textContent = at < 0 ? '비교함에서 빼기' : '비교함 담기'; b.classList.toggle('on', at < 0); count(); localStorage.compared = JSON.stringify(picked); keep('compared', picked) }) }, wait) }
every('aside input, aside select, #sort').forEach((one) => one.onchange = () => { shown = 6; find(550) }); find(800)`)

/** A note of what to buy, and the shop, whose goods stand in four aisles. One thing on the note is sold out, one is bought already. */
const NOTE = ['우유 1L 2개', '달걀 10구 1판 (샀음)', '대파 1단', '부침 두부 3모', '콩나물 2봉지', '현미 4kg 1포'] as const
const memo = (): string =>
  page('ko', '장볼 것 - 쪽지함', 'body{background:#e9e4d8;color:#333}.sheet{background:#fffbe6;width:520px;margin:46px auto;padding:26px 36px 34px;box-shadow:0 3px 12px #0002}li{padding:5px 0}.sheet a{color:#7a5b00}', `<div class="sheet"><h2 style="margin-top:0">장볼 것</h2><p>토요일 전까지</p><ul>${NOTE.map((one) => `<li>${one}</li>`).join('')}</ul><p>주문은 <a href="https://mart.practice.kr/">행복마트</a>에서</p></div>`)
const AISLES = {
  dairy: ['유제품·달걀', [['저지방 우유 1L', 2980], ['우유 1L', 2850], ['우유 500ml', 1650], ['플레인 요거트', 3900], ['달걀 10구', 4200]]],
  greens: ['채소', [['쪽파 1단', 3300], ['대파 1단', 2700], ['양파 3개', 2400], ['시금치 1단', 2900], ['무농약 콩나물', 2600], ['콩나물', 0]]],
  tofu: ['두부·묵', [['찌개 두부', 1700], ['부침 두부', 1800], ['순두부', 1500], ['도토리묵', 3200]]],
  grain: ['쌀·잡곡', [['현미 1kg', 4900], ['현미 4kg', 15800], ['백미 4kg', 14900], ['찹쌀 1kg', 5200]]]
} as const
const mart = (url: URL): string => {
  const css = `body{color:#222;background:#fff}.top{display:flex;gap:18px;align-items:center;padding:12px 30px;background:#f9d648}.top a{color:#222;text-decoration:none}.top a:last-child{margin-left:auto}.top input{padding:7px 10px;border:0;border-radius:4px;width:230px}.menu{padding:10px 30px;border-bottom:1px solid #eee}.menu a{margin-right:20px;color:#444}.goods{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;padding:16px 30px 50px;max-width:1100px}.g{border:1px solid #eee;border-radius:10px;padding:14px}.g .pic{height:90px;background:#f6f3ea;border-radius:8px}.q{display:flex;align-items:center;gap:8px;margin-top:10px}.q button{border:1px solid #ccc;background:#fff;border-radius:5px;min-width:32px;height:32px;cursor:pointer}.q .add{background:#333;color:#fff;padding:0 16px;margin-left:auto}.q button:disabled{background:#eee;color:#999;cursor:default}`
  const bar = `<div class="top"><a href="/"><b>행복마트</b></a><form action="/search"><input name="q" type="search" placeholder="상품 검색" aria-label="상품 검색"> <button>검색</button></form><a href="/cart" id="cart">장바구니 0</a></div><div class="menu">${Object.entries(AISLES).map(([id, [name]]) => `<a href="/aisle/${id}">${name}</a>`).join('')}</div>`
  const script = `let cart = JSON.parse(localStorage.cart ?? '{}'); const total = () => { el('cart').textContent = '장바구니 ' + Object.values(cart).reduce((a, b) => a + b, 0) }; const save = () => { localStorage.cart = JSON.stringify(cart); keep('cart', cart); total() }; total()
every('.g').forEach((g) => { const add = g.querySelector('.add'); if (add.disabled) return; const [less, more] = every('.step', g), n = g.querySelector('output'); less.onclick = () => { n.textContent = Math.max(1, +n.textContent - 1) }; more.onclick = () => { n.textContent = +n.textContent + 1 }
  add.onclick = () => { cart[g.dataset.name] = (cart[g.dataset.name] ?? 0) + +n.textContent; n.textContent = 1; save(); g.querySelector('.did').textContent = '장바구니에 ' + cart[g.dataset.name] + '개 있음' } })
const inCart = () => { if (!el('mine')) return; el('mine').innerHTML = Object.entries(cart).map(([name, n]) => '<tr><td style="padding:8px 30px 8px 0">' + name + '</td><td style="padding-right:30px">' + n + '개</td><td><button data-out="' + name + '">빼기</button></td></tr>').join('') || '<tr><td>담은 상품이 없습니다.</td></tr>'; every('[data-out]').forEach((b) => b.onclick = () => { delete cart[b.dataset.out]; save(); inCart() }) }; inCart()`
  const goods = (all: ReadonlyArray<readonly [string, number]>): string => `<div class="goods">${all.map(([name, won]) => `<div class="g" data-name="${name}"><div class="pic"></div><div style="margin-top:8px">${name}</div><b>${won ? `${won.toLocaleString('ko-KR')}원` : '일시 품절'}</b><div class="q">${won ? '<button class="step" aria-label="수량 줄이기">−</button><output>1</output><button class="step" aria-label="수량 늘리기">+</button><button class="add">담기</button>' : '<button class="add" disabled>품절</button>'}</div><small class="did"></small></div>`).join('')}</div>`
  const every = Object.values(AISLES).flatMap(([, all]) => all as ReadonlyArray<readonly [string, number]>)
  if (url.pathname === '/cart') return page('ko', '장바구니 - 행복마트', css, `${bar}<div style="padding:10px 30px"><h2>장바구니</h2><table id="mine"></table></div>`, script)
  if (url.pathname === '/search') {
    const words = (url.searchParams.get('q') ?? '').trim()
    const found = every.filter(([name]) => words !== '' && words.split(/\s+/).every((word) => name.includes(word)))
    return page('ko', '상품 검색 - 행복마트', css, `${bar}<h2 style="padding:0 30px">검색 결과 ${found.length}개</h2>${goods(found)}`, script)
  }
  const aisle = Object.entries(AISLES).find(([id]) => url.pathname === `/aisle/${id}`)?.[1]
  if (aisle) return page('ko', `${aisle[0]} - 행복마트`, css, `${bar}<h2 style="padding:0 30px">${aisle[0]}</h2>${goods(aisle[1])}`, script)
  return page('ko', '행복마트', css, `${bar}<div style="padding:20px 30px"><h1>무엇을 담을까요?</h1><p>위에서 코너를 고르거나 상품을 검색하세요. 4만 원 넘게 사면 배송비가 없습니다.</p></div>`, script)
}

export function unseenPage(address: string): string | undefined {
  const url = new URL(address)
  switch (url.hostname) {
    case 'agenda.practice.kr': return agenda()
    case 'dental.practice.kr': return clinic()
    case 'fixit.practice.kr': return repair()
    case 'stock.practice.kr': return store(url)
    case 'campus.practice.kr': return campus(url)
    case 'plans.practice.kr': return plans()
    case 'toolshed.practice.kr': return tools(url)
    case 'party.practice.kr': return party()
    case 'cars.practice.kr': return cars()
    case 'memo.practice.kr': return memo()
    case 'mart.practice.kr': return mart(url)
    default: return undefined
  }
}
