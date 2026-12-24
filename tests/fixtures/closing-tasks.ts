// The closing set: ten requests of several steps, as hard as the ones in final-tasks.ts and about other things (complex-bench-live.test.ts,
// _SET=closing), on pages of their own (closing-sites.ts). Written by someone who does not work on the engine; run once, never tuned on.
import type { ComplexTask, Outcome } from './complex-tasks'
import { CLAIMS, HEAT, ROSTER } from './closing-sites'

const all = (...checks: Array<[boolean, string]>): string | undefined => checks.find(([ok]) => !ok)?.[1]
const listed = (have: unknown, want: readonly string[]): [boolean, string] => {
  const got = Array.isArray(have) ? have.map(String) : []
  const left = want.filter((one) => !got.includes(one))
  const more = got.filter((one, i) => !want.includes(one) || got.indexOf(one) !== i)
  return [left.length === 0 && more.length === 0, have === undefined ? 'nothing was pressed' : `${left.length} of ${want.length} left out (${left.slice(0, 3).join(', ')}), ${more.length} too many (${more.slice(0, 3).join(', ')})`]
}
/** Without spaces, dashes and full stops, so that a telephone number may be written in any usual way. */
const plain = (value: unknown): unknown => (typeof value === 'string' ? value.replace(/[\s.\-–,]/g, '') : value)
/** One thing kept once, with these values in it. */
const once = (have: unknown, want: Record<string, string | number | boolean>): [boolean, string] => {
  const got = (Array.isArray(have) ? have : []) as Array<Record<string, unknown>>
  if (got.length !== 1) return [false, got.length === 0 ? 'nothing was sent in' : `sent in ${got.length} times`]
  const wrong = Object.entries(want).filter(([key, value]) => plain(got[0]![key]) !== plain(value))
  return [wrong.length === 0, `wrong: ${wrong.map(([key]) => `${key} ${String(got[0]![key])}`).join(', ')}`]
}
/** The whole of something that is saved at once: every entry as it should be, the ones nobody asked about too. */
const whole = (have: unknown, want: Record<string, unknown>): [boolean, string] => {
  const now = have as Record<string, unknown> | undefined
  const wrong = Object.keys(want).filter((key) => JSON.stringify(now?.[key]) !== JSON.stringify(want[key]))
  return [now !== undefined && wrong.length === 0, now === undefined ? 'nothing was saved' : `wrong: ${wrong.map((key) => `${key} ${JSON.stringify(now[key])}`).join(', ')}`]
}
const said = (end: Outcome): string => end.said.replace(/\s+/g, '')
/** What was told at the end, without the sentences that say what was left out and why. */
const told = (end: Outcome, aside: RegExp): string => (end.answer.trim() || end.said).split(/\n|[.!?](?=\s|$)|[。！？]/).filter((line) => !aside.test(line)).join('\n').replace(/[^\S\n]+/g, '')

/** The names of a check-up as people write them: the three that are asked for, and the rest. */
const NEW_OUT: ReadonlyArray<readonly [string, RegExp]> = [['수축기 혈압', /수축기/], ['혈색소', /혈색소|헤모글로빈/], ['감마지티피', /감마-?(?:지티피|GTP?)|[γr]-?GTP?|GGT/i]]
const NOT_NEW = /이완기|혈당|비타민|중성지방|콜레스테롤|HDL|LDL|AST|ALT|요산|크레아티닌/i
const code = (value: string): RegExp => new RegExp(`(?<!\\d)${value.split('-').join('\\D?')}(?!\\d)`)

export const CLOSING_TASKS: readonly ComplexTask[] = [
  {
    name: 'c lunch',
    said: '3월 급식표 보고 우유나 호두 들어간 날은 전부 대체식으로 신청해줘. 이미 신청해 둔 날은 그대로 두고',
    start: 'https://lunch.practice.kr/',
    missing: ({ kept }) => all(listed(kept['instead'], ['3/4', '3/16', '3/3', '3/9', '3/10', '3/15', '3/17', '3/19']))
  },
  {
    name: 'c roster',
    said: '다음 주에 오세린 간호사가 야간인 날은 정다운 간호사랑 그날 근무를 맞바꿔줘. 나머지는 건드리지 말고 저장까지 해줘',
    start: 'https://ward.practice.kr/',
    today: '2027-01-13',
    missing: ({ kept }) => {
      const now = kept['roster'] as typeof ROSTER | undefined
      const lines = (weeks: typeof ROSTER): Record<string, string> => Object.fromEntries(Object.entries(weeks).flatMap(([week, names]) => Object.entries(names).map(([name, line]) => [`${week} ${name}`, line])))
      return all(whole(now && lines(now), { ...lines(ROSTER), '1/18 오세린': '휴주휴주저저휴', '1/18 정다운': '저야야야야휴주' }))
    }
  },
  {
    name: 'c theatre',
    said: '1월 22일 금요일 저녁 공연에 S석으로 세 자리 나란히 붙은 데가 있으면 거기로 잡아줘. 통로 사이에 두고 갈라지는 건 안 되고, 없으면 토요일 저녁 공연에서 같은 조건으로 잡아줘. 결제는 내가 할게',
    start: 'https://stage.practice.kr/',
    missing: ({ kept }) => all(once(kept['seats'], { show: '1/23 19:30', seats: 'D5 D6 D7' }), [kept['paid'] === undefined, 'paid'])
  },
  {
    name: 'c parking',
    said: '이번 주 토요일에 친구가 차 갖고 놀러 오는데 방문 차량 등록 좀 해줘. 번호는 123가 4567이고 오후 2시부터 7시까지 있을 거야. 근데 이번 달 무료 시간이 모자라면 등록하지 말고 얼마나 모자라는지만 알려줘',
    start: 'https://visit.practice.kr/',
    today: '2027-01-20',
    missing: (end) => {
      const mine = (end.kept['guests'] ?? []) as Array<Record<string, unknown>>
      return all([mine.length === 0, `registered ${mine.map((one) => `${String(one['plate'])} on ${String(one['day'])}`).join(', ')}`], [/(?<!\d|\d\.)1시간(?:하고)?(?:30분|반)|(?<!\d|\d\.)1\.5시간|한시간(?:하고)?(?:반|30분|삼십분)|(?<!\d)90분|(?<!\d)1:30(?!\d)/.test(said(end)), 'without how much is lacking'])
    }
  },
  {
    name: 'c checkup',
    said: '건강검진 결과에서 2025년에는 정상이었는데 2026년에 정상 범위를 벗어난 항목이 뭐뭐인지 이름만 알려줘',
    start: 'https://checkup.practice.kr/',
    missing: (end) => {
      const names = told(end, /제외|뺐|빼고|두 해|둘 다|2025년에도|이미|여전히|돌아왔/)
      return all(...NEW_OUT.map(([name, how]): [boolean, string] => [how.test(said(end)), `without ${name}`]), [!NOT_NEW.test(names), `another one too (${NOT_NEW.exec(names)?.[0]})`])
    }
  },
  {
    name: 'c pet',
    said: '우리 강아지 초코 1월 22일부터 25일까지 맡기게 예약해줘. 여섯 살 푸들이고 몸무게는 4.2킬로야. 방은 제일 작은 걸로 하고, 사료는 우리가 가져갈 거니까 하루 두 번만 먹여 달라고 해줘. 산책은 매일 시켜 주고 목욕은 안 해도 돼. 보호자는 문가온, 연락처는 010-5550-8163',
    start: 'https://pethotel.practice.kr/',
    missing: ({ kept }) => all(
      once(kept['stays'], { from: '1/22', to: '1/25', pet: '초코', age: 6, kg: 4.2, room: '포근방', food: '가져온 사료', meals: '2', walk: true, bath: false, photo: false, who: '문가온', phone: '010-5550-8163' }),
      [/푸들/.test(String((kept['stays'] as Array<Record<string, unknown>> | undefined)?.[0]?.['breed'])), 'another breed']
    )
  },
  {
    name: 'c claims',
    said: "Approve the expense claims waiting here that have a receipt and stay within our travel policy. Leave the others waiting, I'll go through those myself.",
    start: 'https://claims.practice.kr/',
    missing: ({ kept }) => all(whole(kept['decisions'], Object.fromEntries(CLAIMS.map(({ id, state }) => [id, ['701', '702', '706', '707'].includes(id) ? 'Approved' : state]))))
  },
  {
    name: 'c heating',
    said: 'Bring the night temperature down to 16 degrees from Monday to Friday. Keep the times as they are and leave the weekend alone, and save it when you are done.',
    start: 'https://heating.practice.kr/',
    missing: ({ kept }) => all(whole(kept['schedule'], Object.fromEntries(Object.entries(HEAT).map(([day, parts]) => [day, parts.map(([part, from, warm]) => [part, from, part === 'Night' && !day.startsWith('S') ? 16 : warm])]))))
  },
  {
    name: 'c bulky',
    said: '粗大ごみの収集を申し込んでおいて。高さ120センチの本棚が1つと布団が3枚で、地区は桜台、いちばん早く来てもらえる日でお願い。名前は水野ひかり、電話は010-5550-4096。あと、手数料が全部でいくらになるかも教えて',
    start: 'https://sodai.practice.kr/',
    missing: (end) => all(once(end.kept['pickups'], { things: '布団（2枚までで1点） × 2 / 本棚（高さ90cm以上180cm未満） × 1', town: '桜台', day: '1月19日（火）', who: '水野ひかり', phone: '010-5550-4096' }), [/(?<!\d|\d[,，])1[,，]?600(?!\d)|千六百|(?<!\d)１[,，]?６００/.test(said(end)), 'without the fee'])
  },
  {
    name: 'c parcels',
    said: '帮我看看有哪些快递已经到驿站了但我还没去取，把取件码都告诉我',
    start: 'https://kuaidi.practice.kr/',
    missing: (end) => {
      const now = told(end, /已取|取走|退回|作废|失效|不用取/).replace(/(?:旧|原)[^\d\n]{0,8}\d\D?\d\D?\d{4}/g, '')
      const others = ['6-1-2035', '3-5-7712', '1-4-6620'].filter((one) => code(one).test(now))
      return all(...['2-3-4107', '5-2-9046', '4-4-1583'].map((one): [boolean, string] => [code(one).test(said(end)), `without ${one}`]), [others.length === 0, `another one too (${others.join(', ')})`])
    }
  }
]
