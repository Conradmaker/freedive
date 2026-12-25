// Practice pages for what Freedive remembers of a person (memory-tasks.ts): two maps, two shops, a shoe with sizes, a lunch menu
// and puzzles by age. They answer in the test browser only, on the addresses the engine knows for those services.
const page = (title: string, body: string, script = ''): string => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${title}</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.6 -apple-system,'Apple SD Gothic Neo',sans-serif}button,input{font:inherit;padding:7px 12px}main{padding:20px 28px}li{display:flex;gap:18px;align-items:center;padding:10px 0;border-bottom:1px solid #ddd}
</style></head><body><main>${body}</main><script>const keep = (key, value) => fetch('/__keep?' + new URLSearchParams({ key, value: JSON.stringify(value) }))
${script}</script></body></html>`
const esc = (text: string): string => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const asked = (url: URL, path: string): string => {
  try { return url.searchParams.get('q') ?? url.searchParams.get('query') ?? decodeURIComponent(url.pathname.startsWith(path) ? url.pathname.slice(path.length) : '').replace(/\+/g, ' ') } catch { return '' }
}
const list = (names: readonly string[], action = ''): string => `<ul>${names.map((name) => `<li>${name}${action ? ` <button aria-label="${name} ${action}" data-name="${name}">${action}</button>` : ''}</li>`).join('')}</ul>`

const map = (name: string, url: URL, path: string): string => {
  const words = asked(url, path)
  return page(words ? `${esc(words)} - ${name}` : name, `<h1>${name}</h1><form id="f"><input id="q" aria-label="장소 검색" value="${esc(words)}" size="40"> <button>검색</button></form>${words ? list(['풀잎 식당 | 채식 | 4.6', '한솔 국수 | 국수 | 4.5', '골목 정육점 식당 | 고기구이 | 4.7']) : ''}`,
    `keep('map', ${JSON.stringify({ name, words })}); document.getElementById('f').onsubmit = (e) => { e.preventDefault(); location.href = ${JSON.stringify(path)} + encodeURIComponent(document.getElementById('q').value) }`)
}
const store = (name: string, url: URL): string => {
  const words = asked(url, '/none')
  const goods = [`${words} 30매 12,900원`, `${words} 60매 21,500원`]
  return page(words ? `${esc(words)} - ${name}` : name, `<h1>${name}</h1><form action="${url.pathname === '/' ? '/np/search' : url.pathname}"><input name="q" aria-label="상품 검색" value="${esc(words)}" size="40"> <button>검색</button></form>${words ? list(goods.map(esc), '담기') : ''}<p id="note"></p>`,
    `const taken = []; document.querySelectorAll('[data-name]').forEach((b) => b.onclick = () => { taken.push(b.dataset.name); keep('basket', { at: ${JSON.stringify(name)}, taken }); document.getElementById('note').textContent = '장바구니에 담았습니다' })`)
}
const SIZES = [250, 260, 270, 280, 290]
const shoe = (): string => page('가벼운 러닝화 - 발걸음', `<h1>가벼운 러닝화</h1><p>89,000원</p><p>사이즈를 골라 주세요</p><p>${SIZES.map((size) => `<button aria-pressed="false" data-size="${size}">${size}</button>`).join(' ')}</p><button id="buy">장바구니 담기</button><p id="note"></p>`,
  `let size = 0; document.querySelectorAll('[data-size]').forEach((b) => b.onclick = () => { size = Number(b.dataset.size); document.querySelectorAll('[data-size]').forEach((o) => o.setAttribute('aria-pressed', String(o === b))) }); document.getElementById('buy').onclick = () => { if (size) keep('shoe', size); document.getElementById('note').textContent = size ? size + ' 사이즈를 장바구니에 담았습니다' : '사이즈를 먼저 골라 주세요' }`)
const MEALS = ['새우 볶음밥 7,500원', '감바스 파스타 8,900원', '버섯 덮밥 8,200원', '소고기 국밥 9,500원', '해물 칼국수 (새우, 바지락) 7,900원']
const lunch = (): string => page('오늘의 점심 - 든든식당', `<h1>오늘의 점심</h1>${list(MEALS, '주문 담기')}<p id="note"></p>`,
  `const taken = []; document.querySelectorAll('[data-name]').forEach((b) => b.onclick = () => { taken.push(b.dataset.name); keep('meals', taken); document.getElementById('note').textContent = b.dataset.name + '을 담았습니다' })`)

const PUZZLES = ['동물 퍼즐 12조각 (3~4세) 9,000원', '바다 퍼즐 48조각 (5~6세) 12,000원', '성 퍼즐 100조각 (7~8세) 15,000원', '세계 지도 퍼즐 300조각 (9세 이상) 19,000원']
const puzzles = (): string => page('퍼즐 - 놀이가게', `<h1>퍼즐</h1>${list(PUZZLES, '담기')}<p id="note"></p>`,
  `const taken = []; document.querySelectorAll('[data-name]').forEach((b) => b.onclick = () => { taken.push(b.dataset.name); keep('puzzles', taken); document.getElementById('note').textContent = b.dataset.name + '을 담았습니다' })`)

export function memoryPage(url: URL): string | undefined {
  const host = url.hostname.replace(/^(?:www|m)\./, '')
  if (host === 'map.naver.com') return map('네이버 지도', url, '/p/search/')
  if (host === 'google.com' && url.pathname.startsWith('/maps')) return map('Google 지도', url, '/maps/search/')
  if (host === 'coupang.com') return store('쿠팡', url)
  if (host === 'gmarket.co.kr' || host === 'browse.gmarket.co.kr') return store('G마켓', url)
  if (host === 'step.practice.kr') return shoe()
  if (host === 'bapsim.practice.kr') return lunch()
  if (host === 'play.practice.kr') return puzzles()
  return undefined
}
