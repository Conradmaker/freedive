import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import type { RunRecord } from '@shared/runs'
import type { ScreenElement } from '../../src/main/core/element-table'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { livingDesk, type DeskOptions, type LivingDesk } from '../fixtures/living-desk'
import { sceneFor, type Scene } from '../fixtures/scenes'

// TASK-97: the parts of a spoken request are done one by one while the rest of it is still being said. Here a word takes 350 ms, a page
// 900 ms and the brain, a script, 1.3 s; the end of speech is known 260 ms after the last word, or 900 ms where a model is needed.
const [WORD_MS, BRAIN_MS] = [350, 1300]
type Reply = { actions: Array<Record<string, unknown>> }
const DONE: Reply = { actions: [{ type: 'done', summary: '다 했습니다.' }] }
beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

interface Options {
  front?: string
  lang?: string
  desk?: DeskOptions
  settings?: Record<string, unknown>
  answers?: Reply[]
  /** What the recognizer makes of it once it is whole. */
  whole?: string
  /** What it is in the end, where that is not what was read in the pause. */
  last?: string
  /** Something else happens after so many words. */
  after?: Record<number, (engine: Orchestrator, desk: LivingDesk) => void>
  runs?: RunRecord[]
  start?: (desk: LivingDesk) => void
  /** Read every second as well, for a plan on the words so far; 'only' where nothing else reads them (Whisper). */
  partials?: boolean | 'only'
  /** How long the brain takes. */
  brain?: number
  /** After so many words each time. */
  every?: number
  /** What happens instead of its end: the words never come to a turn. */
  instead?: (engine: Orchestrator) => void
}

async function speak(words: string, { front = 'chrome-youtube-video', lang = 'ko', whole = words, ...options }: Options = {}) {
  const desk = livingDesk(front, lang, { loads: 900, timers: true, stream: true, reads: 60, apps: ['메모', 'Notes', 'Google Chrome', '시스템 설정', 'Slack', 'Planner'], ...options.desk })
  options.start?.(desk)
  const asked: Array<{ at: number; prompt: string; dropped?: true }> = []
  const answers = [...(options.answers ?? [])]
  const events: Array<EngineEvent & { at: number }> = []
  const provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
    plan: async (request: { turnId: string; prompt: string; signal?: AbortSignal }) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      const one: (typeof asked)[number] = { at: desk.now(), prompt: request.prompt }
      asked.push(one)
      await Promise.race([desk.sleep(options.brain ?? BRAIN_MS), new Promise<void>((done) => request.signal?.addEventListener('abort', () => { one.dropped = true; done() }, { once: true }))])
      if (one.dropped) throw new Error('aborted')
      return { providerId: 'scripted', ...(answers.shift() ?? DONE) }
    }
  } as unknown as Provider
  const engine = new Orchestrator({
    platform: desk.platform as never,
    frames: desk.frames as never,
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', ttsEnabled: false, learnNames: false, localCommands: true, excludedApps: [], ...options.settings }),
    emit: (event: EngineEvent) => void events.push(event as EngineEvent & { at: number }),
    earlyStart: () => options.settings?.['streamingIntentEnabled'] !== false,
    pastRuns: () => options.runs ?? [],
    now: desk.now,
    sleep: desk.sleep,
    maxSteps: 8
  } as never)
  const pass = async (ms: number): Promise<void> => { for (let gone = 0; gone < ms; gone += 10) await vi.advanceTimersByTimeAsync(10) }
  void engine.startSession()
  await pass(300)
  engine.speechStarted()
  const said = words.split(' ')
  for (const [at] of said.entries()) {
    await pass(WORD_MS)
    const heard = said.slice(0, at + 1).join(' ')
    if (options.partials !== 'only') engine.showHeard(heard)
    if (options.partials && (at + 1) % (options.every ?? 3) === 0) void engine.handlePartialTranscript(heard)
    options.after?.[at + 1]?.(engine, desk)
  }
  const end = desk.now()
  let over: number | undefined
  const result = (instant: boolean) => ({
    did: desk.did, over: over!, instant, desk, engine, events, prompts: asked,
    /** Of what was done, how many deeds before the last word was over. */
    early: desk.at.filter((at) => at <= end).length,
    when: desk.at.map((at) => at - end),
    asked: asked.filter(({ dropped }) => !dropped).map(({ at, prompt }) => ({ at: at - end, prompt })),
    dropped: asked.filter(({ dropped }) => dropped).length,
    parts: events.flatMap((event) => (event.type === 'session.earlyStart' ? [event.phase] : []))
  })
  if (options.instead) {
    await pass(50)
    options.instead(engine)
    await pass(2_000)
    return result(false)
  }
  await pass(150)
  const instant = engine.everydayCommand(whole) !== null || engine.partsReady(whole) || engine.knowsWay(whole)
  if (instant) engine.pausedAt(whole)
  else void engine.prefetchPlan(whole)
  await pass((instant ? 260 : 900) - 150)
  void engine.steer(options.last ?? whole).finally(() => (over = desk.now() - end))
  for (let gone = 0; over === undefined && gone < 40_000; gone += 10) await vi.advanceTimersByTimeAsync(10)
  return result(instant)
}

const [YOUTUBE, NEWS] = ['https://www.youtube.com', { front: 'chrome-article' }] as const
/** What the brain was told is done and what is left, in the words of the prompt. */
const told = (prompt: string): string[] => [...prompt.matchAll(/^- Step \d+: (.*)$/gm)].map(([, step]) => step!).concat(/Still to do, in the user's words: "(.*)"/.exec(prompt)?.[1] ?? [])

describe('a request in parts', () => {
  it('has its first parts done before its last word is said', async () => {
    const now = await speak('소리 줄이고 자막 켜고 아래로 조금 내려 줘', { partials: true })
    expect([now.did, now.early]).toEqual([['key volume-down:2', 'key c', 'scroll 0'], 2])
    expect([now.asked, now.parts]).toEqual([[], ['started', 'committed']])
    // Not with that switched off.
    const before = await speak('소리 줄이고 자막 켜고 아래로 조금 내려 줘', { partials: true, settings: { streamingIntentEnabled: false } })
    expect([before.did, before.early]).toEqual([now.did, 0])
  })

  it('opens its page while it is said, and the brain is asked about that page before it is sure that all was said', async () => {
    const words = '유튜브 열고 이 화면에서 뭐가 제일 볼만한지 골라 줘'
    const { did, early, asked, dropped, over } = await speak(words, { ...NEWS, partials: true })
    expect([did, early, asked.length, dropped]).toEqual([[`open ${YOUTUBE}`], 1, 1, 0])
    expect(asked[0]!.at).toBeLessThan(400)
    expect(told(asked[0]!.prompt)).toEqual([`ok: open-app "${YOUTUBE}"`, '이 화면에서 뭐가 제일 볼만한지 골라 줘'])
    expect(asked[0]!.prompt).toContain('www.youtube.com')
    // At once it would have been asked 0.9 s after the last word, on the page that is just being opened.
    expect(over).toBeLessThan(asked[0]!.at + BRAIN_MS + 50)
    // Nothing in the words has to tell that they are for Freedive: their first part was.
    expect((await speak('유튜브 열고 어제 들은 그 노래 부른 가수 이름이 뭐였더라', NEWS)).asked[0]!.at).toBeLessThan(400)
  })

  it('does nothing a second time, whichever way it was begun', async () => {
    const deeds = async (words: string, options: Options = {}): Promise<string[]> => (await speak(words, { partials: true, ...options })).did
    expect(await deeds('아래로 내리고 자막 켜 줘')).toEqual(['scroll 0', 'key c'])
    expect((await deeds('유튜브 열고 재즈 검색해 줘', NEWS)).filter((one) => one === `open ${YOUTUBE}`)).toHaveLength(1)
    expect(await deeds('아래로 조금 내리고 이 페이지 요약해 줘', NEWS)).toEqual(['scroll 0'])
    // Read once in a second, both parts were there before the first of them was sure to be over.
    const slow = await speak('scroll down and open youtube and then tell me what is worth watching', { ...NEWS, lang: 'en', partials: 'only', every: 5 })
    expect([slow.did, slow.parts]).toEqual([['scroll 0', `open ${YOUTUBE}`], ['started', 'discarded', 'started', 'committed']])
    // The brain, asked on the first five words, did both at once.
    const twice: Options = { ...NEWS, lang: 'en', partials: 'only', every: 5, answers: [{ actions: [...parseLocalCommand('scroll down')!.actions, { type: 'open-app', app: YOUTUBE }] }] }
    const both = await speak('scroll down and open youtube and then tell me what is worth watching', twice)
    expect([both.did, both.early]).toEqual([['scroll 0', `open ${YOUTUBE}`], 2])
    // And where the second of them is the turn's to do.
    expect((await speak('scroll down and open youtube please', { ...twice, brain: 300 })).did).toEqual(['scroll 0', `open ${YOUTUBE}`])
    const page = await speak('please open youtube and then search for jazz', { ...NEWS, lang: 'en', partials: 'only' })
    expect(page.did.filter((one) => one.startsWith('open '))).toEqual([`open ${YOUTUBE}`])
    expect(page.when[0]).toBeLessThan(-1000)
  })

  it('looks for things on the site it opened, not on the web', async () => {
    const [box, address] = [['focus “검색”', 'key cmd+a', 'key backspace', 'type "재즈"', 'key enter'], `open ${YOUTUBE}/results?search_query=${encodeURIComponent('재즈')}`]
    const there = await speak('유튜브 열고 재즈 검색해 줘', NEWS)
    expect([there.did, there.asked, there.desk.scene().title]).toEqual([[`open ${YOUTUBE}`, ...box], [], '재즈 - YouTube - Chrome'])
    // The page is not there yet, or never comes: its results are asked for by their address.
    for (const desk of [{ loads: 3_000 }, { never: true }]) expect((await speak('유튜브 열고 재즈 검색해 줘', { ...NEWS, desk })).did).toEqual([`open ${YOUTUBE}`, address])
    // To play it is to play the first of what is found for it, and what follows is done over that.
    const plays = await speak('유튜브 열고 재즈 틀고 소리 줄여 줘', { ...NEWS, desk: { loads: 400 } })
    expect([plays.did.slice(-2), plays.asked]).toEqual([[expect.stringMatching(/^click “재즈 /), 'key volume-down:2'], []])
    // Which one is chosen by the brain, on the page of what was found.
    const chosen = await speak('유튜브 열고 20분짜리 요가 영상 틀어 줘', { ...NEWS, desk: { loads: 3_000 } })
    expect([chosen.did.length, chosen.asked.length, told(chosen.asked[0]!.prompt).at(-1)]).toEqual([2, 1, '20분짜리 요가 영상 틀어 줘'])
    // As soon as it is there: nothing on it is looked for by rule first.
    expect((await speak('유튜브 열고 20분짜리 요가 영상 틀어 줘', NEWS)).asked[0]!.at).toBeLessThan(2_100)
    // The site is not opened twice when its page never comes.
    const never = await speak('유튜브에서 재즈 틀고 소리 줄여 줘', { ...NEWS, desk: { never: true } })
    expect(never.did.filter((one) => one.startsWith('open '))).toHaveLength(1)
    // "There" is the site.
    const said = await speak('유튜브 들어가고 거기서 재즈 틀어 줘', NEWS)
    expect([said.did.filter((one) => /^open|^type/.test(one)), said.asked]).toEqual([[`open ${YOUTUBE}`, 'type "재즈"'], []])
    // Where nothing is known of its search, the web is not searched instead.
    const other = await speak('인스타 열고 여행 검색해 줘', NEWS)
    expect([other.did, other.asked.length]).toEqual([['open https://www.instagram.com'], 1])
  })

  it('needs no brain either when all of it comes at once', async () => {
    const found = `open ${YOUTUBE}/results?search_query=${encodeURIComponent('재즈')}`
    const { did, asked } = await speak('유튜브에서 재즈 틀고 소리 줄여 줘', { ...NEWS, settings: { streamingIntentEnabled: false } })
    expect([did, asked]).toEqual([[found, expect.stringMatching(/^click “재즈/), 'key volume-down:2'], []])
  })

  it('makes no sound while they speak: what would, and all behind it, waits for the end', async () => {
    const video = await speak('두 번째 영상 틀고 전체 화면으로 해 줘', { front: 'chrome-youtube-results' })
    expect([video.did, video.when[0], video.parts]).toEqual([['click “고양이 목욕시키는 법 5분 40초”', 'key f'], 260, []])
    // The list it picks from is looked up meanwhile.
    const first = await speak('유튜브에서 재즈 틀고 소리 줄여 줘', NEWS)
    expect(first.did).toEqual([expect.stringContaining('youtube.com/results?search_query='), expect.stringMatching(/^click “재즈 /), 'key volume-down:2'])
    expect([first.early, first.when[1], first.asked]).toEqual([1, 260, []])
  })

  it('waits for a page in the time that has passed since it was opened, not anew', async () => {
    const pane = await speak('사운드 눌러서 알림 눌러 줘', { front: 'settings' })
    // Nothing on the screen tells whether the first press did anything: after 0.6 s it did what it does.
    expect([pane.did, pane.early, pane.when[1]]).toEqual([['click “사운드”', 'click “알림”'], 1, 260])
    // The same words stand on the page that is being left.
    const page = await speak('뒤로 가서 댓글 보여 줘', NEWS)
    expect([page.did, page.asked, page.when[1]! - page.when[0]! > 900]).toEqual([['key cmd+[', 'click “댓글 128”'], [], true])
    // Nor when it was heard a little differently in the end, and is looked for once more.
    const again = await speak('뒤로 가서 댓글 보여', { ...NEWS, last: '뒤로 가서 댓글 보여 줘.', desk: { loads: 3_000 } })
    expect([again.did, again.when[1]! - again.when[0]! > 2_900]).toEqual([['key cmd+[', 'click “댓글 128”'], true])
  })

  it('is not begun by the reason that is told first, and done once', async () => {
    for (const [words, lang] of [['시끄러워서 그런데 소리 줄이고 자막 켜 줘', 'ko'], ['it is too loud, turn it down and turn on captions', 'en']] as const) {
      const now = await speak(words, { lang })
      expect([words, now.did, now.asked]).toEqual([words, ['key volume-down:2', 'key c'], []])
    }
  })

  it('writes into the app it opened, in front already or not', async () => {
    for (const front of ['chrome-article', 'notes']) {
      const { did, asked, early, over } = await speak('open Notes and type hello', { front, lang: 'en' })
      expect([front, did, early, asked]).toEqual([front, ['open Notes', 'type "hello"'], 1, []])
      expect(over).toBeLessThan(1_300)
    }
  })

  it('goes on in the app that is in front already', async () => {
    const { did, asked, over } = await speak('메모 열고 새 메모 만들어 줘', { front: 'notes' })
    expect([did, asked]).toEqual([['open Notes', 'key cmd+n'], []])
    expect(over).toBeLessThan(1_000)
  })

  it('knows the app in front by its name on disk, too: "Notes" is 메모 on a Korean Mac', async () => {
    const { over, asked } = await speak('메모 열고 이거 다듬어 줘', { front: 'notes' })
    // It had waited 5 s for an app that was there.
    expect([asked.length, asked[0]!.at < 1000, over < 2500]).toEqual([1, true, true])
  })

  it('reads the menu of an app that has only just come to the front', async () => {
    const onApp = (name: string): Scene | undefined => (name === 'Notes' ? sceneFor('notes', 'ko') : undefined)
    for (const settings of [{}, { streamingIntentEnabled: false }]) {
      const { did, prompts } = await speak('메모 열고 새로운 폴더 만들어 줘', { front: 'finder', settings, desk: { onApp } })
      expect([did, prompts.length]).toEqual([['open Notes', 'menu 파일 > 새로운 폴더'], 0])
    }
  })

  it.each([['ko', '장 볼 거 우유 하나 적어 둬'], ['en', 'jot down some milk']])('goes on in the app in front when the brain opens it first (%s)', async (lang, words) => {
    const write: Reply = { actions: [{ type: 'open-app', app: 'Notes' }, { type: 'type', text: '우유' }] }
    const { did, prompts, over } = await speak(words, { front: 'notes', lang, answers: [write] })
    expect([did, prompts.length]).toEqual([['open Notes', 'type "우유"'], 2])
    // Nothing had to come, so nothing was seen to come: 5 s of looking, nothing typed, and one question more.
    expect(over).toBeLessThan(900 + 2 * BRAIN_MS + 900)
  })

  it('waits for the player, not for the page, to make the picture bigger', async () => {
    const { did, asked } = await speak('유튜브에서 재즈 틀고 화면 키워 줘', NEWS)
    expect([did.at(-1), did.length, asked]).toEqual(['key f', 3, []])
  })

  it.each([['ko', '첫 번째 영상 틀고 전체 화면으로 해 줘'], ['en', 'play the first video and go full screen'], ['zh', '点第一个视频然后全屏'], ['zh', '点第一个视频，放大看']])('nor does it blow up the window instead (%s: %s)', async (lang, words) => {
    const { did, asked } = await speak(words, { front: 'chrome-youtube-results', lang })
    expect([did.at(-1), did.length, asked]).toEqual(['key f', 2, []])
  })

  it('has the brain asked soon where an app shows nothing that has a name', async () => {
    const bare = await speak('Planner 열고 이번 주 일정 정리해 줘', { ...NEWS, desk: { onApp: () => ({ app: 'Planner', title: '', elements: [], menu: [], sound: undefined }) as unknown as Scene } })
    expect(bare.did).toEqual(['open Planner'])
    expect(bare.asked[0]!.at).toBeLessThan(1_500)
  })

  it('has the brain asked soon about what is not on a page that stands still', async () => {
    const same = await speak('소리 줄이고 자막 켜고 전체 화면', NEWS)
    expect(same.asked[0]!.at).toBeLessThan(700)
    const other = await speak('뒤로 가서 자막 켜 줘', NEWS)
    expect(other.asked[0]!.at).toBeLessThan(1_200)
  })

  it('presses once for a search box, also when something else comes up', async () => {
    const button = { role: 'Button', label: '검색', x: 900, y: 80, width: 40, height: 40, inPage: true } as ScreenElement
    const shelf = [...Array(9)].map((_, at) => ({ role: 'Link', label: `책 ${at + 1}`, x: 300, y: 200 + at * 60, width: 200, height: 30, inPage: true }) as ScreenElement)
    const page = (title: string, elements: ScreenElement[]): Scene => ({ app: 'Google Chrome', title, elements, menu: [], sound: undefined }) as unknown as Scene
    const { did } = await speak('고양이 검색하고 첫 번째 거 열어 줘', { ...NEWS, start: (desk) => desk.put(page('서점 - Chrome', [button, ...shelf])), desk: { loads: 200, onPress: () => page('서점 메뉴 - Chrome', [button, ...shelf.map((one) => ({ ...one, label: `메뉴 ${one.label}` }))]) } })
    expect(did.filter((one) => one === 'click “검색”')).toHaveLength(1)
  })

  it('takes what was put right behind a part that is done', async () => {
    const { did, asked, early } = await speak('소리 줄이고 두 번째 거 아니 세 번째 거 틀어 줘')
    expect([did, early, asked]).toEqual([['key volume-down:2', 'click “서울 야경 드론 촬영 12분 3초”'], 1, []])
    // Taken back altogether, that is for the brain.
    expect((await speak('소리 줄이고 자막 켜 아니다 됐어')).did).toEqual(['key volume-down:2'])
  })

  it('is over with its last word when that was all of it, or a remark', async () => {
    const remark = await speak('10초 뒤로 가 봐 방금 뭐라고 했지')
    expect([remark.did, remark.early, remark.asked, remark.over]).toEqual([['key j'], 1, [], 260])
    const phone = await speak('음악 잠깐 꺼 봐 전화 왔어')
    expect([phone.did, phone.asked]).toEqual([['key k'], []])
    // Left hanging, what was said is done in the pause already.
    const hanging = await speak('소리 줄이고 자막 켜고')
    expect([hanging.did, hanging.when[1]! < 300, hanging.asked]).toEqual([['key volume-down:2', 'key c'], true, []])
  })

  it('takes back what turned out to be something else', async () => {
    const { did, asked } = await speak('소리 줄이고 자막 켜 줘', { whole: '소리 키우고 자막 켜 줘' })
    expect(did).toEqual(['key volume-down:2', 'key volume-to:40', 'key volume-up:2', 'key c'])
    expect(asked).toEqual([])
  })

  it('goes on by rule where a part leaves nothing to see', async () => {
    expect((await speak('새로고침하고 맨 아래로 내려 줘', NEWS)).did).toEqual(['key cmd+r', 'key cmd+down'])
    const saved = await speak('저장하고 새 메모 만들어 줘', { front: 'notes' })
    expect([saved.did, saved.asked]).toEqual([['key cmd+s', 'key cmd+n'], []])
  })
})

describe('a request whose way is known', () => {
  const one = (role: string, label: string, y: number): ScreenElement => ({ role, label, x: 500, y, width: 200, height: 40 }) as ScreenElement
  const page = (title: string, ...elements: ScreenElement[]): Scene => ({ app: 'Planner', title, elements, menu: [], sound: undefined }) as unknown as Scene
  const PAGES: Record<string, Scene> = { 보고서: page('보고서', one('Button', '내보내기', 200)), 내보내기: page('내보내기', one('Button', 'PDF 미리보기', 300)), 'PDF 미리보기': page('PDF 미리보기', one('Button', '확대', 300)) }
  const words = '보고서 누르고 매출 자료를 PDF로 미리 보여 줘'
  const step = (role: string, label: string): RunRecord['steps'][number] => ({ action: { type: 'click', x: 1, y: 1, label }, role, app: 'Planner' })
  const ran = (way?: number): RunRecord => ({ id: 'run-1', at: Date.now() - 900_000, ms: 4_000, request: words, end: 'verified', allowed: 0, refused: 0, apps: ['Planner'], steps: [step('RadioButton', '보고서'), step('Button', '내보내기'), step('Button', 'PDF 미리보기')], ...(way ? { way } : {}) })
  const options: Options = { desk: { loads: 400, onPress: ({ label }) => PAGES[label] ?? null }, start: (desk) => desk.put(page('Planner', one('RadioButton', '보고서', 120), one('RadioButton', '달력', 180))) }

  it('begins it while it is said, and goes on without the brain', async () => {
    const known = await speak(words, { ...options, runs: [ran(3)] })
    expect([known.did, known.early, known.instant, known.asked, known.dropped]).toEqual([['click “보고서”', 'click “내보내기”', 'click “PDF 미리보기”'], 1, true, [], 0])
    // Walked for the first time, its end is looked at by the brain.
    const first = await speak(words, { ...options, runs: [ran()] })
    expect([first.did, first.instant, first.asked.length, first.dropped]).toEqual([known.did, false, 1, 0])
    expect(told(first.asked[0]!.prompt)).toEqual(['ok: click "보고서"', expect.stringContaining('ok: click "내보내기"; ok: click "PDF 미리보기"')])
    // Never done before, the brain does all that is left.
    expect((await speak(words, options)).asked[0]!.at).toBeLessThan(400)
  })
})

describe('nothing is done ahead', () => {
  const words = '소리 줄이고 자막 켜고 아래로 내려 줘'
  const ahead = async (options: Options, said = words): Promise<number> => (await speak(said, options)).early
  it('of what asks first, is switched off or left alone', async () => {
    expect(await ahead({})).toBe(2)
    for (const settings of [{ approvalMode: 'ask' }, { mode: 'dry-run' }, { localCommands: false }, { excludedApps: ['Google Chrome'] }]) expect(await ahead({ settings }), JSON.stringify(settings)).toBe(0)
  })

  it('while their hands are on it', async () => {
    const every = (what: (engine: Orchestrator, desk: LivingDesk) => void): Options['after'] => Object.fromEntries([...Array(8)].map((_, at) => [at, what]))
    const holds = (desk: LivingDesk): void => void ((desk.platform['driver'] as { pressedInputs?: () => string[] }).pressedInputs = () => ['alt'])
    expect(await ahead({ start: holds })).toBe(0)
    expect(await ahead({ after: every((engine) => void setTimeout(() => engine.notifyKeys(['a']), 250)) })).toBe(0)
  })

  it('of words to somebody else, or about what is under way', async () => {
    expect(await ahead({}, '여보 소리 줄이고 이리 와 봐')).toBe(0)
    expect(await ahead({ after: { 1: (engine) => engine.speechOverOwn() } })).toBe(0)
    expect(await ahead({}, '소리 줄이고 아니 자막 켜 줘')).toBe(0)
  })

  it('of what cannot be taken back', async () => {
    const saved = await speak('즐겨찾기에 추가하고 새 탭 열어 줘', NEWS)
    expect([saved.did, saved.early]).toEqual([['key cmd+d', 'key cmd+t'], 0])
  })
})

describe('what was done ahead', () => {
  it('belongs to the request that it was the beginning of', async () => {
    const { events } = await speak('소리 줄이고 자막 켜고 아래로 조금 내려 줘')
    const steps = events.flatMap((event) => (event.type === 'action' && event.status === 'done' && event.action.type !== 'done' ? [event.turnId] : []))
    const taken = events.find((event) => event.type === 'session.earlyStart' && event.phase === 'committed')
    expect(steps).toHaveLength(3)
    expect(new Set(steps)).toEqual(new Set([(taken as { turnId?: string }).turnId]))
    expect(events.filter((event) => event.type === 'session.done')).toHaveLength(1)
  })

  it('is told to the brain with the next request, as anything else that was done', async () => {
    const { engine, asked, prompts, desk } = await speak('소리 줄이고 자막 켜 줘')
    expect([asked, desk.did]).toEqual([[], ['key volume-down:2', 'key c']])
    void engine.sendText('이 채널은 뭐 하는 데야?')
    for (let gone = 0; gone < 4_000; gone += 10) await vi.advanceTimersByTimeAsync(10)
    expect(prompts).toHaveLength(1)
    expect(prompts[0]!.prompt).toContain('소리 줄이고 자막 켜 줘')
    expect(prompts[0]!.prompt).toMatch(/volume-down/)
  })

  it('is nobody\'s when it was stopped or was no request, and nothing comes after it', async () => {
    for (const instead of [(engine: Orchestrator) => void engine.stop('user'), (engine: Orchestrator) => engine.voiceWasNothing()]) {
      // The second part was just being looked for.
      const { did, parts, asked } = await speak('소리 줄이고 자막 켜고 아래로', { instead })
      expect([did, parts, asked]).toEqual([['key volume-down:2'], ['started', 'dropped'], []])
    }
  })
})

describe('a request that is whole as it stands (TASK-99)', () => {
  const EN: Options = { lang: 'en' }
  const typed = (did: string[]): string[] => did.filter((one) => /^type/.test(one))
  it('is begun at the pause, though more may come and its end is waited for', async () => {
    for (const [words, options] of [['search for lofi', EN], ['재즈 검색해 줘', {}], ['재즈 틀어 줘', {}]] as Array<[string, Options]>) {
      const { did, when, asked, parts } = await speak(words, options)
      // The end of speech is 0.9 s after the last word here.
      expect([words, typed(did).length, when[0]! < 300, asked.length, parts]).toEqual([words, 1, true, 0, ['started', 'committed']])
    }
    expect((await speak('재즈 틀어 줘')).did.at(-1)).toBe('click “재즈 서울 야경 드론 촬영 12분 3초”')
  })

  it('is done once more, as it was meant, when more came', async () => {
    const { did, asked, over } = await speak('search for cat', { ...EN, last: 'search for cat videos' })
    expect([typed(did), asked.length]).toEqual([['type "cat"', 'type "cat videos"'], 0])
    expect(over).toBeLessThan(1500)
    // What came is another part of it: nothing is done twice.
    const more = await speak('재즈 검색해 줘', { last: '재즈 검색해 줘 그리고 첫 번째 거 틀어 줘' })
    expect([typed(more.did), more.did.at(-1), more.asked.length]).toEqual([['type "재즈"'], 'click “재즈 서울 야경 드론 촬영 12분 3초”', 0])
  })

  it('and waits for the end with somebody who speaks slowly', async () => {
    const { when, asked } = await speak('search for lofi', { ...EN, settings: { slowSpeech: true } })
    expect([when[0]! >= 900, asked.length]).toEqual([true, 0])
  })
})
