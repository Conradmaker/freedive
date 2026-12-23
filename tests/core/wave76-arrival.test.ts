// Whether a request is over is seen on the Mac while the brain is asked, not after it (TASK-76).
import { describe, expect, it } from 'vitest'
import { askedChoice, lastClause, leftWasMoved, linkFits, onlySearched, provenBy } from '../../src/main/core/done-check'
import { appKind } from '../../src/main/core/everyday-steps'
import { shownAnswer, wantsOnlyTheAnswer } from '../../src/main/core/typing-checks'
import { openPart } from '../../src/main/core/long-request'
import { ActionStream } from '../../src/main/core/action-stream'
import type { Action } from '../../src/shared/actions'

const click = (label: string): Action => ({ type: 'click', x: 1, y: 1, label }) as Action
const done = (when?: string): Action => ({ type: 'done', ...(when ? { when } : {}) })

describe('the last part of a request', () => {
  it('is what comes after the last joint', () => {
    for (const [said, last] of [
      ['깃허브에서 electron 검색해서 첫 번째 저장소 들어가서 릴리스 목록 보여 줘', '릴리스 목록 보여 줘'],
      ['네이버 뉴스 들어가서 경제 뉴스로 간 다음 첫 번째 기사 열어 줘', '첫 번째 기사 열어 줘'],
      ['유튜브에서 macos tips 검색해서 이번 주에 올라온 영상만 보여 줘', '이번 주에 올라온 영상만 보여 줘'],
      ['open GitHub, search for electron and show me the releases', 'show me the releases'],
      ['유튜브에서 이번 주 영상 보여 줘', '유튜브에서 이번 주 영상 보여 줘'],
      ['open the pricing page', 'open the pricing page']
    ] as const) expect(lastClause(said), said).toBe(last)
  })
})

describe('what a followed link proves', () => {
  it('a list of the most of something is one place, the most of it is not', () => {
    expect(provenBy('사람들이 가장 많이 받은 책 목록 보여 줘', click('Popular'), done('Popular'))).toEqual(['Popular'])
    expect(provenBy('가장 많이 받은 책 보여 줘', click('Popular'), done('Popular'))).toBeUndefined()
    expect(provenBy('show me the cheapest flight', click('Flights'), done('Flights'))).toBeUndefined()
  })

  it('the first of a list is the one that was pressed, when the page it opened is called so', () => {
    const headline = '농협금융 차기 회장에 이세훈 금감원 수석부원장 내정'
    const before = '경제 : 네이버 뉴스'
    expect(linkFits('첫 번째 기사 열어 줘', headline, '기사 본문', before, `${headline} - 네이버 뉴스`)).toBe(true)
    // Another page came up, or it was not asked for by its place.
    expect(linkFits('첫 번째 기사 열어 줘', headline, '기사 본문', before, '오늘의 날씨 - 네이버 뉴스')).toBe(false)
    expect(linkFits('금리 기사 열어 줘', headline, '본문', before, `${headline} - 네이버 뉴스`)).toBe(false)
  })
})

describe('"검색해서" without the search button', () => {
  const shape = { parts: true, long: false, apps: [] } as never
  const open = (acts: Action[]) =>
    openPart({ request: '위키백과에서 세종대왕 검색해서 업적 부분으로 가 줘', shape, left: '', toldLeft: 0, asked: new Set(), fronts: [], seen: ['검색'], buttons: [], acts, picked: false } as never)
  it('is no open part once its page was opened by address', () => {
    expect(open([{ type: 'open-app', app: 'https://ko.wikipedia.org/wiki/x' } as Action, click('치세')])).toBeUndefined()
    expect(open([{ type: 'type', text: '세종대왕', submit: true } as Action, click('치세')])).toBeUndefined()
    expect(open([click('치세')])?.why).toBe('button')
  })
})

describe('a brace too many in the middle of a list', () => {
  it('closes nothing, and what follows is read as it was written', () => {
    const drag = (from: number, to: number): string => `{"type":"drag","from":{"element":${from}},"to":{"element":${to}}}`
    const got: Action[] = []
    const stream = new ActionStream((action) => got.push(action))
    for (const part of `{"actions": [${drag(13, 11)}},${drag(14, 11)}},${drag(18, 12)}],"left":""}`.match(/.{1,7}/gs)!) stream.push(part)
    expect(got.map((action) => action.type)).toEqual(['drag', 'drag', 'drag'])
    expect(got.at(-1)).toMatchObject({ from: { element: 18 }, to: { element: 12 } })
  })
})

it('a notes app with a word before its name is a notes app, and no other app becomes one', () => {
  for (const name of ['메모', '연습 메모', 'Apple Notes', 'Sticky Notes', 'Microsoft Word']) expect(appKind({ name }), name).toBe('document')
  for (const name of ['1Password', 'Minecraft', 'Notes Messenger', 'Slack', 'Cursor']) expect(appKind({ name }), name).not.toBe('document')
})

describe('what a calculator shows', () => {
  it('is the answer when it is what the sum comes to', () => {
    expect(shownAnswer('3236.80/1.19', ['연습 계산기', '3236.80/1.19', '2,720'])).toBe('2,720')
    expect(shownAnswer('(12+8)*3', ['\u200e60'])).toBe('60')
    expect(shownAnswer('10/3', ['3.33333333'])).toBe('3.33333333')
    expect(shownAnswer('100-250', ['-150'])).toBe('-150')
  })

  it('is not when it shows something else, or the sum is not plain', () => {
    expect(shownAnswer('3236.80/1.19', ['3,236.80'])).toBeUndefined()
    expect(shownAnswer('10/3', ['3'])).toBeUndefined()
    expect(shownAnswer('200+10%', ['220'])).toBeUndefined()
    expect(shownAnswer('5/0', ['0'])).toBeUndefined()
    expect(shownAnswer('2720', ['2,720'])).toBeUndefined()
  })

  it('is all that is wanted only when it is to go nowhere', () => {
    const vat = '3,236.80은 부가세 19%가 포함된 금액이야. 계산기로 부가세를 뺀 금액을 구해 줘.'
    for (const left of [undefined, '', '계산 결과 알려 주기', '계산 결과 확인', 'tell the result']) expect(wantsOnlyTheAnswer(vat, left), String(left)).toBe(true)
    expect(wantsOnlyTheAnswer(vat, '메모에 적기')).toBe(false)
    expect(wantsOnlyTheAnswer('계산기로 12*30 구해서 메모에 적어 줘', '')).toBe(false)
    expect(wantsOnlyTheAnswer('work out 12*30 and send it to Mina', undefined)).toBe(false)
  })
})

describe('a word typed into the find bar', () => {
  const key = (...keys: string[]): Action => ({ type: 'key', keys }) as Action
  const word = { type: 'type', text: '업적' } as Action
  const go = '위키백과에서 세종대왕 검색해서 업적 부분으로 가 줘'
  it('is no way there by itself', () => {
    expect(onlySearched(go, [key('cmd', 'f'), word, key('Escape')])).toBe('업적')
    expect(onlySearched(go, [key('cmd', 'f'), word])).toBe('업적')
  })
  it('is all right when it was to be searched for, or more was done since', () => {
    expect(onlySearched('이 페이지에서 업적 찾아 줘', [key('cmd', 'f'), word])).toBeUndefined()
    expect(onlySearched(go, [key('cmd', 'f'), word, key('Escape'), click('치세')])).toBeUndefined()
    expect(onlySearched(go, [click('검색'), word, key('RETURN')])).toBeUndefined()
  })
})

it('the choice that was picked is known by the words of the request', () => {
  const goal = '무신사에서 검은색 후드티 검색해서 낮은 가격순으로 정렬해 줘'
  expect(askedChoice(goal, '상품 상세로 이동 (낮은 가격순)')).toBe('낮은 가격순')
  expect(askedChoice(goal, '낮은 가격순')).toBe('낮은 가격순')
  expect(askedChoice(goal, '높은 가격순')).toBeUndefined()
  expect(askedChoice('search for hoodies and sort them by lowest price', 'Lowest price')).toBe('Lowest price')
  // What was named earlier in the request is not its last part.
  expect(askedChoice('낮은 가격순으로 정렬하고 첫 번째 상품 열어 줘', '낮은 가격순')).toBeUndefined()
})

it('what is written down as still to do may be what these very drags did', () => {
  expect(leftWasMoved('메모 3개를 메모 폴더로 옮기기', 3, ['메모'])).toBe(true)
  expect(leftWasMoved('Move the 3 notes into Notes', 3, ['Notes'])).toBe(true)
  // Another number, another folder, or something more.
  expect(leftWasMoved('청구서 3개와 메모 3개를 각 폴더로 옮기기', 3, ['청구서'])).toBe(false)
  expect(leftWasMoved('사진 3개를 사진 폴더로 옮기기', 3, ['메모'])).toBe(false)
  expect(leftWasMoved('메모 3개를 메모 폴더로 옮기고 이름 바꾸기', 3, ['메모'])).toBe(false)
  expect(leftWasMoved('메모 폴더에 파일 3개가 제대로 들어갔는지 확인', 3, ['메모'])).toBe(false)
})
