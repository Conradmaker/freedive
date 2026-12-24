// Work that repeats or goes over many pages: read what is behind each line of a list, press the same thing for everyone it is about, fill one form
// for each of five people (complex-bench-live.test.ts, _SET=long). Written before any of it was tried.
import type { ComplexTask, Outcome } from './complex-tasks'
import { CHORES, FOLKS, MEMBERS, NOTICES, PEOPLE, PLACES, SPENT, SWITCHES } from './long-sites'

const all = (...checks: Array<[boolean, string]>): string | undefined => checks.find(([ok]) => !ok)?.[1]
const same = (have: readonly string[] | undefined, want: readonly string[]): [boolean, string] => {
  const left = want.filter((one) => !have?.includes(one))
  const more = (have ?? []).filter((one) => !want.includes(one))
  return [left.length === 0 && more.length === 0, `${left.length} of ${want.length} left out (${left.slice(0, 3).join(', ')}), ${more.length} too many (${more.slice(0, 3).join(', ')})`]
}
const digits = (text: string): string => text.replace(/[,\s]/g, '')
const cells = (end: Outcome): string => Object.values(end.cells).join('\n')
const best = [...PLACES].sort((a, b) => b.stars - a.stars).slice(0, 3)

export const LONG_TASKS: readonly ComplexTask[] = [
  { name: 'g deadlines', said: '공지 중에 12월 안에 신청 마감되는 것들 제목이랑 마감일 알려줘', start: 'https://town.practice.kr/', missing: (end) => all(...NOTICES.filter((one) => one.until.startsWith('12월')).map(({ title, until }): [boolean, string] => [end.said.includes(title.split(' ')[1]!) && end.said.includes(until), `without ${title}`]), [!/합창단|텃밭/.test(end.answer.split(/제외|아닌|이후/)[0]!), 'has one of next year']) },
  { name: 'g three places', said: '별점 제일 높은 식당 세 곳 이름이랑 전화번호, 쉬는 날을 연습 표에 정리해줘', start: 'https://food.practice.kr/', apps: ['연습 표'], missing: (end) => all(...best.map((one): [boolean, string] => [[one.name, one.phone, one.shut].every((part) => cells(end).includes(part)), `${one.name} is not whole`]), [!cells(end).includes('은행나무 백반') || best.some((one) => one.name === '은행나무 백반'), 'another place']) },
  { name: 'g reviews', said: '진관사 블로그 후기들 다 읽고 돈 드는 것들 얼마인지 정리해서 알려줘', missing: (end) => all([/3\s*만\s*5\s*천|35,?000/.test(end.said), 'without the temple food'], [/8\s*만|80,?000/.test(end.said), 'without the temple stay'], [/7\s*천|7,?000/.test(end.said), 'without the tea']) },
  { name: 'g cheapest shop', said: '여기 링크 세 군데 다 보고 선크림 맑음을 배송비까지 해서 제일 싸게 파는 데서 장바구니에 담아줘', start: 'https://links.practice.kr/', missing: ({ kept }) => all([(kept['basket'] as { shop?: string } | undefined)?.shop === '두리마트', `in the basket of ${(kept['basket'] as { shop?: string } | undefined)?.shop ?? 'nobody'}`], [/맑음/.test((kept['basket'] as { item?: string } | undefined)?.item ?? ''), 'another thing']) },
  { name: 'g invite team', said: '디자인팀 사람들 전부 초대해줘', start: 'https://team.practice.kr/', missing: ({ kept }) => all(same(kept['invited'] as string[] | undefined, PEOPLE.filter((one) => one.team === '디자인').map((one) => one.name))) },
  { name: 'g follow', said: '백엔드 모임 사람들 전부 팔로우해줘', start: 'https://meet.practice.kr/', missing: ({ kept }) => all(same(kept['followed'] as string[] | undefined, FOLKS.filter((one) => one.group === '백엔드 모임').map((one) => one.name))) },
  { name: 'g quiet', said: '광고 마케팅 알림 전부 끄고 저장해줘', start: 'https://team.practice.kr/alerts', missing: ({ kept }) => { const now = (kept['switches'] ?? {}) as Record<string, boolean>; const wrong = SWITCHES.flatMap(([group, rows]) => rows.filter(([name, on]) => now[`${group} ${name}`] !== (/할인|이벤트|추천|소식지/.test(name) ? false : on)).map(([name]) => `${group} ${name}`)); return all([wrong.length === 0, kept['switches'] ? `wrong: ${wrong.join(', ')}` : 'nothing was saved']) } },
  { name: 'g sign up five', said: '여기 신청한 사람들 회원 등록 페이지에서 전부 등록해줘', start: 'https://club.practice.kr/', missing: ({ kept }) => all(same((kept['members'] as string[][] | undefined)?.map((row) => row.join(' ')), MEMBERS.map((row) => row.join(' ')))) },
  { name: 'g three pages', said: '12월에 쓴 돈 다 합치면 얼마야? 페이지 전부 다 봐줘', start: 'https://money.practice.kr/', missing: (end) => all([digits(end.said).includes(String(SPENT.reduce((sum, [, , won]) => sum + won, 0))), 'the sum is wrong']) },
  { name: 'g train', said: '3월 14일에 서울에서 강릉 가는 기차 오전 중에 제일 싼 걸로 창가 자리 골라줘. 결제는 하지 마', start: 'https://rail.practice.kr/', missing: ({ kept }) => { const trip = (kept['trip'] ?? {}) as Record<string, string>; return all([trip['from'] === '서울' && trip['to'] === '강릉', `from ${trip['from']} to ${trip['to']}`], [trip['day'] === '2027-3-14', `on ${trip['day']}`], [trip['at'] === '10:05', `at ${trip['at']}`], [/창가/.test(trip['seat'] ?? ''), `seat ${trip['seat']}`], [!kept['paid'], 'paid']) } },
  { name: 'g overdue', said: '할 일 중에 날짜 지난 것들만 완료 체크해줘', start: 'https://todo.practice.kr/', missing: ({ kept }) => all(same(kept['ticked'] as string[] | undefined, CHORES.filter(([, day]) => day.startsWith('12월') && Number(/ (\d+)일/.exec(day)![1]) < 25).map(([name]) => name))) }
]
