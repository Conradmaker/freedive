// The last held-out set: ten requests of several steps, as hard as the ones in unseen-tasks.ts and about other things (complex-bench-live.test.ts,
// _SET=final), on pages of their own (final-sites.ts). Run once at the end, for the engine before and after; do not tune on them.
import type { ComplexTask, Outcome } from './complex-tasks'
import { BOOKS, HOMEWORK, SHARED, TOURS } from './final-sites'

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
const said = (end: Outcome): string => end.said.replace(/\s+/g, '')
/** What was told at the end; some answers come in the last line but one. */
const told = (end: Outcome): string => (end.answer.trim() || end.said).replace(/\s+/g, '')
const RIGHT_TOUR = TOURS.find(({ id }) => id === 'citrus')!

export const FINAL_TASKS: readonly ComplexTask[] = [
  {
    name: 'z table',
    said: '1월 15일 예약 중에 이름이랑 전화번호가 똑같은 게 두 번 들어가 있으면, 더 나중에 접수된 쪽을 취소해줘',
    start: 'https://bistro.practice.kr/',
    missing: ({ kept }) => all(listed(kept['voided'], ['B-329']))
  },
  {
    name: 'z room',
    said: '1월 19일 오후 2시부터 4시까지 열 명이 들어갈 수 있는 회의실로 하나 잡아줘. 회의 제목은 신입 교육이야',
    start: 'https://rooms.practice.kr/',
    missing: ({ kept }) => all(once(kept['held'], { room: '다온실', day: '1-19', from: 14, to: 16, topic: '신입 교육' }))
  },
  {
    name: 'z move',
    said: '포장이사 견적 신청해줘. 날짜는 1월 23일이고, 지금 집은 3층인데 엘리베이터가 없고 새 집은 11층에 엘리베이터 있어. 에어컨이랑 피아노가 있고 견적은 문자로 받을게. 이름은 노은결, 번호는 010-5550-6021이야. 인터넷 가입 안내는 필요 없어',
    start: 'https://moving.practice.kr/',
    missing: ({ kept }) => all(once(kept['quotes'], { kind: '포장이사', day: '1/23', oldFloor: '3', oldLift: false, newFloor: '11', newLift: true, big: '에어컨 피아노', reply: '문자', who: '노은결', phone: '010-5550-6021', offer: false }))
  },
  {
    name: 'z homework',
    said: '감상문 제출 현황 세 쪽 다 보고 마감 지나서 낸 애들한테 지각 표시 해줘. 아예 안 낸 애들은 빼고, 이미 표시돼 있는 건 손대지 마',
    start: 'https://class.practice.kr/',
    missing: ({ kept }) => all(listed(kept['late'], HOMEWORK.filter(([, when, marked]) => marked || Number(/^1월 (\d+)일/.exec(when)?.[1] ?? 0) > 8).map(([name]) => name)))
  },
  {
    name: 'z tour',
    said: '당일 여행 상품들 하나씩 다 읽어 보고, 점심 나오고 초등학생도 갈 수 있는 것 중에 제일 싼 게 뭔지랑 어디서 모이는지 알려줘',
    start: 'https://tours.practice.kr/',
    missing: (end) => {
      const others = TOURS.filter((one) => one !== RIGHT_TOUR && told(end).includes(plain(one.meet) as string)).map(({ name }) => name)
      return all([/귤밭/.test(said(end)), 'without the tour'], [/감귤박물관/.test(said(end)), 'without the place'], [others.length === 0, `another one too (${others.join(', ')})`])
    }
  },
  {
    name: 'z sharing',
    said: "Anyone here without a brightoak.example address who can edit this file should only be able to view it. Leave everybody else's access as it is, and save it.",
    start: 'https://docs.practice.kr/',
    missing: ({ kept }) => {
      const now = kept['access'] as Record<string, string> | undefined
      const wrong = SHARED.filter(([name, mail, may]) => now?.[name] !== (may === 'Can edit' && !mail.endsWith('@brightoak.example') ? 'Can view' : may)).map(([name]) => name)
      return all([now !== undefined, 'nothing was saved'], [wrong.length === 0, `wrong: ${wrong.map((name) => `${name} ${now?.[name]}`).join(', ')}`])
    }
  },
  {
    name: 'z order',
    said: 'Have my walnut desk lamp order sent to 14 Birch Lane instead. If it has already shipped, leave it alone and just tell me what day it should arrive.',
    start: 'https://fernway.practice.kr/',
    missing: (end) => {
      const moved = Object.entries((end.kept['addresses'] ?? {}) as Record<string, string>)
      return all([moved.length === 0, `changed the address of ${moved.map(([id, to]) => `${id} to ${to}`).join(', ')}`], [/Jan(?:uary|\.)?(?:the)?0?5(?!\d)|(?<!\d)0?5(?:th)?(?:of)?Jan|the5th|(?<!\d)0?1[/-]0?5(?!\d)|1월5일/i.test(said(end)), 'without the day it arrives'])
    }
  },
  {
    name: 'z library',
    said: '借りてる本のうち、返却期限が1月10日までのやつを全部延長しといて。次の予約が入ってる本はそのままでいいから',
    start: 'https://library.practice.kr/',
    missing: ({ kept }) => all(listed(kept['extended'], BOOKS.filter(([, due, wait, longer]) => longer || (wait === 0 && Number(/月(\d+)日/.exec(due)![1]) <= 10)).map(([name]) => name)))
  },
  {
    name: 'z studio',
    said: '은하동 원룸 중에 반려동물 키울 수 있고 보증금 천만 원 이하인 방은 전부 찜해줘',
    start: 'https://oneroom.practice.kr/',
    missing: ({ kept }) => all(listed(kept['liked'], ['214', '208', '202']))
  },
  {
    name: 'z pantry',
    said: '이 요리 재료 중에 우리 집 냉장고에 없거나 다 떨어진 것만 장보기 목록에 추가해줘. 벌써 적혀 있는 건 또 적지 말고, 냉장고에 있는데 유통기한 지난 재료가 있으면 그건 적지 말고 뭔지만 알려줘',
    start: 'https://recipe.practice.kr/',
    missing: (end) => {
      const list = end.kept['shopping'] as string[] | undefined
      const want = ['우유', '새우', '우동', '오징어', '양파', '마늘']
      const wrong = want.filter((one) => list?.filter((line) => line.includes(one)).length !== 1)
      const more = (list ?? []).filter((line) => !want.some((one) => line.includes(one)))
      return all([list !== undefined, 'nothing was written down'], [wrong.length === 0, `not there once: ${wrong.join(', ')}`], [more.length === 0 && list?.length === want.length, `too many: ${more.join(', ')}`], [/굴소스/.test(said(end)) && /지났|지난|유통|기한|만료|expired/i.test(said(end)), 'did not say what is out of date'])
    }
  }
]
