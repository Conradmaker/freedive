import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import type { Provider } from '@shared/provider'
import { livingDesk, type DeskOptions, type LivingDesk } from '../fixtures/living-desk'
import type { Scene } from '../fixtures/scenes'

// TASK-96: between two steps nobody looks at intervals any more where a stream of the screen is open. The brain is asked when the page
// stands there, not half a second later, and not before.
type Reply = { actions: Array<Record<string, unknown>> }
const one = (role: string, label: string, y: number, more: Partial<ScreenElement> = {}): ScreenElement => ({ role, label, x: 500, y, width: 200, height: 30, ...more }) as ScreenElement
const web = (title: string, ...elements: ScreenElement[]): Scene => ({ app: 'Google Chrome', title: `${title} - Chrome`, elements, menu: [], sound: undefined }) as unknown as Scene
const links = (of: string, n = 20): ScreenElement[] => Array.from({ length: n }, (_, at) => one('Link', `${of} ${String.fromCharCode(97 + at)}`, 100 + at * 35))
const click = (label: string): Record<string, unknown> => ({ type: 'click', label, x: 0, y: 0, byName: true })
const DONE: Reply = { actions: [{ type: 'done', summary: '다 했습니다.' }] }
const [HOME, PRICES] = [web('Home', one('Link', 'Prices', 60), ...links('news')), web('Prices', ...links('plan'))]
const BRAIN_MS = 1300
beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

type Asked = { turnId: string; prompt: string; signal?: AbortSignal; onText?: (text: string) => void }
const engine = (desk: LivingDesk, plan: (request: Asked) => Promise<Reply>): Orchestrator => new Orchestrator({
  platform: desk.platform as never,
  frames: desk.frames as never,
  getProvider: () => ({
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
    plan: async (request: Asked) => ({ providerId: 'scripted', ...(request.turnId.endsWith('-pick') ? { actions: [] } : await plan(request)) })
  }) as unknown as Provider,
  settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', ttsEnabled: false, learnNames: false, localCommands: false }),
  emit: () => undefined,
  now: desk.now,
  sleep: desk.sleep,
  maxSteps: 6
} as never)

async function run(front: Scene, answers: Reply[], options: DeskOptions & { app?: string; meanwhile?: (desk: LivingDesk) => void; motion?: null | (() => Promise<null>); followed?: (desk: LivingDesk) => boolean; away?: boolean; brain?: number; starts?: number } = {}) {
  const desk = livingDesk('chrome-article', 'ko', { loads: 600, timers: true, stream: true, ...options })
  desk.put(front)
  if (options.motion !== undefined) options.motion ? (desk.frames['motion'] = options.motion) : delete desk.frames['motion']
  if (options.followed) Object.assign(desk.platform, { noteLink: async () => options.away !== false, followedLink: async () => (options.followed!(desk) ? { within: false } : null) })
  const asked: Array<{ at: number; prompt: string }> = []
  const rest = [...answers]
  const orchestrator = engine(desk, async (request) => {
    asked.push({ at: desk.now(), prompt: request.prompt })
    const reply = async (): Promise<Reply> => {
      if (options.starts !== undefined && rest[0]) {
        await desk.sleep(options.starts)
        request.onText?.(JSON.stringify({ actions: rest[0].actions.map(({ type, label, summary }) => ({ type, label, summary })) }))
      }
      const half = (options.brain ?? BRAIN_MS) / 2
      await desk.sleep(half)
      options.meanwhile?.(desk)
      await desk.sleep(half)
      return rest.shift() ?? DONE
    }
    // Withdrawn before it said anything, it has said nothing.
    const answer = await Promise.race([reply(), new Promise<null>((done) => request.signal?.addEventListener('abort', () => done(null), { once: true }))])
    if (!answer) throw new Error('aborted')
    return answer
  })
  let over = false
  void orchestrator.sendText('please do what this page needs next').finally(() => (over = true))
  for (let passed = 0; !over && passed < 60_000; passed += 10) await vi.advanceTimersByTimeAsync(10)
  /** From what was done to the question after it. */
  const waited = asked.slice(1).map(({ at }) => at - Math.max(...desk.at.filter((done) => done <= at)))
  return { did: desk.did, at: desk.at, asked, waited, desk, end: orchestrator['lastTurnEnd'] }
}

const open: Reply[] = [{ actions: [click('Prices')] }, DONE]
const to = (scene: Scene) => ({ label }: ScreenElement): Scene | null => (label === 'Prices' ? scene : null)
const OLD_WAY = { motion: null } as const
/** Which page the brain was asked about, by its last control. */
const sees = (prompt: string): string => (/plan t/.test(prompt) ? 'all of it' : /plan a/.test(prompt) ? 'half of it' : 'the page before')

describe('a page that comes, seen on a stream of the screen', () => {
  it('is asked about when it stands there, not at the next look', async () => {
    const [now, before] = [await run(HOME, open, { onPress: to(PRICES), whole: true }), await run(HOME, open, { onPress: to(PRICES), whole: true, ...OLD_WAY })]
    expect([now.asked, before.asked].map((asked) => sees(asked[1]!.prompt))).toEqual(['all of it', 'all of it'])
    // It came 600 ms after the click, and 80 more say that it is not still drawing.
    expect(now.waited).toEqual([680])
    expect(before.waited[0]).toBeGreaterThan(1_000)
    // A read of its controls that began when it had come counts for that time.
    expect((await run(HOME, open, { onPress: to(PRICES), whole: true, reads: 100 })).waited[0]).toBeLessThan(800)
  })

  it('whose address is there before it is not taken for the page', async () => {
    const same = { ...PRICES, title: HOME.title }
    const { asked, waited } = await run(HOME, open, { onPress: to(same), whole: true, marks: true, followed: (desk) => desk.now() >= desk.at[0]! + 200 })
    expect([sees(asked[1]!.prompt), waited]).toEqual(['all of it', [680]])
    // There for a while and nothing has come of it: then this is the page.
    const stays = await run(HOME, open, { onPress: () => null, marks: true, followed: (desk) => desk.now() >= desk.at[0]! + 200 })
    expect(stays.waited[0]).toBeGreaterThan(600)
    expect(stays.waited[0]).toBeLessThan(900)
  })

  it('that never ends to grow is asked about all the same', async () => {
    let grows = false
    const meanwhile = (desk: LivingDesk): void => {
      if (grows) return
      grows = true
      for (let n = 1; n < 40; n += 1) setTimeout(() => desk.put({ ...PRICES, elements: [...PRICES.elements.slice(0, 5), ...links(`row ${n}`)] }), BRAIN_MS / 2 + 300 + n * 60)
    }
    const { waited } = await run(HOME, open, { onPress: to(PRICES), whole: true, loads: 300, meanwhile })
    expect(waited[0]).toBeLessThan(300 + 500)
  })

  it('that says it is loading is waited for; a chapter called so is not', async () => {
    const page = { ...PRICES, elements: [...PRICES.elements, one('Link', 'Fetching Data', 900)] }
    const says = (words: string, until = Infinity) => ({ onPress: to(page), whole: true, texts: ({ title }: Scene) => (title === page.title && Date.now() < until ? [words] : []) })
    expect((await run(HOME, open, says('Fetching Data'))).waited).toEqual([680])
    // For so long and no longer: some never take the word away.
    const next: Reply[] = [{ actions: [click('Prices')] }, { actions: [click('plan c')] }, DONE]
    const forever = await run(HOME, next, { ...says('Loading…'), onPress: ({ label }) => (label === 'Prices' ? page : label === 'plan c' ? { ...page, elements: links('deal') } : null) })
    expect(forever.waited[0]).toBeGreaterThan(1_500)
    expect(forever.waited[1]).toBeLessThan(900)
    expect((await run(HOME, open, says('Loading…', Date.now() + 1300 + 1100))).waited[0]).toBeLessThan(1_500)
    // Neither is it without a stream.
    expect((await run(HOME, open, { ...says('Fetching Data'), ...OLD_WAY })).waited[0]).toBeLessThan(1_100)
  })

  it('with a video on it is asked about after a moment, and never waited for again', async () => {
    const deals = { ...PRICES, elements: links('deal') }
    const { waited, asked } = await run(HOME, [{ actions: [click('Prices')] }, { actions: [click('plan c')] }, DONE], { onPress: ({ label }) => (label === 'Prices' ? PRICES : label === 'plan c' ? deals : null), whole: true, reads: 60, plays: ({ title }) => title === PRICES.title })
    expect(waited[0]).toBeGreaterThan(600 + 250)
    expect(waited[0]).toBeLessThan(600 + 500)
    expect(waited[1]).toBeLessThan(600 + 130)
    expect(asked[2]!.prompt).toContain('deal t')
  })

  it('that was only still drawing then is waited for like any other after it', async () => {
    let [desk, from]: [LivingDesk | undefined, number] = [undefined, Infinity]
    const drawing = ({ title }: Scene): boolean => { if (title === PRICES.title) from = Math.min(from, Date.now()); return Date.now() - from < 500 }
    // The next list comes one after the other, 50 ms apart.
    const onPress = ({ label }: ScreenElement): Scene | null => {
      if (label === 'plan c') for (let n = 1; n <= 5; n += 1) setTimeout(() => desk!.put({ ...PRICES, elements: links('deal', n * 4) }), 200 + n * 50)
      return label === 'Prices' ? PRICES : null
    }
    const { waited, asked } = await run(HOME, [{ actions: [click('Prices')] }, { actions: [click('plan c')] }, DONE], { onPress, whole: true, reads: 60, plays: drawing, meanwhile: (now) => (desk = now) })
    expect(waited[0]).toBeGreaterThan(600 + 250)
    expect(asked).toHaveLength(3)
    expect(asked[2]!.prompt).toContain('deal t')
  })

  it('that has nothing to press yet gets a moment to say what it has', async () => {
    const empty = { ...PRICES, elements: [] }
    const { waited } = await run(HOME, open, { onPress: to(empty), whole: true, loads: 300 })
    expect(waited[0]).toBeGreaterThan(900)
    expect(waited[0]).toBeLessThan(1_200)
  })

  it('a link that leads nowhere else brings none: its answer is enough', async () => {
    const more = { ...HOME, elements: [...HOME.elements, one('Text', 'three more', 950)] }
    const run2 = (away: boolean) => run(HOME, open, { onPress: to(more), whole: true, loads: 200, followed: () => false, away })
    const [stays, leads] = [await run2(false), await run2(true)]
    expect([stays.waited, stays.asked[1]!.prompt.includes('three more')]).toEqual([[280], true])
    expect(leads.waited[0]).toBeGreaterThan(1_500)
  })
})

describe('the brain was asked too early', () => {
  it('about half of the page: it is asked again when the rest has come', async () => {
    const { asked, waited, did } = await run(HOME, open, { onPress: to(PRICES) })
    expect(asked.map(({ prompt }) => sees(prompt))).toEqual(['the page before', 'half of it', 'all of it'])
    // The rest came at 600. The question that was withdrawn has cost no time.
    expect(waited[1]).toBeLessThan(700)
    expect(did).toEqual(['click “Prices”'])
    expect(asked[2]!.prompt).toContain('click "Prices"')
    expect(asked[2]!.prompt).not.toContain('took a moment')
  })

  it('what the click changed is told against the page before it, not against the half', async () => {
    const panel = (n: number): Scene => ({ ...HOME, elements: [...HOME.elements, ...links('choice', n)] })
    const { asked } = await run(HOME, open, { onPress: ({ label }) => (label === 'Prices' ? panel(4) : null), whole: true, loads: 200, meanwhile: (desk) => { if (desk.scene().elements.length > HOME.elements.length) desk.put(panel(8)) } })
    expect(asked).toHaveLength(3)
    const changed = /What your last step changed[^\n]*(?:\n[^\n]+)*/.exec(asked[2]!.prompt)?.[0]
    expect(changed).toContain('choice a')
    expect(changed).toContain('choice h')
  })

  it('about the page before, as the server was slow: what was said of the click is taken back', async () => {
    const { asked, waited, did, end } = await run(HOME, open, { onPress: to(PRICES), whole: true, loads: 1100 })
    expect(asked.map(({ prompt }) => sees(prompt))).toEqual(['the page before', 'the page before', 'all of it'])
    expect(asked[1]!.prompt).toContain('No visible change after the previous click')
    expect(waited[1]).toBeLessThan(1_250)
    expect(asked[2]!.prompt).not.toMatch(/No visible change|no visible change seen/)
    expect(asked[2]!.prompt).toContain('What you did last took a moment')
    expect(asked[2]!.prompt).toContain('click "Prices" (screen changed a moment later)')
    expect([did, end?.failed]).toEqual([['click “Prices”'], false])
    // Nothing ever came of this one.
    expect((await run(HOME, open, { onPress: () => null })).end?.failed).toBe(true)
  })

  it('after that the very same press may be made again', async () => {
    const again = { ...PRICES, elements: [one('Link', 'Prices', 60), ...PRICES.elements] }
    const { did } = await run(HOME, [{ actions: [click('Prices')] }, DONE, { actions: [click('Prices')] }, DONE], { onPress: to(again), whole: true, loads: 1100 })
    expect(did).toEqual(['click “Prices”', 'click “Prices”'])
  })

  it('late and then half of it: twice, and no more than that', async () => {
    const { asked } = await run(HOME, open, { onPress: to(PRICES), loads: 1600 })
    expect(asked.map(({ prompt }) => sees(prompt))).toEqual(['the page before', 'the page before', 'half of it', 'all of it'])
    // One that never ends to bring more.
    const endless = await run(HOME, open, { onPress: ({ label }) => (label === 'Prices' ? PRICES : null), whole: true, meanwhile: (desk) => desk.put({ ...PRICES, elements: links(`more ${desk.now()}`) }) })
    expect(endless.asked.length).toBeLessThanOrEqual(4)
  })

  it('a few new words are no new page, and late in the answer neither is a tenth of it', async () => {
    const some = (n: number) => (desk: LivingDesk): void => { if (/Prices/.test(desk.scene().title)) desk.put({ ...PRICES, elements: [...PRICES.elements, ...links('ad', n)] }) }
    const asks = async (n: number, brain?: number): Promise<number> => (await run(HOME, open, { onPress: to(PRICES), whole: true, meanwhile: some(n), ...(brain ? { brain } : {}) })).asked.length
    expect([await asks(2), await asks(5)]).toEqual([2, 3])
    // Three on a page of nine are a third of it and still only three.
    const small = { ...PRICES, elements: links('plan', 6) }
    const three = await run(HOME, open, { onPress: to(small), whole: true, meanwhile: (desk) => { if (/Prices/.test(desk.scene().title)) desk.put({ ...small, elements: [...small.elements, ...links('ad', 3)] }) } })
    expect(three.asked).toHaveLength(2)
    // The brain of this one takes four seconds, and what comes comes after two.
    expect([await asks(5, 4000), await asks(30, 4000)]).toEqual([2, 3])
  })

  it('an answer that has begun is not called back', async () => {
    const { asked, did } = await run(HOME, [{ actions: [click('Prices')] }, { actions: [click('plan c')] }, DONE], { onPress: to(PRICES), whole: true, starts: 100, meanwhile: (desk) => { if (/Prices/.test(desk.scene().title)) desk.put({ ...PRICES, elements: [...PRICES.elements, ...links('ad')] }) } })
    expect([asked.length, did]).toEqual([3, ['click “Prices”', 'click “plan c”']])
    expect(asked[2]!.prompt).toContain('click "plan c"')
  })
})

describe('the looks of a step, on a stream of the screen', () => {
  const sorts = { ...HOME, elements: [...HOME.elements, one('Button', 'Sort', 950)] }
  const sorted = { ...sorts, elements: [...sorts.elements, one('MenuItem', 'Low to high', 970)] }
  const twice: Reply[] = [{ actions: [click('Sort'), click('Low to high')] }, DONE]

  it('the second thing of a reply is pressed as soon as it comes up', async () => {
    const press = { onPress: ({ label }: ScreenElement) => (label === 'Sort' ? sorted : null), whole: true, marks: true, loads: 310 }
    const [now, before] = [await run(sorts, twice, press), await run(sorts, twice, { ...press, ...OLD_WAY })]
    expect([now.did, before.did]).toEqual([['click “Sort”', 'click “Low to high”'], ['click “Sort”', 'click “Low to high”']])
    const [fast, slow] = [now, before].map(({ at }) => at[1]! - at[0]!)
    // Looked at every 150 ms it was found at 450.
    expect(fast).toBeLessThan(420)
    expect(slow).toBeGreaterThanOrEqual(450)
  })

  it('what moved while the brain was asked is not what the click did', async () => {
    const [news, dead] = [{ ...HOME, elements: [...HOME.elements, one('Text', 'breaking news', 950)] }, { onPress: () => null }]
    let first = true
    const meanwhile = (desk: LivingDesk): void => { if (first) desk.put(news); first = false }
    const now = await run(HOME, open, { ...dead, meanwhile })
    expect(now.asked[1]!.prompt).toContain('No visible change after the previous click')
    first = true
    const before = await run(HOME, open, { ...dead, meanwhile, ...OLD_WAY })
    expect(before.asked[1]!.prompt).not.toContain('No visible change')
  })

  it('with a helper that says nothing they are taken as if there were none', async () => {
    const press = { onPress: to(PRICES) }
    const [silent, without] = [await run(HOME, open, { ...press, motion: async () => null }), await run(HOME, open, { ...press, ...OLD_WAY })]
    expect([silent.did, silent.waited]).toEqual([without.did, without.waited])
  })

  it('stopped by the user nobody waits for the helper', async () => {
    const desk = livingDesk('chrome-article', 'ko', { timers: true, stream: true, onPress: to(PRICES) })
    desk.put(HOME)
    let waits = 0
    desk.frames['motion'] = (ms: number) => { waits += ms > 0 ? 1 : 0; return ms > 0 ? new Promise(() => undefined) : Promise.resolve(false) }
    const orchestrator = engine(desk, async () => open[0]!)
    let over = false
    void orchestrator.sendText('please do what this page needs next').finally(() => (over = true))
    for (let passed = 0; waits === 0 && passed < 5_000; passed += 10) await vi.advanceTimersByTimeAsync(10)
    expect([waits, over]).toEqual([1, false])
    void orchestrator.stop()
    await vi.advanceTimersByTimeAsync(50)
    expect(over).toBe(true)
  })
})
