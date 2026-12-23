// One shopping page of our own with the controls people said Freedive failed to press in a browser, each built the way real
// sites build them: no role, hidden inputs, menus that only live while the pointer is on them, frames, shadow roots, layers over
// other layers, rows far down in their own scroller. Each task presses one kind; the page counts what really arrived.
import { createServer, type Server } from 'node:http'
import type { SiteTask } from './site-tasks'

export const CONTROL_PORT = 4188

export interface ControlTask extends SiteTask {
  /** What a brain that reads the screen right would answer, one reply per question (FREEDIVE_LIVE_GOALS=script). */
  replies: string[]
}

const FRAME = (word: string, hit: string): string =>
  `<!doctype html><meta charset="utf-8"><body style="margin:0;font:14px sans-serif"><p>${word}</p><button onclick="parent.postMessage('${hit}','*')">${word}</button></body>`

export const PAGE = `<!doctype html><html lang="ko"><meta charset="utf-8"><title>러그 상점</title>
<style>
 body{margin:0;font:14px/1.5 -apple-system,sans-serif;color:#222;padding-top:64px}
 header{position:fixed;inset:0 0 auto;height:56px;background:#fff;border-bottom:1px solid #ddd;display:flex;gap:20px;align-items:center;padding:0 20px;z-index:20}
 section{padding:14px 20px;border-bottom:1px solid #eee} .b{display:inline-block;padding:8px 12px;border:1px solid #bbb;border-radius:8px;cursor:pointer;background:#fff}
 .mega{position:absolute;top:44px;left:0;display:none;background:#fff;border:1px solid #ccc;padding:10px;width:200px} .cat{position:relative;padding:14px 0} .cat:hover .mega{display:block}
 .vh{position:absolute;opacity:0;width:1px;height:1px} .chip{display:inline-block;padding:6px 12px;border:1px solid #bbb;border-radius:99px;cursor:pointer}
 .list{height:120px;width:260px;overflow:auto;border:1px solid #ccc} .list div{padding:8px 10px;cursor:pointer}
 .drop{position:absolute;background:#fff;border:1px solid #888;width:200px;z-index:5} .drop div{padding:8px;cursor:pointer}
 .hs{display:flex;gap:8px;overflow:auto;width:420px} .hs span{flex:none;padding:8px 20px;border:1px solid #bbb;border-radius:8px;cursor:pointer}
 .veil{position:fixed;inset:0;background:rgb(0 0 0/.5);z-index:50;display:none;place-items:center} .veil>div{background:#fff;padding:24px;border-radius:12px}
</style>
<body>
<header><b>러그 상점</b><div class="cat"><span>카테고리</span><div class="mega"><a href="#c1" onclick="hit('hover')">북유럽 러그</a><br><a href="#c2">면 러그</a></div></div>
 <span class="b" style="border:0" onclick="hit('search-icon')"><svg width="20" height="20" viewBox="0 0 20 20"><title>검색 열기</title><circle cx="9" cy="9" r="6" fill="none" stroke="#222"/><path d="m14 14 4 4" stroke="#222"/></svg></span></header>
<section><div class="b" id="plain" onclick="hit('plain-div')"><span><em style="font-style:normal">장바구니에 담기</em></span></div>
 <a class="b" onclick="hit('no-href')">바로 구매</a>
 <span class="b" onclick="hit('img-alt')"><img alt="찜하기" width="16" height="16" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'%3E%3Ccircle cx='8' cy='8' r='7' fill='red'/%3E%3C/svg%3E"></span>
 <span class="b" onpointerdown="hit('pointer-down')" >옵션 초기화</span>
 <span class="b" onclick="hit('near-name')">무신사 추천순</span>
 <button class="b" id="late">쿠폰 받기</button></section>
<section>옵션 <span class="b" id="pick" onclick="document.getElementById('opts').hidden=false">사이즈 선택</span>
 <div class="drop" id="opts" hidden><div onclick="pickSize('소형')">소형 100x150</div><div onclick="pickSize('중형')">중형 160x230</div><div onclick="pickSize('대형')">대형 200x300</div></div>
 <select id="native" onchange="this.value==='gray'&&hit('native-select')" aria-label="색상"><option>버건디<option>베이지<option value="gray">그레이</select>
 <label class="chip"><input type="checkbox" class="vh" onchange="hit('hidden-checkbox')"> 무료배송</label>
 <label class="chip"><input type="radio" name="d" style="display:none" onchange="hit('hidden-radio')"> 내일 도착</label></section>
<section><div class="hs"><span>전체</span><span>모던</span><span>빈티지</span><span>페르시안</span><span>샤기</span><span>아이 방</span><span onclick="hit('off-right')">야외용</span></div></section>
<section>지역 <div class="list">${['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북'].map((n) => `<div>${n}</div>`).join('')}<div onclick="hit('inner-list')">전남</div><div>제주</div></div></section>
<section style="display:flex;gap:16px">${['버건디 러그', '베이지 러그', '그레이 러그'].map((n, i) => `<article style="border:1px solid #ccc;padding:12px;width:180px"><h3 style="margin:0">${n}</h3><p>${39 - i * 7},000원</p><button onclick="hit('twin-${i}')">자세히 보기</button></article>`).join('')}</section>
<section><share-box></share-box> <closed-box></closed-box>
 <div role="button" tabindex="0" class="b" onclick="hit('layer')" style="position:relative">크게 보기<i style="position:absolute;inset:0;z-index:2" aria-hidden="true"></i></div></section>
<section><iframe src="/frame-same" width="260" height="90" title="리뷰"></iframe> <iframe src="http://localhost:${CONTROL_PORT}/frame-other" width="260" height="90" title="결제"></iframe></section>
<section><details ontoggle="this.open&&hit('details')"><summary>배송 안내</summary>내일 도착합니다.</details>
 <div contenteditable="true" id="note" data-ph="요청 사항" aria-label="요청 사항" style="border:1px solid #bbb;padding:8px;width:260px;min-height:20px"></div></section>
<section><label><input type="checkbox" id="all"> 약관 모두 동의</label> <button id="order" disabled onclick="hit('enable-then')">주문 확인하기</button></section>
<section><input id="q" role="combobox" aria-label="러그 검색" autocomplete="off" placeholder="러그 검색"><div class="drop" id="sug" hidden></div></section>
<section><input readonly aria-label="상품 검색창" onclick="setTimeout(()=>{finder.style.display='grid';words.focus()},350)" style="width:260px"></section>
<section id="shaky" hidden><div id="ad" style="height:0;background:#eee"></div>
 <div class="b" id="moving" onclick="hit('moving')">후기 쓰기</div> <span id="again"></span> <span class="b" id="busy" onclick="hit('busy')">재입고 알림</span></section>
<section style="height:1500px">상품 설명</section>
<footer style="padding:20px"><a href="#ask" onclick="hit('footer')">입점 문의</a></footer>
<div class="veil" id="finder"><div><input id="words" placeholder="검색어를 입력하세요" onkeydown="if(event.key==='Enter'){hit('box:'+this.value);finder.style.display='none'}"></div></div>
<div class="veil" id="veil"><div><p>오늘만 할인!</p><span class="b" onclick="document.getElementById('veil').style.display='none';hit('veil-closed')">오늘 하루 보지 않기</span></div></div>
<script>
 window.hits=[]; function hit(n){hits.push(n)} onmessage=(e)=>typeof e.data==='string'&&hit(e.data)
 function pickSize(n){pick.textContent=n;opts.hidden=true;if(n==='중형')hit('custom-dropdown')}
 setTimeout(()=>late.addEventListener('click',()=>hit('late')),1500)
 all.onchange=()=>setTimeout(()=>{order.disabled=!all.checked},300)
 class Share extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:'open'});r.innerHTML='<button>공유하기</button>';r.querySelector('button').onclick=()=>hit('shadow-open')}} customElements.define('share-box',Share)
 class Closed extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:'closed'});r.innerHTML='<div style="display:inline-block;padding:8px;border:1px solid #bbb;cursor:pointer">신고하기</div>';r.firstChild.onclick=()=>hit('shadow-closed')}} customElements.define('closed-box',Closed)
 q.oninput=()=>{setTimeout(()=>{sug.innerHTML='';if(!q.value)return;for(const n of ['버건디 러그 원형','버건디 러그 사각','버건디 커튼']){const d=document.createElement('div');d.textContent=n;d.onmousedown=()=>{q.value=n;sug.hidden=true;if(n.endsWith('사각'))hit('suggestion')};sug.append(d)}sug.hidden=false},250)}
 if(location.search.includes('veil'))veil.style.display='grid'
 // A page that is not still: an advertisement that opens and closes above, a button React draws anew, a thread that is kept busy.
 const mode=location.search.slice(1); if(['moving','redrawn','busy'].includes(mode)){document.querySelectorAll('section').forEach(s=>s.hidden=s.id!=='shaky');shaky.style.display='block'}
 function draw(){const b=document.createElement('div');b.className='b';b.textContent='장바구니 비우기';b.onclick=()=>hit('redrawn');again.replaceChildren(b)} draw()
 if(mode==='moving')setInterval(()=>{ad.style.height=ad.style.height==='0px'?'150px':'0px'},900)
 if(mode==='redrawn')setInterval(()=>{ad.style.height=ad.style.height==='0px'?'150px':'0px';draw()},700)
 if(mode==='busy')setInterval(()=>{const t=performance.now();while(performance.now()-t<600);},800)
</script></body></html>`

/** `"@자세히 보기@2"` in a reply is the number the list in this prompt gives to the second control of that name, as a brain reads it off. */
export const withNumbers = (reply: string, prompt: string): string =>
  reply.replace(/"@([^@]+)@(\d+)"/g, (_all, label: string, nth: string) => {
    const lines = [...prompt.matchAll(/#(\d+)[^\n#]*/g)].filter((line) => line[0].includes(label))
    return lines[Number(nth) - 1]?.[1] ?? '0'
  })

export function serveControls(): Promise<Server> {
  const server = createServer((request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8')
    if (request.url === '/frame-same') return response.end(FRAME('리뷰 더 보기', 'frame-same'))
    if (request.url === '/frame-other') return response.end(FRAME('결제 수단 바꾸기', 'frame-other'))
    response.end(PAGE)
  })
  return new Promise((resolve) => server.listen(CONTROL_PORT, '127.0.0.1', () => resolve(server)))
}

const click = (label: string): object => ({ type: 'click', label })
const task = (name: string, said: string, actions: object[], more: { check?: string; query?: string; scroll?: number } = {}): ControlTask => ({
  name,
  said,
  url: `http://127.0.0.1:${CONTROL_PORT}/${more.query ?? ''}`,
  script: '',
  check: more.check ?? `window.hits.filter((h) => h === '${name}').length === 1`,
  ...(more.scroll ? { scroll: more.scroll } : {}),
  replies: [JSON.stringify({ say: '', actions: [...actions, { type: 'done', summary: '했습니다.' }] })]
})

export const CONTROL_TASKS: readonly ControlTask[] = [
  task('plain-div', '장바구니에 담아줘', [click('장바구니에 담기')]),
  task('no-href', '바로 구매 눌러줘', [click('바로 구매')]),
  task('img-alt', '찜해줘', [click('찜하기')]),
  task('search-icon', '검색 열어줘', [click('검색 열기')]),
  // The model read one letter less than is there.
  task('near-name', '정렬 바꿔줘', [click('무신사 추천')]),
  task('pointer-down', '옵션 처음으로 돌려줘', [click('옵션 초기화')]),
  task('late', '쿠폰 받아줘', [click('쿠폰 받기')]),
  task('hover', '카테고리에서 북유럽 러그 봐줘', [{ type: 'move', label: '카테고리' }, click('북유럽 러그')]),
  task('custom-dropdown', '사이즈는 중형으로', [click('사이즈 선택'), click('중형 160x230')]),
  task('native-select', '색상을 그레이로 바꿔줘', [click('색상'), click('그레이')]),
  task('hidden-checkbox', '무료배송만 보여줘', [click('무료배송')]),
  task('hidden-radio', '내일 도착하는 걸로', [click('내일 도착')]),
  task('off-right', '야외용 러그만 보여줘', [click('야외용')]),
  task('inner-list', '지역을 전남으로 골라줘', [click('전남')]),
  task('twin-1', '베이지 러그 자세히 보여줘', [{ type: 'click', element: '@자세히 보기@2' }]),
  task('shadow-open', '이거 공유해줘', [click('공유하기')]),
  task('shadow-closed', '이 상품 신고 창 열어줘', [click('신고하기')]),
  task('layer', '사진 크게 보여줘', [click('크게 보기')]),
  task('frame-same', '리뷰 더 보여줘', [click('리뷰 더 보기')]),
  task('frame-other', '결제 수단 바꾸는 데 열어줘', [click('결제 수단 바꾸기')]),
  task('details', '배송 안내 펼쳐줘', [click('배송 안내')]),
  task('contenteditable', '요청 사항에 문 앞에 놓아 주세요 라고 써줘', [click('요청 사항'), { type: 'type', text: '문 앞에 놓아 주세요' }], { check: `document.getElementById('note').innerText.trim() === '문 앞에 놓아 주세요'` }),
  task('enable-then', '약관 다 동의하고 주문 확인 화면으로 가줘', [click('약관 모두 동의'), click('주문 확인하기')]),
  task('suggestion', '버건디 러그 사각 검색해줘', [click('러그 검색'), { type: 'type', text: '버건디' }, click('버건디 러그 사각')]),
  task('opens-field', '검은색 러그 검색해줘', [{ type: 'type', element: '@상품 검색창@1', text: '검은색 러그', submit: true }], { scroll: 500, check: `window.hits.includes('box:검은색 러그')` }),
  task('click-opens-field', '흰색 러그 검색해줘', [click('상품 검색창'), { type: 'type', text: '흰색 러그', submit: true }], { check: `window.hits.includes('box:흰색 러그')` }),
  task('footer', '입점 문의 열어줘', [click('입점 문의')]),
  task('veil-closed', '팝업 닫아줘', [click('오늘 하루 보지 않기')], { query: '?veil' }),
  task('moving', '후기 쓸래', [click('후기 쓰기')], { query: '?moving' }),
  task('redrawn', '장바구니 비워줘', [click('장바구니 비우기')], { query: '?redrawn' }),
  task('busy', '재입고 알림 받을래', [click('재입고 알림')], { query: '?busy' }),
  task('sticky', '장바구니에 담아줘', [click('장바구니에 담기')], { scroll: 60, check: `window.hits.includes('plain-div')` })
]
