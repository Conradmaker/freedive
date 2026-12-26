import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import type { EngineEvent } from '@shared/events'
import { RunHistory } from '../../src/main/app/run-history'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator } from '../../src/main/core/orchestrator'
import type { Provider } from '@shared/provider'
import { livingDesk, type DeskOptions } from '../fixtures/living-desk'
import type { Scene } from '../fixtures/scenes'

// TASK-95: what was done once with the brain is done again without it, step for step, and what it did is read from the same record that
// Activity shows. The brain here is a script that takes 1.3 s for each answer, as step-5 does.
const BRAIN_MS = 1300
type Reply = { actions: Array<Record<string, unknown>>; say?: string }

const one = (role: string, label: string, y: number, more: Partial<ScreenElement> = {}): ScreenElement => ({ role, label, x: 500, y, width: 200, height: 40, ...more }) as ScreenElement
const page = (title: string, ...elements: ScreenElement[]): Scene => ({ app: 'Planner', title, elements: [one('Button', '도움말', 40), ...elements], menu: [], sound: undefined }) as unknown as Scene
const PLANNER: Record<string, Scene> = {
  home: page('Planner', one('SearchField', '검색', 80), one('RadioButton', '보고서', 120), one('RadioButton', '달력', 180), one('CheckBox', '집중 모드', 240, { on: false })),
  reports: page('보고서', one('Button', '내보내기', 200), one('Row', '3월 매출 보고', 300)),
  export: page('내보내기', one('Button', 'PDF 미리보기', 300), one('Button', '메일로 보내기', 360)),
  preview: page('PDF 미리보기', one('Button', '확대', 300))
}
const LEADS: Record<string, keyof typeof PLANNER> = { 보고서: 'reports', 내보내기: 'export', 'PDF 미리보기': 'preview' }

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

function sit(options: DeskOptions & { settings?: Record<string, unknown> } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-way-'))
  dirs.push(dir)
  const desk = livingDesk('chrome-article', 'ko', { loads: 400, apps: ['Planner', 'Google Chrome'], onPress: ({ label }) => (LEADS[label] ? PLANNER[LEADS[label]!]! : null), ...options })
  desk.put(PLANNER['home']!)
  const history = new RunHistory(dir, () => desk.scene().app)
  const replies: Reply[] = []
  const prompts: string[] = []
  const provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
    plan: async (request: { turnId: string; prompt: string }) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      prompts.push(request.prompt)
      await desk.sleep(BRAIN_MS)
      return { providerId: 'scripted', ...(replies.shift() ?? { actions: [{ type: 'done', summary: '했습니다' }] }) }
    }
  } as unknown as Provider
  const events: EngineEvent[] = []
  const start = (): Orchestrator => new Orchestrator({
    platform: desk.platform as never,
    frames: desk.frames as never,
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', ttsEnabled: false, learnNames: false, localCommands: true, ...options.settings }),
    emit: (event: EngineEvent) => {
      events.push(event)
      history.note(event)
      if (event.type === 'approval.request') setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0)
    },
    pastRuns: () => history.list(),
    earlyStart: () => true,
    now: desk.now,
    sleep: desk.sleep,
    maxSteps: 10
  } as never)
  let orchestrator = start()
  /** Quit and opened again: what it learned while it ran is gone, what Activity keeps is not. */
  const restart = (): void => { orchestrator = start() }
  /** Says it on `front`, with what the brain answers, and tells what was done and how long it took. */
  const say = async (said: string, answers: Reply[] = [], front: Scene = PLANNER['home']!, later = 600_000) => {
    await desk.sleep(later)
    desk.put(front)
    desk.did.length = desk.at.length = prompts.length = events.length = 0
    replies.splice(0, replies.length, ...answers)
    const from = desk.now()
    await orchestrator.sendText(said)
    return { did: [...desk.did], took: (desk.at.at(-1) ?? from) - from, all: desk.now() - from, calls: prompts.length, last: prompts.at(-1) ?? '', title: desk.scene().title, run: history.list()[0]!, said: events.flatMap((event) => (event.type === 'session.done' ? [event.summary] : [])).at(-1) }
  }
  return { say, desk, history, restart, prompts, knows: (said: string) => orchestrator.knowsWay(said), prefetch: (said: string) => orchestrator.prefetchPlan(said) }
}
const click = (label: string): Record<string, unknown> => ({ type: 'click', label, x: 0, y: 0, byName: true })
const PREVIEW: Reply[] = [{ actions: [click('보고서')] }, { actions: [click('내보내기')] }, { actions: [click('PDF 미리보기')] }, { actions: [{ type: 'done', summary: 'PDF 미리보기를 열었습니다.' }] }]
const WAY = ['click “보고서”', 'click “내보내기”', 'click “PDF 미리보기”']

const found = (words: string): Scene => page(`${words} - 검색`, one('Row', `${words} 회의록`, 200), one('Row', `${words} 예산`, 260))
const DONE: Reply = { actions: [{ type: 'done', summary: '다 했습니다.' }] }

describe('a way that is known, walked again', () => {
  it('the second time without the brain until its end, the third time without it at all', async () => {
    const { say } = sit()
    const first = await say('매출 자료를 PDF로 미리 보여 줘', PREVIEW)
    expect([first.did, first.calls, first.title]).toEqual([WAY, 4, 'PDF 미리보기'])
    expect(first.run).toMatchObject({ end: 'verified', steps: [{ role: 'RadioButton' }, { role: 'Button' }, { role: 'Button' }] })
    expect(first.run.way).toBeUndefined()

    // Asked more nicely it is the same request. The brain sees how it ended, once.
    const second = await say('매출 자료 PDF로 미리 보여주세요', [PREVIEW[3]!])
    expect([second.did, second.calls, second.run.way, second.run.end]).toEqual([WAY, 1, 3, 'verified'])
    expect(second.last).toContain('Freedive took these steps by itself')
    expect(second.last).toContain('ok: click "PDF 미리보기"')

    const third = await say('매출 자료를 PDF로 미리 보여 줘')
    expect([third.did, third.calls, third.said, third.run.way, third.run.end]).toEqual([WAY, 0, 'PDF 미리보기를 열었습니다.', 3, 'verified'])
    expect(first.all).toBeGreaterThan(5_000)
    expect(third.all).toBeLessThan(1_000)
  })

  it('from where the parts that need no brain end', async () => {
    const { say } = sit()
    const said = '보고서 눌러서 매출 자료를 PDF로 미리 보여 줘'
    const first = await say(said, PREVIEW.slice(1))
    expect([first.did, first.calls]).toEqual([WAY, 3])
    const second = await say(said, [DONE])
    expect([second.did, second.calls, second.run.way]).toEqual([WAY, 1, 3])
    expect(second.last).toContain('Freedive took these steps by itself')
    expect(second.last).not.toContain('Still to do')
    const third = await say(said)
    expect([third.did, third.calls, third.run.way, third.run.end]).toEqual([WAY, 0, 3, 'verified'])
    expect(third.all).toBeLessThan(1_000)
    // Lost on the way, the brain is told what was done.
    const other = await say(said, [DONE], { ...PLANNER['home']!, elements: [...PLANNER['home']!.elements, one('Button', '내보내기', 700)] })
    expect([other.did[0], other.run.end]).toEqual(['click “보고서”', 'verified'])
  })

  it('with another name in the place of the first', async () => {
    const { say } = sit({ onFound: found })
    const words = (name: string): Reply[] => [{ actions: [{ type: 'type', text: name, label: '검색', submit: true }] }, { actions: [click(`${name} 회의록`)] }, DONE]
    await say('여름 캠프 회의록 찾아서 열어 줘', words('여름 캠프'))
    const second = await say('가을 소풍 회의록 찾아서 열어 줘', [DONE])
    expect([second.did.filter((what) => !what.startsWith('focus')), second.calls]).toEqual([['type "가을 소풍"', 'key enter', 'click “가을 소풍 회의록”'], 1])
    // One walk with another name may have been luck; after two of them nobody is asked.
    const third = await say('겨울 축제 회의록 찾아서 열어 줘', [DONE])
    const fourth = await say('봄 운동회 회의록 찾아서 열어 줘', [DONE])
    expect([third.calls, fourth.calls, fourth.did.at(-1), fourth.run.end]).toEqual([1, 0, 'click “봄 운동회 회의록”', 'verified'])
  })

  it('presses a link nobody named only when it belongs to the page of now', async () => {
    const web = (title: string, ...elements: ScreenElement[]): Scene => ({ ...page(title, ...elements), app: 'Google Chrome' })
    const repo = (name: string, issues: string) => ({ page: `https://git.test/${name}`, issues })
    const REPOS = { react: repo('react', 'https://git.test/react/issues'), vue: repo('vue', 'https://git.test/vue/issues'), zod: repo('zod', 'https://git.test/issues') }
    let at: keyof typeof REPOS = 'react'
    const { say, desk } = sit({
      leads: { page: () => REPOS[at].page, to: ({ label }) => (label === 'Issues' ? REPOS[at].issues : null) },
      onPress: ({ label }) => (label === 'Issues' ? web(`Issues of ${at}`) : null)
    })
    const execute = (desk.platform['driver'] as { execute: (action: { type: string; app?: string }) => Promise<unknown> }).execute
    ;(desk.platform['driver'] as { execute: unknown }).execute = async (action: { type: string; app?: string }) => {
      const done = await execute(action)
      if (action.type === 'open-app') desk.put(web(at, one('Link', 'Issues', 200)))
      return done
    }
    const steps = (name: string): Reply[] => [{ actions: [{ type: 'open-app', app: `https://git.test/${name}` }] }, { actions: [click('Issues')] }, DONE]
    const front = web('Start')
    await say('react 저장소 문제 목록 열어 줘', steps('react'), front)
    at = 'vue'
    const vue = await say('vue 저장소 문제 목록 열어 줘', [DONE], front)
    expect([vue.did, vue.calls, vue.title]).toEqual([['open https://git.test/vue', 'click “Issues”'], 1, 'Issues of vue'])
    // Here the link of that name is the site's own, with everybody's in it.
    at = 'zod'
    const zod = await say('zod 저장소 문제 목록 열어 줘', [DONE], front)
    expect([zod.did, zod.run.way]).toEqual([['open https://git.test/zod'], 1])
    expect(zod.last).toContain('not your plan')
  })

  it('hands over where the screen is another one this time', async () => {
    const { say } = sit()
    await say('매출 자료를 PDF로 미리 보여 줘', PREVIEW)
    const other = { ...PLANNER['home']!, elements: PLANNER['home']!.elements.filter((element) => element.label !== '보고서') }
    const lost = await say('매출 자료를 PDF로 미리 보여 줘', [{ actions: [click('달력')] }, DONE], other)
    expect([lost.did, lost.calls]).toEqual([['click “달력”'], 2])
    expect(lost.run.way).toBeUndefined()
  })

  it('goes only as far as nobody has to be asked, and the brain does the rest', async () => {
    const { say } = sit()
    const mail: Reply[] = [{ actions: [click('보고서')] }, { actions: [click('내보내기')] }, { actions: [click('메일로 보내기')] }, DONE]
    await say('매출 자료 메일로 보내 줘', mail)
    const second = await say('매출 자료 메일로 보내 줘', [mail[2]!, DONE])
    expect([second.did, second.run.way, second.calls]).toEqual([['click “보고서”', 'click “내보내기”', 'click “메일로 보내기”'], 2, 2])
    const third = await say('매출 자료 메일로 보내 줘', [mail[2]!, DONE])
    expect([third.did.at(-1), third.run.way, third.calls]).toEqual(['click “메일로 보내기”', 2, 2])
  })

  it('does not switch off what is on already', async () => {
    const box = (on: boolean): Scene => ({ ...PLANNER['home']!, elements: PLANNER['home']!.elements.map((element) => (element.label === '집중 모드' ? { ...element, on } : element)) })
    const { say, desk, restart } = sit({ onPress: ({ label, on }) => (label === '집중 모드' ? box(!on) : null) })
    await say('조용히 일하게 해 줘', [{ actions: [click('집중 모드')] }, DONE], box(false))
    restart()
    const once = await say('조용히 일하게 해 줘', [DONE], box(false))
    expect([once.did[0], once.run.way]).toEqual(['click “집중 모드”', 1])
    restart()
    const again = await say('조용히 일하게 해 줘', [DONE], box(true))
    expect([again.did.filter((what) => what.startsWith('click')), desk.scene().elements.find((element) => element.label === '집중 모드')?.on]).toEqual([[], true])
  })

  it('leaves the answer to the brain where one was asked for, however often it was walked', async () => {
    const { say, restart } = sit()
    const told = (who: string): Reply => ({ actions: [{ type: 'done', summary: `매출 담당은 ${who} 님입니다.` }] })
    await say('매출 담당 좀 확인해 줘', [{ actions: [click('보고서')] }, told('민수')])
    for (const who of ['민수', '지영']) {
      restart()
      const { did, calls, said, run } = await say('매출 담당 좀 확인해 줘', [told(who)])
      expect([did, calls, said, run.way]).toEqual([['click “보고서”'], 1, `매출 담당은 ${who} 님입니다.`, 1])
    }
  })

  it('passes over a notice that is not there this time, and presses it where it is', async () => {
    let asks = false
    const { say } = sit({ onPress: ({ label }) => (label === '보고서' ? (asks ? page('보고서', one('Button', '나중에', 500)) : PLANNER['reports']!) : label === '나중에' ? PLANNER['reports']! : LEADS[label] ? PLANNER[LEADS[label]!]! : null) })
    asks = true
    await say('매출 자료를 PDF로 미리 보여 줘', [PREVIEW[0]!, { actions: [click('나중에')] }, ...PREVIEW.slice(1)])
    const there = await say('매출 자료를 PDF로 미리 보여 줘', [DONE])
    expect([there.did, there.calls]).toEqual([['click “보고서”', 'click “나중에”', 'click “내보내기”', 'click “PDF 미리보기”'], 1])
    asks = false
    const gone = await say('매출 자료를 PDF로 미리 보여 줘', [DONE])
    expect([gone.did, gone.calls]).toEqual([WAY, 0])
  })
})

describe('no way to walk', () => {
  const twice = async (between: (desk: ReturnType<typeof sit>) => Promise<unknown>, options: Parameters<typeof sit>[0] = {}, later?: number): Promise<{ calls: number; way: number | undefined }> => {
    const desk = sit(options)
    await desk.say('매출 자료를 PDF로 미리 보여 줘', PREVIEW)
    await between(desk)
    const { calls, run } = await desk.say('매출 자료를 PDF로 미리 보여 줘', PREVIEW, undefined, later)
    return { calls, way: run.way }
  }
  const ASKED = { calls: 4, way: undefined }
  const WALKED = 3

  it('right after it, for then it did not work out', async () => {
    expect(await twice(async () => undefined, {}, 20_000)).toEqual(ASKED)
    expect((await twice(async () => undefined, {}, 200_000)).way).toBe(WALKED)
  })

  it('after "아니, 그게 아니고" or "다시 해 줘" about it', async () => {
    for (const said of ['아니 그거 말고', '다시 해 줘', '안 열렸어']) expect(await twice(({ say }) => say(said, [DONE], PLANNER['preview'], 5_000))).toEqual(ASKED)
    expect((await twice(({ say }) => say('확대 좀 해 줄래 이 화면', [{ actions: [click('확대')] }, DONE], PLANNER['preview'], 5_000))).way).toBe(WALKED)
  })

  it('in another app, with cards for everything, or with the quick ways off', async () => {
    const desk = sit()
    await desk.say('매출 자료를 PDF로 미리 보여 줘', PREVIEW)
    const other = { ...PLANNER['home']!, app: 'Ledger' }
    expect((await desk.say('매출 자료를 PDF로 미리 보여 줘', PREVIEW, other)).calls).toBe(4)
    expect(await twice(async () => undefined, { settings: { approvalMode: 'ask' } })).toEqual(ASKED)
    expect(await twice(async () => undefined, { settings: { localCommands: false } })).toEqual(ASKED)
  })

  it('on a page nobody named, for in a browser that may be any page', async () => {
    const web = (title: string, ...elements: ScreenElement[]): Scene => ({ ...page(title, ...elements), app: 'Google Chrome' })
    const { say, restart } = sit({ onPress: ({ label }) => (label === 'Issues' ? web('Issues') : label === '이슈' ? web('이슈', one('Button', '글쓰기', 300)) : label === '글쓰기' ? web('새 이슈') : null) })
    const front = web('Code', one('Link', 'Issues', 200), one('Link', '이슈', 260))
    await say('문제 목록 띄워 줘', [{ actions: [click('Issues')] }, DONE], front)
    restart()
    expect((await say('문제 목록 띄워 줘', [{ actions: [click('Issues')] }, DONE], front)).run.way).toBeUndefined()
    // Called by its name it is that page's own.
    const asked = '이슈에 글 쓸 수 있게 준비해 봐'
    await say(asked, [{ actions: [click('이슈')] }, { actions: [click('글쓰기')] }, DONE], front)
    expect(await say(asked, [DONE], front)).toMatchObject({ did: ['click “이슈”', 'click “글쓰기”'], calls: 1, run: { way: 2 } })
  })

  it('to a thing that is another one each time', async () => {
    const list = page('보고서 전체', one('Row', '3월 매출 보고', 300))
    const { say } = sit({ onPress: ({ label }) => (label === '보고서' ? PLANNER['reports']! : label === '내보내기' ? list : label === '3월 매출 보고' ? PLANNER['preview']! : null) })
    const open: Reply[] = [{ actions: [click('보고서')] }, { actions: [click('내보내기')] }, { actions: [click('3월 매출 보고')] }, DONE]
    await say('최근 보고 자료 하나 열어 줘', open)
    for (let time = 0; time < 2; time += 1) {
      const again = await say('최근 보고 자료 하나 열어 줘', open.slice(2))
      expect([again.run.way, again.calls]).toEqual([2, 2])
      expect(again.did).toHaveLength(3)
    }
  })
})

describe('the voice', () => {
  it('needs no second of silence behind a request whose way is known to its end', async () => {
    const { say, desk, ...it } = sit()
    const knows = async (): Promise<boolean> => { await desk.sleep(600_000); desk.put(PLANNER['home']!); return it.knows('매출 자료를 PDF로 미리 보여 줘') }
    expect(await knows()).toBe(false)
    await say('매출 자료를 PDF로 미리 보여 줘', PREVIEW)
    expect(await knows()).toBe(false)
    await say('매출 자료를 PDF로 미리 보여 줘', [DONE])
    expect(await knows()).toBe(true)
    expect(it.knows('매출 자료를')).toBe(false)
  })

  it('waits as ever where things are picked by what they are, or the quick ways are off', async () => {
    const knows = async (said: string, change = {}): Promise<boolean> => {
      const settings = {}
      const { say, desk, ...it } = sit({ settings })
      await say(said, PREVIEW)
      await say(said, [DONE])
      await desk.sleep(600_000)
      desk.put(PLANNER['home']!)
      Object.assign(settings, change)
      return it.knows(said)
    }
    expect(await knows('매출 자료를 PDF로 미리 보여 줘')).toBe(true)
    for (const change of [{ localCommands: false }, { approvalMode: 'ask' }, { mode: 'dry-run' }]) expect(await knows('매출 자료를 PDF로 미리 보여 줘', change)).toBe(false)
    expect(await knows('제일 싼 자료 전부 미리 보여 줘')).toBe(false)
  })

  it('asks no brain ahead for what Freedive does by itself first', async () => {
    const { say, prefetch, desk, prompts } = sit()
    const ahead = async (said: string): Promise<number> => {
      await desk.sleep(600_000)
      desk.put(PLANNER['home']!)
      prompts.length = 0
      await prefetch(said)
      await new Promise((done) => setTimeout(done, 20))
      return prompts.length
    }
    await say('일정 쪽으로 옮겨 가 봐', [{ actions: [click('달력')] }, DONE])
    expect(await ahead('매출 자료를 PDF로 미리 보여 줘')).toBe(1)
    await say('매출 자료를 PDF로 미리 보여 줘', PREVIEW)
    expect(await ahead('매출 자료를 PDF로 미리 보여 줘')).toBe(0)
  })
})
