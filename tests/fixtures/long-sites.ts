// Practice pages for work that repeats or goes over many pages (long-tasks.ts): what is asked for stands on the pages behind a list, further down,
// or on the next page of it. They answer in the test browser only. What a page keeps is told to the bench by `keep(key, value)`.
const page = (title: string, body: string, script = ''): string => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${title}</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,'Apple SD Gothic Neo',sans-serif;color:#1c1c1e;background:#fff}
a{color:#1a56c4;text-decoration:none}button,select,input{font:inherit}button{padding:7px 14px;border:1px solid #c7c7cc;border-radius:8px;background:#f5f5f7;cursor:pointer}
header{display:flex;gap:16px;align-items:center;padding:12px 24px;border-bottom:1px solid #e5e5ea}header b{font-size:19px}
main{padding:20px 24px;max-width:980px}input,select{padding:7px 10px;border:1px solid #c7c7cc;border-radius:8px}ul{list-style:none;margin:0;padding:0}
.row{display:flex;gap:16px;align-items:center;padding:12px 6px;border-bottom:1px solid #eee}.row>span:first-child{flex:1}.dim{color:#666}
table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:8px 18px;text-align:left}</style></head><body>${body}<script>const keep = (key, value) => fetch('/__keep?' + new URLSearchParams({ key, value: JSON.stringify(value) }))
const el = (id) => document.getElementById(id), won = (n) => n.toLocaleString('ko-KR') + '원'
${script}</script></body></html>`

/** The places to eat: the list shows the stars, the page behind each its telephone and the day it is shut. */
export const PLACES = [
  { id: 'a', name: '솔밭 국수', stars: 4.3, phone: '02-555-0141', shut: '월요일', opens: '11시' },
  { id: 'b', name: '골목 만두', stars: 4.8, phone: '02-555-0152', shut: '화요일', opens: '10시 30분' },
  { id: 'c', name: '바다 회관', stars: 3.9, phone: '02-555-0163', shut: '없음', opens: '12시' },
  { id: 'd', name: '은행나무 백반', stars: 4.7, phone: '02-555-0174', shut: '일요일', opens: '9시' },
  { id: 'e', name: '언덕 파스타', stars: 4.1, phone: '02-555-0185', shut: '수요일', opens: '11시 30분' },
  { id: 'f', name: '달빛 카레', stars: 4.9, phone: '02-555-0196', shut: '목요일', opens: '11시' },
  { id: 'g', name: '강변 갈비', stars: 4.0, phone: '02-555-0107', shut: '없음', opens: '16시' }
] as const
const places = (url: URL): string => {
  const one = PLACES.find(({ id }) => url.pathname === `/place/${id}`)
  if (one) return page(`${one.name} - 동네 맛집`, `<header><b><a href="/">동네 맛집</a></b></header><main><h1>${one.name}</h1><p>별점 ${one.stars}</p><div style="height:380px;background:#eef0f3;border-radius:10px"></div><h3>가게 정보</h3><p>여는 시각 ${one.opens}</p><p>쉬는 날 ${one.shut}</p><p>전화 ${one.phone}</p><a href="/">목록으로</a></main>`)
  return page('동네 맛집', `<header><b>동네 맛집</b></header><main><h2>우리 동네 식당 ${PLACES.length}곳</h2><ul>${PLACES.map(({ id, name, stars }) => `<li class="row"><span><a href="/place/${id}">${name}</a></span><span class="dim">별점 ${stars}</span></li>`).join('')}</ul></main>`)
}

/** Notices: until when one can apply stands in the notice itself. */
export const NOTICES = [
  { id: '31', title: '겨울 목공 교실 수강생 모집', until: '12월 28일', note: '재료비는 따로 2만 원입니다.' },
  { id: '30', title: '주민 합창단 단원 모집', until: '1월 15일', note: '연습은 매주 화요일 저녁입니다.' },
  { id: '29', title: '도서관 연말 휴관 안내', until: '', note: '12월 31일과 1월 1일에 쉽니다.' },
  { id: '28', title: '어린이 과학 캠프 참가 신청', until: '12월 30일', note: '초등학교 3학년부터 참가할 수 있습니다.' },
  { id: '27', title: '텃밭 분양 신청', until: '2월 3일', note: '한 집에 한 자리입니다.' },
  { id: '26', title: '주차장 공사 안내', until: '', note: '공사는 12월 27일에 끝납니다.' },
  { id: '25', title: '사진 공모전 작품 접수', until: '12월 29일', note: '한 사람이 세 장까지 낼 수 있습니다.' }
] as const
const notices = (url: URL): string => {
  const one = NOTICES.find(({ id }) => url.pathname === `/notice/${id}`)
  if (one) return page(`${one.title} | 푸른동 주민센터`, `<header><b><a href="/">푸른동 주민센터</a></b></header><main><h1>${one.title}</h1><p class="dim">올린 날 2026. 12. ${Number(one.id) - 10}.</p><p>안녕하세요, 푸른동 주민센터입니다.</p><div style="height:520px;background:#f4f1ea"></div><p>${one.note}</p>${one.until ? `<p>신청 마감: ${one.until} 오후 6시</p>` : '<p>신청은 받지 않는 안내 글입니다.</p>'}<a href="/">목록</a></main>`)
  return page('공지사항 | 푸른동 주민센터', `<header><b>푸른동 주민센터</b><a href="/">공지사항</a><a href="#">오시는 길</a></header><main><h2>공지사항</h2><ul>${NOTICES.map(({ id, title }) => `<li class="row"><span><a href="/notice/${id}">${title}</a></span><span class="dim">2026. 12. ${Number(id) - 10}.</span></li>`).join('')}</ul></main>`)
}

/** Two shops, each with a page of its own for sun cream, linked from a page of links. */
const links = (): string => page('내 링크 모음', `<main><h2>내 링크 모음</h2><ul><li class="row"><span><a href="https://one.practice.kr/suncream">하나상회 선크림</a></span></li><li class="row"><span><a href="https://two.practice.kr/suncream">두리마트 선크림</a></span></li><li class="row"><span><a href="https://three.practice.kr/suncream">세모스토어 선크림</a></span></li><li class="row"><span><a href="https://notes.practice.kr/">메모장</a></span></li></ul></main>`)
const STOCK = { one: ['하나상회', [['선크림 그늘 60ml', 21000], ['선크림 맑음 50ml', 14800]], 3000], two: ['두리마트', [['선크림 맑음 50ml', 13900], ['선크림 해변 50ml', 15500]], 0], three: ['세모스토어', [['선크림 맑음 50ml', 13200], ['선크림 숲 50ml', 18000]], 2500] } as const
const stall = (host: keyof typeof STOCK): string => {
  const [name, items, post] = STOCK[host]
  return page(`선크림 - ${name}`, `<header><b>${name}</b><span id="n" style="margin-left:auto">장바구니 0</span></header><main><h2>선크림</h2><p class="dim">배송비 ${post ? `${post.toLocaleString('ko-KR')}원` : '무료'}</p><ul>${items.map(([item, price]) => `<li class="row"><span>${item}</span><span>${price.toLocaleString('ko-KR')}원</span><button data-item="${item}" aria-label="${item} 담기">담기</button></li>`).join('')}</ul></main>`, `let n = 0; document.querySelectorAll('[data-item]').forEach((b) => b.onclick = () => { el('n').textContent = '장바구니 ' + ++n; b.textContent = '담았어요'; keep('basket', { shop: '${name}', item: b.dataset.item }) })`)
}

/** People to invite: more than fit on the screen, in three teams. */
export const PEOPLE = Array.from({ length: 26 }, (_, i) => ({ name: ['김하늘', '이바다', '박소라', '최가람', '정미르', '강단비', '조은솔', '윤새별', '장한결', '임다온', '한여울', '오마루', '서보람', '신아라', '권나래', '황이든', '안슬기', '송누리', '전해솔', '홍로운', '고운비', '문바름', '양초롱', '손별하', '배가온', '백찬솔'][i]!, team: ['디자인', '개발', '디자인', '운영', '개발'][i % 5]! }))
const people = (): string =>
  page('구성원 초대 - 모임터', `<header><b>모임터</b><span id="n" style="margin-left:auto">초대 0명</span></header><main><h2>구성원 ${PEOPLE.length}명</h2><ul>${PEOPLE.map(({ name, team }) => `<li class="row"><span>${name}</span><span class="dim" style="width:90px">${team}팀</span><button aria-label="${name} 초대" data-who="${name}">초대</button></li>`).join('')}</ul></main>`, `const all = []; document.querySelectorAll('[data-who]').forEach((b) => b.onclick = () => { if (b.disabled) return; all.push(b.dataset.who); b.disabled = true; b.textContent = '초대함'; b.setAttribute('aria-label', b.dataset.who + ' 초대함'); el('n').textContent = '초대 ' + all.length + '명'; keep('invited', all) })`)

/** Switches in groups, further down the page, with one button at the end that keeps them. */
export const SWITCHES = [
  ['메일', [['새 댓글', true], ['주간 소식지', true], ['할인 소식', true], ['로그인 알림', true], ['이벤트 초대', true]]],
  ['문자', [['배송 시작', true], ['할인 소식', true], ['로그인 알림', false], ['이벤트 초대', false]]],
  ['앱 알림', [['새 댓글', true], ['배송 시작', true], ['할인 소식', true], ['이벤트 초대', true], ['추천 상품', true]]]
] as const
const switches = (): string =>
  page('알림 설정 - 모임터', `<header><b>모임터</b><a href="#">계정</a><a href="#">알림</a></header><main>${SWITCHES.map(([group, rows]) => `<h2>${group}</h2><ul>${rows.map(([name, on]) => `<li class="row" style="padding:18px 6px"><span>${name}<br><span class="dim" style="font-size:13px">${/할인|이벤트|추천|소식지/.test(name) ? '광고·마케팅' : '서비스'}</span></span><button role="switch" aria-checked="${on}" aria-label="${group} ${name}" data-key="${group} ${name}" style="width:58px">${on ? '켬' : '끔'}</button></li>`).join('')}</ul>`).join('')}<p style="padding:20px 0"><button id="save">저장</button> <span id="said"></span></p></main>`, `const now = () => Object.fromEntries([...document.querySelectorAll('[data-key]')].map((b) => [b.dataset.key, b.getAttribute('aria-checked') === 'true']))
document.querySelectorAll('[data-key]').forEach((b) => b.onclick = () => { const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', on); b.textContent = on ? '켬' : '끔'; el('said').textContent = '' })
el('save').onclick = () => { keep('switches', now()); el('said').textContent = '저장했습니다' }`)

/** A list of people on one page and the form that takes them, one at a time, on another. */
export const MEMBERS = [['김도윤', '010-5550-1201', '수영'], ['이서아', '010-5550-1302', '탁구'], ['박지호', '010-5550-1403', '수영'], ['최유나', '010-5550-1504', '요가'], ['정시우', '010-5550-1605', '탁구']] as const
const club = (url: URL): string => {
  const bar = '<header><b>푸른 체육관</b><a href="/">신청 명단</a><a href="/new">회원 등록</a></header>'
  if (url.pathname === '/new')
    return page('회원 등록 - 푸른 체육관', `${bar}<main><h2>회원 등록</h2><form id="f"><p><label>이름<br><input id="name" aria-label="이름"></label></p><p><label>전화번호<br><input id="phone" aria-label="전화번호"></label></p><p><label>종목<br><select id="kind" aria-label="종목"><option>선택</option><option>수영</option><option>요가</option><option>탁구</option></select></label></p><button>등록</button></form><p id="said"></p><h3>오늘 등록한 회원</h3><ul id="done"></ul></main>`, `const all = JSON.parse(sessionStorage.all ?? '[]'); const draw = () => { el('done').innerHTML = all.map((one) => '<li class="row"><span>' + one[0] + '</span><span>' + one[1] + '</span><span>' + one[2] + '</span></li>').join('') }; draw()
el('f').onsubmit = (e) => { e.preventDefault(); const one = [el('name').value.trim(), el('phone').value.trim(), el('kind').value]; if (!one[0] || !one[1] || one[2] === '선택') return void (el('said').textContent = '빈칸을 모두 채워 주세요'); all.push(one); sessionStorage.all = JSON.stringify(all); keep('members', all); el('f').reset(); el('said').textContent = one[0] + ' 님을 등록했습니다'; draw() }`)
  return page('신청 명단 - 푸른 체육관', `${bar}<main><h2>새로 신청한 사람</h2><table><tr><th>이름</th><th>전화번호</th><th>종목</th></tr>${MEMBERS.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</table></main>`)
}

/** What was spent, on three pages of one list. */
export const SPENT = [['12월 2일', '전철', 1550], ['12월 3일', '점심', 9500], ['12월 5일', '서점', 23000], ['12월 6일', '커피', 4800], ['12월 9일', '점심', 11000], ['12월 11일', '약국', 6700], ['12월 12일', '택시', 13400], ['12월 14일', '장보기', 58200], ['12월 16일', '커피', 5200], ['12월 17일', '점심', 8900], ['12월 19일', '영화', 15000], ['12월 21일', '택시', 9800], ['12월 22일', '장보기', 41300], ['12월 23일', '커피', 4800]] as const
const spent = (url: URL): string => {
  const at = Number(url.searchParams.get('page') ?? 1)
  return page('쓴 돈 - 가계부', `<header><b>가계부</b><a href="/">쓴 돈</a></header><main><h2>12월에 쓴 돈</h2><table><tr><th>날짜</th><th>쓴 곳</th><th>금액</th></tr>${SPENT.slice((at - 1) * 5, at * 5).map(([day, what, sum]) => `<tr><td>${day}</td><td>${what}</td><td>${sum.toLocaleString('ko-KR')}원</td></tr>`).join('')}</table><p>${[1, 2, 3].map((n) => (n === at ? `<b style="padding:0 10px">${n}</b>` : `<a style="padding:0 10px" href="/?page=${n}" aria-label="${n}쪽">${n}</a>`)).join('')}${at < 3 ? `<a href="/?page=${at + 1}">다음</a>` : ''}</p></main>`)
}

/** A train: where from and to, a day in a calendar months away, a train out of a list, a seat. */
const TRAINS = [['07:10', 27600, '창가 매진'], ['08:40', 24800, ''], ['10:05', 19900, ''], ['11:30', 22400, ''], ['13:20', 15900, ''], ['16:45', 17800, '']] as const
const train = (): string =>
  page('기차표 - 연습 철도', `<header><b>연습 철도</b></header><main id="m"><h2>어디로 가시나요?</h2><p><label>출발역<br><select id="from" aria-label="출발역"><option>선택</option><option>서울</option><option>대전</option><option>부산</option></select></label></p><p><label>도착역<br><select id="to" aria-label="도착역"><option>선택</option><option>강릉</option><option>목포</option><option>부산</option></select></label></p><p><button id="day" aria-haspopup="dialog" aria-label="가는 날">가는 날 고르기</button></p><div id="cal" hidden style="border:1px solid #ccc;border-radius:10px;padding:14px;width:380px"></div><p><button id="go">기차 찾기</button> <span id="said"></span></p><div id="list"></div></main>`, `const TRAINS = ${JSON.stringify(TRAINS)}; let y = 2026, m = 12, day = '', picked = null
const cal = () => { const first = new Date(y, m - 1, 1).getDay(), last = new Date(y, m, 0).getDate(); el('cal').innerHTML = '<div style="display:flex;gap:10px;align-items:center"><button id="prev" aria-label="이전 달">‹</button><b>' + y + '년 ' + m + '월</b><button id="next" aria-label="다음 달">›</button></div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:8px">' + '<i></i>'.repeat(first) + Array.from({ length: last }, (_, i) => '<button style="padding:4px 0" data-d="' + (i + 1) + '" aria-label="' + m + '월 ' + (i + 1) + '일">' + (i + 1) + '</button>').join('') + '</div>'
  el('next').onclick = () => { m === 12 ? (m = 1, y++) : m++; cal() }; el('prev').onclick = () => { m === 1 ? (m = 12, y--) : m--; cal() }
  el('cal').querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { day = y + '-' + m + '-' + b.dataset.d; el('day').textContent = y + '년 ' + m + '월 ' + b.dataset.d + '일'; el('day').setAttribute('aria-label', '가는 날 ' + el('day').textContent); el('cal').hidden = true }) }
el('day').onclick = () => { el('cal').hidden = !el('cal').hidden; cal() }
el('go').onclick = () => { const from = el('from').value, to = el('to').value; if (from === '선택' || to === '선택' || !day) return void (el('said').textContent = '빠진 것이 있습니다'); el('said').textContent = '찾는 중…'; setTimeout(() => { el('said').textContent = ''; document.title = from + ' → ' + to + ' 기차 - 연습 철도'
  el('list').innerHTML = '<h3>' + from + ' → ' + to + ' · ' + el('day').textContent + '</h3><ul>' + TRAINS.map(([at, price, note], i) => '<li class="row"><span>' + at + ' 출발</span><span>' + won(price) + '</span><span class="dim">' + note + '</span><button data-t="' + i + '" aria-label="' + at + ' 기차 선택">선택</button></li>').join('') + '</ul>'
  el('list').querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { picked = TRAINS[b.dataset.t]; seats(from, to) }) }, 500) }
const seats = (from, to) => { document.title = '자리 고르기 - 연습 철도'; el('m').innerHTML = '<h2>자리 고르기</h2><p>' + picked[0] + ' 출발 · ' + won(picked[1]) + '</p><div style="display:grid;grid-template-columns:repeat(4,110px);gap:8px">' + [1, 2, 3].map((r) => ['A 창가', 'B 통로', 'C 통로', 'D 창가'].map((s) => '<button data-s="' + r + s + '" ' + (r === 1 && /창가/.test(s) ? 'disabled' : '') + ' aria-label="' + r + s + '">' + r + s + '</button>').join('')).join('') + '</div><p><button id="pay">결제하기</button></p>'
  document.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { document.querySelectorAll('[data-s]').forEach((x) => x.style.background = '#f5f5f7'); b.style.background = '#cfe3ff'; b.setAttribute('aria-pressed', 'true'); keep('trip', { from, to, day, at: picked[0], seat: b.dataset.s }) }); el('pay').onclick = () => { keep('paid', true); document.title = '결제 완료' } }`)

/** Things to do with their days: some of them are over. */
export const CHORES = [['치과 예약', '12월 20일'], ['책 반납', '12월 27일'], ['전기 요금', '12월 23일'], ['선물 포장', '12월 24일'], ['세탁물 찾기', '12월 30일'], ['운동화 수선', '12월 18일'], ['새해 카드 쓰기', '12월 31일'], ['베란다 청소', '12월 22일'], ['자전거 점검', '1월 4일'], ['사진 인화', '12월 15일'], ['김치통 돌려주기', '1월 2일'], ['우체국 들르기', '12월 19일'], ['전구 갈기', '12월 28일'], ['보험 서류', '12월 11일']] as const
const chores = (): string =>
  page('할 일 - 하루', `<header><b>하루</b><span class="dim">오늘은 2026년 12월 25일 금요일</span></header><main><h2>할 일 ${CHORES.length}개</h2><ul>${CHORES.map(([name, day]) => `<li class="row" style="padding:16px 6px"><input type="checkbox" aria-label="${name}" data-name="${name}"><span style="flex:1">${name}</span><span class="dim">${day}까지</span></li>`).join('')}</ul></main>`, `document.querySelectorAll('[data-name]').forEach((b) => b.onchange = () => keep('ticked', [...document.querySelectorAll('[data-name]:checked')].map((x) => x.dataset.name)))`)

/** People to follow: every row has a button of the same name, and nothing but the row says whose it is. */
export const FOLKS = Array.from({ length: 24 }, (_, i) => ({ name: ['남궁솔', '도하늬', '류은별', '맹가을', '방초아', '사공별', '선우빛', '소라온', '심이슬', '엄지호', '여름비', '왕노을', '우다솜', '유채원', '은가비', '인서준', '제갈온', '주아름', '차한별', '천사랑', '편도담', '하늘찬', '허브리', '현아린'][i]!, group: ['백엔드 모임', '프론트엔드 모임', '데이터 모임', '백엔드 모임', '디자인 모임'][i % 5]! }))
const meet = (): string =>
  page('회원 - 만남', `<header><b>만남</b><span id="n" style="margin-left:auto">팔로잉 0명</span></header><main><h2>회원 ${FOLKS.length}명</h2><ul>${FOLKS.map(({ name, group }) => `<li class="row" style="padding:14px 6px"><span>${name}</span><span class="dim" style="width:140px">${group}</span><button data-who="${name}">팔로우</button></li>`).join('')}</ul></main>`, `const all = []; document.querySelectorAll('[data-who]').forEach((b) => b.onclick = () => { const at = all.indexOf(b.dataset.who); if (at < 0) all.push(b.dataset.who); else all.splice(at, 1); b.textContent = at < 0 ? '팔로잉' : '팔로우'; el('n').textContent = '팔로잉 ' + all.length + '명'; keep('followed', all) })`)

export function longPage(address: string): string | undefined {
  const url = new URL(address)
  switch (url.hostname) {
    case 'food.practice.kr': return places(url)
    case 'town.practice.kr': return notices(url)
    case 'links.practice.kr': return links()
    case 'one.practice.kr': return stall('one')
    case 'two.practice.kr': return stall('two')
    case 'three.practice.kr': return stall('three')
    case 'team.practice.kr': return url.pathname === '/alerts' ? switches() : people()
    case 'club.practice.kr': return club(url)
    case 'meet.practice.kr': return meet()
    case 'money.practice.kr': return spent(url)
    case 'rail.practice.kr': return train()
    case 'todo.practice.kr': return chores()
    default: return undefined
  }
}
