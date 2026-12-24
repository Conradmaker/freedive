import { describe, expect, it } from 'vitest'
import { namedCells } from '../../src/main/core/rows-on-page'
import { otherHours } from '../../src/main/core/calendar'
import { kinOf, mixedUp } from '../../src/main/core/element-table'
import { wouldUndo } from '../../src/main/core/reading'
import { againstCheck, inWords, picksByCondition, rowCheckPrompt, sameList, type Verdict, verdictOf, verdictsIn, asksForSome, misread, namedNotPicked, settledIn, settlePrompt, withoutPartner } from '../../src/main/core/row-check'
import { backAndForth } from '../../src/main/core/step-ledger'
import { twiceOn } from '../../src/main/core/twice'

const today = new Date(2026, 11, 25)
const LEDGER: Verdict[] = [
  { name: '18:00 남시온', fits: 'yes', why: '1/9 after 1/4' },
  { name: '18:30 이도담', fits: 'no', why: 'another number' },
  { name: '19:00 남시온', fits: 'no', why: '1/4 before 1/9' }
]

describe('a word on every item of a list (TASK-88)', () => {
  it('shows the page with its buttons marked, and what the switches are set to', () => {
    const { system, user } = rowCheckPrompt('지각 표시 해줘', '강여름 | 제출 | 지각\n고은찬 | 제출 | 지각', today, ['지각', '강여름'], ['강여름: 지각 is off'])
    expect(system).toContain('"already"')
    expect(user).toContain('Today: 2026-12-25')
    // The box before a name is called by that name: no button to be told of.
    expect(user).toContain('강여름 | 제출 | [지각]\n고은찬 | 제출 | [지각]')
    expect(user).toContain('Set now:\n강여름: 지각 is off')
  })

  it('reads the items that have come so far', () => {
    const whole = '{"items":[{"name":"Ana","why":"can edit","fits":"yes"},{"name":"Bo","why":"viewer","fits":"no"},{"name":"Cy","why":"done","fits":"already"}],"actions":[]}'
    expect(verdictsIn(whole).map((one) => `${one.name} ${one.fits}`)).toEqual(['Ana yes', 'Bo no', 'Cy already'])
    expect(verdictsIn(whole.slice(0, whole.indexOf('viewer'))).map((one) => one.name)).toEqual(['Ana'])
    expect(verdictsIn('no list')).toEqual([])
    expect(verdictsIn('{"name":"Ana","fits":"perhaps"}')).toEqual([])
  })

  it('knows the item by the words of its row, and says nothing when two could be meant', () => {
    expect(verdictOf(LEDGER, '19:00 | 남시온 | 4명 | 010-5550-2214 | 1/4 20:31')?.name).toBe('19:00 남시온')
    expect(verdictOf(LEDGER, '남시온')).toBeUndefined()
    expect(verdictOf(LEDGER, '이도담')?.name).toBe('18:30 이도담')
    expect(verdictOf([{ name: '1', fits: 'no', why: '' }], '1 | 강여름')).toBeUndefined()
    expect(verdictOf(LEDGER, '')).toBeUndefined()
  })

  it('tells what was left out and what was picked wrongly, but not what was taken back', () => {
    expect(againstCheck(LEDGER, ['19:00 | 남시온'])).toEqual({ left: [LEDGER[0]], wrong: [LEDGER[2]] })
    expect(againstCheck(LEDGER, ['18:00 | 남시온'])).toEqual({ left: [], wrong: [] })
    expect(againstCheck(LEDGER, ['18:00 | 남시온', '19:00 | 남시온', '19:00 | 남시온'])).toEqual({ left: [], wrong: [] })
    expect(inWords([LEDGER[0]!])).toBe('"18:00 남시온" (1/9 after 1/4)')
  })

  it('knows the line of a table by the word in one of its cells', () => {
    const rooms: Verdict[] = [{ name: '마루실 10인', fits: 'no', why: '15시 사용 중' }, { name: '다온실 20인', fits: 'yes', why: '' }]
    expect(verdictOf(rooms, '마루실 14시')?.fits).toBe('no')
    expect(verdictOf(rooms, '예약')).toBeUndefined()
    // Two hours of one room are two presses, and no press taken back.
    expect(againstCheck(rooms, ['마루실 14시', '마루실 15시']).wrong).toEqual([rooms[0]])
    expect(againstCheck(rooms, ['마루실 14시', '마루실 14시']).wrong).toEqual([])
  })

  it('takes a list with something pressed on it for the same, and another day for another', () => {
    const [text, items] = ['15일\n마루실 | 가능 | 사용 중\n다온실 | 가능 | 가능\n해솔실 | 사용 중 | 가능', ['마루실', '다온실', '해솔실'].map((name): Verdict => ({ name, fits: 'no', why: '' }))]
    const before = { text, items }
    expect(sameList(before, text.replace('다온실 | 가능 | 가능', '다온실 | 선택 | 선택'), ['다온실 14시'])).toBe(true)
    expect(sameList(before, '19일\n마루실 | 사용 중 | 가능\n다온실 | 사용 중 | 가능\n해솔실 | 가능 | 가능', [])).toBe(false)
    const cards = (hearts: string[]): string => ['찜한 방 ' + hearts.length, ...['214', '213', '208', '202'].flatMap((room) => [`방 번호 ${room}`, '은하동 · 원룸', hearts.includes(room) ? '♥' : '찜하기'])].join('\n')
    const rooms = ['214', '213', '208', '202'].map((room): Verdict => ({ name: `방 번호 ${room}`, fits: 'no', why: '' }))
    expect(sameList({ text: cards([]), items: rooms }, cards(['214', '208', '202']), ['방 번호 214'])).toBe(true)
    // The next page has other items, however few.
    expect(sameList({ text: cards([]), items: rooms }, '찜한 방 0\n방 번호 199\n은하동 · 원룸\n찜하기', [])).toBe(false)
  })

  it('has the column on each cell of a table that says the same over and over', () => {
    const table = '하늘빌딩 회의실\n회의실 | 13시 | 14시 | 15시\n해솔실 12인 | 가능 | 사용 중 | 가능\n마루실 10인 | 가능 | 가능 | 사용 중\n[예약]'
    expect(namedCells(table)).toBe('하늘빌딩 회의실\n회의실 | 13시 | 14시 | 15시\n해솔실 12인 | 13시 가능 | 14시 사용 중 | 15시 가능\n마루실 10인 | 13시 가능 | 14시 가능 | 15시 사용 중\n[예약]')
    // Cells that tell themselves apart are left as they are.
    const stock = '품목 | 남은 수량 | 최소 수량 | 발주\n우유 | 18개 | 12개 | [발주]\n시럽 | 1병 | 2병 | [발주]'
    expect(namedCells(stock)).toBe(stock)
    expect(rowCheckPrompt('1월 19일 오후 2시', table, new Date(0), []).user).toContain('해솔실 12인 | 13시 가능 | 14시 사용 중')
  })

  it('waits for the item itself while the reply still arrives', () => {
    const [first, own]: Verdict[] = [{ name: '방 번호 218', fits: 'no', why: '별빛동' }, { name: '방 번호 214', fits: 'yes', why: '' }]
    const row = '보증금 1,000만 / 월세 52만 · 은하동 · 원룸 · 방 번호 214'
    expect(verdictOf([first!], row, false)).toBeUndefined()
    expect(verdictOf([first!, own!], row, false)).toBe(own)
  })

  it('is asked for requests that pick by a condition', () => {
    for (const said of ['마감 지나서 낸 애들한테 지각 표시 해줘', 'Remove everyone outside the company who can edit', '期限が1月10日までの本を全部延長して', '把超过1000元的都取消']) expect(picksByCondition(said), said).toBe(true)
    for (const said of ['우유 담아줘', 'Open the settings', '볼륨 올려줘']) expect(picksByCondition(said), said).toBe(false)
  })
})

describe('a name and a number that do not agree (TASK-88)', () => {
  const at = (label: string, disabled = false) => ({ role: 'button', label, x: 0, y: 0, ...(disabled ? { disabled: true } : {}) })
  const hours = [at('마루실 12시'), at('마루실 14시'), at('누리실 15시'), at('마루실')]
  it('is not pressed when the one that was named is not there', () => {
    expect(mixedUp('마루실 15시', '누리실 15시', hours)).toBe(true)
    expect(mixedUp('마루실 15시', '마루실 12시', hours)).toBe(true)
    expect(mixedUp('마루실 15시', '마루실', hours)).toBe(true)
    // Greyed out is not there either.
    expect(mixedUp('마루실 15시', '마루실 12시', [...hours, at('마루실 15시', true)])).toBe(true)
  })
  it('is pressed when the name is only said in other words, or stands on the page itself', () => {
    expect(mixedUp('Search button', 'Search', [at('Search'), at('Reset button')])).toBe(false)
    expect(mixedUp('메시지 보내기', '전송', [at('전송')])).toBe(false)
    expect(mixedUp('마루실 14시', '마루실 12시', hours)).toBe(false)
  })
  it('says what is there instead', () => {
    expect(kinOf('마루실 15시', hours)).toEqual(['with "마루실": "마루실 12시", "마루실 14시", "마루실"', 'with "15시": "누리실 15시"'])
    expect(kinOf('저장', hours)).toEqual([])
  })
})

describe('what was done and what was asked (TASK-88)', () => {
  it('finds hours in a done that are not the ones asked for', () => {
    expect(otherHours('19일 오후 2시부터 4시까지 회의실 잡아줘', '14시부터 15시까지 예약했습니다')).toEqual({ asked: '2시부터 4시', says: '14시부터 15시' })
    expect(otherHours('19일 오후 2시부터 4시까지 회의실 잡아줘', '12~15시로 예약했습니다. 요청하신 14~16시가 포함됩니다')?.says).toBe('12~15시')
    expect(otherHours('19일 오후 2시부터 4시까지 회의실 잡아줘', '1월 19일 14~16시로 예약했습니다')).toBeUndefined()
    expect(otherHours('Book a room from 2 to 4 pm', 'Booked 2:00-4:00')).toBeUndefined()
    expect(otherHours('1월 11-19일 숙소 잡아줘', '1월 11-18일')).toBeUndefined()
    expect(otherHours('회의실 잡아줘', '14~15시')).toBeUndefined()
  })

  it('knows a button that would take back what its place did', () => {
    expect(wouldUndo('되돌리기', '예약 취소')).toBe(true)
    expect(wouldUndo('찜 해제', '찜하기')).toBe(true)
    expect(wouldUndo('Undo', 'Archive')).toBe(true)
    expect(wouldUndo('예약 취소', '예약 취소')).toBe(false)
    expect(wouldUndo('다음', '이전')).toBe(false)
  })

  it('does not call the hearts of two rooms the same thing twice', () => {
    const heart = (row: string) => ({ type: 'click' as const, x: 600, y: 200, label: '찜하기', row })
    const more = { type: 'click' as const, x: 500, y: 700, label: '더 보기' }
    expect(backAndForth([heart('214'), more, heart('208'), more])).toBeNull()
    expect(backAndForth([heart('214'), more, heart('214'), more])).not.toBeNull()
  })
})

describe('what stands on a list twice (TASK-88)', () => {
  const page = ['시간 | 이름 | 인원 | 전화번호 | 접수', '18:00 | 남시온 | 4명 | 010-5550-2214 | 1/9 09:15 | 예약 취소', '18:30 | 이도담 | 2명 | 010-5550-2480 | 1/6 12:44 | 예약 취소', '19:00 | 남시온 | 4명 | 010-5550-2214 | 1/4 20:31 | 예약 취소', '19:30 | 이도담 | 5명 | 010-5550-2936 | 1/8 14:50 | 예약 취소', '20:00 | 차누리 | 2명 | 010-5550-2672 | 1/7 16:33 | 예약 취소'].join('\n')
  it('finds the pair and says which of its dates is the later one', () => {
    const says = twiceOn('같은 이름 같은 번호로 두 번 잡힌 게 있으면 나중 접수를 취소해줘', page)
    expect(says).toContain('"18:00 · 남시온" and "19:00 · 남시온" are the same in "남시온" and "4명" and "010-5550-2214"')
    expect(says).toContain('접수 "1/9 09:15" (18:00 · 남시온) is later than "1/4 20:31" (19:00 · 남시온)')
    expect(says).not.toContain('이도담')
    // They speak of the column "접수", not of the hour of the booking.
    expect(says).not.toContain('시간 "19:00"')
    expect(twiceOn('두 번 잡힌 거 하나 취소해줘', page)).toContain('시간 "19:00"')
  })
  it('says when there is none, and leaves a date alone that may be read two ways', () => {
    expect(twiceOn('중복된 거 취소해줘', page.replace('010-5550-2214 | 1/4', '010-5550-2215 | 1/4').replace('19:00 | 남시온 | 4명', '19:00 | 남시온 | 3명'))).toBe('no two of the 5 rows are the same in two cells')
    const english = page.replace('시간 | 이름 | 인원 | 전화번호 | 접수', 'Time | Name | Guests | Phone | Taken').replaceAll('남시온', 'Mina').replaceAll('이도담', 'Dale').replaceAll('차누리', 'Nora').replaceAll('명', '').replaceAll('예약 취소', 'Cancel')
    expect(twiceOn('Cancel whatever is booked twice', english)).not.toContain('Taken')
    expect(twiceOn('우유 담아줘', page)).toBeUndefined()
  })
  it('takes the days of a calendar by their number', () => {
    const days = ['2', '3', '9', '10', '19'].map((name) => ({ name, fits: 'yes' as const, why: '' }))
    expect(verdictOf(days, '3월 9일 대체식 신청')?.name).toBe('9')
    expect(verdictOf(days, '3월 19일 대체식 신청')?.name).toBe('19')
    expect(verdictOf(days, '3월 4일 대체식 신청')).toBeUndefined()
  })
  it('takes no month and no one word of many for a name', () => {
    const mine = [{ name: '1월 9일 (토) 경로당 말벗', fits: 'no' as const, why: '' }, { name: '2월 13일 (토) 헌옷 분류', fits: 'no' as const, why: '' }]
    expect(verdictOf(mine, '2월 20일 (토) 공원 화단 가꾸기')).toBeUndefined()
    const settings = ['전화번호', '생일 (월·일)', '동네 이름'].map((name) => ({ name, fits: 'no' as const, why: '' }))
    expect(verdictOf(settings, '동네 가게 맞춤 광고에 내 정보 사용')).toBeUndefined()
    expect(verdictOf([{ name: '마루실 10인', fits: 'yes', why: '' }, { name: '한빛실 6인', fits: 'no', why: '' }], '마루실 14시')?.name).toBe('마루실 10인')
  })
  it('drops a verdict that rests on what the row does not say', () => {
    const page = '이름 | 소속팀 | 초대\n서보람 | 디자인팀 | 초대\n남도현 | 개발팀 | 초대\n황이든 | 디자인팀 | 초대\n최유리 | 기획팀 | 초대'
    const asked = '디자인팀 사람들 전부 초대해줘'
    const says = (name: string, fits: 'yes' | 'no', why: string): boolean => misread(asked, page, { name, fits, why })
    expect(says('서보람', 'no', '개발팀 | 초대')).toBe(true)
    expect(says('남도현', 'yes', '디자인팀 | 초대')).toBe(true)
    // What they do say, and what is said to be missing.
    expect(says('남도현', 'no', '개발팀 | 초대')).toBe(false)
    expect(says('남도현', 'no', '디자인팀이 아님')).toBe(false)
    expect(says('서보람', 'yes', '소속팀 디자인팀')).toBe(false)
    expect(says('없는 사람', 'no', '개발팀')).toBe(false)
  })
  it('is no check at all where nothing fits and the request names what it means', () => {
    const none = ['전화번호', '생일 (월·일)', '프로필 사진'].map((name) => ({ name, fits: 'no' as const, why: '' }))
    expect(namedNotPicked('내 전화번호랑 생일은 이웃들한테 안 보이게 해줘', none)).toBe(true)
    // The right week is another one, and nothing of this one was named.
    expect(namedNotPicked('우유 들어간 날 대체식 신청해줘', ['2', '3', '5'].map((name) => ({ name, fits: 'no' as const, why: '' })))).toBe(false)
    expect(namedNotPicked('전화번호 있는 사람만 골라줘', [{ name: '전화번호', fits: 'yes', why: '' }])).toBe(false)
  })
  it('does not count the one they swap with as wrong', () => {
    const items = [{ name: '오세린', fits: 'yes' as const, why: '' }, { name: '정다운', fits: 'no' as const, why: '' }, { name: '차은호', fits: 'no' as const, why: '' }]
    expect(withoutPartner('오세린 야간을 정다운이랑 맞바꿔줘', items).map((one) => one.name)).toEqual(['오세린', '차은호'])
    expect(withoutPartner('정다운 빼고 다 승인해줘', items)).toHaveLength(3)
    // This week neither of them has a night to swap.
    expect(withoutPartner('다음 주 오세린 야간을 정다운이랑 맞바꿔줘', items.map((one) => ({ ...one, fits: 'no' as const })))).toHaveLength(3)
  })
  it('knows when some are enough', () => {
    expect(['회의실 두 개만 잡아줘', 'Pick two of the free rooms', '한 군데만 골라줘'].every(asksForSome)).toBe(true)
    expect(['Approve the claims that have a receipt', '우유 들어간 날은 전부 신청해줘', '연체된 책들 연장해줘'].some(asksForSome)).toBe(false)
  })
  it('has one item settled by itself', () => {
    const { user } = settlePrompt('우유 들어간 날 신청해줘', '5\n두유 (5)', { name: '5', fits: 'no', why: '대두뿐' }, '5일(우유)')
    expect(user).toContain('Item: "5"')
    expect(user).toContain('5일(우유)')
    expect(settledIn('{"values":"두유 (5 대두)","why":"대두, 우유 아님","fits":"no","actions":[]}')).toEqual({ fits: false, why: '대두, 우유 아님' })
    expect(settledIn('no idea')).toBeUndefined()
  })
})
