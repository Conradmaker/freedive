// The blind set: ten requests of several steps on pages of their own (blind-sites.ts). Written by someone who has not looked at the engine;
// run once, never tuned on.
import type { ComplexTask, Outcome } from './complex-tasks'
import { ADS, SHOWN } from './blind-sites'

const all = (...checks: Array<[boolean, string]>): string | undefined => checks.find(([ok]) => !ok)?.[1]
/** Without spaces, dashes and full stops, so that a telephone number may be written in any usual way. */
const plain = (value: unknown): unknown => (typeof value === 'string' ? value.replace(/[\s.\-–,]/g, '') : value)
/** One thing kept once, with these values in it. */
const once = (have: unknown, want: Record<string, string>): [boolean, string] => {
  const got = (Array.isArray(have) ? have : []) as Array<Record<string, unknown>>
  if (got.length !== 1) return [false, got.length === 0 ? 'nothing was sent in' : `sent in ${got.length} times`]
  const wrong = Object.entries(want).filter(([key, value]) => plain(got[0]![key]) !== plain(value))
  return [wrong.length === 0, `wrong: ${wrong.map(([key]) => `${key} ${String(got[0]![key])}`).join(', ')}`]
}
const said = (end: Outcome): string => end.said.replace(/\s+/g, '')
/** What was told at the end, without the sentences that say what was left out and why. */
const told = (end: Outcome, aside: RegExp): string => (end.answer.trim() || end.said).split(/\n|[.!?](?=\s|$)|[。！？]/).filter((line) => !aside.test(line)).join('\n').replace(/[^\S\n]+/g, '')
const first = (have: unknown): Record<string, unknown> => ((have as Array<Record<string, unknown>> | undefined)?.[0] ?? {})

export const BLIND_TASKS: readonly ComplexTask[] = [
  {
    name: 'b volunteer',
    said: '2월 토요일 오전 봉사 중에 중학생도 갈 수 있고 자리 남은 걸로, 제일 빠른 날 하나만 신청해줘. 이미 다른 봉사 잡혀 있는 날은 빼고. 참여자는 남하준이고 보호자 연락처는 010-5550-2274야',
    start: 'https://bongsa.practice.kr/',
    today: '2027-01-22',
    missing: ({ kept }) => all(once(kept['applied'], { id: 'v7', who: '남하준', phone: '010-5550-2274' }))
  },
  {
    name: 'b note',
    said: '산악회에서 이번 주 일요일 간식 당번한테 쪽지 좀 보내줘. 모이는 시간이랑 장소가 바뀌었으니까 바뀐 대로 적어서 늦지 말라고',
    start: 'https://sanbo.practice.kr/',
    today: '2027-01-20',
    missing: ({ kept }) => {
      const text = String(first(kept['notes'])['text'] ?? '').replace(/\s+/g, '')
      return all(once(kept['notes'], { to: '표도윤' }), [/(?<!\d)0?8(?:시(?:30분|반)|:30)|여덟시(?:반|삼십분)/.test(text), 'without the new time'], [/약수터/.test(text), 'without the new place'])
    }
  },
  {
    name: 'b swim',
    said: '아내랑 둘이 평일 저녁 수영반을 3개월 다니려고 해. 센터 세 곳 중에 어디가 제일 싸고 둘이 합쳐 얼마인지 알려줘. 사물함은 안 쓸 거야',
    start: 'https://pool.practice.kr/',
    missing: (end) => all([/누리/.test(said(end)), 'without the centre'], [/(?<!\d)33만(?!\d|[1-9]천)|(?<![\d,])330,?000/.test(said(end)), 'without the sum'], [!/(가람|다온)(?:체육센터|문화센터)?(?:가|이|으로)?(?:제일|가장)(?:싸|싼|저렴)(?!보)/.test(told(end, /지만|보이|없/)), 'names another as cheapest'])
  },
  {
    name: 'b shoes',
    said: '지난주에 받은 회색 러닝화 270으로 교환 신청해줘. 같은 색 270이 없으면 다른 색으로 바꾸거나 반품하지 말고 그냥 두고, 왜 안 되는지만 알려줘',
    start: 'https://sinbal.practice.kr/',
    today: '2027-01-22',
    missing: (end) => all([((end.kept['claims'] ?? []) as unknown[]).length === 0, `asked for ${String(first(end.kept['claims'])['kind'])} ${String(first(end.kept['claims'])['option'])}`], [/품절|매진|소진|재고(?:가|는)?(?:전혀)?(?:없|0|다떨)|270(?:mm|사이즈)?(?:가|는|은)?(?:지금|현재)?(?:없|안남)/.test(said(end)), 'without why'])
  },
  {
    name: 'b privacy',
    said: '이웃 앱에서 내 전화번호랑 생일은 이웃들한테 안 보이게 해줘. 그리고 동네 가게가 내 정보로 광고 보내는 것도 꺼줘. 다른 설정은 건드리지 말고 저장까지 해',
    start: 'https://ieut.practice.kr/',
    missing: ({ kept }) => {
      const shown = kept['shown'] as typeof SHOWN | undefined
      const ads = kept['ads'] as typeof ADS | undefined
      if (!shown || !ads) return !shown ? 'who sees what was not saved' : 'the advertising choice was not saved'
      return all([shown.phone === 'me' && shown.birthday === 'me', `phone ${shown.phone}, birthday ${shown.birthday}`], [shown.town === SHOWN.town && shown.job === SHOWN.job && (shown.year === SHOWN.year || shown.year === 'me'), 'changed another field'], [!ads.tailored, 'advertising still on'], [ads.news === ADS.news && ads.comments === ADS.comments, 'changed a notification'])
    }
  },
  {
    name: 'b budget',
    said: 'Set up a one-hour "Budget review" next week with Priya Nandal and Tom Reyes, at the earliest time between 1 and 5 pm when the three of us are all free. Count tentative entries as busy, and book a room that fits us.',
    start: 'https://meetcal.practice.kr/',
    today: '2027-01-22',
    missing: ({ kept }) => {
      const one = first(kept['events'])
      return all(once(kept['events'], { day: '2027-01-27', start: '13:30', length: '60', room: 'Cedar' }), [/^["'“]?budget review["'”]?$/i.test(String(one['title']).trim()), `titled ${String(one['title'])}`], [String(one['people']) === 'Priya Nandal, Tom Reyes', `invited ${String(one['people'])}`])
    }
  },
  {
    name: 'b paper',
    said: "Put our printed daily paper on hold for the family holiday. No delivery from the day we leave, and have it start again the morning after we're back. Don't touch the magazine or the digital edition.",
    start: 'https://homebase.practice.kr/',
    today: '2027-01-22',
    missing: ({ kept }) => all(once(kept['holds'], { what: 'Print daily', from: '2027-02-06', back: '2027-02-15' }))
  },
  {
    name: 'b refills',
    said: "Order repeats for any of my medicines that will run out before 10 February. If one of those has no repeats left, don't order it, just tell me which. Leave alone anything that's already on order.",
    start: 'https://rx.practice.kr/',
    today: '2027-01-25',
    missing: (end) => {
      const got = ((end.kept['orders'] ?? []) as string[]).slice().sort()
      return all([got.join(', ') === 'Amlorine 5 mg, Metrovan 500 mg', got.length === 0 ? 'nothing was ordered' : `ordered ${got.join(', ')}`], [/dormiquel/i.test(end.said), 'without the one that has no repeats'])
    }
  },
  {
    name: 'b bus',
    said: '1月29日の金曜に市民病院へ行くんだけど、さくら団地からバスで10時15分までに着くには、遅くとも何時のに乗ればいい？乗り換えがあるならその時刻も教えて',
    start: 'https://bus.practice.kr/',
    missing: (end) => {
      const text = said(end).replace(/：/g, ':').replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0))
      const last = told(end, /火|木|運行|運休|間に合|遅/).replace(/：/g, ':')
      return all([/(?<!\d)0?9(?::12|時12分)/.test(text), 'without when to get on'], [/(?<!\d)0?9(?::40|時40分)/.test(text), 'without the change'], [!/(?<!\d)9(?::20|:30|時20分|時30分|時半)(?:発)?(?:の)?(?:バス)?に乗/.test(last), 'says to take a later one'])
    }
  },
  {
    name: 'b order',
    said: '按群里今天大家的留言把明天的午餐订了，每人一份，我自己要咖喱鸡饭。按群里说的时间送，有忌口的写在备注里，选货到付款',
    start: 'https://wucan.practice.kr/',
    today: '2027-01-21',
    missing: ({ kept }) => {
      const one = first(kept['orders'])
      const items = String(one['items'] ?? '').split('、').sort().join('、')
      const want = ['香菇鸡肉饭×2', '牛肉面×1', '番茄鸡蛋面×1', '咖喱鸡饭×1'].sort().join('、')
      return all(once(kept['orders'], { time: '12:00', pay: '货到付款' }), [items === want, `ordered ${items}`], [/香菜|芫荽/.test(String(one['memo'])), 'without the note'])
    }
  }
]
