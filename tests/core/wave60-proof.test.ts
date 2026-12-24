import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { LivePlan } from '../../src/main/core/action-stream'
import { linkFits, nowNames, provenBy, titleNowShows } from '../../src/main/core/done-check'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-60: on real sites 34 of 121 model calls only said "done" after the click that did it. The window's title says where
// the click went, so Freedive looks there itself.
const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
// The looks taken while the brain is being asked: nobody waits for them.
const WHILE_ASKED_MS = 80
const LABELS = ['Releases', 'Sort', '가이드', 'Delete', 'Next']
const at = (label: string): number => 100 + 100 * LABELS.indexOf(label)
const control = (label: string): ScreenElement => ({ role: 'Link', label, x: 500, y: at(label), width: 80, height: 30, axHandle: `h:${label}`, pressable: true })
const click = (label: string): Action => ({ type: 'click', x: 500, y: at(label), label })

async function run(said: string, replies: Action[][], titles: string[], options: { hangsOn?: number; app?: string; dead?: boolean; sheet?: boolean; renames?: string; unseen?: boolean; deadOn?: string; leads?: 'there' | 'within' | 'elsewhere' | 'nowhere'; at?: number; picks?: string; hangs?: boolean; writes?: string } = {}) {
  const view = LABELS.map(control)
  let frame = 0
  let looks = 0
  let slept = 0
  let clock = 1_000_000
  const order: string[] = []
  const clicks: number[] = []
  const prompts: string[] = []
  const ends: Array<{ summary?: string; verification?: string }> = []
  const rest = [...replies]
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true }, needsApiKey: false } as unknown as Provider['descriptor'],
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      prompts.push(request.prompt)
      if (options.writes && prompts.length === 1) setTimeout(() => request.onText?.(options.writes!), 5)
      if (((options.hangs || options.writes) && prompts.length === 1) || options.hangsOn === prompts.length) {
        await new Promise<void>((_, reject) => request.signal.addEventListener('abort', () => { order.push('called off'); reject(new Error('aborted')) }, { once: true }))
      }
      // The decision model answers first.
      if (options.picks !== undefined) await new Promise((resolve) => setTimeout(resolve, 5))
      order.push('reply')
      return { providerId: 'scripted', actions: rest.shift() ?? [{ type: 'done' }] }
    }
  }
  // The title before the click, then one for each look after it; the last one stays.
  const app = (): { name: string; title: string } => ({ name: frame > 0 && options.app ? options.app : 'Google Chrome', title: frame === 0 ? titles[0]! : titles[Math.min(Math.max(looks, 1), titles.length - 1)]! })
  const orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (a: Action) => { order.push(a.type); if (a.type === 'click') clicks.push(a.y); if (a.type === 'click' && !options.dead && !(options.deadOn && a.label === options.deadOn)) frame += 1; return { ok: true } } },
      activeApp: app,
      refreshActiveApp: async () => { if (frame > 0) looks += 1; return app() },
      isSecureFieldFocused: () => false,
      ...(options.leads ? {
        noteLink: async (handle: string) => { order.push(`note ${handle}`); return options.leads !== 'nowhere' },
        followedLink: async (handle: string) => { order.push(`followed ${handle}`); return frame > 0 && looks >= (options.at ?? 1) && options.leads !== 'elsewhere' ? { within: options.leads === 'within' } : null }
      } : {}),
      visibleElements: () => view,
      refreshElements: async () => { order.push('read'); await Promise.resolve(); order.push('read done'); if (options.renames && frame > 1) return view.map((one) => (one.label === 'Sort' ? { ...one, label: options.renames! } : one)); return options.sheet && frame > 0 ? [...view, control('Cancel'), control('Delete it')] : view }
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: options.unseen ? 'f' : `f${frame}`, width: 1000, height: 1000, capturedAt: clock, display }),
      diffFrames: async (a: { dataBase64: string }, b: { dataBase64: string }) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
    },
    getProvider: () => provider,
    ...(options.picks !== undefined ? { controlPicker: () => ({ id: 'decider', available: true, pick: async (_: string, listed: ReadonlyArray<{ id: number; label: string }>) => ({ element: listed.find((one) => one.label === options.picks)!.id, confidence: 0.99 }) }) } : {}),
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', ttsEnabled: false, learnNames: false, localCommands: false }),
    emit: (event: EngineEvent) => { if (event.type === 'session.done') ends.push(event) },
    sleep: async (ms: number) => { order.push(`sleep ${ms}`); if (ms !== WHILE_ASKED_MS) slept += ms; clock += ms },
    now: () => clock,
    maxSteps: 4
  } as unknown as ConstructorParameters<typeof Orchestrator>[0])
  await orchestrator.sendText(said)
  return { calls: prompts.length, prompts, end: ends.at(-1), slept, order, clicks }
}

describe('a click proven by the window title', () => {
  it('ends the request with no second call, whether or not the brain wrote done', async () => {
    const plain = await run('가이드 열어 줘', [[click('가이드')]], ['Vue.js', '가이드 | Vue.js'])
    expect([plain.calls, plain.end?.verification]).toEqual([1, 'verified'])
    const promised = await run('릴리스 목록 보여 줘', [[click('Releases'), { type: 'done', summary: '열었어요.', when: 'Releases' }]], ['owner/repo', 'owner/repo', 'Releases · owner/repo'])
    expect([promised.calls, promised.end?.verification, promised.end?.summary]).toEqual([1, 'verified', '열었어요.'])
  })

  it('a done whose words never come up is not taken: the brain looks again and is told why', async () => {
    const { calls, prompts } = await run('릴리스 목록 보여 줘', [[click('Releases'), { type: 'done', when: 'Releases' }], [{ type: 'done' }]], ['owner/repo', 'Tags · owner/repo'])
    expect(calls).toBe(2)
    expect(prompts[1]).toContain('does not show the words you gave')
  })

  it('asks the brain when the page is a sign-in, another app came up, or the title did not change', async () => {
    const said = '가이드 열어 줘'
    expect((await run(said, [[click('가이드')]], ['Vue.js', '로그인 - 가이드'])).calls).toBe(2)
    expect((await run(said, [[click('가이드')]], ['Vue.js', '가이드'], { app: 'Preview Extra' })).calls).toBe(2)
    expect((await run(said, [[click('가이드'), { type: 'done', when: '가이드' }], [{ type: 'done' }]], ['Vue.js', '가이드'], { app: 'Preview Extra' })).calls).toBe(2)
    expect((await run(said, [[click('가이드')]], ['가이드 | Vue.js', '가이드 | Vue.js'])).calls).toBe(2)
  })

  it('a question over the page is no matter once the title shows it, and is looked at when it does not', async () => {
    const reply = [[click('가이드'), { type: 'done' } as Action], [{ type: 'done' } as Action]]
    expect((await run('가이드 열어 줘', reply, ['Vue.js', '가이드 | Vue.js'], { sheet: true })).calls).toBe(1)
    expect((await run('가이드 열어 줘', reply, ['Vue.js', 'Vue.js'], { sheet: true })).calls).toBe(2)
  })

  it('a click that showed nothing on screen proves nothing', async () => {
    expect((await run('가이드 열어 줘', [[click('가이드')]], ['Vue.js', '가이드 | Vue.js'], { dead: true })).calls).toBeGreaterThan(1)
    expect((await run('가이드 열어 줘', [[click('가이드')]], ['Vue.js', '가이드 | Vue.js'], { unseen: true })).calls, 'a new title is a change to see').toBe(1)
  })

  it('nor does one that came after a click that did nothing', async () => {
    const { calls } = await run('가이드 열어 줘', [[click('Sort'), click('가이드')]], ['Vue.js', '가이드 | Vue.js'], { deadOn: 'Sort' })
    expect(calls).toBeGreaterThan(1)
  })

  it('a page that names itself late is caught while the next step is got ready', async () => {
    const late = [...Array.from({ length: 8 }, () => 'owner/repo'), 'Releases · owner/repo']
    const promised = await run('릴리스 목록 보여 줘', [[click('Releases'), { type: 'done', summary: '열었어요.', when: 'Releases' }]], late)
    expect([promised.calls, promised.end?.verification, promised.end?.summary]).toEqual([1, 'verified', '열었어요.'])
    // Never one that came up only with something else on it.
    expect((await run('릴리스 목록 보여 줘', [[click('Releases'), { type: 'done', when: 'Releases' }], [{ type: 'done' }]], [...late.slice(0, 8), 'Sign in · Releases'])).calls).toBe(2)
  })

  it('a page that comes up while the brain is asked ends the request, and the question is called off', async () => {
    const slow = [...Array.from({ length: 16 }, () => 'owner/repo'), 'Releases · owner/repo']
    const first: Action[] = [click('Releases'), { type: 'done', summary: '열었어요.', when: 'Releases' }]
    const late = await run('릴리스 목록 보여 줘', [first], slow, { hangsOn: 2 })
    expect([late.calls, late.end?.verification, late.end?.summary]).toEqual([2, 'verified', '열었어요.'])
    expect(late.order).toContain('called off')
    expect(late.clicks).toEqual([at('Releases')])
    // Of several parts it is the last one, and only once the brain wrote that nothing is left.
    const answered = await run('릴리스 목록 보여 줘', [first, [click('Sort')], [{ type: 'done' }]], ['owner/repo', 'Tags · owner/repo'])
    expect(answered.clicks, 'an answer that comes first is what counts').toEqual([at('Releases'), at('Sort')])
  })

  it('one step on is all of it once it was taken, and not when there is more to do', async () => {
    const step = (said: string) => run(said, [[click('Next')], [{ type: 'done' }]], ['List', 'List'])
    expect((await step('다음 목록으로 넘겨 줘')).calls).toBe(1)
    expect((await step('다음 목록으로 넘기고 첫 번째 열어 줘')).calls).toBe(2)
    // After another click it may be one step too far ("more", then "101-200").
    const second = await run('다음 목록으로 넘겨 줘', [[click('Sort')], [click('Next')], [{ type: 'done' }]], ['List', 'List'])
    expect(second.calls).toBe(3)
    // A question that ends without a word is asked about once more.
    expect((await step('다음 회의가 언제야?')).calls).toBe(3)
  })

  it('ends when the brain, told that the step was taken, would take another', async () => {
    const said = '다음 목록으로 넘겨 줘'
    const on = await run(said, [[click('Sort')], [click('Next')], [click('Next')], [click('Next')]], ['List', 'List'])
    expect([on.calls, on.clicks, on.end?.verification]).toEqual([3, [at('Sort'), at('Next')], 'verified'])
    // Another control than "next" is not one step too far.
    const other = await run(said, [[click('Sort')], [click('Next')], [click('Sort')], [{ type: 'done' }]], ['List', 'List'])
    expect(other.clicks).toEqual([at('Sort'), at('Next'), at('Sort')])
  })

  it('waits for the title a quarter of a second at most', async () => {
    const waits = async (reply: Action[]) => (await run('릴리스 목록 보여 줘', [reply, [{ type: 'done' }]], ['owner/repo', 'owner/repo'], {})).slept
    const none = (await run('정렬 눌러 줘', [[click('Sort')], [{ type: 'done' }]], ['owner/repo', 'owner/repo'])).slept
    expect(await waits([click('Releases'), { type: 'done', when: 'Releases' }]) - none).toBeLessThanOrEqual(250)
    expect(await waits([click('Releases')]) - none).toBeLessThanOrEqual(250)
  })
})

describe('a number and a name that disagree', () => {
  it('go by the name when it is exactly another control, and by the number otherwise', async () => {
    const pressed = async (label: string) => (await run('이거 좀 해 줘', [[{ type: 'click', x: 0, y: 0, element: 1, label }], [{ type: 'done' }]], ['Shop', 'Shop'])).clicks[0]
    expect(await pressed('Sort')).toBe(at('Sort'))
    expect(await pressed('Releases')).toBe(at('Releases'))
    expect(await pressed('Release notes')).toBe(at('Releases'))
    expect(await pressed('Something else')).toBe(at('Releases'))
    // The handle that is pressed or noted is that control's too.
    const { order } = await run('이거 좀 해 줘', [[{ type: 'click', x: 0, y: 0, element: 1, label: 'Sort' }], [{ type: 'done' }]], ['Shop', 'Shop'], { leads: 'there' })
    expect(order).toContain('note h:Sort')
  })
})

describe('a link that was followed', () => {
  const said = '릴리스 설명하는 부분으로 가 줘'
  const reply = (when?: string): Action[][] => [[click('Releases'), { type: 'done', ...(when ? { when } : {}) }], [{ type: 'done' }]]

  it('proves the click whatever the title says: another place on the page, or a page called otherwise', async () => {
    const within = await run(said, reply('String Methods'), ['Docs', 'Docs'], { leads: 'within' })
    expect([within.calls, within.end?.verification]).toEqual([1, 'verified'])
    expect(within.order.slice(within.order.indexOf('click')), 'nothing is read again for a next step').not.toContain('read')
    expect(within.order.indexOf('note h:Releases')).toBeLessThan(within.order.indexOf('click'))
    expect((await run('설치 방법 나온 페이지 열어 줘', reply('Get started'), ['Rust', 'Getting started'], { leads: 'there' })).calls).toBe(1)
    expect((await run('릴리스 나온 페이지 열어 줘', reply(), ['Rust', 'Rust'], { leads: 'there' })).calls, 'the same title on both pages').toBe(1)
  })

  it('is asked about again when the page is slow', async () => {
    expect((await run(said, reply('String Methods'), ['Docs', 'Docs'], { leads: 'there', at: 8 })).calls).toBe(1)
  })

  it('is waited for while the page is still the one the link was on, up to a second and a half', async () => {
    expect((await run(said, reply('String Methods'), ['Docs', 'Docs'], { leads: 'there', at: 14 })).calls).toBe(1)
    const never = await run(said, reply('String Methods'), ['Docs', 'Docs'], { leads: 'elsewhere' })
    const from = never.order.indexOf('click')
    const waited = never.order.slice(from, never.order.indexOf('reply', from)).filter((entry) => entry === 'sleep 150').length
    expect(waited).toBeGreaterThan(5)
    expect(waited).toBeLessThanOrEqual(10)
  })

  it('proves nothing when the click went elsewhere, was no link, or ended at a sign-in or an error', async () => {
    expect((await run(said, reply('String Methods'), ['Docs', 'Docs'], { leads: 'elsewhere' })).calls).toBe(2)
    const none = await run(said, reply('String Methods'), ['Docs', 'Docs'], { leads: 'nowhere' })
    expect([none.calls, none.order.some((entry) => entry.startsWith('followed'))]).toEqual([2, false])
    for (const title of ['Sign in', '404 Not Found', '로그인']) expect((await run(said, reply('String Methods'), ['Docs', title], { leads: 'there' })).calls, title).toBe(2)
  })

  it('is not enough when it was some other link: "more" is not the next list', async () => {
    expect((await run('설치 방법 나온 페이지 열어 줘', reply('Rust'), ['Rust', 'Rust'], { leads: 'there' })).calls).toBe(2)
    expect((await run('다음 목록으로 넘겨 줘', reply('Docs'), ['Docs', 'Docs'], { leads: 'there' })).calls).toBe(2)
    expect(linkFits('문자열 메서드 설명하는 부분으로 가 줘', 'String Methods', 'String Methods', 'Docs', 'Docs')).toBe(true)
    expect(linkFits('텍스트 생성 모델만 골라 줘', 'Text Generation', 'Text Generation', 'Models', 'Models')).toBe(true)
    expect(linkFits('설치하는 방법 나온 페이지 열어 줘', 'GET STARTED', 'Get started', 'Rust', 'Getting started - Rust')).toBe(true)
    expect(linkFits('다음 논문 목록으로 넘겨 줘', 'more', 'arXiv', 'cs.AI arXiv', 'cs.AI arXiv')).toBe(false)
    // A summary that only repeats the link says nothing; one that names the page that opened does.
    expect(linkFits('스포츠 소식으로 넘어가 줘', 'Sport', undefined, 'BBC', 'BBC', 'Sport')).toBe(false)
    expect(linkFits('스포츠 소식으로 넘어가 줘', 'Sport', undefined, 'BBC', 'BBC Sport', 'Sport')).toBe(true)
    expect(linkFits('스포츠 소식으로 넘어가 줘', 'More', undefined, 'BBC', 'BBC Weather', 'Sport')).toBe(false)
  })

  it('is not enough for a request with more to it', async () => {
    expect((await run('가장 싼 요금제 보여 줘', reply(), ['Shop', 'Shop'], { leads: 'there' })).order.some((entry) => entry.startsWith('followed'))).toBe(false)
  })
})

describe('a page that may still be loading', () => {
  it('has its controls read while it is watched, not before', async () => {
    const { order } = await run('정렬 눌러 줘', [[click('Sort')], [{ type: 'done' }]], ['Shop', 'Shop'])
    const wait = order.lastIndexOf('sleep 150')
    expect(wait).toBeGreaterThan(-1)
    // Both are under way at once: the reading starts, the wait starts, and only then the reading ends.
    expect(order.slice(wait - 1, wait + 2)).toEqual(['read', 'sleep 150', 'read done'])
  })
})

describe('what proves a click', () => {
  const done = (when?: string): Action => ({ type: 'done', ...(when ? { when } : {}) })
  it('is what was promised, or the name that was asked for and clicked', () => {
    expect(provenBy('릴리스 목록 보여 줘', click('Releases'), done('Releases'))).toContain('Releases')
    expect(provenBy('가이드 열어 줘', click('가이드'), undefined)).toEqual(['가이드'])
    // "가이드 문서" may be something inside 가이드: only the brain can say that the click is all of it.
    expect(provenBy('가이드 문서 열어 줘', click('가이드'), undefined)).toBeUndefined()
    expect(provenBy('가이드 문서 열어 줘', click('가이드'), done())).toEqual([])
    // An article opened by its place in a list: its headline is the title that follows, whatever the brain promised.
    const headline = '한은·예보 세종行…산은·수은·기은·금감원은 서울 잔류'
    expect(provenBy('첫 번째 기사 열어 줘', click(headline), done('기사 본문'))).toEqual(['기사 본문', headline])
    expect(titleNowShows(headline, '경제 : 네이버 뉴스', headline)).toBe(true)
    expect(titleNowShows(headline, '경제 : 네이버 뉴스', '경제 : 네이버 뉴스')).toBe(false)
    expect(provenBy('이 문서 영어판으로 바꿔 줘', click('English'), done())).toEqual([])
    expect(provenBy('텍스트 생성 모델만 골라 줘', click('Text Generation'), done('Text Generation'))).toContain('Text Generation')
    expect(provenBy('가이드 문서 열어 줘', click('가이드'), done('가이드'))).toEqual(['가이드'])
    expect(provenBy('가이드 열어 줘', click('Guide (가이드)'), undefined)).toEqual(['Guide (가이드)', '가이드'])
    expect(provenBy('open the pricing page', click('Pricing'), undefined)).toEqual(['Pricing'])
    expect(provenBy('CSS 그리드 지원하는 브라우저 표 찾아 줘', click('CSS Grid Layout'), done('CSS Grid'))).toContain('CSS Grid')
  })

  it('nothing does for a request with more to it than going to one place', () => {
    for (const [said, label] of [
      ['가이드 열고 검색해 줘', '가이드'], ['가장 많이 받은 책 보여 줘', 'Popular'], ['가격이 얼마인지 보여 줘', 'Pricing'],
      ['장바구니에 담아 줘', 'Add to cart'], ['다음 논문 목록으로 넘겨 줘', 'more'], ['open the cheapest flight', 'Flights'], ['보안 항목에서 비밀번호 변경 화면 열어 줘', '보안']
    ] as const) expect(provenBy(said, click(label), done(label)), said).toBeUndefined()
    expect(provenBy('계정 페이지 열어 줘', { ...click('계정'), effect: 'delete' } as unknown as Action, done('계정'))).toBeUndefined()
    expect(provenBy('가이드 열어 줘', { type: 'scroll', direction: 'down', amount: 4 } as Action, done('가이드'))).toBeUndefined()
  })

  it('counts words that are new in the title, whole ones, and no error or sign-in page', () => {
    expect(titleNowShows('Releases', 'owner/repo', 'Releases · owner/repo')).toBe(true)
    expect(titleNowShows('Release', 'owner/repo', 'Releases · owner/repo')).toBe(true)
    expect(titleNowShows('BBC Sport', 'BBC - Home', 'BBC Sport - Scores')).toBe(true)
    expect(titleNowShows('Go', 'Home', 'Google')).toBe(false)
    expect(titleNowShows('Docs', 'Docs home', 'Docs page')).toBe(false)
    expect(titleNowShows('Pricing', 'Home', '404 Pricing')).toBe(false)
    expect(titleNowShows('Pricing', 'Home', 'Sign in to see Pricing')).toBe(false)
    expect(titleNowShows('Sign in', 'Home', 'Sign in - Shop')).toBe(true)
    expect(titleNowShows('', 'Home', 'Shop')).toBe(false)
  })
})

it('a plan may say what will prove it', () => {
  const plan = validateActionPlan({ actions: [{ type: 'done', summary: 'ok', when: ` ${'x'.repeat(200)} ` }] })
  expect(plan.actions[0]).toEqual({ type: 'done', summary: 'ok', when: 'x'.repeat(80) })
  expect(validateActionPlan({ actions: [{ type: 'done', when: 3 }] }).actions[0]).toEqual({ type: 'done' })
})

// TASK-61: "String Methods" clicked by the decision model at 0.4 s, then asked anew whether that was it, took 4.3 s; the brain
// alone 1.8 s, since its reply says what the page will be called. That reply is on its way already.
describe('a click by a decision model, with the brain’s reply going on from it', () => {
  afterEach(() => { vi.useRealTimers() })
  // Not to be told from the name that this is all of it.
  const said = '변경 내역 설명하는 부분으로 가 줘'
  const titles = ['owner/repo', 'owner/repo', 'Releases · owner/repo']

  it('clicks once and ends on what the brain promised, with no second call', async () => {
    const { calls, clicks, order, end } = await run(said, [[click('Releases'), { type: 'done', summary: '열었어요.', when: 'Releases' }]], titles, { picks: 'Releases' })
    expect([calls, clicks]).toEqual([1, [at('Releases')]])
    expect(order.indexOf('click')).toBeLessThan(order.indexOf('reply'))
    expect([end?.verification, end?.summary]).toEqual(['verified', '열었어요.'])
  })

  it('goes on with the steps the brain wrote after that click', async () => {
    // As with the brain alone: the first click changed the page, so the second is planned from the new one.
    const replies = (): Action[][] => [[click('Releases'), click('Sort'), { type: 'done' }], [{ type: 'done' }]]
    const alone = await run(said, replies(), ['owner/repo'])
    const led = await run(said, replies(), ['owner/repo'], { picks: 'Releases' })
    expect(led.prompts[1]).toContain('skipped: stale-target (click) — click "Sort"')
    expect([led.calls, led.clicks, led.prompts[1]]).toEqual([alone.calls, alone.clicks, alone.prompts[1]])
  })

  it('runs nothing of a reply that had something else in mind, and asks again with the new screen', async () => {
    const { calls, clicks, prompts } = await run(said, [[click('Next'), click('Sort'), { type: 'done' }], [{ type: 'done' }]], ['owner/repo'], { picks: 'Releases' })
    expect(clicks).toEqual([at('Releases')])
    expect(calls).toBeGreaterThan(1)
    expect(prompts[1]).toContain('click "Releases"')
    expect(prompts[1]).not.toContain('click "Sort"')
    // By its number, and still being written: it is called off, not waited for.
    const written = await run(said, [[{ type: 'done' }]], ['owner/repo'], { picks: 'Releases', writes: '{"actions":[{"type":"click","element":5},{"type":"click","element":2},' })
    expect([written.clicks, written.order.includes('called off')]).toEqual([[at('Releases')], true])
    expect(written.prompts[1]).not.toContain('click "Sort"')
  })

  it('does not wait for the brain once the link led where it was asked to', async () => {
    const { calls, end, order } = await run(said, [[]], ['owner/repo', 'owner/repo', 'Releases · owner/repo'], { picks: 'Releases', hangs: true, leads: 'there', at: 2 })
    expect([calls, end?.verification]).toEqual([1, 'verified'])
    expect(order).toContain('called off')
  })

  it('looks at the screen afresh when that reply never comes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const going = run(said, [[{ type: 'done' }]], ['owner/repo'], { picks: 'Releases', hangs: true })
    await vi.advanceTimersByTimeAsync(4900)
    let ended = false
    void going.then(() => (ended = true))
    await vi.advanceTimersByTimeAsync(0)
    expect(ended).toBe(false)
    await vi.advanceTimersByTimeAsync(3000)
    const { calls, clicks, order } = await going
    expect(calls).toBeGreaterThan(1)
    expect(clicks).toEqual([at('Releases')])
    expect(order).toContain('called off')
  })

  it('leaves out the same click only, also of a reply that streams or began before', async () => {
    const lead: Action = { type: 'click', x: 0, y: 0, element: 3 }
    const same = (action: Action): boolean => action.type === 'click' && action.element === 3
    const streamed = new LivePlan()
    streamed.push('{"actions":[{"type":"wait","ms":100},{"type":"click","element":3}')
    streamed.lead(lead, same)
    expect(streamed.actions).toEqual([lead])
    streamed.push(',{"type":"done","when":"Releases"}]}')
    expect(streamed.actions).toEqual([lead, { type: 'done', when: 'Releases' }])
    const other = new LivePlan()
    other.lead(lead, same)
    other.push('{"actions":[{"type":"click","element":4},{"type":"done"}]}')
    expect([other.actions, other.isOther, await other.has(1)]).toEqual([[lead], true, false])
  })
})

describe('a value picked from a menu', () => {
  const said = '낮은 가격순으로 정렬해 줘'
  const replies = (): Action[][] => [[click('Sort')], [click('Next'), { type: 'done', summary: '정렬했어요.', when: '낮은 가격순' }], [{ type: 'done' }]]

  it('is done once the control that opened the menu names it, though the title never changes', async () => {
    const took = await run(said, replies(), ['무신사'], { renames: '낮은 가격순' })
    expect([took.calls, took.end?.summary]).toEqual([2, '정렬했어요.'])
    const not = await run(said, replies(), ['무신사'])
    expect(not.calls).toBe(3)
    expect(not.prompts[2]).toContain('does not show the words you gave')
  })

  it('counts only in the place of that control, and only once its old name is gone', () => {
    const opener = { label: '추천순', x: 900, y: 400 }
    expect(nowNames(opener, '낮은 가격순', [{ label: '낮은 가격순', x: 905, y: 402 }])).toBe(true)
    expect(nowNames(opener, '낮은 가격순', [{ label: '추천순', x: 900, y: 400 }, { label: '낮은 가격순', x: 900, y: 520 }])).toBe(false)
    expect(nowNames(opener, '낮은 가격순', [{ label: '추천순', x: 900, y: 400 }, { label: '낮은 가격순', x: 930, y: 405 }])).toBe(false)
    expect(nowNames({ ...opener, label: '낮은 가격순' }, '낮은 가격순', [{ label: '낮은 가격순', x: 900, y: 400 }])).toBe(false)
  })
})
