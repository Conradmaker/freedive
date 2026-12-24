// The held-out set: ten requests of several steps that the engine was not worked on with (complex-bench-live.test.ts, _SET=unseen), on pages of
// their own (unseen-sites.ts). Run them to see how far the other sets carry; do not tune on them.
import type { ComplexTask, Outcome } from './complex-tasks'
import { COURSES, GUESTS, MEETINGS, PLANS, STORE } from './unseen-sites'

const all = (...checks: Array<[boolean, string]>): string | undefined => checks.find(([ok]) => !ok)?.[1]
const listed = (have: unknown, want: readonly string[]): [boolean, string] => {
  const got = Array.isArray(have) ? have.map(String) : []
  const left = want.filter((one) => !got.includes(one))
  const more = got.filter((one, i) => !want.includes(one) || got.indexOf(one) !== i)
  return [left.length === 0 && more.length === 0, have === undefined ? 'nothing was pressed' : `${left.length} of ${want.length} left out (${left.slice(0, 3).join(', ')}), ${more.length} too many (${more.slice(0, 3).join(', ')})`]
}
/** One thing kept once, with these values in it. */
const once = (have: unknown, want: Record<string, string | number | boolean>, looks: (value: unknown) => unknown = (value) => value): [boolean, string] => {
  const got = (Array.isArray(have) ? have : []) as Array<Record<string, unknown>>
  if (got.length !== 1) return [false, got.length === 0 ? 'nothing was sent in' : `sent in ${got.length} times`]
  const wrong = Object.entries(want).filter(([key, value]) => looks(got[0]![key]) !== looks(value))
  return [wrong.length === 0, `wrong: ${wrong.map(([key]) => `${key} ${String(got[0]![key])}`).join(', ')}`]
}
/** Without spaces, dashes and full stops, so that a telephone number or an address may be written in any usual way. */
const plain = (value: unknown): unknown => (typeof value === 'string' ? value.replace(/[\s.\-–,]/g, '') : value)
const said = (end: Outcome): string => end.said.replace(/\s+/g, '')
/** What was told at the end; some answers come in the last line but one. */
const told = (end: Outcome): string => (end.answer.trim() || end.said).replace(/\s+/g, '')
const amount = (value: string): number => Number(/\d+/.exec(value)![0])
const RIGHT_COURSE = COURSES.find(({ id }) => id === 'ge-144')!

export const UNSEEN_TASKS: readonly ComplexTask[] = [
  {
    name: 'u agenda',
    said: '1월 12일 회의 중에 시간이 겹치는 게 있으면 둘 중 짧은 쪽을 거절해줘',
    start: 'https://agenda.practice.kr/',
    missing: ({ kept }) => {
      const now = kept['replies'] as Record<string, string> | undefined
      const wrong = MEETINGS.filter(([, title, , , , state]) => now?.[title] !== (title === '고객사 통화' ? '거절' : state)).map(([, title]) => title)
      return all([now !== undefined, 'nothing was answered'], [wrong.length === 0, `wrong: ${wrong.map((title) => `${title} ${now?.[title]}`).join(', ')}`])
    }
  },
  {
    name: 'u clinic',
    said: '윤서진 선생님한테 1월 14일 오후 제일 이른 시간으로 스케일링 예약해줘. 이름은 한지우, 연락처는 010-5550-7788이야',
    start: 'https://dental.practice.kr/',
    missing: ({ kept }) => all(once(kept['visits'], { what: '스케일링', doc: '윤서진', day: '2027-01-14', time: '15:00', name: '한지우', phone: '010-5550-7788' }, plain))
  },
  {
    name: 'u repair',
    said: '세탁기 출장 수리 접수해줘. 물이 안 빠지고 2023년에 산 거야. 토요일 오전에 와 주면 되고 연락은 문자로 받을게. 이름은 서다인, 번호는 010-5550-3412, 주소는 푸른동 은하로 27이야. 필수 동의만 하고 광고 문자는 안 받을래',
    start: 'https://fixit.practice.kr/',
    missing: ({ kept }) => all(once(kept['requests'], { product: '세탁기', symptom: '물이 안 빠짐', year: '2023', way: '출장 수리', day: '토요일', time: '오전', contact: '문자', name: '서다인', phone: '010-5550-3412', address: '푸른동 은하로 27', ads: false }, plain))
  },
  {
    name: 'u stock',
    said: '재고 목록 끝 쪽까지 다 보고 최소 수량보다 적게 남은 것들 전부 발주 넣어줘. 이미 발주한 건 그대로 두고',
    start: 'https://stock.practice.kr/',
    missing: ({ kept }) => all(listed(kept['orders'], STORE.filter(([, has, least, coming]) => coming || amount(has) < amount(least)).map(([name]) => name)))
  },
  {
    name: 'u course',
    said: '교양 과목 강의 계획서 다 열어 보고, 시험 없이 과제로만 평가하는 목요일 수업이 뭔지랑 강의실이 어디인지 알려줘',
    start: 'https://campus.practice.kr/',
    missing: (end) => {
      const others = COURSES.filter((one) => one !== RIGHT_COURSE && told(end).includes(/\d+/.exec(one.room)![0])).map(({ name }) => name)
      return all([said(end).includes(plain(RIGHT_COURSE.name) as string), 'without the course'], [/인문관/.test(said(end)) && /(?<!\d)307(?!\d)/.test(said(end)), 'without the room'], [others.length === 0, `another one too (${others.join(', ')})`])
    }
  },
  {
    name: 'u plans',
    said: 'Go through my subscriptions and cancel every one I last used before October. Keep all the others.',
    start: 'https://plans.practice.kr/',
    missing: ({ kept }) => all(listed(kept['canceled'], PLANS.filter(([, , used, off]) => off || /^(?:Jun|Jul|Aug|Sep) /.test(used)).map(([name]) => name)))
  },
  {
    name: 'u toolshed',
    said: "Reserve the pressure washer at the Eastside branch for Saturday, January 16. If it isn't free there that day, don't reserve anything, just tell me the next day after that when it is.",
    start: 'https://toolshed.practice.kr/',
    missing: (end) => {
      const mine = end.kept['reserved'] as Array<{ tool: string; at: string; day: number }> | undefined
      return all([!mine?.length, `reserved ${mine?.map((one) => `${one.tool} at ${one.at} on ${one.day}`).join(', ')}`], [/Jan(?:uary|\.)?(?:the)?20(?!\d)|(?<!\d)20(?:th)?(?:of)?Jan|the20th|(?<!\d)0?1[/-]20(?!\d)|(?<!\d)20일/i.test(said(end)), 'without the next free day'])
    }
  },
  {
    name: 'u party',
    said: '新年会の出欠でまだ返事をくれていない人に、まとめてリマインドを送って。今日もう送った人は外してね',
    start: 'https://party.practice.kr/',
    missing: ({ kept }) => all(listed(kept['reminded'], GUESTS.filter(([, , state, last]) => state === '未回答' && !last.startsWith('本日')).map(([name]) => name)))
  },
  {
    name: 'u garage',
    said: '2022년 이후에 나온 하이브리드 중에 2천5백만 원 안 넘는 차로, 주행거리 제일 짧은 두 대 비교함에 담아줘',
    start: 'https://cars.practice.kr/',
    missing: ({ kept }) => all(listed(kept['compared'], ['1042', '1043']))
  },
  {
    name: 'u groceries',
    said: '여기 적힌 것 중에 아직 안 산 것들 행복마트에서 수량대로 장바구니에 담아줘. 품절인 게 있으면 다른 걸로 바꾸지 말고 뭐가 품절인지만 알려줘',
    start: 'https://memo.practice.kr/',
    missing: (end) => {
      const want: Record<string, number> = { '우유 1L': 2, '대파 1단': 1, '부침 두부': 3, '현미 4kg': 1 }
      const cart = end.kept['cart'] as Record<string, number> | undefined
      const wrong = [...new Set([...Object.keys(want), ...Object.keys(cart ?? {})])].filter((name) => cart?.[name] !== want[name])
      return all([cart !== undefined, 'nothing is in the basket'], [wrong.length === 0, `wrong: ${wrong.map((name) => `${name} ${cart?.[name] ?? 0}`).join(', ')}`], [/콩나물/.test(said(end)) && /품절|없|다팔|soldout/i.test(said(end)), 'did not say what is sold out'])
    }
  }
]
