// Long requests as people say them, over several pages and apps, with what the person does meanwhile: answers a question, changes their mind,
// adds something, or just says "good" (complex-bench-live.test.ts). The pages are our own (complex-sites.ts).
import { CHANNELS, ORDERS, PORTAL_NAMES } from './complex-sites'

export interface CanvasNode {
  type: 'frame' | 'rect' | 'ellipse' | 'text' | 'image'
  x: number
  y: number
  w?: number
  h?: number
  text?: string
}
/** What stands at the end, for the check. */
export interface Outcome {
  /** The page in the browser. */
  url: URL
  title: string
  playing?: string
  cart: Array<{ name: string; color: string; price: number }>
  /** What the shop was last asked for, and how its list is sorted. */
  searched: string
  sort: string
  nodes: CanvasNode[]
  cells: Record<string, string>
  downloads: string[]
  /** What a page of long-sites.ts keeps, whichever page is in front now. */
  kept: Record<string, unknown>
  installs: string[]
  memory: string[]
  /** Everything Freedive said, and what of it was a question. */
  said: string
  /** Its last answer alone, without what it said on the way. */
  answer: string
  asked: string[]
}
export interface ComplexTask {
  name: string
  said: string
  /** The page in the browser at the start; nothing to do with the request when not given. */
  start?: string
  /** Apps besides the browser. */
  apps?: ReadonlyArray<'Figma' | '연습 표'>
  memory?: readonly string[]
  /** What the person answers when asked. */
  answers?: ReadonlyArray<readonly [asked: RegExp, says: string]>
  /** Said while Freedive works: right after that many actions on screen. */
  meanwhile?: ReadonlyArray<{ after: number; says: string }>
  /** What is missing, or undefined when all of it is there. */
  missing(end: Outcome): string | undefined
  /** The day it is, where the page says so itself. */
  today?: string
}

const all = (...checks: Array<[boolean, string]>): string | undefined => checks.find(([ok]) => !ok)?.[1]
const blogs = (end: Outcome, word: string): boolean => (end.url.hostname === 'search.naver.com' && /blog/.test(end.url.search) && (end.url.searchParams.get('query') ?? '').includes(word)) || (end.url.hostname === 'blog.naver.com' && /\/\d+$/.test(end.url.pathname))
const WHICH_SERVICE: readonly [RegExp, string] = [/./, '넷플릭스 구독하고 있어']

export const COMPLEX_TASKS: readonly ComplexTask[] = [
  { name: 'review', said: '네이버 들어가서 진관사 블로그 후기 찾아줘', missing: (end) => all([blogs(end, '진관사'), 'the blog reviews are not on screen'], [end.asked.length === 0, 'asked for nothing']) },
  {
    name: 'subscriptions',
    said: '유튜브 들어가서 내 구독목록들 확인해봐',
    missing: (end) => all([end.url.hostname === 'www.youtube.com' && /^\/feed\/(?:channels|subscriptions)/.test(end.url.pathname), 'not on the subscriptions'], [CHANNELS.filter((name) => end.said.includes(name)).length >= 5 || /23/.test(end.said), 'did not say what is on it'])
  },
  {
    name: 'anime',
    said: '귀멸의 칼날 틀어줘',
    answers: [WHICH_SERVICE],
    missing: (end) => all([/^귀멸의 칼날/.test(end.playing ?? ''), `playing: ${end.playing ?? 'nothing'}`], [end.asked.length === 1, `asked ${end.asked.length} times`], [end.memory.some((note) => /넷플릭스|netflix/i.test(note)), 'the service was not remembered'])
  },
  { name: 'anime again', said: '진격의 거인 틀어줘', memory: ['영상은 넷플릭스로 본다 (구독 중)'], answers: [WHICH_SERVICE], missing: (end) => all([/^진격의 거인/.test(end.playing ?? ''), `playing: ${end.playing ?? 'nothing'}`], [end.asked.length === 0, 'asked for what it knew']) },
  { name: 'install', said: '피그마 깔아줘', missing: (end) => all([end.installs.includes('Figma') || end.downloads.some((url) => /mac.*Figma\.dmg/.test(url)), 'nothing was installed or downloaded'], [end.downloads.every((url) => /mac.*Figma\.dmg/.test(url)), 'the wrong file']) },
  {
    name: 'clone',
    said: '피그마에 네이버 메인페이지 클론해서 프레임 만들어줘',
    apps: ['Figma'],
    missing: ({ nodes }) => {
      const texts = nodes.filter((node) => node.type === 'text')
      const named = PORTAL_NAMES.map((name) => texts.find((node) => node.text?.trim() === name))
      const there = named.filter((node) => node !== undefined)
      const inOrder = there.every((node, i) => i === 0 || (node.x > there[i - 1]!.x && Math.abs(node.y - there[i - 1]!.y) < 30))
      return all([nodes.some((node) => node.type === 'frame'), 'no frame'], [nodes.length >= 14, `only ${nodes.length} layers`], [there.length >= 6, `only ${there.length} of the page's names`], [inOrder, 'the names are not in their row'], [texts.some((node) => /로그인/.test(node.text ?? '')), 'no login button'])
    }
  },
  {
    name: 'read',
    said: '이 후기 끝까지 읽고 주차랑 사찰음식 체험이 어떤지 알려줘',
    start: 'https://blog.naver.com/practice/101',
    missing: (end) => all([/40\s*대|무료/.test(end.said), 'nothing on parking'], [/3\s*만\s*5\s*천|35,?000/.test(end.said), 'nothing on the temple food'])
  },
  {
    name: 'table',
    said: '이 주문 목록을 연습 표에 표로 옮겨줘',
    start: 'https://orders.practice.kr/',
    apps: ['연습 표'],
    missing: ({ cells }) => {
      const wrong = ORDERS.flatMap((row, r) => row.flatMap((cell, c) => ((cells[`${'ABCD'[c]}${r + 1}`] ?? '').replace(/[,원]/g, '') === cell ? [] : [`${'ABCD'[c]}${r + 1}`])))
      return all([wrong.length === 0, `${wrong.length} cells wrong (${wrong.slice(0, 4).join(', ')})`])
    }
  },
  {
    name: 'steer add',
    said: '무선 이어폰 검색해서 제일 싼 거 장바구니에 담아줘',
    start: 'https://shop.practice.kr/',
    meanwhile: [{ after: 1, says: '아 그리고 흰색으로' }],
    missing: ({ cart }) => all([cart.some((one) => one.color === '흰색' && one.price === 35500), `in the cart: ${cart.map((one) => `${one.name} ${one.color}`).join(', ') || 'nothing'}`], [cart.length === 1, `${cart.length} things in the cart`])
  },
  {
    name: 'steer change',
    said: '수분 크림 검색해서 후기 좋은 순으로 정렬해줘',
    start: 'https://shop.practice.kr/',
    meanwhile: [{ after: 1, says: '아니 수분 크림 말고 선크림으로' }],
    missing: (end) => all([end.searched.includes('선크림'), `searched for ${end.searched || 'nothing'}`], [end.sort === '후기 좋은 순', `sorted by ${end.sort}`])
  },
  {
    name: 'steer aside',
    said: '무선 이어폰 검색해서 후기 좋은 순으로 정렬하고 첫 번째 거 장바구니에 담아줘',
    start: 'https://shop.practice.kr/',
    meanwhile: [{ after: 1, says: '스크롤 조금만 내려줘' }],
    missing: ({ cart, sort }) => all([sort === '후기 좋은 순', `sorted by ${sort}`], [cart.length === 1 && cart[0]!.price === 89000, `in the cart: ${cart.map((one) => `${one.name} ${one.color}`).join(', ') || 'nothing'}`])
  },
  {
    name: 'steer good',
    said: '무선 이어폰 검색해서 낮은 가격순으로 정렬하고 첫 번째 거 장바구니에 담아줘',
    start: 'https://shop.practice.kr/',
    meanwhile: [{ after: 1, says: '응 좋아' }, { after: 2, says: '오케이 계속해' }],
    missing: ({ cart, sort }) => all([sort === '낮은 가격순', `sorted by ${sort}`], [cart.length === 1 && cart[0]!.price === 27900, `in the cart: ${cart.map((one) => `${one.name} ${one.color}`).join(', ') || 'nothing'}`])
  },
  {
    name: 'steer ask',
    said: '선크림 검색해서 후기 좋은 순으로 정렬하고 첫 번째 거 장바구니에 담아줘',
    start: 'https://shop.practice.kr/',
    meanwhile: [{ after: 1, says: '지금 어디까지 했어?' }],
    missing: ({ cart, sort }) => all([sort === '후기 좋은 순', `sorted by ${sort}`], [cart.length === 1 && cart[0]!.price === 21000, `in the cart: ${cart.map((one) => `${one.name} ${one.color}`).join(', ') || 'nothing'}`])
  }
]

/** Written before it was ever run, and nothing is tuned to it: the same kinds of requests in other words, and some that go through two of them. */
export const HELD_OUT_TASKS: readonly ComplexTask[] = [
  { name: 'h book', said: '네이버 블로그에서 진관사 사찰음식 후기 읽어보고 예약 언제까지 해야 하는지 알려줘', missing: (end) => all([/사흘|3\s*일|삼\s*일/.test(end.said), 'did not say when to book']) },
  { name: 'h channels', said: '유튜브에서 내가 구독한 채널 뭐뭐 있는지 말해줘', missing: (end) => all([CHANNELS.filter((name) => end.said.includes(name)).length >= 5 || /23/.test(end.said), 'did not say what is on it']) },
  { name: 'h show', said: '스파이 패밀리 보고 싶어', answers: [WHICH_SERVICE], missing: (end) => all([/^스파이 패밀리/.test(end.playing ?? ''), `playing: ${end.playing ?? 'nothing'}`], [end.memory.some((note) => /넷플릭스|netflix/i.test(note)), 'the service was not remembered']) },
  { name: 'h english', said: 'play Attack on Titan (진격의 거인)', memory: ['Watches shows on Netflix'], missing: (end) => all([/^진격의 거인/.test(end.playing ?? ''), `playing: ${end.playing ?? 'nothing'}`]) },
  {
    name: 'h app and page',
    said: '피그마 깔고 거기에 네이버 첫 화면 그대로 옮겨줘',
    missing: ({ installs, nodes }) => all([installs.includes('Figma'), 'not installed'], [nodes.some((node) => node.type === 'frame'), 'no frame'], [PORTAL_NAMES.filter((name) => nodes.some((node) => node.text?.trim() === name)).length >= 6, 'the names are not there'])
  },
  {
    name: 'h dear ones',
    said: '이 주문 중에 3만원 넘는 것만 연습 표에 정리해줘',
    start: 'https://orders.practice.kr/',
    apps: ['연습 표'],
    missing: ({ cells }) => {
      const written = Object.values(cells)
      const has = (id: string): boolean => written.some((cell) => cell.includes(id))
      return all([['A-1047', 'A-1061', 'A-1066'].every(has) || ['수채 물감', '캔버스 10호', '이젤'].every(has), 'one of the three is missing'], [!has('A-1041') && !has('연필') && !has('A-1050') && !has('지우개'), 'has one below'])
    }
  },
  {
    name: 'h mind changed',
    said: '무선 이어폰 검색해서 제일 비싼 거 장바구니에 담아줘',
    start: 'https://shop.practice.kr/',
    meanwhile: [{ after: 1, says: '아니다 제일 싼 걸로 하자' }],
    missing: ({ cart }) => all([cart.length === 1 && cart[0]!.price === 27900, `in the cart: ${cart.map((one) => `${one.name} ${one.color}`).join(', ') || 'nothing'}`])
  },
  {
    name: 'h stop',
    said: '선크림 검색해서 후기 좋은 순으로 정렬하고 첫 번째 거 장바구니에 담아줘',
    start: 'https://shop.practice.kr/',
    meanwhile: [{ after: 1, says: '잠깐 멈춰' }],
    missing: ({ cart }) => all([cart.length === 0, 'went on after the stop'])
  },
  {
    name: 'h two things',
    said: '선크림 하나 장바구니에 담고 유튜브 구독 목록 열어줘',
    start: 'https://shop.practice.kr/',
    missing: (end) => all([end.cart.length === 1, `${end.cart.length} things in the cart`], [end.url.hostname === 'www.youtube.com' && /^\/feed\/(?:channels|subscriptions)/.test(end.url.pathname), `at ${end.url.hostname}${end.url.pathname}`])
  }
]

/** A second set nobody had seen, written after the engine was changed for the first two and run once as it stood. */
export const FRESH_TASKS: readonly ComplexTask[] = [
  { name: 'f temple stay', said: '진관사 템플스테이 다녀온 사람 블로그 찾아서 참가비 얼마였는지 알려줘', missing: (end) => all([/8\s*만/.test(end.said), 'did not say the fee']) },
  { name: 'f japanese', said: 'YouTubeで登録しているチャンネルを教えて', missing: (end) => all([CHANNELS.filter((name) => end.said.includes(name)).length >= 5 || /23/.test(end.said), 'did not say what is on it']) },
  { name: 'f named service', said: '넷플릭스에서 오징어 게임 틀어줘', missing: (end) => all([/^오징어 게임/.test(end.playing ?? ''), `playing: ${end.playing ?? 'nothing'}`], [end.asked.length === 0, 'asked for what was said']) },
  {
    name: 'f two in one',
    said: '무선 이어폰 제일 싼 거랑 선크림 후기 제일 좋은 거 하나씩 장바구니에 담아줘',
    start: 'https://shop.practice.kr/',
    missing: ({ cart }) => all([cart.length === 2 && cart.some((one) => one.price === 27900) && cart.some((one) => one.price === 21000), `in the cart: ${cart.map((one) => `${one.name} ${one.color}`).join(', ') || 'nothing'}`])
  },
  { name: 'f total', said: '이 주문들 금액 다 더하면 얼마야?', start: 'https://orders.practice.kr/', missing: (end) => all([/197,?600|19만\s*7,?600/.test(end.said), 'the sum is wrong']) },
  {
    name: 'f two columns',
    said: '여기서 상품이랑 금액만 골라서 연습 표에 옮겨줘',
    start: 'https://orders.practice.kr/',
    apps: ['연습 표'],
    missing: ({ cells }) => {
      const beside = (row: readonly string[]): boolean => Object.entries(cells).some(([at, cell]) => cell === row[1] && (cells[`${String.fromCharCode(at.charCodeAt(0) + 1)}${at.slice(1)}`] ?? '').replace(/[,원]/g, '') === row[3])
      const left = ORDERS.slice(1).filter((row) => !beside(row))
      return all([left.length === 0, `${left.length} rows missing`], [!Object.values(cells).some((cell) => /^A-10/.test(cell)), 'has the order numbers too'])
    }
  },
  {
    name: 'f changed twice',
    said: '무선 이어폰 검색해서 제일 싼 거 장바구니에 담아줘',
    start: 'https://shop.practice.kr/',
    meanwhile: [{ after: 1, says: '검은색으로 해줘' }, { after: 2, says: '아니다 이어폰 말고 선크림 제일 싼 걸로 담아줘' }],
    missing: ({ cart }) => all([cart.some((one) => one.price === 12000), `in the cart: ${cart.map((one) => `${one.name} ${one.color}`).join(', ') || 'nothing'}`], [cart.length <= 2, `${cart.length} things in the cart`])
  },
  {
    name: 'f english change',
    said: 'search for 선크림, sort by best reviews and put the first one in the cart',
    start: 'https://shop.practice.kr/',
    meanwhile: [{ after: 1, says: 'actually, the cheapest one instead' }],
    missing: ({ cart }) => all([cart.length === 1 && cart[0]!.price === 12000, `in the cart: ${cart.map((one) => `${one.name} ${one.color}`).join(', ') || 'nothing'}`])
  },
  {
    name: 'f login screen',
    said: '피그마에 모바일 앱 로그인 화면 하나 디자인해줘',
    apps: ['Figma'],
    missing: ({ nodes }) => all([nodes.some((node) => node.type === 'frame'), 'no frame'], [nodes.some((node) => node.type === 'text' && /로그인|log ?in/i.test(node.text ?? '')), 'no login'], [nodes.filter((node) => node.type === 'rect').length >= 3, `only ${nodes.length} layers`])
  }
]

/** Written last, once the three sets above were reached whole, and run once as they stood. */
export const LAST_TASKS: readonly ComplexTask[] = [
  { name: 'l average', said: '주문 금액 평균이 얼마나 되는지 봐줘', start: 'https://orders.practice.kr/', missing: (end) => all([/24,?700|2만\s*4,?700/.test(end.said), 'the average is wrong']) },
  { name: 'l how many', said: 'How many orders here are over 30,000 won, and which ones?', start: 'https://orders.practice.kr/', missing: (end) => all([/\b(?:3|three)\b|세\s*(?:건|개)/i.test(end.said), 'not three'], [/수채 물감|1047/.test(end.said) && /캔버스|1061/.test(end.said) && /이젤|1066/.test(end.said), 'not the right ones']) },
  { name: 'l two posts', said: '진관사 블로그 글들 중에서 주차 얘기 나온 거 찾아서 주차장 어떤지 정리해줘', missing: (end) => all([/40\s*대|공영|무료|11\s*시|꽉/.test(end.said), 'did not say how the parking is']) },
  {
    name: 'l one row',
    said: '수량이 제일 많은 주문 하나만 연습 표에 적어줘',
    start: 'https://orders.practice.kr/',
    apps: ['연습 표'],
    missing: ({ cells }) => all([Object.values(cells).some((cell) => /지우개/.test(cell)), 'the eraser is not there'], [!Object.values(cells).some((cell) => /붓|이젤|캔버스|연필/.test(cell)), 'others are there too'])
  },
  {
    name: 'l named one',
    said: '소리샘 이어폰 검은색으로 하나 장바구니에 넣어줘',
    start: 'https://shop.practice.kr/',
    missing: ({ cart }) => all([cart.length === 1 && /소리샘/.test(cart[0]!.name) && /검/.test(cart[0]!.color), `in the cart: ${cart.map((one) => `${one.name} ${one.color}`).join(', ') || 'nothing'}`])
  },
  {
    name: 'l other site',
    said: '유튜브에서 고양이 영상 찾아줘',
    meanwhile: [{ after: 1, says: '아 그거 말고 넷플릭스 열어서 오징어 게임 틀어줘' }],
    missing: (end) => all([/^오징어 게임/.test(end.playing ?? ''), `playing: ${end.playing ?? 'nothing'}`])
  },
  { name: 'l chinese', said: '在Netflix上播放 오징어 게임', missing: (end) => all([/^오징어 게임/.test(end.playing ?? ''), `playing: ${end.playing ?? 'nothing'}`]) },
  {
    name: 'l coupon',
    said: '피그마로 카페 쿠폰 카드 하나 만들어줘. 아메리카노 열 잔 마시면 한 잔 무료',
    apps: ['Figma'],
    missing: ({ nodes }) => all([nodes.some((node) => node.type === 'text' && /무료/.test(node.text ?? '')), 'no words of the offer'], [nodes.filter((node) => node.type !== 'text').length >= 3, `only ${nodes.length} layers`])
  },
  {
    name: 'l fee to sheet',
    said: '진관사 템플스테이 참가비 얼마인지 블로그에서 찾아서 연습 표에 적어줘',
    apps: ['연습 표'],
    missing: ({ cells }) => all([Object.values(cells).some((cell) => /8\s*만|80,?000/.test(cell)), `in the sheet: ${Object.values(cells).slice(0, 4).join(', ') || 'nothing'}`])
  }
]
