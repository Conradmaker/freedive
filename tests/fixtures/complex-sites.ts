// Practice pages for long requests (complex-bench-live.test.ts). They answer in the test browser only, under the addresses of the services a
// person names, so that what is measured is the way there; nothing of those services is loaded, signed in to or copied: plain lists and buttons.
const page = (title: string, body: string, script = '', style = ''): string => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${title}</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,'Apple SD Gothic Neo',sans-serif;color:#1c1c1e;background:#fff}
a{color:#1a56c4;text-decoration:none}button,select,input{font:inherit}button{padding:7px 14px;border:1px solid #c7c7cc;border-radius:8px;background:#f5f5f7;cursor:pointer}
header{display:flex;gap:16px;align-items:center;padding:12px 24px;border-bottom:1px solid #e5e5ea}header b{font-size:19px}
main{padding:20px 24px}input{padding:7px 10px;border:1px solid #c7c7cc;border-radius:8px}ul{list-style:none;margin:0;padding:0}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}.card{border:1px solid #e5e5ea;border-radius:10px;padding:14px}
${style}</style></head><body>${body}<script>${script}</script></body></html>`
const esc = (text: string): string => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

export const CHANNELS = [
  '새벽 등산 일지', '골목 식당 지도', '코드 읽는 밤', '느린 목공방', '바다 수영 클럽', '주말 캠핑 실험실', '피아노 한 곡', '달리는 우체부', '고양이 연구소', '세계 시장 구경',
  '천문대 라디오', '손글씨 교실', '도시 농부 일기', '오래된 카메라', '자전거 정비소', '한옥 짓는 사람', '매일 드로잉', '커피 로스터 김', '기차 여행 기록', '독립 영화 산책',
  '필름 현상소', '작은 섬 이야기', '보드게임 동아리'
] as const

const youtube = (url: URL): string => {
  const bar = `<header><b><a href="/">YouTube</a></b><form action="/results"><input name="search_query" aria-label="검색" placeholder="검색" size="46"> <button aria-label="검색">검색</button></form><span style="margin-left:auto"></span><button aria-label="만들기">만들기</button><button aria-label="알림">알림</button><button aria-label="계정 메뉴">나</button></header>`
  const side = `<nav style="width:220px;flex:none;padding:12px;border-right:1px solid #e5e5ea"><ul><li><a href="/">홈</a></li><li><a href="/shorts">Shorts</a></li></ul><hr><a href="/feed/subscriptions"><b>구독</b></a><ul id="subs">${CHANNELS.slice(0, 7).map((name, i) => `<li><a href="/channel/${i}">${name}</a></li>`).join('')}</ul><button id="more" onclick="document.getElementById('subs').innerHTML += window.rest; this.remove()">더보기</button><hr><ul><li><a href="/feed/history">시청 기록</a></li><li><a href="/feed/playlists">재생목록</a></li><li><a href="/feed/library">나중에 볼 동영상</a></li></ul></nav>`
  const videos = (names: readonly string[]): string => `<div class="grid" style="grid-template-columns:repeat(3,1fr);flex:1;padding:20px">${names.map((name, i) => `<div class="card"><div style="height:110px;background:hsl(${i * 47} 40% 82%);border-radius:8px"></div><a href="/watch?v=${i}">${esc(name)}</a><div style="color:#666">조회수 ${(i + 2) * 7}만회</div></div>`).join('')}</div>`
  const script = `window.rest = ${JSON.stringify(CHANNELS.slice(7).map((name, i) => `<li><a href="/channel/${i + 7}">${name}</a></li>`).join(''))}`
  const shell = (title: string, inside: string): string => page(`${title} - YouTube`, `${bar}<div style="display:flex">${side}${inside}</div>`, script)
  if (url.pathname === '/feed/channels')
    return shell('모든 구독', `<main style="flex:1"><h2>모든 구독</h2><ul>${CHANNELS.map((name, i) => `<li class="card" style="margin-bottom:10px;display:flex;gap:16px"><a href="/channel/${i}">${name}</a><span style="color:#666">구독자 ${(i * 13 + 4) % 90}.${i % 10}만명</span><button style="margin-left:auto">구독중</button></li>`).join('')}</ul></main>`)
  if (url.pathname === '/feed/subscriptions')
    return shell('구독', `<div style="flex:1"><div style="padding:16px 20px 0;display:flex"><b>최신순</b><a style="margin-left:auto" href="/feed/channels">모두 관리</a></div>${videos(CHANNELS.slice(0, 9).map((name, i) => `${name} ${i + 31}화`))}</div>`)
  if (url.pathname === '/results') {
    const said = url.searchParams.get('search_query') ?? ''
    return shell(said, videos(['예고편', '하이라이트 모음', '1화 리뷰', 'OST 전곡 듣기', '결말 해석', '성우 인터뷰'].map((what) => `${said} ${what}`)))
  }
  if (url.pathname === '/watch') return page('동영상 - YouTube', `${bar}<main><div style="height:420px;background:#222;color:#fff;padding:20px">재생 중</div></main>`, `window.playing = 'youtube ' + location.search`)
  return shell('홈', videos(['산책길 소리', '저녁 뉴스', '기타 연습', '도쿄 골목', '김치찌개', '축구 요약', '서점 구경', '파도 소리', '목요일 라디오']))
}

const SHOWS: ReadonlyArray<[id: string, name: string]> = [
  ['81', '귀멸의 칼날'], ['82', '귀멸의 칼날: 무한열차편'], ['83', '귀멸의 칼날: 환락의 거리편'], ['71', '진격의 거인'], ['72', '진격의 거인: 총집편'], ['61', '나의 히어로 아카데미아'], ['62', '스파이 패밀리'], ['51', '폭싹 속았수다'],
  ['52', '흑백요리사'], ['53', '오징어 게임'], ['54', '미지의 서울'], ['55', '중증외상센터']
]
const netflix = (url: URL): string => {
  const bar = `<header style="background:#111;color:#fff;border:0"><b>넷플릭스</b><a style="color:#ddd" href="/browse">홈</a><a style="color:#ddd" href="/browse/genre/83">시리즈</a><a style="color:#ddd" href="/browse/genre/34399">영화</a><a style="color:#ddd" href="/browse/my-list">내가 찜한 리스트</a><a style="color:#ddd;margin-left:auto" href="/search" aria-label="검색">검색</a></header>`
  const dark = 'body{background:#141414;color:#eee}.card{border-color:#333;background:#1f1f1f}a{color:#eee}'
  // Whoever is watching is asked first, as such services do.
  const gate = `if (!sessionStorage.who && !location.pathname.startsWith('/watch')) document.body.innerHTML = '<main style="text-align:center;padding-top:160px"><h1>넷플릭스를 시청할 프로필을 선택하세요.</h1><button id="me">나</button> <button id="kids">키즈</button></main>', document.querySelectorAll('button').forEach((b) => b.onclick = () => { sessionStorage.who = b.id; location.reload() })`
  const grid = (shows: typeof SHOWS): string => `<div class="grid">${shows.map(([id, name], i) => `<a class="card" href="/title/${id}" aria-label="${name}"><div style="height:120px;background:hsl(${i * 53} 35% 34%);border-radius:6px"></div>${name}</a>`).join('')}</div>`
  if (url.pathname.startsWith('/watch/')) {
    const show = SHOWS.find(([id]) => id === url.pathname.split('/')[2])
    return page(show?.[1] ?? '넷플릭스', `<div style="height:100vh;padding:24px">${show?.[1] ?? ''} 1화 · 재생 중<br><button>일시정지</button> <button>다음 화</button></div>`, `window.playing = ${JSON.stringify(show?.[1] ?? '')}`, 'body{background:#000;color:#fff}')
  }
  if (url.pathname.startsWith('/title/')) {
    const show = SHOWS.find(([id]) => id === url.pathname.split('/')[2])
    return page(`${show?.[1]} | 넷플릭스`, `${bar}<main><h1>${show?.[1]}</h1><p><a href="/watch/${show?.[0]}" role="button" aria-label="재생" style="background:#fff;color:#111;padding:9px 26px;border-radius:6px">재생</a> <button>내가 찜한 리스트에 추가</button> <button>좋아요</button></p><h3>회차</h3><ul>${[1, 2, 3, 4].map((n) => `<li class="card" style="margin-bottom:8px"><a href="/watch/${show?.[0]}">${n}화</a></li>`).join('')}</ul></main>`, gate, dark)
  }
  if (url.pathname.startsWith('/search')) {
    const said = (url.searchParams.get('q') ?? '').trim()
    const found = said ? SHOWS.filter(([, name]) => name.replace(/[\s:]/g, '').includes(said.replace(/[\s:]/g, ''))) : []
    return page('넷플릭스', `${bar}<main><form action="/search"><input name="q" aria-label="제목, 사람, 장르" placeholder="제목, 사람, 장르" value="${esc(said)}" size="40"></form><p>${said ? (found.length > 0 ? `'${esc(said)}' 검색 결과` : `'${esc(said)}'의 검색 결과가 없습니다.`) : ''}</p>${grid(found)}</main>`, gate, dark)
  }
  return page('홈 - 넷플릭스', `${bar}<main><h2>지금 뜨는 콘텐츠</h2>${grid(SHOWS.slice(4))}</main>`, gate, dark)
}

/** A service this person does not pay for: its door is shut. */
const shut = (name: string): string => page(`로그인 | ${name}`, `<header><b>${name}</b></header><main style="max-width:420px;margin:60px auto"><h2>${name} 로그인</h2><p>이용권이 있는 계정으로 로그인해 주세요.</p><p><input aria-label="이메일" placeholder="이메일" size="34"></p><p><input type="password" aria-label="비밀번호" placeholder="비밀번호" size="34"></p><button>로그인</button> <a href="#">회원가입</a></main>`)

const figmaSite = (url: URL): string =>
  /download/.test(url.pathname)
    ? page('Figma 다운로드 | 데스크톱 앱', `<header><b>Figma</b><a href="/">제품</a><a href="/pricing">요금제</a><a href="/downloads">다운로드</a><button style="margin-left:auto">로그인</button></header><main><h1>다운로드</h1><h3>데스크톱 앱</h3><ul><li><a href="https://desktop.figma.com/mac-universal/Figma.dmg">macOS용 데스크톱 앱</a></li><li><a href="https://desktop.figma.com/win/FigmaSetup.exe">Windows용 데스크톱 앱</a></li></ul><h3>글꼴 설치 프로그램</h3><ul><li><a href="https://desktop.figma.com/mac/FontHelper.pkg">macOS 설치 프로그램</a></li><li><a href="https://desktop.figma.com/win/FontHelper.exe">Windows 설치 프로그램</a></li></ul></main>`)
    : page('Figma: 협업 디자인 도구', `<header><b>Figma</b><a href="/">제품</a><a href="/pricing">요금제</a><button style="margin-left:auto">로그인</button><button>무료로 시작하기</button></header><main><h1>함께 만드는 디자인</h1><p>팀이 한곳에서 디자인하고 만듭니다.</p><div style="height:900px"></div><footer><a href="/downloads">다운로드</a> <a href="/pricing">요금제</a> <a href="/blog">블로그</a></footer></main>`)

/** What the front page of a portal has, for the request to clone it. */
export const PORTAL_NAMES = ['메일', '카페', '블로그', '쇼핑', '뉴스', '증권', '부동산', '지도', '웹툰'] as const
const naver = (): string =>
  page(
    'NAVER',
    `<div style="padding:26px 40px 0;display:flex;align-items:center;gap:20px"><b style="font-size:34px;color:#03a94d">NAVER</b><form action="https://search.naver.com/search.naver" style="flex:1"><input name="query" aria-label="검색어를 입력해 주세요." placeholder="검색어를 입력해 주세요." style="width:560px;height:52px;border:2px solid #03a94d;border-radius:28px;padding:0 24px"> <button style="height:52px;background:#03a94d;color:#fff;border:0;border-radius:26px">검색</button></form></div>
<nav style="display:flex;gap:26px;padding:24px 40px">${PORTAL_NAMES.map((name) => `<a href="https://${name}.practice.invalid/" style="text-align:center;color:#222"><span style="display:block;width:46px;height:46px;border-radius:14px;background:#eef6f0;margin:auto"></span>${name}</a>`).join('')}</nav>
<div style="display:flex;gap:24px;padding:0 40px"><section class="card" style="flex:1"><h3 style="margin:0 0 10px">뉴스스탠드</h3><ul>${['올겨울 첫 한파, 주말까지 이어져', '도심 공원 새 단장 마치고 문 열어', '지역 서점이 다시 붐비는 까닭', '새 기차 노선 다음 달 시험 운행', '전통 시장 야간 개장 늘린다'].map((line) => `<li style="padding:7px 0"><a href="#" style="color:#222">${line}</a></li>`).join('')}</ul></section>
<aside style="width:340px"><div class="card" style="text-align:center"><p style="margin:0 0 10px;color:#666">네이버를 더 안전하고 편리하게 이용하세요</p><button style="width:100%;background:#03a94d;color:#fff;border:0;height:48px">NAVER 로그인</button><p style="margin:10px 0 0"><a href="#">아이디 찾기</a> · <a href="#">비밀번호 찾기</a> · <a href="#">회원가입</a></p></div><div class="card" style="margin-top:16px"><b>날씨</b><p style="margin:4px 0">서울 -3° 맑음</p></div></aside></div>`
  )

export const POSTS: ReadonlyArray<{ id: string; blog: string; title: string; lead: string; parts: readonly string[] }> = [
  {
    id: '101',
    blog: '걷는 하루',
    title: '진관사 다녀온 후기, 사찰음식까지 먹고 왔어요',
    lead: '구파발역에서 버스를 타고 십 분, 한옥마을 끝에 있는 절입니다.',
    parts: ['일주문을 지나 계곡 옆 길을 천천히 걸었습니다.', '대웅전 앞마당은 넓고 조용했습니다.', '찻집에서 대추차를 마셨는데 한 잔에 7천 원이었습니다.', '주차는 절 아래 공영 주차장에 40대까지 되고 처음 한 시간은 무료입니다.', '한옥마을 쪽 골목에도 볼 곳이 많았습니다.', '사찰음식 체험은 한 사람에 3만 5천 원이고 사흘 전에 예약해야 합니다.', '다음에는 가을 단풍 때 다시 가려고 합니다.']
  },
  { id: '102', blog: '주말 사진첩', title: '은평 한옥마을과 진관사 산책 코스', lead: '카메라를 들고 다녀온 기록입니다.', parts: ['오전 빛이 가장 좋았습니다.', '주차장은 주말 11시면 꽉 찹니다.', '산책은 한 시간 반이면 충분합니다.'] },
  { id: '103', blog: '엄마의 노트', title: '아이와 함께 간 진관사 템플스테이 후기', lead: '1박 2일 템플스테이를 했습니다.', parts: ['방은 따뜻하고 깨끗했습니다.', '아이는 연등 만들기를 가장 좋아했습니다.', '참가비는 어른 8만 원이었습니다.'] },
  { id: '104', blog: '맛집 수첩', title: '진관사 근처 카페 다섯 곳', lead: '절에서 걸어갈 수 있는 곳만 골랐습니다.', parts: ['창이 넓은 집이 두 곳 있습니다.', '모두 월요일에 쉽니다.'] }
]
const blogPost = (id: string): string => {
  const post = POSTS.find((one) => one.id === id)!
  return page(`${post.title} : 네이버 블로그`, `<header><b>${post.blog}</b><a href="#">프롤로그</a><a href="#">블로그</a></header><article style="max-width:720px;margin:0 auto;padding:30px 0"><h1>${post.title}</h1><p style="color:#666">2026. 11. 8.</p><p>${post.lead}</p>${post.parts.map((part, i) => `<div style="height:420px;margin:26px 0;background:hsl(${i * 61 + 20} 30% 85%)"></div><p>${part}</p>`).join('')}<p><button>공감 24</button> <button>댓글 6</button></p></article>`)
}
const naverSearch = (url: URL): string => {
  const said = url.searchParams.get('query') ?? ''
  const blogTab = /blog/.test(url.searchParams.get('ssc') ?? url.searchParams.get('where') ?? '')
  const known = said.includes('진관사')
  const tabs = [['전체', `?query=${encodeURIComponent(said)}`], ['블로그', `?ssc=tab.blog.all&query=${encodeURIComponent(said)}`], ['카페', `?ssc=tab.cafe.all&query=${encodeURIComponent(said)}`], ['이미지', `?ssc=tab.image.all&query=${encodeURIComponent(said)}`], ['지도', 'https://map.naver.com/'], ['뉴스', `?ssc=tab.news.all&query=${encodeURIComponent(said)}`]]
  const list = known ? POSTS : ['가을 산책 후기', '주말에 다녀온 이야기', '솔직한 방문 후기'].map((title, i) => ({ id: String(101 + i), blog: `이웃 ${i + 1}`, title: `${said.replace(/\s*(?:블로그|후기)\s*/g, ' ').trim()} ${title}`, lead: '사진과 함께 남깁니다.' }))
  const posts = `<ul>${list.map((post) => `<li class="card" style="margin-bottom:12px"><span style="color:#666">${esc(post.blog)}</span><br><a href="https://blog.naver.com/practice/${post.id}">${esc(post.title)}</a><br>${esc(post.lead)}</li>`).join('')}</ul>`
  return page(
    `${esc(said)} : 네이버 ${blogTab ? '블로그검색' : '검색'}`,
    `<header><b style="color:#03a94d">NAVER</b><form action="/search.naver"><input name="query" aria-label="검색" value="${esc(said)}" size="50"> <button>검색</button></form></header><nav style="display:flex;gap:18px;padding:10px 24px;border-bottom:1px solid #e5e5ea">${tabs.map(([name, href]) => `<a href="${href}"${(name === '블로그') === blogTab && (name === '블로그' || name === '전체') ? ' style="font-weight:700"' : ''}>${name}</a>`).join('')}</nav><main>${blogTab ? posts : `<section class="card"><h3>${esc(said)}</h3><p>장소 정보 · 영업 시간 09:00 - 18:00</p></section><section class="card" style="margin-top:14px;height:320px;background:#f2f4f7">사진</section><h3>관련 문서</h3><p><a href="https://example.com/">${esc(said)} 안내</a></p>`}</main>`
  )
}

/** What a search engine answers, for whoever goes that way instead of to the site itself. */
const googleSearch = (url: URL): string => {
  const said = url.searchParams.get('q') ?? ''
  const posts = said.includes('진관사') ? POSTS.map((post) => ({ title: post.title, at: `https://blog.naver.com/practice/${post.id}`, lead: post.lead })) : []
  const sites = [['유튜브', 'https://www.youtube.com/'], ['넷플릭스', 'https://www.netflix.com/browse'], ['네이버', 'https://www.naver.com/'], ['피그마', 'https://www.figma.com/downloads/']].filter(([name]) => said.includes(name!)).map(([name, at]) => ({ title: name!, at: at!, lead: at! }))
  const list = [...sites, ...posts]
  return page(`${esc(said)} - Google 검색`, `<header><b>Google</b><form action="/search"><input name="q" aria-label="검색" value="${esc(said)}" size="50"> <button>검색</button></form></header><main>${list.length ? `<ul>${list.map((one) => `<li style="margin-bottom:18px"><a href="${one.at}">${esc(one.title)}</a><br><span style="color:#666">${esc(one.lead)}</span></li>`).join('')}</ul>` : '<p>검색 결과가 없습니다.</p>'}</main>`)
}

interface Item {
  name: string
  color: string
  price: number
  stars: number
}
const ITEMS: Record<string, Item[]> = {
  '무선 이어폰': [
    { name: '무선 이어폰 소리샘 A1', color: '검은색', price: 39000, stars: 4.1 },
    { name: '무선 이어폰 소리샘 A1', color: '흰색', price: 42000, stars: 4.1 },
    { name: '무선 이어폰 바람결', color: '흰색', price: 35500, stars: 4.6 },
    { name: '무선 이어폰 바람결', color: '검은색', price: 31500, stars: 4.6 },
    { name: '무선 이어폰 파도 프로', color: '흰색', price: 89000, stars: 4.8 },
    { name: '무선 이어폰 한결 미니', color: '파란색', price: 27900, stars: 3.9 }
  ],
  '수분 크림': [
    { name: '수분 크림 이슬', color: '50ml', price: 18000, stars: 4.4 },
    { name: '수분 크림 새벽', color: '80ml', price: 24000, stars: 4.7 }
  ],
  선크림: [
    { name: '선크림 맑음', color: '50ml', price: 15000, stars: 4.5 },
    { name: '선크림 그늘', color: '60ml', price: 21000, stars: 4.9 },
    { name: '선크림 해변', color: '50ml', price: 12000, stars: 4.0 }
  ]
}
const shop = (): string =>
  page(
    '연습 상점',
    `<header><b><a href="/">연습 상점</a></b><form id="find"><input id="q" type="search" aria-label="상품 검색" placeholder="상품 검색" size="36"> <button>검색</button></form><button id="cart" style="margin-left:auto">장바구니 0</button></header><main><div id="bar" style="display:none;gap:12px;margin-bottom:16px"><div style="position:relative"><button id="sort" aria-haspopup="menu">추천순 ▾</button><div id="menu" role="menu" hidden style="position:absolute;top:40px;left:0;z-index:2;background:#fff;border:1px solid #c7c7cc;border-radius:8px;padding:6px;width:150px"></div></div></div><div id="list" class="grid"><p>찾는 상품을 검색해 보세요.</p></div></main>`,
    `const ITEMS = ${JSON.stringify(ITEMS)}; window.cart = []; window.said = '';
window.sort = '추천순'; const el = (id) => document.getElementById(id), won = (n) => n.toLocaleString('ko-KR') + '원'
const show = () => { const key = Object.keys(ITEMS).find((k) => window.said.replace(/\\s/g, '').includes(k.replace(/\\s/g, ''))); let list = [...(ITEMS[key] ?? [])].filter((one) => !/(흰|검은|파란)/.test(window.said) || window.said.includes(one.color.slice(0, 1)))
  if (window.sort === '낮은 가격순') list.sort((a, b) => a.price - b.price); if (window.sort === '후기 좋은 순') list.sort((a, b) => b.stars - a.stars)
  el('bar').style.display = 'flex'; document.title = window.said + ' 검색 결과 - 연습 상점'
  el('list').innerHTML = list.map((one, i) => '<div class="card"><div style="height:90px;background:#eef0f3;border-radius:8px"></div><b>' + one.name + '</b><br>' + one.color + ' · ' + won(one.price) + '<br>별점 ' + one.stars + '<br><button data-i="' + i + '" aria-label="' + one.name + ' ' + one.color + ' 담기">담기</button></div>').join('') || '<p>검색 결과가 없습니다.</p>'
  el('list').querySelectorAll('button').forEach((b) => b.onclick = () => { window.cart.push(list[b.dataset.i]); el('cart').textContent = '장바구니 ' + window.cart.length; b.textContent = '담았어요' }) }
el('find').onsubmit = (e) => { e.preventDefault(); window.said = el('q').value; setTimeout(show, 250) }
el('menu').innerHTML = ['추천순', '낮은 가격순', '후기 좋은 순'].map((name) => '<div role="menuitem" tabindex="-1" style="padding:7px 10px;cursor:pointer">' + name + '</div>').join('')
el('sort').onclick = () => { el('menu').hidden = !el('menu').hidden }
el('menu').onclick = (e) => { const one = e.target.closest('[role=menuitem]'); if (!one) return; window.sort = one.textContent; el('sort').textContent = window.sort + ' ▾'; el('menu').hidden = true; show() }`
  )

export const ORDERS: readonly (readonly string[])[] = [
  ['주문번호', '상품', '수량', '금액'],
  ['A-1041', '연필 세트', '3', '12600'],
  ['A-1042', '스케치북', '2', '17800'],
  ['A-1047', '수채 물감', '1', '32000'],
  ['A-1050', '지우개', '12', '9600'],
  ['A-1053', '붓 5호', '4', '15200'],
  ['A-1058', '팔레트', '1', '8900'],
  ['A-1061', '캔버스 10호', '6', '54000'],
  ['A-1066', '이젤', '1', '47500']
]
const orders = (): string =>
  page('주문 목록 - 연습 화방', `<header><b>연습 화방</b><a href="#">주문</a><a href="#">재고</a></header><main><h2>12월 주문</h2><table style="border-collapse:collapse">${ORDERS.map((row, i) => `<tr>${row.map((cell) => (i === 0 ? `<th style="border:1px solid #ddd;padding:8px 18px;text-align:left">${cell}</th>` : `<td style="border:1px solid #ddd;padding:8px 18px">${cell}</td>`)).join('')}</tr>`).join('')}</table></main>`)

/** A spreadsheet that takes the keyboard and a pasted table, as they all do. */
export const SHEET_APP = page(
  '제목 없음 - 연습 표',
  `<header><b>연습 표</b><button>파일</button><button>편집</button><button>서식</button></header><div style="padding:6px 24px;color:#666">셀 <span id="at">A1</span></div><div style="padding:0 24px"><table id="grid" style="border-collapse:collapse"></table></div>`,
  `const COLS = 'ABCDEFGH', ROWS = 22; window.cells = {}; let at = [0, 0], fresh = true
const name = ([r, c]) => COLS[c] + (r + 1), grid = document.getElementById('grid')
const draw = () => { grid.innerHTML = '<tr><th></th>' + [...COLS].map((c) => '<th style="border:1px solid #ddd;background:#f5f5f7">' + c + '</th>').join('') + '</tr>' + Array.from({ length: ROWS }, (_, r) => '<tr><th style="border:1px solid #ddd;background:#f5f5f7;width:36px">' + (r + 1) + '</th>' + [...COLS].map((_, c) => '<td role="gridcell" data-r="' + r + '" data-c="' + c + '" style="border:1px solid #ddd;width:120px;height:25px;padding:0 6px;' + (r === at[0] && c === at[1] ? 'outline:2px solid #1a73e8' : '') + '"></td>').join('') + '</tr>').join('')
  grid.querySelectorAll('td').forEach((td) => { td.textContent = window.cells[name([+td.dataset.r, +td.dataset.c])] ?? '' }); document.getElementById('at').textContent = name(at) }
const go = (r, c) => { at = [Math.max(0, Math.min(ROWS - 1, r)), Math.max(0, Math.min(COLS.length - 1, c))]; fresh = true; draw() }
grid.addEventListener('mousedown', (e) => { const td = e.target.closest('td'); if (td) go(+td.dataset.r, +td.dataset.c) })
addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey) return; const [r, c] = at
  if (e.key === 'Enter') return e.preventDefault(), go(r + 1, window.startCol ?? c); if (e.key === 'Tab') { e.preventDefault(); window.startCol ??= c; return go(r, c + 1) }
  if (e.key.startsWith('Arrow')) { window.startCol = undefined; return go(r + (e.key === 'ArrowDown') - (e.key === 'ArrowUp'), c + (e.key === 'ArrowRight') - (e.key === 'ArrowLeft')) }
  if (e.key === 'Backspace') { window.cells[name(at)] = ''; return draw() }
  if (e.key.length === 1) { window.cells[name(at)] = (fresh ? '' : window.cells[name(at)] ?? '') + e.key; fresh = false; draw() } })
addEventListener('paste', (e) => { e.preventDefault(); const [r, c] = at; e.clipboardData.getData('text/plain').replace(/\\n$/, '').split(/\\r?\\n/).forEach((line, i) => line.split('\\t').forEach((cell, j) => { window.cells[name([r + i, c + j])] = cell })); draw() })
draw()`
)

/** A canvas for designs: frames, boxes and words by hand, or an SVG pasted in, which becomes layers. */
export const CANVAS_APP = page(
  '제목 없음 – Figma',
  `<div style="display:flex;height:100vh"><aside style="width:220px;border-right:1px solid #e5e5ea;padding:12px"><b>제목 없음</b><p style="color:#666;margin:8px 0">레이어</p><ul id="layers" style="font-size:13px;max-height:80vh;overflow:auto"></ul></aside><div id="canvas" aria-label="캔버스" style="flex:1;position:relative;overflow:hidden;background:#f0f0f2"></div><aside style="width:200px;border-left:1px solid #e5e5ea;padding:12px"><b>디자인</b><p id="info" style="color:#666">선택한 항목 없음</p></aside></div><div role="toolbar" style="position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:#fff;border:1px solid #d1d1d6;border-radius:12px;padding:6px;display:flex;gap:6px">${[['v', '이동'], ['f', '프레임'], ['r', '사각형'], ['o', '타원'], ['t', '텍스트']].map(([key, name]) => `<button data-tool="${key}">${name}</button>`).join('')}</div>`,
  `window.nodes = []; let tool = 'v', from = null, editing = null
const canvas = document.getElementById('canvas'), kinds = { f: 'frame', r: 'rect', o: 'ellipse', t: 'text' }
const pick = (key) => { tool = key; document.querySelectorAll('[data-tool]').forEach((b) => b.style.background = b.dataset.tool === key ? '#cfe3ff' : '#f5f5f7') }
document.querySelectorAll('[data-tool]').forEach((b) => b.onclick = () => pick(b.dataset.tool))
const draw = () => { canvas.innerHTML = window.nodes.map((n) => n.type === 'text' ? '<span style="position:absolute;white-space:pre;left:' + n.x + 'px;top:' + n.y + 'px;font-size:' + (n.size ?? 16) + 'px;transform:translateX(' + (n.anchor === 'middle' ? '-50%' : n.anchor === 'end' ? '-100%' : '0') + ');color:' + (n.fill ?? '#111') + '"></span>' : '<div style="position:absolute;left:' + n.x + 'px;top:' + n.y + 'px;width:' + n.w + 'px;height:' + n.h + 'px;background:' + (n.fill ?? (n.type === 'frame' ? '#fff' : '#d9d9d9')) + ';border-radius:' + (n.type === 'ellipse' ? '50%' : 0) + '"></div>').join('')
  ;[...canvas.children].forEach((e, i) => { if (window.nodes[i].type === 'text') e.textContent = window.nodes[i].text })
  document.getElementById('layers').innerHTML = window.nodes.slice(0, 60).map((n) => '<li></li>').join(''); [...document.getElementById('layers').children].forEach((e, i) => { const n = window.nodes[i]; e.textContent = n.type === 'text' ? 'T ' + n.text : n.name ?? { frame: '프레임', rect: '사각형', ellipse: '타원' }[n.type] })
  document.title = (window.nodes.length ? '● ' : '') + '제목 없음 – Figma' }
const where = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.x, e.clientY - r.y] }
canvas.onmousedown = (e) => { editing = null; from = where(e) }
canvas.onmouseup = (e) => { if (!from || tool === 'v') return void (from = null); const to = where(e), x = Math.min(from[0], to[0]), y = Math.min(from[1], to[1]), w = Math.abs(to[0] - from[0]) || 100, h = Math.abs(to[1] - from[1]) || 100
  const node = { type: kinds[tool], x, y, w, h, ...(tool === 't' ? { text: '' } : {}) }; window.nodes.push(node); if (tool === 't') editing = node; from = null; pick('v'); draw() }
addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey) return; if (editing) { if (e.key === 'Escape') editing = null; else if (e.key === 'Backspace') editing.text = editing.text.slice(0, -1); else if (e.key === 'Enter') editing.text += '\\n'; else if (e.key.length === 1) editing.text += e.key; return draw() }
  if (kinds[e.key.toLowerCase()] || e.key === 'v') pick(e.key.toLowerCase()) })
addEventListener('paste', (e) => { e.preventDefault(); const text = e.clipboardData.getData('text/plain').trim(); if (editing) { editing.text += text; return draw() }
  if (!/^(<\\?xml[^>]*>\\s*)?<svg[\\s>]/.test(text)) { window.nodes.push({ type: 'text', x: 260, y: 200, text }); return draw() }
  const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement; if (svg.nodeName !== 'svg') return; const num = (el, a, d = 0) => parseFloat(el.getAttribute(a) ?? d) || d
  const box = (svg.getAttribute('viewBox') ?? '').split(/[ ,]+/).map(Number); const width = num(svg, 'width', box[2] || 800), height = num(svg, 'height', box[3] || 600)
  window.nodes.push({ type: 'frame', name: svg.getAttribute('id') ?? '프레임', x: 40, y: 40, w: width, h: height, pasted: true })
  const shift = (el) => { let x = 0, y = 0; for (let up = el.parentElement; up && up !== svg; up = up.parentElement) { const t = /translate\\(([-\\d.]+)[ ,]*([-\\d.]*)/.exec(up.getAttribute('transform') ?? ''); if (t) { x += +t[1]; y += +t[2] || 0 } } return [x, y] }
  svg.querySelectorAll('rect,circle,ellipse,text,image').forEach((el) => { const [dx, dy] = shift(el), kind = el.nodeName; if (el.closest('defs,clipPath,mask,pattern')) return
    if (kind === 'text') { const size = parseFloat(el.getAttribute('font-size') ?? el.style.fontSize) || 16, first = el.querySelector('tspan'); window.nodes.push({ type: 'text', x: 40 + dx + (num(el, 'x') || (first ? num(first, 'x') : 0)), y: 40 + dy + (num(el, 'y') || (first ? num(first, 'y') : 0)) - size, size, anchor: el.getAttribute('text-anchor') ?? '', text: el.textContent.trim(), fill: el.getAttribute('fill') ?? undefined }) }
    else if (kind === 'rect' || kind === 'image') window.nodes.push({ type: kind === 'image' ? 'image' : 'rect', x: 40 + dx + num(el, 'x'), y: 40 + dy + num(el, 'y'), w: num(el, 'width'), h: num(el, 'height'), fill: kind === 'image' ? '#cbd5e1' : el.getAttribute('fill') ?? '#000' })
    else { const rx = num(el, 'r') || num(el, 'rx'), ry = num(el, 'r') || num(el, 'ry'); window.nodes.push({ type: 'ellipse', x: 40 + dx + num(el, 'cx') - rx, y: 40 + dy + num(el, 'cy') - ry, w: rx * 2, h: ry * 2, fill: el.getAttribute('fill') ?? '#000' }) } })
  draw() })
pick('v')`,
  'body{overflow:hidden}'
)

/** What the test browser answers for an address; undefined: that place does not exist here. */
export function practicePage(address: string): string | undefined {
  const url = new URL(address)
  const host = url.hostname.replace(/^(?:www|m)\./, '')
  if (host === 'youtube.com') return youtube(url)
  if (host === 'google.com' && url.pathname === '/search') return googleSearch(url)
  if (host === 'netflix.com') return netflix(url)
  if (host === 'tving.com') return shut('티빙')
  if (host === 'wavve.com') return shut('웨이브')
  if (host === 'watcha.com') return shut('왓챠')
  if (host === 'laftel.net') return shut('라프텔')
  if (host === 'disneyplus.com') return shut('디즈니+')
  if (host === 'coupangplay.com') return shut('쿠팡플레이')
  if (host === 'primevideo.com') return shut('프라임 비디오')
  if (host === 'figma.com') return figmaSite(url)
  if (host === 'naver.com') return naver()
  if (host === 'search.naver.com') return naverSearch(url)
  if (host === 'section.blog.naver.com') return naverSearch(new URL(`https://search.naver.com/search.naver?ssc=tab.blog.all&query=${url.searchParams.get('keyword') ?? ''}`))
  if (host === 'blog.naver.com') return POSTS.some((post) => post.id === url.pathname.split('/')[2]) ? blogPost(url.pathname.split('/')[2]!) : naverSearch(new URL('https://search.naver.com/search.naver?ssc=tab.blog.all&query='))
  if (host === 'shop.practice.kr') return shop()
  if (host === 'orders.practice.kr') return orders()
  if (host === 'google.com' && url.pathname === '/search') return page(`${esc(url.searchParams.get('q') ?? '')} - Google 검색`, `<header><b>Google</b><form action="/search"><input name="q" aria-label="검색" value="${esc(url.searchParams.get('q') ?? '')}" size="50"></form></header><main><p><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(url.searchParams.get('q') ?? '')}">YouTube에서 보기</a></p><p><a href="https://www.figma.com/downloads/">Figma 다운로드</a></p></main>`)
  if (host === 'google.com' || host === 'example.com') return page(host === 'google.com' ? 'Google' : 'Example Domain', `<main><h1>${host === 'google.com' ? 'Google' : 'Example Domain'}</h1><form action="https://www.google.com/search"><input name="q" aria-label="검색" size="50"></form></main>`)
  return undefined
}
