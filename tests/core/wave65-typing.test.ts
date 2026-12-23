import { describe, expect, it } from 'vitest'
import { besideNamed, closeUpArea, dateFromNowhere, endedWithReturn, notOffered, notPressed, onlyClosed, orderNow, readOffPicture, setsTo } from '../../src/main/core/typing-checks'

describe('setsTo: the field is to read exactly this', () => {
  it.each([
    ['In the note “Office move”, change Status to Archived. In the note “Supplier audit”, change the title to Harbor list.', 'Archived'],
    ['change the title to Harbor list', 'Harbor list'],
    ['Change the title to Harbor list. After that, add a tag.', 'Harbor list'],
    ['제목을 분기 보고로 바꿔 줘', '분기 보고'],
    ['상태를 "보관됨"으로 변경해', '보관됨'],
    ['タイトルを「秋の旅行」に変更して', '秋の旅行'],
    ['把标题改为秋季旅行', '秋季旅行'],
    ['शीर्षक को यात्रा में बदल दो', 'यात्रा']
  ])('%s → %s', (request, text) => expect(setsTo(request, text)).toBe(true))

  it.each([
    ['type hello in the search box', 'hello'],
    ['add Harbor list to the end of the title', 'Harbor list'],
    ['change the seats to 39', '3'],
    ['change the meeting with Mina and write hello', 'hello'],
    ['메모 끝에 우유로 추가해 줘', '우유'],
    ['change the title', ' ']
  ])('not: %s → %s', (request, text) => expect(setsTo(request, text)).toBe(false))
})

describe('notPressed: a button the request names', () => {
  it.each([
    ['type it into the Code field and press Submit once.', ['Truck', 'Submit'], 'Submit'],
    ['코드를 넣고 제출 버튼을 눌러 줘', ['제출', '취소'], '제출'],
    ['コードを入力して「送信」を押して', ['送信'], '送信'],
    ['输入代码，然后点击提交', ['提交'], '提交'],
    ['कोड लिखो और भेजें बटन दबाओ', ['भेजें'], 'भेजें']
  ])('%s', (request, names, name) => expect(notPressed(request, names, [])).toBe(name))

  it('is quiet once it was pressed, or when nothing says to press it', () => {
    expect(notPressed('type the code and press Submit', ['Submit'], ['Submit'])).toBeUndefined()
    expect(notPressed('search for submit forms', ['Submit'], [])).toBeUndefined()
    expect(notPressed('press Submit', ['Submitted'], [])).toBeUndefined()
  })
})

it('endedWithReturn: Return as a key or with the text', () => {
  expect(endedWithReturn({ type: 'type', text: 'x', submit: true })).toBe(true)
  expect(endedWithReturn({ type: 'key', keys: ['enter'] })).toBe(true)
  expect(endedWithReturn({ type: 'key', keys: ['cmd', 'enter'] })).toBe(false)
  expect(endedWithReturn({ type: 'type', text: 'x' })).toBe(false)
})

describe('besideNamed: another row than the ones the request names', () => {
  const rows = ['Budget draft', 'Hiring plan', 'Office move'].map((label) => ({ role: 'Row', label, x: 152 }))
  const said = 'In the note “Hiring plan”, change Status to Archived. In the note “Budget draft”, change the title. Leave everything else as it is.'
  it('names them before the first of them was opened', () => {
    expect(besideNamed(said, rows[2]!, rows, [])).toEqual(['Budget draft', 'Hiring plan'])
    expect(besideNamed('예산 초안을 열어 줘', { role: 'Row', label: '채용 계획', x: 10 }, [{ role: 'Row', label: '예산 초안', x: 12 }], [])).toEqual(['예산 초안'])
  })
  it('is quiet about a named row, after one of them, for the rest of a list, and for what is no row', () => {
    expect(besideNamed(said, rows[1]!, rows, [])).toEqual([])
    expect(besideNamed(said, rows[2]!, rows, ['Hiring plan'])).toEqual([])
    expect(besideNamed('Delete every note except Budget draft', rows[2]!, rows, [])).toEqual([])
    expect(besideNamed('Budget draft 말고 지워 줘', rows[2]!, rows, [])).toEqual([])
    expect(besideNamed(said, { role: 'Button', label: 'Notes', x: 152 }, rows, [])).toEqual([])
    expect(besideNamed(said, { role: 'Row', label: 'Notes', x: 500 }, rows, [])).toEqual([])
  })
})

it('onlyClosed: Done was all that was pressed for a request with more to it', () => {
  const press = (label: string) => ({ type: 'click', x: 1, y: 1, label }) as const
  const said = 'In “Hiring plan”, change Status to Archived. When both changes are made, press Done.'
  expect(onlyClosed(said, [press('Done')])).toBe('Done')
  expect(onlyClosed('예산 초안의 제목을 분기 보고로 바꾸고 상태도 보관으로 바꾼 다음 완료를 눌러 줘', [press('완료')])).toBe('완료')
  expect(onlyClosed(said, [press('Status'), press('Done')])).toBeUndefined()
  expect(onlyClosed('Press Done', [press('Done')])).toBeUndefined()
  expect(onlyClosed('Close this window', [press('Close')])).toBeUndefined()
  expect(onlyClosed(said, [press('Send')])).toBeUndefined()
})

it('orderNow: the list a thing was dragged in, top to bottom', () => {
  const rows = [['Order lunch', 60], ['Water plants', 20], ['Book room', 40]].map(([label, y]) => ({ role: 'Row', label: label as string, x: 100, y: y as number }))
  const all = [...rows, { role: 'Button', label: 'Done', x: 100, y: 90 }, { role: 'Row', label: 'Elsewhere', x: 500, y: 10 }]
  expect(orderNow(all, 'Water plants')).toEqual(['Water plants', 'Book room', 'Order lunch'])
  expect(orderNow(all, 'Gone')).toBeUndefined()
  expect(orderNow(all, 'Done')).toBeUndefined()
})

describe('readOffPicture: a code nobody said and nothing lists', () => {
  it('finds the code, and lets through what was said or can be read as text', () => {
    expect(readOffPicture('LI-7866', ['Type the code from the tooltip'])).toBe('LI-7866')
    expect(readOffPicture('Ref: INV-2041.', ['Reference INV-2047'])).toBe('INV-2041')
    expect(readOffPicture('LL-7866', ['Reference code LL-7866'])).toBeUndefined()
    // Dictated with a gap, and as one word.
    expect(readOffPicture('LI-7866', ['type li 7866 in the box'])).toBeUndefined()
  })
  it('is quiet about words, versions, dates, plain numbers and addresses', () => {
    for (const text of ['Harbor list', 'report2026', 'iso8601', 'UTF-8', 'COVID-19', '2026-12-23', '849201', '3:30pm', 'https://x.test/AB-1234', 'a1b2c3@x.test', 'python3 main.py'])
      expect([text, readOffPicture(text, [])]).toEqual([text, undefined])
  })
})

it('closeUpArea: round the thing, wide enough to read, never off the screen', () => {
  expect(closeUpArea({ x: 141, y: 250, width: 93, height: 50 })).toEqual({ x: 88, y: 210, width: 200, height: 130 })
  expect(closeUpArea({ x: 0, y: 980, width: 300, height: 20 })).toEqual({ x: 0, y: 870, width: 350, height: 130 })
})

describe('notOffered: a day of its own instead of one of those offered', () => {
  const letter = '이 중에 되는 시간을 알려 주세요.\n- 1월 11일 월요일 16:00\n- 1월 14일 목요일 15:00'
  const asks = '메일로 물어본 회의 시간 중에 비어 있는 때를 골라서 답장해 줘'
  it.each([
    ['1월 12일 화', asks, [letter], '1월 12일 화'],
    ['1월 12일 화요일 15:00 가능합니다.', asks, [letter], '1월 12일 화요일 15:00 가능합니다.'],
    ['1월 14일 목', asks, [letter], undefined],
    ['Jan 12', 'Pick a meeting time that is free and reply', ['Could we do Jan 11 at 4 pm or Jan 14 at 3 pm?'], 'Jan 12'],
    // The request names the day itself, is about no time, or the letter offers only one.
    ['1월 12일 화', '회의를 1월 12일로 잡아 줘', [letter], undefined],
    ['1월 12일 화', '청구서를 장부에 넣어 줘', [letter], undefined],
    ['1월 12일 화', asks, ['1월 11일 월요일 16:00에 봬요.'], undefined],
    // A list of mails: a date on every row.
    ['1월 12일 화', asks, ['1월 11일 09:20', '1월 10일 18:02'], undefined],
    ['15:00', asks, [letter], undefined]
  ])('%s', (picked, said, shown, found) => expect(notOffered(picked, [said], shown)).toBe(found))
})

describe('dateFromNowhere: a due date that no screen showed', () => {
  const letter = ['납부 기한: 2027-01-16', '금액 361,000원']
  it.each([
    ['2026-12-31', ['청구서를 등록해 줘'], letter, '2026-12-31'],
    ['2027-01-16', ['청구서를 등록해 줘'], letter, undefined],
    ['01/16/2027', ['Register the invoice'], letter, undefined],
    ['2027-01-13', ['등록해 줘'], ['1월 13일 수요일 10:00'], undefined],
    ['2027-01-13', ['Register it'], ['Due Jan 13, 2027'], undefined],
    ['2027-01-13', ['Register it'], ['Due 13 January'], undefined],
    ['2027-01-14', ['Register it'], ['Due Jan 13, 2027'], '2027-01-14'],
    // Said or worked out, not read.
    ['2026-12-31', ['기한은 12월 31일로'], letter, undefined],
    ['2026-12-25', ['다음 주 금요일로 바꿔 줘'], letter, undefined],
    ['2026-12-25', ['move it to next friday'], letter, undefined],
    // Nothing shown to compare with, or no date field at all.
    ['2026-12-31', ['등록해 줘'], ['금액 3,000원'], undefined],
    ['SW-3857', ['등록해 줘'], letter, undefined],
    ['12월 31일까지 보내 주세요', ['답장해 줘'], letter, undefined]
  ])('%s', (text, said, shown, found) => expect(dateFromNowhere(text, said, shown)).toBe(found))
})
