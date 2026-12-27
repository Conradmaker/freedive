import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { LocalCommand } from '../../src/main/core/local-commands'
import { closedParts, mayBeginEarly, playItAnd, restAfter, saidAlike, WhileSaid, wouldBeHeard, type PartsDoer, type SaidPart } from '../../src/main/core/while-said'

// TASK-97: a part of a request is done while the rest is still being said. Here: when a part is over, what is left, and what waits.
const heads = (before: string, now: string): string[] => closedParts(before, now).map(({ head }) => head)

describe('a part of a sentence that is over', () => {
  it('is what two readings begin with alike, up to where the next part begins', () => {
    expect(heads('소리 줄이', '소리 줄이고 자막')).toEqual([])
    expect(heads('소리 줄이고', '소리 줄이고 자막 켜')).toEqual(['소리 줄여'])
    // The same words with the spaces and commas somewhere else.
    expect(heads('소리줄이고, 자막', '소리 줄이고 자막 켜 줘')).toEqual(['소리 줄여'])
    expect(heads('turn it down and then', 'turn it down and then open the second one')).toEqual(['turn it down'])
    expect(saidAlike('유튜브 켜', '유튜브 틀어')).toBe(3)
  })

  it('is none while the beginning still changes, or once something was taken back', () => {
    expect(heads('소리 주리고 자막', '소리 줄이고 자막 켜')).toEqual([])
    expect(heads('두 번째 거 틀고', '두 번째 거 틀고 아니 세 번째 거 틀고')).toEqual([])
  })

  it('is none where it only tells why', () => {
    expect(heads('시끄러워서 그런데 소리', '시끄러워서 그런데 소리 줄이')).toEqual([])
    expect(heads('it is too loud, turn it', 'it is too loud, turn it down')).toEqual([])
    expect(heads('시끄러워서 그런데 소리 줄이고 자막', '시끄러워서 그런데 소리 줄이고 자막 켜')).not.toContain('시끄러워')
  })

  // TASK-100
  it('is all of it once only the reason is being told, but not on a breath', () => {
    const begun = (before: string, now: string): string[] => [...new Set(heads(before, now))]
    expect(begun('소리 좀 줄여 줘 너무 시끄', '소리 좀 줄여 줘 너무 시끄러워')).toEqual(['소리 좀 줄여 줘'])
    expect(begun("turn it down it's too", "turn it down it's too loud")).toEqual(['turn it down'])
    expect(begun('10秒戻して聞き逃し', '10秒戻して聞き逃しちゃった')).toEqual(['10秒戻して'])
    expect(begun('아 맞다 10초만 앞으로 가 줘 이거 너무', '아 맞다 10초만 앞으로 가 줘 이거 너무 느리다')).toEqual(['아 맞다 10초만 앞으로 가 줘'])
    // "아 … 아니다 됐어": it had been done and was taken back again.
    for (const now of ['소리 좀 키워 줘 아', '소리 좀 키워 줘 음', '소리 좀 키워 줘 근데']) expect([now, heads('소리 좀 키워 줘', now)]).toEqual([now, []])
    expect(heads('소리 줄여 줘 조금', '소리 줄여 줘 조금만')).toEqual([])
  })

  it('the shortest first, for a longer one may be one thing', () => {
    const parts = heads('유튜브 열고 재즈 검색하고 첫', '유튜브 열고 재즈 검색하고 첫 번째 거 틀어 줘')
    expect(parts[0]).toBe('유튜브 열어')
    expect(parts.length).toBeGreaterThan(1)
  })
})

describe('what is left once the first parts are done', () => {
  const after = (words: string, ...parts: Array<[head: string, upTo: string]>): string | undefined => restAfter(words, parts.map(([head, upTo]): SaidPart => ({ head, upTo })))
  it('the words behind them, however they came out in the end', () => {
    expect(after('소리 줄이고 자막 켜 줘', ['소리 줄여', '소리줄이고'])).toBe('자막 켜 줘')
    expect(after('소리 줄이고 자막 켜고 전체 화면', ['소리 줄여', '소리줄이고'], ['자막 켜', '자막켜고'])).toBe('전체 화면')
    // Read as "유튜브" first and as "YouTube" at the end.
    expect(after('YouTube 들어가서 구독 눌러', ['유튜브 들어가', '유튜브들어가서'])).toBe('구독 눌러')
    // Cut nowhere, but it begins with it.
    expect(after('소리 줄이고 어', ['소리 줄여', '소리줄이고'])).toBe('어')
  })

  it('nothing, where it ended there or a remark follows', () => {
    expect(after('소리 줄여', ['소리 줄여', '소리줄이고'])).toBe('')
    expect(after('볼륨 좀 줄여 줘', ['소리 줄여', '소리줄이고'])).toBe('')
    expect(after('10초만 뒤로 가 봐 방금 뭐라고 했지', ['10초만 뒤로 가 봐', '10초만뒤로가봐'])).toBe('')
    // Cut before its "봐" was heard.
    expect(after('음악 잠깐 꺼봐 전화 왔어.', ['음악 잠깐 꺼', '음악잠깐꺼봐'])).toBe('')
    expect(after('유튜브 열어 봐 심심해서 그래', ['유튜브 열어', '유튜브열어봐'])).toBe('')
  })

  it('is not known when something else was said', () => {
    expect(after('소리 키우고 자막 켜 줘', ['소리 줄여', '소리줄이고'])).toBeUndefined()
    // One letter apart, and each of them something to do.
    expect(after('볼륨 올리고 자막 켜 줘', ['볼륨 내려', '볼륨내리고'])).toBeUndefined()
    expect(after('세 번째 거 틀고 자막 켜 줘', ['네 번째 거 틀어', '네번째거틀고'])).toBeUndefined()
    expect(after('메모 열고 새 메모', ['메일 열어', '메일열고'])).toBeUndefined()
    expect(after('위로 돌아가고 새 탭 열어 줘', ['뒤로 돌아가', '뒤로돌아가고'])).toBeUndefined()
  })

  it('the words behind a part that was read a little differently in the end', () => {
    // As the Mac read them in front of a real page: opened while it was said, and closed again for a wrong letter.
    expect(after('YouTube 열국 재즈 피아노 검색해줘.', ['유튜브 열어', '유튜브열고'])).toBe('재즈 피아노 검색해줘.')
    expect(after('Sword by price low to high, then open the first one.', ['sort by price low to high', 'sortbypricelowtohighthen'])).toBe('open the first one.')
    expect(after('새 뜻 하나 열고 사전 들어가 줘', ['새 탭 하나 열어', '새탭하나열고'])).toBe('사전 들어가 줘')
    expect(after('えっと安い順にして一番上の開いて', ['安い順にして', 'えと安い順にして'])).toBe('一番上の開いて')
  })

  it('and nothing of the kind where the words refuse it', () => {
    expect(after('유튜브 열지 말고 네이버 열어 줘', ['유튜브 열어', '유튜브열고'])).toBeUndefined()
    expect(after("don't open youtube open naver", ['open youtube', 'openyoutube'])).toBeUndefined()
    expect(after('别打开YouTube 打开微博', ['打开YouTube', '打开youtube'])).toBeUndefined()
    expect(after('YouTubeを開かないで', ['YouTubeを開いて', 'youtubeを開いて'])).toBeUndefined()
  })
})

const local = (everyday: LocalCommand['everyday'], actions: Action[], more: Partial<LocalCommand> = {}): LocalCommand => ({ actions, description: 'x', ...(everyday ? { everyday } : {}), ...more })
const press = (label: string): Action => ({ type: 'click', x: 1, y: 1, label })

describe('what may be done before the sentence is over', () => {
  it('what can be taken back or only leads somewhere', () => {
    const role = (kind: string) => () => kind
    expect(mayBeginEarly(local('volume', [{ type: 'key', keys: ['volume-down'] }]), role(''))).toBe(true)
    expect(mayBeginEarly(local(undefined, [{ type: 'open-app', app: 'Notes' }]), role(''))).toBe(true)
    expect(mayBeginEarly(local('press', [press('뉴스')]), role('Link'))).toBe(true)
    // A button of a name can do anything; what is saved, sent or deleted cannot be taken back.
    expect(mayBeginEarly(local('press', [press('구독')]), role('Button'))).toBe(false)
    expect(mayBeginEarly(local(undefined, [press('구독')]), role('Button'))).toBe(false)
    expect(mayBeginEarly(local(undefined, [{ ...press('뉴스'), menu: ['File', '뉴스'] } as Action]), role('Link'))).toBe(false)
    for (const ask of ['save', 'send', 'delete', 'close', 'copy', 'like'] as const) expect(mayBeginEarly(local(ask as LocalCommand['everyday'], [{ type: 'key', keys: ['x'] }]), role('Link')), ask).toBe(false)
    expect(mayBeginEarly(local('scroll', [], {}), role(''))).toBe(false)
    // "3번": the numbers on the screen are gone once it is pressed.
    expect(mayBeginEarly(local(undefined, [press('뉴스')], { numbered: [] }), role('Link'))).toBe(false)
  })

  it('nothing that would be heard by the microphone', () => {
    const [play, video, mute, unmute] = [
      local('play', [{ type: 'key', keys: ['play'] }]), local('item', [press('고양이 12분 3초')]),
      local('mute', [{ type: 'key', keys: ['mute'] }], { asked: { ask: 'mute', on: true } }), local('mute', [{ type: 'key', keys: ['unmute'] }], { asked: { ask: 'mute', on: false } })
    ]
    expect([play, video, mute, unmute].map((one) => wouldBeHeard(one, 'Google Chrome YouTube', { playing: false }))).toEqual([true, true, false, true])
    expect(wouldBeHeard(video, 'Google Chrome 모두마켓', { playing: false })).toBe(false)
    // Something plays already, or the speakers are silent.
    for (const sound of [{ playing: true }, { muted: true }, { volume: 0 }]) expect([play, video, unmute].map((one) => wouldBeHeard(one, 'YouTube', sound))).toEqual([false, false, true])
  })
})

/** Finds what `can` names, does it in `takes` ms, and writes down when. */
function said(can: Record<string, string | null>, { takes = 0, waits = [] as string[], knows = false } = {}) {
  let clock = 0
  const did: string[] = []
  const asked: string[] = []
  const looked: string[] = []
  let let_go: Array<() => void> = []
  const doer: PartsDoer<{ rest: string; what: string }, string> = {
    now: () => clock,
    may: () => true,
    find: async (words, _begun, signal) => {
      looked.push(words)
      if (takes > 0) await new Promise<void>((done) => { let_go.push(done); signal.addEventListener('abort', () => done(), { once: true }) })
      if (signal.aborted) return null
      const rest = can[words]
      return rest === undefined || rest === null ? null : { rest, what: words }
    },
    begin: async (row, _said, begun) => {
      asked.push(row.what)
      if (waits.includes(row.what)) return undefined
      did.push(row.what)
      return `${begun ?? ''}${row.what}|`
    },
    ...(knows ? { knows: () => true } : {})
  }
  const sentence = new WhileSaid(doer)
  const settle = async (): Promise<void> => { for (let turn = 0; turn < 30; turn += 1) await Promise.resolve() }
  return {
    sentence, did, asked, looked, settle,
    hear: async (at: number, text: string, still = false) => { clock = at; sentence.hear(text, still); await settle() },
    at: (time: number) => { clock = time },
    found: async () => { for (const done of let_go) done(); let_go = []; await settle() }
  }
}

describe('a pause behind words that are a request already', () => {
  it('has them done as they stand, but not where a word there tells that more comes', async () => {
    const whole = async (text: string): Promise<string[]> => {
      const one = said({ 'search for lofi': '', 'search for lofi and': '' })
      one.sentence.hear(text, true, true)
      await one.settle()
      return one.did
    }
    expect(await whole('search for lofi')).toEqual(['search for lofi'])
    // Not even looked for: "lofi and" may be found as well as "lofi".
    const one = said({ 'search for lofi and': '' })
    one.sentence.hear('search for lofi and', true, true)
    await one.settle()
    expect([one.did, one.looked]).toEqual([[], ['search for lofi']])
  })
})

describe('while it is still being said', () => {
  it('a part is done at the second reading that has it, and the next one after it', async () => {
    const one = said({ '소리 줄여': '', '자막 켜': '', '전체 화면 해 줘': '' })
    await one.hear(0, '소리 줄이고 자막')
    // Two readings of nearly the same sound say nothing about each other.
    await one.hear(100, '소리 줄이고 자막')
    expect(one.did).toEqual([])
    await one.hear(350, '소리 줄이고 자막 켜고 전체')
    expect(one.did).toEqual(['소리 줄여'])
    expect(one.sentence.restOf('소리 줄이고 자막 켜고 전체')).toBe('자막 켜고 전체')
    await one.hear(700, '소리 줄이고 자막 켜고 전체 화면')
    expect(one.did).toEqual(['소리 줄여', '자막 켜'])
    expect(await one.sentence.finish('소리 줄이고 자막 켜고 전체 화면 해 줘')).toEqual({ begun: '소리 줄여|자막 켜|', rest: '전체 화면 해 줘' })
  })

  it('what waits for the end holds up everything behind it, and is handed over as found', async () => {
    const one = said({ '소리 줄여': '', '첫 번째 거 틀어': '', '전체 화면 해': '' }, { waits: ['첫 번째 거 틀어'] })
    await one.hear(0, '소리 줄이고 첫 번째 거 틀고 전체 화면 하고')
    await one.hear(400, '소리 줄이고 첫 번째 거 틀고 전체 화면 하고 내려')
    await one.hear(800, '소리 줄이고 첫 번째 거 틀고 전체 화면 하고 내려 줘')
    expect(one.did).toEqual(['소리 줄여'])
    // Asked for once, not again with every word, nor what comes behind it.
    expect([one.asked, one.looked]).toEqual([['소리 줄여', '첫 번째 거 틀어'], ['소리 줄여', '첫 번째 거 틀어']])
    expect(await one.sentence.finish('소리 줄이고 첫 번째 거 틀고 전체 화면 하고 내려 줘')).toMatchObject({ rest: '첫 번째 거 틀고 전체 화면 하고 내려 줘', next: { what: '첫 번째 거 틀어', rest: '전체 화면 하고 내려 줘' } })
  })

  it('found too long ago, it is looked for again', async () => {
    const one = said({ '소리 줄여': '', '첫 번째 거 틀어': '' }, { waits: ['첫 번째 거 틀어'] })
    await one.hear(0, '소리 줄이고 첫 번째 거 틀고 화면')
    await one.hear(400, '소리 줄이고 첫 번째 거 틀고 화면 키워')
    one.at(3_000)
    expect(await one.sentence.finish('소리 줄이고 첫 번째 거 틀고 화면 키워 줘')).toEqual({ begun: '소리 줄여|', rest: '첫 번째 거 틀고 화면 키워 줘' })
  })

  it('a page opened to play the first of what it finds is told what comes after that', async () => {
    const one = said({ '유튜브에서 재즈 틀어': '틀어줘' }, {})
    await one.hear(0, '유튜브에서 재즈 틀고 화면')
    await one.hear(400, '유튜브에서 재즈 틀고 화면 키워')
    expect(one.did).toEqual(['유튜브에서 재즈 틀어'])
    expect(await one.sentence.finish('유튜브에서 재즈 틀고 화면 키워 줘')).toMatchObject({ rest: '틀고 화면 키워 줘' })
    expect([playItAnd(''), playItAnd('소리 줄여')]).toEqual(['틀어줘', '틀고 소리 줄여'])
  })

  it('tells when the last part was not what was said in the end', async () => {
    const one = said({ '소리 줄여': '' })
    await one.hear(0, '소리 줄이고 자막')
    await one.hear(400, '소리 줄이고 자막 켜')
    expect(await one.sentence.finish('소리 키우고 자막 켜 줘')).toEqual({ begun: '소리 줄여|', rest: '소리 키우고 자막 켜 줘', wrong: true })
  })

  it('nothing begins once it is over or nobody waits for it any more, nor what is only now found', async () => {
    const one = said({ '소리 줄여': '' }, { takes: 1 })
    await one.hear(0, '소리 줄이고 자막')
    await one.hear(400, '소리 줄이고 자막 켜')
    expect([one.looked, one.sentence.busy]).toEqual([['소리 줄여'], true])
    one.sentence.drop()
    await one.found()
    await one.hear(800, '소리 줄이고 자막 켜 줘')
    expect([one.did, one.sentence.done]).toEqual([[], undefined])
  })
})

describe('its end', () => {
  it('waits for nothing that was not said after all', async () => {
    const one = said({ '소리 줄여': '' }, { takes: 1 })
    await one.hear(0, '소리 줄이고 자막')
    await one.hear(400, '소리 줄이고 자막 켜')
    expect(one.sentence.busy).toBe(true)
    // What is looked for is let go of, and nobody has to find it first.
    expect(await one.sentence.finish('소리 키우고 자막 켜 줘')).toBeUndefined()
    expect(one.did).toEqual([])
  })
})

describe('a pause', () => {
  it('has what is over done, a sentence that is not whole among it, and looks for what comes next', async () => {
    const one = said({ '소리 줄여': '', '자막 켜 줘': '' })
    // Nothing was said since: one reading is enough.
    expect(await one.sentence.pause('소리 줄이고')).toBe('known')
    expect(one.did).toEqual(['소리 줄여'])
    expect(await one.sentence.pause('소리 줄이고 자막 켜 줘')).toBe('known')
    expect([one.did, one.looked]).toEqual([['소리 줄여'], ['소리 줄여', '자막 켜 줘']])
    expect(await one.sentence.finish('소리 줄이고 자막 켜 줘')).toMatchObject({ rest: '자막 켜 줘', next: { what: '자막 켜 줘' } })
  })

  it('tells what takes the brain', async () => {
    const one = said({ '소리 줄여': '' })
    expect(await one.sentence.pause('소리 줄이고 이 영상 요약해 줘')).toBe('brain')
    expect(await one.sentence.finish('소리 줄이고 이 영상 요약해 줘')).toEqual({ begun: '소리 줄여|', rest: '이 영상 요약해 줘', next: null })
    expect(await said({}).sentence.pause('이 영상 요약해 줘')).toBeUndefined()
  })

  it('what was looked for behind it is forgotten when more is said', async () => {
    const one = said({ '소리 줄여': '', '자막 켜 줘': '' })
    await one.sentence.pause('소리 줄이고 자막 켜 줘')
    one.sentence.goesOn()
    expect(await one.sentence.finish('소리 줄이고 자막 켜 줘')).toEqual({ begun: '소리 줄여|', rest: '자막 켜 줘' })
  })

  it('looks for nothing where the way of the whole is known', async () => {
    const one = said({ '소리 줄여': '' }, { knows: true })
    expect(await one.sentence.pause('소리 줄이고 이 영상 요약해 줘')).toBe('known')
    expect(one.looked).toEqual(['소리 줄여'])
  })
})
