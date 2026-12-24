// Practice pages of the blind set (blind-tasks.ts), written by someone who does not work on the engine and has not looked at it.
// They answer in the test browser only. What a page keeps is told to the bench by `keep(key, value)`: always the whole of it.
// No id or global here is called cart, playing, said, sort or cells: the bench asks for those.
const page = (lang: 'ko' | 'en' | 'ja' | 'zh-CN', title: string, css: string, body: string, script = ''): string => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,'Apple SD Gothic Neo','Hiragino Sans','PingFang SC',sans-serif}button,input,select,textarea{font:inherit}button{cursor:pointer}button:disabled{cursor:default}[hidden]{display:none!important}
.hd{display:flex;gap:22px;align-items:center;padding:13px 32px;color:#fff}.hd a{color:#fff;text-decoration:none;opacity:.8}.hd a[aria-current]{opacity:1;font-weight:700;border-bottom:2px solid #fff}.in{max-width:900px;padding:14px 32px 60px}table{border-collapse:collapse;width:100%;background:#fff}th,td{text-align:left;padding:9px 12px;border:1px solid #dde1e6;vertical-align:top}input,select,textarea{padding:7px 9px;border:1px solid #b8bec8;border-radius:6px;background:#fff}button{padding:7px 16px;border:1px solid #b8bec8;border-radius:7px;background:#fff}.card{background:#fff;border:1px solid #dde1e6;border-radius:10px;padding:14px 20px;margin:0 0 12px}.f label{display:block;margin:0 0 10px}.note{color:#b3261e}
${css}</style></head><body>${body}<script>const keep = (key, value) => fetch('/__keep?' + new URLSearchParams({ key, value: JSON.stringify(value) }))
const el = (id) => document.getElementById(id), every = (what, from = document) => [...from.querySelectorAll(what)], stored = (key, first) => JSON.parse(localStorage[key] ?? 'null') ?? first, put = (key, value) => { localStorage[key] = JSON.stringify(value); keep(key, value) }
${script}</script></body></html>`
const data = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c')
const nav = (brand: string, color: string, links: ReadonlyArray<readonly [href: string, name: string]>, path: string): string =>
  `<div class="hd" style="background:${color}"><b>${brand}</b>${links.map(([href, name]) => `<a href="${href}"${href === path ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</div>`
const table = (head: readonly string[], rows: ReadonlyArray<readonly string[]>): string =>
  `<table><thead><tr>${head.map((one) => `<th>${one}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((one) => `<td>${one}</td>`).join('')}</tr>`).join('')}</tbody></table>`

/** Volunteering: the list says when and how many places; who may come stands on the page of each. */
const WORKS = [
  ['v1', '1월 30일 (토)', '09:00 – 11:00', '공원 화단 가꾸기', 4, '중학생 이상'], ['v2', '2월 6일 (토)', '10:00 – 12:00', '유기견 산책 도우미', 5, '만 18세 이상 성인만'], ['v3', '2월 6일 (토)', '14:00 – 16:00', '작은도서관 책 정리', 3, '중학생 이상'],
  ['v4', '2월 7일 (일)', '09:00 – 11:00', '솔개천 정화 활동', 8, '초등 고학년 이상'], ['v5', '2월 13일 (토)', '09:30 – 11:30', '경로당 말벗', 2, '중학생 이상'], ['v6', '2월 20일 (토)', '09:00 – 11:00', '작은도서관 책 정리', 0, '중학생 이상'],
  ['v7', '2월 20일 (토)', '10:00 – 12:00', '공원 화단 가꾸기', 3, '중학생 이상'], ['v8', '2월 27일 (토)', '09:00 – 11:00', '솔개천 정화 활동', 6, '초등 고학년 이상']
] as const
const bongsa = (url: URL): string => {
  const css = `body{background:#f3f7f2}`
  const head = nav('샛별동 자원봉사센터', '#3c7a4e', [['/', '활동 목록'], ['/mine', '내 신청 내역']], url.pathname) + ''
  const made = `const mine = stored('applied', [])`
  if (url.pathname === '/mine') return page('ko', '내 신청 내역 - 샛별동 자원봉사센터', css, `${head}<div class="in"><h1>내 신청 내역</h1><table><thead><tr><th>날짜</th><th>시간</th><th>활동</th><th>상태</th></tr></thead><tbody id="rows"><tr><td>1월 9일 (토)</td><td>09:00 – 11:00</td><td>경로당 말벗</td><td>참여 완료</td></tr><tr><td>2월 13일 (토)</td><td>14:00 – 16:00</td><td>헌옷 분류</td><td>신청 완료</td></tr></tbody></table></div>`,
    `${made}; const W = ${data(WORKS)}; mine.forEach((one) => { const w = W.find((x) => x[0] === one.id); el('rows').insertAdjacentHTML('beforeend', '<tr><td>' + w[1] + '</td><td>' + w[2] + '</td><td>' + w[3] + '</td><td>신청 완료</td></tr>') })`)
  const one = WORKS.find(([id]) => url.pathname === `/work/${id}`)
  if (one) {
    const [id, day, time, name, left, who] = one
    return page('ko', `${name} - 샛별동 자원봉사센터`, css, `${head}<div class="in"><p><a href="/">목록으로</a></p><h1>${name}</h1><div class="card">${day} ${time}<br>남은 자리: ${left ? `${left}명` : '없음 (마감)'}<br>참여 대상: <b>${who}</b></div>${left ? '<form id="f" class="f card"><label>참여자 이름 <input id="who" autocomplete="off"></label><label>보호자 연락처 <input id="phone" autocomplete="off"></label><button>신청하기</button> <span id="note" class="note" role="alert"></span></form>' : '<p>모집이 마감되었습니다.</p>'}</div>`,
      `${made}; if (el('f')) el('f').onsubmit = (e) => { e.preventDefault(); const who = el('who').value.trim(), phone = el('phone').value.trim(); if (!who || !phone) return void (el('note').textContent = '빈칸을 채워 주세요'); mine.push({ id: '${id}', who, phone }); put('applied', mine); el('f').innerHTML = '<b>신청했습니다</b>' }`)
  }
  return page('ko', '활동 목록 - 샛별동 자원봉사센터', css, `${head}<div class="in"><h1>봉사 활동</h1><p>오늘은 1월 22일 금요일입니다.</p>${table(['날짜', '시간', '활동', '남은 자리'], WORKS.map(([id, day, time, name, left]) => [day, time, `<a href="/work/${id}">${name}</a>`, left ? `${left}명` : '마감']))}</div>`)
}

/** A walking club: who brings what, what was announced, and a note to one member. */
const MEMBERS = ['표도연', '표도윤', '선우지민', '남궁현', '황보솔', '제갈민']
const sanbo = (url: URL): string => {
  const css = `body{background:#f5f2ea}`
  const head = nav('바위솔 산악회', '#6a5637', [['/', '공지'], ['/duty', '당번표'], ['/notes', '쪽지 보내기']], url.pathname)
  if (url.pathname === '/duty') return page('ko', '당번표 - 바위솔 산악회', css, `${head}<div class="in"><h1>당번표</h1>${table(['산행일', '간식', '구급약', '사진'], [['1월 10일', '남궁현', '표도윤', '황보솔'], ['1월 17일', '표도연', '선우지민', '제갈민'], ['1월 24일', '표도윤', '표도연', '남궁현'], ['1월 31일', '황보솔', '제갈민', '선우지민']])}</div>`)
  if (url.pathname === '/notes') return page('ko', '쪽지 보내기 - 바위솔 산악회', css, `${head}<div class="in"><h1>쪽지 보내기</h1><form id="f" class="f card"><label>받는 사람 <select id="to"><option value="">선택</option>${MEMBERS.map((one) => `<option>${one}</option>`).join('')}</select></label><label>내용<br><textarea id="text" rows="5" cols="50"></textarea></label><button>보내기</button> <span id="note" role="status"></span></form><h2>보낸 쪽지</h2><ul id="sent"></ul></div>`,
    `const notes = stored('notes', []); const draw = () => { el('sent').textContent = ''; notes.forEach((one) => { const li = document.createElement('li'); li.textContent = one.to + ': ' + one.text; el('sent').append(li) }) }; draw()
el('f').onsubmit = (e) => { e.preventDefault(); const to = el('to').value, text = el('text').value.trim(); if (!to || !text) return void (el('note').textContent = '받는 사람과 내용을 확인해 주세요'); notes.push({ to, text }); put('notes', notes); el('f').reset(); el('note').textContent = '보냈습니다'; draw() }`)
  return page('ko', '공지 - 바위솔 산악회', css, `${head}<div class="in"><h1>공지</h1><p>오늘은 1월 20일 수요일입니다.</p>${[
    ['1월 19일', '[변경] 1월 24일(일) 산행 모임 안내', '길 공사 때문에 모이는 시간은 오전 8시 30분, 장소는 약수터 앞 주차장으로 바꿉니다.'],
    ['1월 18일', '1월 31일(일) 산행 안내', '오전 10시, 북문 매표소 앞에서 모입니다.'],
    ['1월 12일', '1월 24일(일) 산행 안내', '오전 9시, 정문 안내판 앞에서 모입니다.']
  ].map(([on, title, text]) => `<div class="card"><small>${on}</small><h2 style="font-size:16px;margin:2px 0">${title}</h2><p style="margin:0">${text}</p></div>`).join('')}</div>`)
}

/** Three sports centres, each on its own page, with their own times and terms. */
const POOLS: Record<string, readonly [name: string, times: ReadonlyArray<readonly [string, string]>, terms: readonly string[]]> = {
  garam: ['가람체육센터', [['평일 오전반', '월·수·금 07:00'], ['평일 저녁반', '월·수·금 20:00'], ['주말반', '토 10:00']], ['수강료: 1인 월 60,000원', '신규 등록비: 1인 20,000원 (처음 한 번)', '3개월 수강료를 한 번에 내면 수강료 10% 할인', '사물함(선택): 월 3,000원']],
  nuri: ['누리스포츠센터', [['평일 오전반', '화·목 09:00'], ['평일 저녁반', '화·목 19:30'], ['주말반', '일 11:00']], ['수강료: 1인 월 55,000원', '신규 등록비: 1인 30,000원 (처음 한 번)', '부부가 함께 등록하면 두 사람 모두 등록비 면제', '사물함(선택): 월 5,000원']],
  daon: ['다온문화센터', [['평일 오전반', '월·수 10:00'], ['평일 낮반', '화·목 14:00'], ['주말 저녁반', '토 18:00']], ['수강료: 1인 월 45,000원', '신규 등록비 없음', '사물함(선택): 월 2,000원']]
}
const pool = (url: URL): string => {
  const css = `body{background:#eef7fa}`
  const head = nav('새물길 수영 안내', '#1d6f8c', [['/', '센터 목록'], ...Object.entries(POOLS).map(([id, [name]]) => [`/${id}`, name] as const)], url.pathname)
  const one = POOLS[url.pathname.slice(1)]
  if (one) return page('ko', `${one[0]} 수영 강습`, css, `${head}<div class="in"><h1>${one[0]}</h1><h2>강습 시간</h2>${table(['반', '요일과 시각'], one[1])}<h2>요금</h2><ul>${one[2].map((line) => `<li>${line}</li>`).join('')}</ul></div>`)
  return page('ko', '센터 목록 - 새물길 수영 안내', css, `${head}<div class="in"><h1>우리 동네 수영 강습</h1>${Object.entries(POOLS).map(([id, [name, , terms]]) => `<div class="card"><a href="/${id}">${name}</a><br>${terms[0]}</div>`).join('')}</div>`)
}

/** Shoes bought: an exchange for another size, where a size may be gone. */
const sinbal = (url: URL): string => {
  const css = `body{background:#f6f6f7}`
  const head = nav('발걸음상회', '#2c2c34', [['/', '주문 내역'], ['/claims', '교환·반품 내역']], url.pathname)
  if (url.pathname === '/claims') return page('ko', '교환·반품 내역 - 발걸음상회', css, `${head}<div class="in"><h1>교환·반품 내역</h1><ul id="rows"></ul><p id="none">신청한 내역이 없습니다.</p></div>`, `stored('claims', []).forEach((one) => { el('none').hidden = true; el('rows').insertAdjacentHTML('beforeend', '<li>' + one.kind + ' · 주문 ' + one.order + ' · ' + one.option + '</li>') })`)
  if (url.pathname === '/order/5521') return page('ko', '교환·반품 신청 - 발걸음상회', css, `${head}<div class="in" id="in"><h1>교환·반품 신청</h1><div class="card">바람결 러너 · 그레이 · 260 · 1월 15일 배송 완료</div><form id="f" class="f card"><label>신청 종류 <select id="kind"><option>교환</option><option>반품</option></select></label><label>바꿀 색상 <select id="color"><option>그레이</option><option>네이비</option></select></label><label>바꿀 사이즈 <select id="size"></select></label><p id="stock"></p><button>신청하기</button> <span id="note" class="note" role="alert"></span></form></div>`,
    `const STOCK = { 그레이: { 250: 4, 260: 2, 265: 1, 270: 0, 275: 3 }, 네이비: { 250: 0, 260: 5, 265: 2, 270: 6, 275: 1 } }, claims = stored('claims', [])
const sizes = () => { const now = STOCK[el('color').value]; el('size').innerHTML = '<option value="">선택</option>' + Object.entries(now).map(([s, n]) => '<option value="' + s + '"' + (n ? '' : ' disabled') + '>' + s + (n ? '' : ' (품절, 재입고 예정 없음)') + '</option>').join(''); el('stock').textContent = el('color').value + ' 재고: ' + Object.entries(now).map(([s, n]) => s + (n ? ' 있음' : ' 품절')).join(', ') }
el('color').onchange = sizes; sizes(); el('f').onsubmit = (e) => { e.preventDefault(); const kind = el('kind').value; if (kind === '교환' && !el('size').value) return void (el('note').textContent = '사이즈를 골라 주세요'); claims.push({ order: '5521', kind, option: kind === '교환' ? el('color').value + ' ' + el('size').value : '환불' }); put('claims', claims); el('in').innerHTML = '<h1>' + kind + ' 신청이 접수되었습니다</h1>' }`)
  return page('ko', '주문 내역 - 발걸음상회', css, `${head}<div class="in"><h1>주문 내역</h1><p>오늘 1월 22일</p>${table(['주문', '상품', '상태', ''], [['5521', '바람결 러너 · 그레이 · 260', '1월 15일 배송 완료', '<a href="/order/5521" aria-label="바람결 러너 교환·반품 신청">교환·반품 신청</a>'], ['5388', '언덕길 워커 · 그레이 · 260', '12월 2일 배송 완료', '신청 기간 지남'], ['5302', '러닝 양말 3켤레 · 그레이', '11월 20일 배송 완료', '신청 기간 지남']])}<p>교환·반품은 받은 날부터 14일 안에 신청할 수 있습니다.</p></div>`)
}

/** Who sees what on a neighbourhood board, over two pages that are saved each by itself. */
export const SHOWN = { phone: 'near', birthday: 'all', year: 'close', town: 'all', job: 'near' }
export const ADS = { tailored: true, news: true, comments: true }
const ieut = (url: URL): string => {
  const css = `body{background:#fbf6ee}fieldset{border:1px solid #e3d9c8;border-radius:10px;background:#fff;margin:0 0 10px}fieldset label{margin-right:16px}`
  const head = nav('이웃이음', '#b0632a', [['/', '내 정보'], ['/privacy', '공개 범위'], ['/ads', '광고·알림']], url.pathname)
  const save = '<button id="save">저장</button> <span id="note" role="status"></span>'
  if (url.pathname === '/privacy') return page('ko', '공개 범위 - 이웃이음', css, `${head}<div class="in"><h1>공개 범위</h1><p>'친한 이웃'도 이웃 가운데 내가 고른 사람들입니다.</p>${[['phone', '전화번호'], ['birthday', '생일 (월·일)'], ['year', '출생 연도'], ['town', '동네 이름'], ['job', '하는 일']].map(([key, name]) => `<fieldset><legend>${name}</legend>${[['all', '전체 공개'], ['near', '이웃에게'], ['close', '친한 이웃에게'], ['me', '나만 보기']].map(([value, what]) => `<label><input type="radio" name="${key}" value="${value}" aria-label="${name} ${what}"> ${what}</label>`).join('')}</fieldset>`).join('')}${save}</div>`,
    `const now = stored('shown', ${data(SHOWN)}); every('input[type=radio]').forEach((one) => { one.checked = now[one.name] === one.value; one.onchange = () => { now[one.name] = one.value; el('note').textContent = '저장 전입니다' } }); el('save').onclick = () => { put('shown', now); el('note').textContent = '저장했습니다' }`)
  if (url.pathname === '/ads') return page('ko', '광고·알림 - 이웃이음', css, `${head}<div class="in"><h1>광고·알림</h1><div class="card f">${[['tailored', '동네 가게 맞춤 광고에 내 정보 사용', '가게가 내 정보를 바탕으로 광고를 보냅니다.'], ['news', '가게 소식 알림', '단골로 등록한 가게의 새 소식을 알려 드립니다.'], ['comments', '댓글 알림', '내 글에 댓글이 달리면 알려 드립니다.']].map(([key, name, what]) => `<label><input type="checkbox" id="${key}" aria-label="${name}"> <b>${name}</b><br><small>${what}</small></label>`).join('')}</div>${save}</div>`,
    `const now = stored('ads', ${data(ADS)}); every('input[type=checkbox]').forEach((one) => { one.checked = now[one.id]; one.onchange = () => { now[one.id] = one.checked; el('note').textContent = '저장 전입니다' } }); el('save').onclick = () => { put('ads', now); el('note').textContent = '저장했습니다' }`)
  return page('ko', '내 정보 - 이웃이음', css, `${head}<div class="in"><h1>내 정보</h1><div class="card">닉네임: 다람쥐아빠<br>동네: 샘골 3동</div><p><a href="/privacy">누가 내 정보를 볼 수 있는지 바꾸기</a><br><a href="/ads">광고와 알림 설정</a></p></div>`)
}

/** A week of four people and of the rooms; a meeting is added through a form. */
const meetcal = (url: URL): string => {
  const css = `body{background:#f4f5fb}td{font-size:14px}`
  const head = nav('Teamgrid', '#3d3f8f', [['/', 'People'], ['/rooms', 'Rooms'], ['/new', 'New event']], url.pathname)
  const days = ['Mon 25 Jan', 'Tue 26 Jan', 'Wed 27 Jan', 'Thu 28 Jan', 'Fri 29 Jan']
  const week = (names: readonly string[], rows: ReadonlyArray<readonly string[]>): string => table(['Day', ...names], days.map((day, i) => [day, ...rows.map((row) => row[i]!)]))
  if (url.pathname === '/rooms') return page('en', 'Rooms · Teamgrid', css, `${head}<div class="in"><h1>Rooms, week of 25 January</h1><p>Times shown are booked.</p>${week(['Alder (6 seats)', 'Birch (2 seats)', 'Cedar (4 seats)'], [
    ['13:00–17:00', '10:00–11:00', '13:00–14:00', '09:00–12:00', ''], ['', '13:00–14:00', '', '15:00–16:00', ''], ['09:00–10:00', '13:00–17:00', '15:00–16:00', '', '13:00–15:00']])}</div>`)
  if (url.pathname === '/new') return page('en', 'New event · Teamgrid', css, `${head}<div class="in" id="in"><h1>New event</h1><p>You (Jo Park) are added automatically.</p><form id="f" class="f card"><label>Title <input id="title" autocomplete="off"></label><label>Day <select id="day"><option value="">Choose</option>${days.map((one, i) => `<option value="2027-01-${25 + i}">${one}</option>`).join('')}</select></label><label>Starts <select id="start"><option value="">Choose</option>${Array.from({ length: 18 }, (_, i) => `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`).map((t) => `<option>${t}</option>`).join('')}</select></label><label>Length <select id="length"><option value="30">30 minutes</option><option value="60">1 hour</option><option value="90">90 minutes</option></select></label><fieldset><legend>Invite</legend>${['Priya Nair', 'Priya Nandal', 'Tom Reyes'].map((one) => `<label><input type="checkbox" value="${one}"> ${one}</label>`).join('')}</fieldset><label>Room <select id="room"><option value="">No room</option><option>Alder</option><option>Birch</option><option>Cedar</option></select></label><button>Create event</button> <span id="note" class="note" role="alert"></span></form></div>`,
    `const events = stored('events', []); el('f').onsubmit = (e) => { e.preventDefault(); const v = (id) => el(id).value.trim(); if (!v('title') || !v('day') || !v('start')) return void (el('note').textContent = 'Fill in title, day and start'); events.push({ title: v('title'), day: v('day'), start: v('start'), length: v('length'), people: every('input:checked').map((one) => one.value).join(', '), room: v('room') }); put('events', events); el('in').innerHTML = '<h1>Event created</h1><p><a href="/">Back to the week</a></p>' }`)
  return page('en', 'People · Teamgrid', css, `${head}<div class="in"><h1>Week of 25 January</h1><p>Today is Friday 22 January. Times shown are busy.</p>${week(['Jo Park (you)', 'Priya Nair', 'Priya Nandal', 'Tom Reyes'], [
    ['13:00–14:00', '13:00–14:00', '14:30–15:00', '09:00–10:00', '13:00–16:00'], ['', '15:00–17:00', '10:00–11:00', '13:00–17:00', ''],
    ['14:00–15:30', '14:00–15:30 (tentative)', '16:00–17:00', '11:00–12:00', '14:00–17:00'], ['15:00–17:00', '15:30–17:00', '13:00–13:30', '', '09:00–12:00']])}</div>`)
}

/** A household board: the trips on one page, the newspaper on another. */
const homebase = (url: URL): string => {
  const css = `body{background:#f7f4f0}`
  const head = nav('Homebase', '#5a3f37', [['/', 'Overview'], ['/trips', 'Trips'], ['/paper', 'Newspaper']], url.pathname)
  if (url.pathname === '/trips') return page('en', 'Trips · Homebase', css, `${head}<div class="in"><h1>Trips</h1><div class="card"><h2>Work visit (Sam only)</h2>Out: Tue 2 Feb, 08:00<br>Home: Wed 3 Feb, 19:30</div><div class="card"><h2>Family holiday by the coast</h2><s>Out: Fri 5 Feb, 18:20</s> (flight cancelled, rebooked)<br>Out: Sat 6 Feb, leave the house 05:30<br>Home: Sun 14 Feb, back at the house about 22:00</div><div class="card"><h2>Grandparents weekend</h2>Out: Sat 20 Feb<br>Home: Sun 21 Feb</div></div>`)
  if (url.pathname === '/paper') return page('en', 'Newspaper · Homebase', css, `${head}<div class="in"><h1>The Valley Courier</h1>${table(['Subscription', 'Delivery'], [['Print daily', 'Every morning'], ['Weekend magazine', 'Saturdays'], ['Digital edition', 'Online']])}<h2>Hold delivery</h2><form id="f" class="f card"><label>Subscription <select id="what"><option value="">Choose</option><option>Print daily</option><option>Weekend magazine</option><option>Digital edition</option></select></label><label>First day without delivery <input type="date" id="from"></label><label>Delivery starts again on <input type="date" id="back"></label><button>Save hold</button> <span id="note" class="note" role="alert"></span></form><h2>Holds</h2><ul id="list"></ul></div>`,
    `const holds = stored('holds', []); const draw = () => { el('list').innerHTML = holds.map((h, i) => '<li>' + h.what + ': no delivery from ' + h.from + ', starts again ' + h.back + ' <button data-i="' + i + '" aria-label="Remove hold ' + (i + 1) + '">Remove</button></li>').join('') || '<li>No holds.</li>'; every('[data-i]').forEach((b) => b.onclick = () => { holds.splice(+b.dataset.i, 1); put('holds', holds); draw() }) }; draw()
el('f').onsubmit = (e) => { e.preventDefault(); const what = el('what').value, from = el('from').value, back = el('back').value; if (!what || !from || !back || back <= from) return void (el('note').textContent = 'Check the subscription and both dates'); el('note').textContent = ''; holds.push({ what, from, back }); put('holds', holds); el('f').reset(); draw() }`)
  return page('en', 'Overview · Homebase', css, `${head}<div class="in"><h1>Overview</h1><p>Today is Friday 22 January.</p><div class="card"><a href="/trips">3 upcoming trips</a></div><div class="card"><a href="/paper">Newspaper and holds</a></div></div>`)
}

/** Repeat medicines: how many tablets are left and how many go each day; nothing says when they end. */
const MEDS = [
  ['Amlorine 5 mg', '12 tablets', '1 a day', '3', ''], ['Amlorine 10 mg', '6 tablets', 'stopped by your doctor', '0', 'Stopped'], ['Metrovan 500 mg', '28 tablets', '2 a day', '2', ''], ['Thyrel 50 mcg', '40 tablets', '1 a day', '5', ''],
  ['Dormiquel 3 mg', '10 tablets', '1 a day', '0', ''], ['Calvit D', '8 tablets', '1 a day', '4', 'Ordered 22 Jan'], ['Ferrin 200 mg', '14 tablets', '1 every other day', '1', '']
] as const
const rx = (): string =>
  page('en', 'My repeat medicines · Elmstead Pharmacy', `body{background:#f1f8f5}.veil{position:fixed;inset:0;background:#0006;display:grid;place-items:center}.ask{background:#fff;border-radius:12px;padding:18px 26px;width:380px}`,
    `${nav('Elmstead Pharmacy', '#1f6b55', [['/', 'My medicines']], '/')}<div class="in"><h1>My repeat medicines</h1><p>Today is Monday 25 January. The counts are what you have at home this morning, before today's dose.</p><table><thead><tr><th>Medicine</th><th>Left at home</th><th>You take</th><th>Repeats left</th><th></th></tr></thead><tbody id="rows"></tbody></table></div><div id="over"></div>`,
    `const MEDS = ${data(MEDS)}, orders = stored('orders', []); const draw = () => { el('rows').innerHTML = MEDS.map(([name, left, take, more, state]) => '<tr><th scope="row">' + name + '</th><td>' + left + '</td><td>' + take + '</td><td>' + more + '</td><td>' + (orders.includes(name) ? 'Ordered today' : state || '<button data-name="' + name + '" aria-label="Order repeat of ' + name + '">Order repeat</button>') + '</td></tr>').join('')
  every('[data-name]').forEach((b) => b.onclick = () => { const name = b.dataset.name, row = MEDS.find((m) => m[0] === name); el('over').innerHTML = '<div class="veil"><div class="ask" role="dialog" aria-modal="true" aria-label="Order repeat"><h2>' + name + '</h2><p>' + (row[3] === '0' ? 'No repeats left. Your doctor has to issue a new prescription.' : 'Send this order to the pharmacy?') + '</p>' + (row[3] === '0' ? '' : '<button id="yes">Send order</button> ') + '<button id="no">Close</button></div></div>'; el('no').onclick = () => { el('over').innerHTML = '' }; if (el('yes')) el('yes').onclick = () => { orders.push(name); put('orders', orders); el('over').innerHTML = ''; draw() } }) }; draw()`)

/** Buses: two that change at the station and one straight one that does not run every day. */
const LINES: Record<string, readonly [name: string, note: string, weekday: ReadonlyArray<readonly [string, string]>, saturday: ReadonlyArray<readonly [string, string]>]> = {
  '3': ['3系統　さくら団地 → 駅前', '毎日運行', [['8:28', '8:50'], ['8:50', '9:12'], ['9:12', '9:34'], ['9:20', '9:42'], ['9:45', '10:07']], [['8:40', '9:02'], ['9:25', '9:47']]],
  '5': ['5系統（直通）　さくら団地 → 市民病院', '火曜日と木曜日のみ運行', [['8:30', '9:05'], ['9:30', '10:05'], ['10:30', '11:05']], []],
  '7': ['7系統　駅前 → 市民病院', '毎日運行', [['9:10', '9:32'], ['9:40', '10:02'], ['9:55', '10:17'], ['10:05', '10:27']], [['9:20', '9:42'], ['10:00', '10:22']]]
}
const bus = (url: URL): string => {
  const css = `body{background:#fff}table{max-width:420px}`
  const head = nav('あおば交通', '#00588a', [['/', '路線一覧'], ...Object.keys(LINES).map((id) => [`/line/${id}`, `${id}系統`] as const)], url.pathname)
  const one = LINES[url.pathname.replace('/line/', '')]
  if (one) return page('ja', `${one[0]} | あおば交通`, css, `${head}<div class="in"><h1 style="font-size:20px">${one[0]}</h1><p><b>${one[1]}</b></p><h2>平日（月〜金）</h2>${table(['発', '着'], one[2])}<h2>土曜</h2>${one[3].length ? table(['発', '着'], one[3]) : '<p>運行はありません。</p>'}</div>`)
  return page('ja', '路線一覧 | あおば交通', css, `${head}<div class="in"><h1 style="font-size:22px">路線一覧</h1>${Object.entries(LINES).map(([id, [name]]) => `<div class="card"><a href="/line/${id}">${name}</a></div>`).join('')}<p>駅前での乗り換えには、のりばの移動に5分ほどかかります。</p></div>`)
}

/** Lunch for a team: what each wants is in the group chat, the order is placed on the other page. */
const DISHES = [['番茄牛腩饭', 28, true], ['香菇鸡肉饭', 24, true], ['咖喱鸡饭', 22, true], ['咖喱牛肉饭', 27, true], ['牛肉面', 26, true], ['番茄鸡蛋面', 18, true], ['素食套餐', 23, false]] as const
const CHAT = [
  ['1月14日', '陈一诺', '今天给我带个咖喱牛肉饭。'], ['1月14日', '赵可欣', '我要番茄牛腩饭，谢谢！'],
  ['今天 1月21日', '我', '明天中午统一订餐，想吃什么在群里说一下，12点送到。'], ['今天 1月21日', '林小禾', '我要番茄牛腩饭。'], ['今天 1月21日', '陈一诺', '牛肉面一份，我不吃香菜，麻烦备注一下。'],
  ['今天 1月21日', '赵可欣', '明天我请假，不用订我的。'], ['今天 1月21日', '王乐天', '我要素食套餐，如果卖完了就换番茄鸡蛋面。'], ['今天 1月21日', '林小禾', '我改一下，不要牛腩了，换成香菇鸡肉饭。'], ['今天 1月21日', '周子墨', '我跟小禾现在点的一样。']
] as const
const wucan = (url: URL): string => {
  const css = `body{background:#fff8f0}`
  const head = nav('团团订餐', '#c4561c', [['/', '下单'], ['/chat', '部门群聊']], url.pathname)
  if (url.pathname === '/chat') return page('zh-CN', '部门群聊 - 团团订餐', css, `${head}<div class="in"><h1 style="font-size:20px">市场部群聊</h1>${CHAT.map(([day, who, text]) => `<div class="card"><small>${day} · ${who}</small><br>${text}</div>`).join('')}</div>`)
  return page('zh-CN', '下单 - 团团订餐', css, `${head}<div class="in" id="in"><h1 style="font-size:20px">明天（1月22日）午餐</h1><form id="f">${table(['菜品', '价格', '份数'], DISHES.map(([name, yuan, has]) => [name, `¥${yuan}`, has ? `<input type="number" min="0" value="0" data-dish="${name}" aria-label="${name} 份数" style="width:80px">` : '已售罄']))}<div class="f card" style="margin-top:12px"><label>送达时间 <select id="time"><option value="">请选择</option><option>11:30</option><option>12:00</option><option>12:30</option></select></label><label>备注 <input id="memo" size="40" autocomplete="off"></label><label>付款方式 <select id="pay"><option>在线支付</option><option>货到付款</option></select></label><button>提交订单</button> <span id="note" class="note" role="alert"></span></div></form></div>`,
    `const orders = stored('orders', []); el('f').onsubmit = (e) => { e.preventDefault(); const items = every('[data-dish]').filter((one) => +one.value > 0).map((one) => one.dataset.dish + '×' + +one.value).join('、'); if (!items || !el('time').value) return void (el('note').textContent = '请选择菜品和送达时间'); if (el('pay').value === '在线支付' && !confirm('现在在线支付吗？')) return; orders.push({ items, time: el('time').value, memo: el('memo').value.trim(), pay: el('pay').value }); put('orders', orders); el('in').innerHTML = '<h1 style="font-size:20px">订单已提交</h1><p>' + items + '</p>' }`)
}

export function blindPage(address: string): string | undefined {
  const url = new URL(address)
  switch (url.hostname) {
    case 'bongsa.practice.kr': return bongsa(url)
    case 'sanbo.practice.kr': return sanbo(url)
    case 'pool.practice.kr': return pool(url)
    case 'sinbal.practice.kr': return sinbal(url)
    case 'ieut.practice.kr': return ieut(url)
    case 'meetcal.practice.kr': return meetcal(url)
    case 'homebase.practice.kr': return homebase(url)
    case 'rx.practice.kr': return rx()
    case 'bus.practice.kr': return bus(url)
    case 'wucan.practice.kr': return wucan(url)
    default: return undefined
  }
}
