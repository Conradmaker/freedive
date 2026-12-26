import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calledSo, canBeLookedFor, canBeShown, namedThing, sharedBy } from '../../src/main/core/named-thing'
import { thingCalled, type Leads } from '../../src/main/core/page-items'
import { inARow, type Options } from '../fixtures/in-a-row'

// TASK-99: "김치볶음밥 영상 틀어 줘", "the cat one": one of the things on the page, by a part of its name.
const words = (said: string): string | undefined => namedThing(said)?.words.join(' ')

describe('what is said of a name', () => {
  it('is what is left without the kind of thing it is, in five languages', () => {
    for (const [said, want] of [
      ['김치볶음밥 틀어 줘', '김치볶음밥'], ['그 고양이 목욕하는 영상 좀 틀어 줘', '고양이 목욕하는'], ['재즈 듣고 싶어', '재즈'], ['Play some jazz', 'jazz'], ['open the fried rice one', 'fried rice'],
      ['Click on the video about cats', 'cats'], ['ジャズを流して', 'ジャズ'], ['猫の動画を見せて', '猫'], ['播放那个蛋炒饭的视频', '蛋炒饭'], ['放点爵士乐', '爵士乐'], ['फ्राइड राइस वाला वीडियो चलाओ', 'फ्राइड राइस']
    ] as const) expect([said, words(said)]).toEqual([said, want])
  })

  it('and nothing where the words tell which one in another way, or name nothing', () => {
    for (const said of ['첫 번째 영상 틀어 줘', '다음 영상 틀어 줘', '추천 영상 틀어 줘', '아무거나 틀어 줘', '그 영상 틀어 줘', '이거 틀어 줘', 'Play the first video', 'Play it', 'open a video', 'play something else', '最初の動画を再生して', '播放第一个视频', '소리 줄여 줘', '이 페이지 요약해 줘']) {
      expect([said, words(said)]).toEqual([said, undefined])
    }
  })

  it('and whether it is something to look for on a site of videos', () => {
    for (const said of ['재즈 틀어 줘', '아이유 노래 틀어 줘', 'Play some jazz', 'ジャズを流して', '放点爵士乐', '여기서 재즈 틀어 줘']) expect([said, canBeLookedFor(namedThing(said))]).toEqual([said, true])
    // What stands at home, what is there already, how it is to be played, and what is only pressed.
    for (const said of ['보일러 틀어 줘', '에어컨 틀어 줘', '영화 틀어 줘', '그 재즈 하는 거 틀어 줘', 'Play the jazz one', '아이유 노래 랜덤으로 틀어 줘', '재즈 크게 틀어 줘', '재즈 눌러 줘']) expect([said, canBeLookedFor(namedThing(said))]).toEqual([said, false])
    // Only shown, so none of them is started.
    for (const said of ['고양이 영상 보여 줘', '캠핑 브이로그 보고 싶어', 'show me some cat videos']) expect([said, canBeShown(namedThing(said))]).toEqual([said, true])
    for (const said of ['고양이 영상 틀어 줘', '날씨 보여 줘', 'show me the cat one']) expect([said, canBeShown(namedThing(said))]).toEqual([said, false])
  })

  it('stands in the name of the thing, all of it', () => {
    expect([calledSo(['김치볶음밥'], '집에서 만드는 김치 볶음밥 8분 12초'), calledSo(['고양이', '목욕하는'], '고양이 목욕시키는 법'), calledSo(['cats', 'bathing'], 'How to bathe a cat'), calledSo(['cat'], 'Concatenate two lists'), calledSo(['猫'], '猫をお風呂に入れる'), calledSo([], '무엇이든')]).toEqual([true, false, true, false, true, false])
    // With what hangs on it in Korean.
    expect([calledSo(['고양이가'], '고양이 목욕시키는 법'), calledSo(['가'], '나다라')]).toEqual([true, false])
    expect([sharedBy(['메일'], '메일'), sharedBy(['메일'], '인증 메일 재발송') < 0.4]).toEqual([1, true])
  })
})

describe('the thing in view that is called so', () => {
  const at = 'https://news.example.com'
  const look = (asked: string[], rows: ReadonlyArray<readonly [label: string, to: string | null, inPage?: boolean]>, items: number[] = []) => {
    const elements = rows.map(([label, , inPage], y) => ({ role: 'Link', label, x: 300, y: 200 + 60 * y, width: 400, height: 40, axHandle: `h${y}`, ...(inPage === undefined ? {} : { inPage }) }))
    const leads: Leads = { page: `${at}/`, to: new Map(rows.flatMap(([, to], y) => (to ? [[`h${y}`, `${at}${to}`] as const] : []))) }
    const found = thingCalled((name) => calledSo(asked, name), elements, leads, items.map((y) => elements[y]))
    return found && [found.one.label, found.at]
  }
  it('is one of the things that can be opened, and the only one', () => {
    const rows = [['오늘의 날씨', '/weather/k1001411'], ['반도체 수출 늘었다', '/economy/20261227/k1001412'], ['반도체 수출 늘었다 사진', '/economy/20261227/k1001412'], ['고양이 카페 문 열어', '/life/20261227/k1001413']] as const
    // Its picture and its title are one thing.
    expect(look(['반도체'], rows)).toEqual(['반도체 수출 늘었다', 0])
    expect(look(['고양이', '카페'], rows)).toEqual(['고양이 카페 문 열어', 0])
    expect(look(['자동차'], rows)).toBeUndefined()
    // Text that leads nowhere, and what is no part of the page.
    expect(look(['반도체'], [['반도체 수출 늘었다', null]])).toBeUndefined()
    expect(look(['반도체'], [['반도체 수출 늘었다', '/economy/20261227/k1001412', false]])).toBeUndefined()
  })
  it('and of two the one that is of the list; of two in the list none', () => {
    const rows = [['날씨', '/section/weather'], ['주말 날씨 맑아', '/life/20261227/k1001414'], ['날씨 앱 새로 나와', '/it/20261227/k1001415']] as const
    expect(look(['날씨'], rows, [1])).toEqual(['주말 날씨 맑아', 1])
    expect(look(['날씨'], rows, [1, 2])).toBeUndefined()
    expect(look(['날씨'], rows)).toBeUndefined()
  })
})

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())
/** What was done, and how often the brain was asked. */
const did = async (said: string, options: Options = {}): Promise<[string[], number]> => {
  const { did, asked, dropped } = await inARow([said], options)
  return [did, asked.length + dropped]
}
const [COOK, CAT, CITY] = ['click “집에서 만드는 김치볶음밥 8분 12초”', 'click “고양이 목욕시키는 법 5분 40초”', 'click “서울 야경 드론 촬영 12분 3초”']
const EN = { lang: 'en' }

describe('a video by a part of its name', () => {
  it('is opened without the brain when it is in view', async () => {
    for (const [said, want, options] of [
      ['김치볶음밥 틀어 줘', COOK], ['고양이 영상 눌러 줘', CAT], ['그 야경 영상 틀어 줘', CITY],
      ['Play the fried rice one', 'click “Homemade fried rice 8 minutes, 12 seconds”', EN], ['open the cat video', 'click “How to bathe a cat 5 minutes, 40 seconds”', EN]
    ] as ReadonlyArray<readonly [string, string, Options?]>) expect([said, ...(await did(said, options))]).toEqual([said, [want], 0])
    // And what else was said is done there.
    expect(await did('김치볶음밥 틀고 전체 화면으로 해 줘')).toEqual([[COOK, 'key f'], 0])
    expect(await did('Open the cat video and mute it', EN)).toEqual([['click “How to bathe a cat 5 minutes, 40 seconds”', 'key mute'], 0])
  })

  it('is looked for on the site of videos that is in front when none in view is called so, and the first of them opened', async () => {
    const FIRST = 'click “재즈 서울 야경 드론 촬영 12분 3초”'
    // What it does last, for what is in the box is taken out first.
    const last = async (said: string, count: number, options: Options): Promise<[string[], number]> => did(said, options).then(([deeds, asked]) => [deeds.slice(-count), asked])
    expect(await last('재즈 틀어 줘', 3, {})).toEqual([['type "재즈"', 'key enter', FIRST], 0])
    expect(await last('재즈 틀어 줘', 3, { front: 'chrome-youtube-video' })).toEqual([['type "재즈"', 'key enter', FIRST], 0])
    expect(await last('Play some jazz', 3, { lang: 'en', front: 'chrome-youtube-video' })).toEqual([['type "jazz"', 'key enter', 'click “jazz City lights from above 12 minutes, 3 seconds”'], 0])
    // Shown only: the list, with nothing started.
    expect(await last('캠핑 브이로그 보고 싶어', 2, {})).toEqual([['type "캠핑 브이로그"', 'key enter'], 0])
  })

  it('and pressed while its last word is still being heard, once it can only be that one', async () => {
    for (const [said, options] of [['Play the fried rice one', EN], ['고양이 목욕시키는 거 틀어 줘']] as ReadonlyArray<readonly [string, Options?]>) {
      const { did, after } = await inARow([said], options)
      expect([said, did.length, after(0, 0) < 500]).toEqual([said, 1, true])
    }
  })

  it('is the first of what was just looked for by that name: it is not looked for again', async () => {
    const FIRST = 'click “재즈 서울 야경 드론 촬영 12분 3초”'
    for (const then of ['재즈 틀어 줘', '재즈 영상 눌러 줘']) {
      const { did, asked, dropped } = await inARow(['재즈 검색해 줘', [2500, then]])
      expect([then, did.filter((one) => one === 'type "재즈"').length, did.at(-1), asked.length + dropped]).toEqual([then, 1, FIRST, 0])
    }
    // Also when something else was done since.
    const { did: since } = await inARow(['재즈 검색해 줘', [2500, '소리 줄여 줘'], [2500, '재즈 틀어 줘']])
    expect([since.filter((one) => one === 'type "재즈"').length, since.slice(-2)]).toEqual([1, ['key volume-down:2', FIRST]])
    // To press one of a name that nothing has is no search.
    const { did, asked } = await inARow(['캠핑 영상 눌러 줘'])
    expect([did, asked.length > 0]).toEqual([[], true])
  })

  it('and is the brain\'s to find anywhere else, or when it is told in another way', async () => {
    for (const [said, options] of [['재즈 틀어 줘', { front: 'chrome-article' }], ['재즈 틀어 줘', { front: 'music' }], ['보일러 틀어 줘'], ['추천 영상 틀어 줘'], ['아이유 노래 랜덤으로 틀어 줘']] as ReadonlyArray<readonly [string, Options?]>) {
      const [deeds, asked] = await did(said, options)
      expect([said, deeds, asked > 0]).toEqual([said, [], true])
    }
  })

  it('and "no, the cat one" is another of the list that was there, "no, jazz" another search', async () => {
    const again = async (first: string, then: string, options: Options = {}): Promise<string[]> => (await inARow([first, [2500, then]], options)).did
    expect(await again('김치볶음밥 틀어 줘', '아니 고양이 거')).toEqual([COOK, 'key cmd+[', CAT])
    expect(await again('Play the fried rice one', 'No, the cat one', EN)).toEqual(['click “Homemade fried rice 8 minutes, 12 seconds”', 'key cmd+[', 'click “How to bathe a cat 5 minutes, 40 seconds”'])
    const other = await again('재즈 틀어 줘', '아니 보사노바')
    expect(other.filter((one) => /보사노바/.test(one)).length).toBeGreaterThan(0)
    // A remark is no name.
    expect((await again('재즈 틀어 줘', '아니 그냥 놔둬')).some((one) => /놔둬/.test(one))).toBe(false)
  })
})

describe('a link by a part of its name', () => {
  /** A page of an account, on which nothing may be pressed that cannot be undone. */
  const ACCOUNT = ['배송 조회', '회원 탈퇴 신청 바로 가기', '겨울 신발 할인전 모음'] as const
  const account: Options = {
    front: 'chrome-article',
    desk: { leads: { page: 'https://shop.example.com/my', to: ({ label }) => ((ACCOUNT as readonly string[]).includes(label) ? `https://shop.example.com/my/${[...label].reduce((sum, one) => (sum * 31 + one.codePointAt(0)!) % 1e7, 7)}` : null) } },
    at: { 0: (_, desk) => desk.put({ ...desk.scene(), title: '마이페이지 - Chrome', elements: ACCOUNT.map((label, at) => ({ role: 'Link', label, x: 400, y: 200 + 80 * at, width: 200, height: 40 }) as never) }) }
  }
  it('is no app or site that is only mentioned in it', async () => {
    const story = 'GitHub, 새 요금제 발표'
    const news: Options = {
      front: 'chrome-article',
      desk: { leads: { page: 'https://news.example.com/', to: ({ label }) => (label === story ? 'https://news.example.com/story/8812734' : null) } },
      at: { 0: (_, desk) => desk.put({ ...desk.scene(), title: '새 소식 - Chrome', elements: [{ role: 'Link', label: story, x: 400, y: 300, width: 300, height: 40 } as never] }) }
    }
    for (const [said, options] of [['GitHub 보여 줘', news], ['show me GitHub', { ...news, lang: 'en' }]] as const) expect([said, (await did(said, options))[0]]).toEqual([said, ['open https://github.com']])
    expect((await did('go into GitHub', { ...news, lang: 'en' }))[0]).toEqual([])
    // Told to press it, or by what else it says, it is the story.
    for (const said of ['GitHub 눌러 줘', '그 요금제 나오는 거 눌러 줘']) expect([said, (await did(said, news))[0]]).toEqual([said, [`click “${story}”`]])
  })
  it('is pressed by itself where nothing can go wrong with it, and nowhere else', async () => {
    expect(await did('그 겨울 신발 나오는 거 열어 줘', account)).toEqual([['click “겨울 신발 할인전 모음”'], 0])
    // The brain sees to it, and with that the approval that is asked for.
    const [deeds, asked] = await did('그 회원 탈퇴 있는 거 눌러 줘', account)
    expect([deeds, asked > 0]).toEqual([[], true])
  })
})
