import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { everydayAsks, everydayPlain } from '../../src/main/core/everyday-said'
import { placeInRow, type Undone } from '../../src/main/core/in-a-row'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { aboutIt } from '../../src/main/core/said-again'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { inARow, type Options, type Row } from '../fixtures/in-a-row'
import { livingDesk, type LivingDesk } from '../fixtures/living-desk'
import type { Scene } from '../fixtures/scenes'
import type { ScreenElement } from '../../src/main/core/element-table'

// TASK-99: requests said one after the other, faster than they can be done. None of them may be lost, and what is said last may still
// say how the one before it was meant.

const undone = (said: string): Undone => {
  const [asked] = everydayAsks(said) ?? everydayPlain(said) ?? []
  return { said, local: asked ? { actions: [], description: said, asked } : parseLocalCommand(said) }
}
const place = (before: string, next: string): string => placeInRow(undone(next), undone(before))

describe('the place of a request behind another', () => {
  it('is behind it, for all that asks for something of its own', () => {
    expect(placeInRow(undone('소리 줄여 줘'), undefined)).toBe('behind')
    for (const [before, next] of [['첫 번째 영상 틀어 줘', '전체 화면으로 해 줘'], ['소리 줄여 줘', '자막 켜 줘'], ['유튜브 열어 줘', '재즈 검색해 줘'], ['Scroll down', 'Open the first one'], ['次の動画', '音を小さくして'], ['暂停', '打开字幕']] as const) {
      expect([before, next, place(before, next)]).toEqual([before, next, 'behind'])
    }
    // Said twice, done twice; what is only on or off is not turned back by it.
    for (const twice of ['소리 줄여 줘', '아래로 내려 줘', '10초 뒤로', 'Next video']) expect([twice, place(twice, twice)]).toEqual([twice, 'behind'])
    for (const once of ['자막 켜 줘', '전체 화면으로 해 줘', '유튜브 열어 줘', 'Turn on captions']) expect([once, place(once, once)]).toEqual([once, 'once'])
  })

  it('is that of the one before it, where only one of both can be meant', () => {
    for (const [before, next] of [['두 번째 거 틀어 줘', '세 번째 거 틀어 줘'], ['1.5배속으로', '2배속으로'], ['볼륨 30으로', '볼륨 50으로'], ['Open the second one', 'Open the third one'], ['낮은 가격순으로 정렬해 줘', '높은 가격순으로 정렬해 줘']] as const) {
      expect([before, next, place(before, next)]).toEqual([before, next, 'instead'])
    }
  })

  it('and what is said about that one changes it', () => {
    for (const said of ['취소', '아니 취소', '아니 됐어', '아니 놔둬', '하지 마', 'Never mind', 'No, cancel that', 'No, leave it', 'やっぱりいい', '算了', 'रहने दो', '아니']) expect([said, aboutIt(said)]).toEqual([said, 'not'])
    for (const said of ['아니 세 번째 거', '아니 유튜브에서', 'No, the third one', 'I meant the other one', 'いや、三番目', '不对，第三个']) expect([said, aboutIt(said)]).toEqual([said, 'so'])
    for (const said of ['다시 해 줘', '한 번 더', 'Try again', 'もう一度お願い', '再来一次']) expect([said, aboutIt(said)]).toEqual([said, 'again'])
    // These want something themselves.
    for (const said of ['다시 재생해 줘', '또 다른 영상 열어 줘', '소리 줄여 줘', 'Play it again from the start', 'Open the third one', '아니메 틀어 줘']) expect([said, aboutIt(said)]).toEqual([said, undefined])
    expect([place('소리 줄여 줘', '취소'), place('소리 줄여 줘', '아니 자막'), place('소리 줄여 줘', '다시 해 줘')]).toEqual(['dropped', 'joined', 'once'])
  })
})

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())
const [COOK, CAT, CITY] = ['click “집에서 만드는 김치볶음밥 8분 12초”', 'click “고양이 목욕시키는 법 5분 40초”', 'click “서울 야경 드론 촬영 12분 3초”']
const VIDEO = { front: 'chrome-youtube-video' }

describe('requests said one after the other', () => {
  it('are all done, in the order they were said, however fast they come', async () => {
    for (const gap of [100, 300, 800, 1500, 4000]) {
      const { did, asked } = await inARow(['첫 번째 거 틀어 줘', [gap, '전체 화면으로 해 줘'], [gap, '소리 줄여 줘']])
      // The sound waits for nothing: with the page still coming it is done first.
      expect([gap, [...did].sort(), did.indexOf(COOK) < did.indexOf('key f'), asked.length]).toEqual([gap, [COOK, 'key f', 'key volume-down:2'].sort(), true, 0])
    }
    for (const [lang, front, said, want] of [
      ['en', 'chrome-youtube-video', ['Pause it', [300, 'Turn on captions'], [300, 'Go full screen']], ['key k', 'key c', 'key f']],
      ['ja', 'chrome-youtube-video', ['字幕つけて', [300, '全画面にして']], ['key c', 'key f']],
      ['zh', 'chrome-youtube-video', ['打开字幕', [300, '全屏']], ['key c', 'key f']]
    ] as const) expect((await inARow(said as unknown as Row, { front, lang })).did).toEqual(want)
  })

  it('wait on a page that is coming only when they are about what will stand there', async () => {
    const { did, desk } = await inARow(['유튜브 열어 줘', [200, '재즈 검색해 줘']], { front: 'chrome-article' })
    // In YouTube's own box, not on the web.
    expect(did.slice(-2)).toEqual(['type "재즈"', 'key enter'])
    expect(desk.scene().title).toContain('재즈 - YouTube')
    // The same while it still loads: its results are opened.
    expect((await inARow(['유튜브 열어 줘', [200, '재즈 검색해 줘']], { front: 'chrome-article', desk: { loads: 4000 } })).did).toEqual(['open https://www.youtube.com', `open https://www.youtube.com/results?search_query=${encodeURIComponent('재즈')}`])
  })

  it('and the last one said may say how the one before it was meant', async () => {
    expect((await inARow(['두 번째 거 틀어 줘', [200, '세 번째 거 틀어 줘']])).did.at(-1)).toBe(CITY)
    // Waiting still, so it is never done.
    const slow = { desk: { loads: 3000 } }
    expect((await inARow(['첫 번째 거 틀어 줘', [100, '자막 켜 줘'], [100, '아니 취소']], slow)).did).toEqual([COOK])
    expect((await inARow(['첫 번째 거 틀어 줘', [100, '자막 켜 줘'], [100, '아니 전체 화면으로']], slow)).did).toEqual([COOK, 'key f'])
    expect((await inARow(['첫 번째 거 틀어 줘', [100, '자막 켜 줘'], [100, '자막 켜 줘']], slow)).did).toEqual([COOK, 'key c'])
    // Done already, it is taken back.
    expect((await inARow(['첫 번째 거 틀어 줘', [100, '자막 켜 줘'], [100, '아니 취소']])).did).toEqual([COOK, 'key c', 'key c'])
  })

  it('and after the sound was changed, "no, …" is still about the page', async () => {
    const { did } = await inARow(['첫 번째 거 틀어 줘', [2500, '소리 좀 줄여 줘'], [2000, '아니 두 번째 거']])
    expect(did).toEqual([COOK, 'key volume-down:2', 'key cmd+[', CAT])
    // About the sound it is about the sound.
    expect((await inARow(['첫 번째 거 틀어 줘', [2500, '소리 줄여 줘'], [2000, '아니 다시 올려']])).did.slice(0, 2)).toEqual([COOK, 'key volume-down:2'])
  })
})

/** What was done, and how often the brain was asked. */
const seen = async (said: Row, options: Options = {}): Promise<[string[], number]> => inARow(said, options).then(({ did, asked, dropped }) => [did, asked.length + dropped])

describe('on a page that takes three seconds', () => {
  const slow = { desk: { loads: 3000 } }
  const [article, naver] = [{ front: 'chrome-article' }, { front: 'chrome-naver' }]
  const JAZZ = 'click “재즈 서울 야경 드론 촬영 12분 3초”'

  it('the next part waits for it, and the brain is not asked', async () => {
    for (const loads of [900, 3000, 5000]) expect([loads, ...(await seen(['첫 번째 거 틀고 자막 켜 줘'], { desk: { loads } }))]).toEqual([loads, [COOK, 'key c'], 0])
    // The list was half there when the first of it was pressed, and went on filling after that.
    const last = async (said: Row, options: Options): Promise<[string[], number]> => seen(said, options).then(([did, asked]) => [did.slice(-2), asked])
    expect(await last(['유튜브에서 재즈 틀고 자막 켜 줘'], { ...article, ...slow })).toEqual([[JAZZ, 'key c'], 0])
    expect(await last(['재즈 틀어 줘', [100, '자막 켜 줘']], slow)).toEqual([[JAZZ, 'key c'], 0])
    expect(await last(['재즈 틀어 줘', [100, '공유 눌러 줘']], slow)).toEqual([[JAZZ, 'click “공유”'], 0])
    // The name of the page is there at once, its list is the old one still: also when the search was over before its sentence was.
    expect(await last(['재즈 검색해 줘', [100, '첫 번째 거 틀어 줘']], { desk: { loads: 4000 } })).toEqual([['key enter', JAZZ], 0])
    // Half of it is there, and nothing of the player.
    expect(await seen(['첫 번째 거 틀어 줘', [900, '10초 앞으로 가 줘']], { desk: { loads: 2600 } })).toEqual([[COOK, 'key l'], 0])
  })

  it('a list that was sorted anew is no page to wait for', async () => {
    const { did, after } = await inARow(['낮은 가격순으로 정렬해 줘', [300, '첫 번째 거 열어 줘'], [300, '뒤로 가 줘']], { front: 'chrome-shop-results' })
    expect([did, after(1, 2) < 1000]).toEqual([['click “낮은가격순”', 'key cmd+['], true])
  })

  it('what is not about it does not wait, and nobody waits for what no page can tell', async () => {
    const tab = await inARow(['첫 번째 거 틀어 줘', [100, '새 탭']], { desk: { loads: 5000 } })
    expect([tab.did, tab.after(1, 1) < 300]).toEqual([[COOK, 'key cmd+t'], true])
    const long = await inARow(['첫 번째 거 틀어 줘', [300, '이 영상 내용 요약해서 알려 줘']], { desk: { loads: 5000 } })
    expect([long.asked.length, long.asked[0]!.at - long.ends[1]! < 1000]).toEqual([1, true])
  })

  it('"no, the third one" is pressed on the list that still stands, and "never mind" keeps the other from coming', async () => {
    expect(await seen(['두 번째 거 틀어 줘', [600, '아니 세 번째 거']], slow)).toEqual([[CAT, CITY], 0])
    const other = await inARow(['뉴스 눌러 줘', [600, '아니 쇼핑']], { ...naver, desk: { loads: 5000 } })
    expect([other.did, other.after(1, 1) < 450]).toEqual([['click “뉴스”', 'click “쇼핑”'], true])
    expect(await seen(['뉴스 눌러 줘', [600, '아니 쇼핑']], naver)).toEqual([['click “뉴스”', 'key cmd+[', 'click “쇼핑”'], 0])
    // The list was filling still.
    expect((await seen(['유튜브에서 재즈 틀어 줘', [2200, '아니 두 번째 거']], { ...article, ...slow }))[0].slice(-2)).toEqual([JAZZ, 'click “재즈 초보자를 위한 기타 코드 20분 11초”'])
    for (const [gap, loads] of [[900, 900], [100, 1200]] as const) expect(await seen(['뉴스 눌러 줘', [gap, '아니 됐어']], { ...naver, desk: { loads } })).toEqual([['click “뉴스”', 'key cmd+['], 0])
    // YouTube has written the new one down already.
    expect(await seen(['두 번째 거 틀어 줘', [300, '아니 됐어']], slow)).toEqual([[CAT, 'key cmd+['], 0])
    // An advertisement on it has changed meanwhile.
    const changed = { 1800: (_: unknown, desk: LivingDesk) => void ((desk.scene().elements.at(-1) as { label: string }).label = '오늘의 광고') }
    expect(await seen(['뉴스 눌러 줘', [900, '아니 됐어']], { ...naver, ...slow, at: changed })).toEqual([['click “뉴스”', 'key cmd+.'], 0])
  })

  it('what is said meanwhile is about all that is not done yet', async () => {
    const both = '첫 번째 거 틀고 전체 화면으로 해 줘'
    expect(await seen([both, [300, '아니 됐어']], slow)).toEqual([[COOK], 0])
    expect(await seen([both, [100, '자막 켜 줘'], [100, '아니 됐어']], slow)).toEqual([[COOK, 'key f'], 0])
    expect(await seen(['첫 번째 거 틀고 자막 켜 줘', [100, '자막 켜 줘']], slow)).toEqual([[COOK, 'key c'], 0])
    // Between the first part of it and the second.
    const [did, asked] = await seen(['유튜브에서 재즈 틀어 줘', [500, '아니 클래식']], { ...article, ...slow })
    expect([did.length, did.at(-1), asked]).toEqual([3, 'click “클래식 서울 야경 드론 촬영 12분 3초”', 0])
    // "아니 자막 켜 줘" in the place of the second half: nothing of that half is left for later.
    const later = await inARow([both, [300, '아니 자막 켜 줘'], [3000, '계속해 줘']], slow)
    expect([later.did, later.asked.length, later.dropped]).toEqual([[COOK, 'key c'], 1, 0])
    // And the last deed is not looked at for long when somebody waits.
    const { desk } = await inARow(['첫 번째 거 틀고 10초 앞으로 가 줘', [300, '자막 켜 줘']], slow)
    expect([desk.did, desk.at[2]! - desk.at[1]! < 150]).toEqual([[COOK, 'key l', 'key c'], true])
    const { desk: other } = await inARow(['첫 번째 거 틀고 10초 앞으로 가 줘', [500, '새 탭']])
    expect([other.did, other.at[2]! - other.at[1]! < 100]).toEqual([[COOK, 'key l', 'key cmd+t'], true])
  })
})

describe('the first words of the next one', () => {
  it('do not wait for a page of the web to be looked through', async () => {
    // A tab of its own is opened for it, and nothing there is the page before.
    const { asked, ends } = await inARow(['search for lofi and play the first one'], { front: 'chrome-article', lang: 'en' })
    expect([asked.length, asked[0]!.at - ends[0]! < 2500]).toEqual([1, true])
  })

  it('are waited for before a button is pressed, in case they are "no"', async () => {
    expect(await seen(['첫 번째 거 틀고 좋아요 눌러 줘', [700, '아니 그냥 자막 켜 줘']])).toEqual([[COOK, 'key c'], 0])
    // Not for longer than it takes to hear that they are not.
    const { did, desk, ends } = await inARow(['Play the first one and like it', [900, 'Captions on please']], { lang: 'en' })
    expect([did.length, did[2], desk.at[1]! - ends[0]! < 1450]).toEqual([3, 'key c', true])
  })

  it('and it begins while it is said, though the one before has only just been done', async () => {
    const { did, after } = await inARow(['아래로 내려 줘', [270, '유튜브 열고 재즈 검색해 줘']], { front: 'chrome-article' })
    expect([did[1], after(1, 1) < 0]).toEqual(['open https://www.youtube.com', true])
  })
})

describe('beside the work of the brain', () => {
  const LONG = '이 영상 내용 요약해서 알려 줘'
  it('the sound is changed at once, and the work goes on', async () => {
    const { did, asked, dropped, after, queue, events } = await inARow([LONG, [1700, '소리 줄여 줘']], { ...VIDEO, brain: 5000 })
    expect([did, asked.length, dropped]).toEqual([['key volume-down:2'], 1, 0])
    expect(after(0, 1)).toBeLessThan(400)
    // Shown as what it is: a thing done meanwhile, and no word on the request under way.
    expect(queue.some((one) => one.beside !== undefined && one.waiting.length === 0)).toBe(true)
    expect(events.filter((event) => event.type === 'action' && event.turnId === queue.find((one) => one.beside)!.beside)).not.toHaveLength(0)
  })

  it('a request said in one breath waits for it, a later one is about it as before', async () => {
    const { did, dropped, queue } = await inARow([LONG, [1000, '자막 켜 줘']], { ...VIDEO, brain: 5000 })
    expect([did, dropped]).toEqual([['key c'], 0])
    expect(queue.map(({ waiting, heard, begins }) => ({ waiting, heard, begins }))).toEqual([{ waiting: ['자막 켜 줘'], heard: true, begins: undefined }, { waiting: [], heard: undefined, begins: '자막 켜 줘' }])
    expect((await inARow([LONG, [4000, '자막 켜 줘']], { ...VIDEO, brain: 9000 })).queue).toEqual([])
    // What has to be found by its name waits as well.
    const named = await inARow([LONG, [1000, '재즈 틀어 줘']], { ...VIDEO, brain: 5000 })
    expect([named.did.slice(-3), named.asked.length, named.dropped]).toEqual([['type "재즈"', 'key enter', 'click “재즈 서울 야경 드론 촬영 12분 3초”'], 1, 0])
  })

  it('"a little more" is about the sound that was changed beside it', async () => {
    const { did, asked, dropped } = await inARow([LONG, [1700, '소리 줄여 줘'], [3000, '조금만 더']], { ...VIDEO, brain: 3500 })
    expect([did, asked.length, dropped]).toEqual([['key volume-down:2', 'key volume-down:1'], 1, 0])
  })

  it('and its own keys are not taken for theirs', async () => {
    const heard = (engine: Orchestrator, desk: LivingDesk): void => {
      const driver = desk.platform.driver as { execute: (...given: unknown[]) => Promise<unknown> }
      const press = driver.execute.bind(driver)
      driver.execute = async (...given) => {
        const result = await press(...given)
        if ((given[0] as { type: string }).type === 'key') engine.notifyKeys(['volume-down'])
        return result
      }
    }
    const { did, asked, dropped, events } = await inARow([LONG, [1700, '소리 줄여 줘']], { ...VIDEO, brain: 5000, at: { 0: heard } })
    expect([did, asked.length, dropped, events.some((event) => event.type === 'session.state' && event.state === 'paused')]).toEqual([['key volume-down:2'], 1, 0, false])
  })
})

describe('what may be meant for somebody else', () => {
  it('waits all the same when it is something to do on the page', async () => {
    const both = { 3500: (engine: Orchestrator) => void engine.steer('자막 좀 켜', { overheard: true }), 3800: (engine: Orchestrator) => void engine.steer('소리 좀 줄여', { overheard: true }) }
    expect((await inARow(['첫 번째 거 틀고 전체 화면으로 해 줘'], { at: both, desk: { loads: 3000 } })).did.sort()).toEqual([COOK, 'key c', 'key f', 'key volume-down:2'])
  })
})

describe('what the brain has', () => {
  it('goes on, and what the rules know waits behind it', async () => {
    const { asked, dropped, queue } = await inARow(['이 중에서 제일 재미있는 거 골라서 틀어 줘', [1000, '자막 켜 줘']], { brain: 5000 })
    expect([asked.length, dropped, queue[0]?.waiting]).toEqual([2, 0, ['자막 켜 줘']])
  })

  it('is asked in the words that were meant: "no, the first one" is nothing to look for', async () => {
    const { did } = await inARow(['유튜브에서 요가 영상 찾아서 20분짜리 틀어 줘', [100, '아니 첫 번째 거 틀어 줘']], { front: 'chrome-article', desk: { loads: 5000 } })
    expect([did.at(-1), did.filter((one) => /첫 번째/.test(one))]).toEqual(['click “요가 영상 서울 야경 드론 촬영 12분 3초”', []])
  })
})

describe('what did not work', () => {
  it('is nothing to take back', async () => {
    const once = { 0: (_: unknown, desk: LivingDesk) => {
      const { driver } = desk.platform as { driver: { execute: (action: unknown, options: unknown) => Promise<unknown> } }
      const { execute } = driver
      driver.execute = async () => { driver.execute = execute; return { ok: false, detail: 'no sound' } }
    } }
    expect((await inARow(['소리 줄여 줘', [2500, '취소']], { at: once })).did).toEqual([])
    expect((await inARow(['소리 줄여 줘', [2500, '취소']])).did).toEqual(['key volume-down:2', 'key volume-to:40'])
    // Pressed, and nothing came of it: whether there is anything to take back is the brain's to see.
    const song = await inARow(['다음 곡', [2500, '취소']], { front: 'music', desk: { never: true } })
    expect([song.did, song.asked.length]).toEqual([['click “다음”'], 1])
  })
})

describe('what a button opened', () => {
  const onVideo = { front: 'chrome-youtube-video' }
  /** "공유" brings up a dialog, and the page tells nothing of what is under it. */
  const over = { ...onVideo, desk: { loads: 200, onPress: (one: { label: string }, scene: Scene) => (one.label === '공유' ? { ...scene, elements: ['링크 복사', '닫기'].map((label, at) => ({ role: 'Button', label, x: 480, y: 400 + at * 60, width: 90, height: 40, dialog: 1 }) as ScreenElement) } : undefined) } }

  it('is closed: the page stays', async () => {
    for (const options of [onVideo, over]) expect(await seen(['공유 눌러 줘', [2500, '아니 됐어']], options)).toEqual([['click “공유”', 'key escape'], 0])
    // At once where it can be seen, and no sooner than a page would come where it cannot.
    expect((await inARow(['공유 눌러 줘', [400, '아니 됐어']], over)).after(1, 1)).toBeLessThan(400)
    // It was another page after all.
    expect(await seen(['장바구니 눌러 줘', [2500, '아니 됐어']], { front: 'chrome-shop-results' })).toEqual([['click “장바구니”', 'key cmd+['], 0])
  })

  it('and closed before another one is pressed, that is called by all of its name', async () => {
    for (const said of ['아니 설정', '아니 설정 눌러 줘']) expect([said, ...(await seen(['공유 눌러 줘', [2500, said]], onVideo))]).toEqual([said, ['click “공유”', 'key escape', 'click “설정”'], 0])
  })
})

describe('what waits', () => {
  it('is gone with a stop', async () => {
    const said: Row = ['첫 번째 거 틀어 줘', [100, '전체 화면으로 해 줘'], [100, '자막 켜 줘']]
    const slow = { desk: { loads: 4000 } }
    // The third is taken after 4.7 s, the page comes after 6: at 5 s the second waits for the page, and the third for the second.
    const stopped = await inARow(said, { ...slow, at: { 5000: (engine) => void engine.stop('user') } })
    expect([stopped.did, stopped.queue.map(({ waiting }) => waiting)]).toEqual([[COOK], [['자막 켜 줘'], []]])
    expect((await inARow(said, slow)).did).toEqual([COOK, 'key f', 'key c'])
    // Or with the word for it.
    expect((await inARow([...said, [100, '멈춰']], slow)).did).toEqual([COOK])
  })

  // TASK-100
  it('and what only tells why the last one was asked asks nothing of the brain, nor does it twice', async () => {
    const rows = [['ko', '소리 줄여 줘', '너무 시끄러워', 'key volume-down:2'], ['ko', '10초 뒤로 가 줘', '방금 못 들었어', 'key j'], ['en', 'Skip ahead ten seconds', 'this part is so slow', 'key l'], ['ja', '10秒進めて', 'ちょっと長いから', 'key l'], ['zh', '快进十秒吧', '这段太长了', 'key l']] as const
    // Sooner than 260 ms behind it, it would be the same sentence.
    for (const [lang, said, why, deed] of rows) for (const gap of [300, 600]) {
      const { did, asked } = await inARow([said, [gap, why]], { ...VIDEO, lang })
      expect([said, why, gap, did, asked.length]).toEqual([said, why, gap, [deed], 0])
    }
    // Once it was seen what came of it, the same words may say that it was not enough, or something else.
    expect((await inARow(['소리 줄여 줘', [3000, '너무 시끄러워']], VIDEO)).did).toEqual(['key volume-down:2', 'key volume-down:2'])
    expect((await inARow(['10초 뒤로 가 줘', [3000, '방금 못 들었어']], VIDEO)).asked).toHaveLength(1)
    // And a request is one, however soon it comes.
    for (const gap of [300, 600]) {
      expect((await inARow(['소리 줄여 줘', [gap, '더 줄여 줘']], VIDEO)).did).toEqual(['key volume-down:2', 'key volume-down:2'])
      expect((await inARow(['skip ahead a bit, please', [gap, 'theater mode please']], { ...VIDEO, lang: 'en' })).did).toEqual(['key l', 'key t'])
    }
  })

  it('and thanks ask nothing of it either, but an answer does', async () => {
    for (const thanks of ['고마워', '오 좋아 고마워', '잘했어']) {
      const { did, asked } = await inARow(['소리 줄여 줘', [2000, thanks]], VIDEO)
      expect([thanks, did, asked.length]).toEqual([thanks, ['key volume-down:2'], 0])
    }
    expect((await inARow([[0, '고마워 이제 이 영상 내용 요약해 줘']], VIDEO)).asked).toHaveLength(1)
  })

  it('and what is asked before the site is named is not passed over', async () => {
    const { did, asked } = await inARow(['엄마한테 문자 보내고 유튜브에서 빗소리 틀어 줘'], { front: 'chrome-article' })
    expect([did, asked.length]).toEqual([[], 1])
    expect(asked[0]!.prompt).toContain('엄마한테 문자 보내고 유튜브에서 빗소리 틀어 줘')
  })

  it('and nothing is pressed for a request that was stopped as it was said', async () => {
    const desk = livingDesk('chrome-youtube-video', 'ko', { timers: true, reads: 60 })
    const engine = new Orchestrator({ platform: desk.platform as never, frames: desk.frames as never, getProvider: () => ({ descriptor: { id: 's', label: 'S', kind: 'turn', transport: 'offline', capabilities: { vision: true } }, plan: () => new Promise(() => undefined) }) as never, settings: () => ({ ...DEFAULT_SETTINGS, providerId: 's', mode: 'drive', approvalMode: 'risky-only', localCommands: true, excludedApps: [] }), emit: () => undefined, now: desk.now, sleep: desk.sleep } as never)
    void engine.startSession()
    await vi.advanceTimersByTimeAsync(300)
    void engine.steer('이 영상 내용 요약해서 알려 줘')
    await vi.advanceTimersByTimeAsync(1000)
    void engine.steer('소리 줄여 줘')
    engine.stop('user')
    await vi.advanceTimersByTimeAsync(5000)
    expect(desk.did).toEqual([])
    // Nor in the session that follows at once.
    void engine.startSession()
    await vi.advanceTimersByTimeAsync(300)
    void engine.steer('이 영상 내용 요약해서 알려 줘')
    await vi.advanceTimersByTimeAsync(1000)
    void engine.steer('소리 줄여 줘')
    engine.stop('user')
    void engine.startSession()
    await vi.advanceTimersByTimeAsync(5000)
    expect(desk.did).toEqual([])
    // Not even when the sound was still being looked at.
    const at = {
      0: (_: unknown, one: LivingDesk) => {
        const platform = one.platform as { soundNow: () => Promise<unknown> }
        const { soundNow } = platform
        platform.soundNow = async () => { await one.sleep(50); return soundNow() }
      },
      4700: (one: Orchestrator) => void one.steer('소리 줄여 줘'),
      4710: (one: Orchestrator) => void one.stop('user'),
      4720: (one: Orchestrator) => void one.startSession()
    }
    expect((await inARow(['이 중에서 제일 재미있는 거 골라서 틀어 줘'], { brain: 5000, at })).did).toEqual([])
  })
})
