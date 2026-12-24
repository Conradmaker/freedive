import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { blindStepRequest } from '../../src/main/core/blind-step'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { LivePlan } from '../../src/main/core/action-stream'
import { detailChanged, type RawBitmap } from '../../src/main/core/frame-compare'
import { ElementTable, type ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator, type FrameSource } from '../../src/main/core/orchestrator'
import { scrollMotion } from '../../src/main/core/scroll-motion'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { askedOnScreen, asksToKnow, asksToLook, doneTooSoon, leftOutPeople, saysNotSeen } from '../../src/main/core/done-check'
import { requestParts } from '../../src/main/core/request-parts'
import { pickControl } from '../../src/main/core/word-pick'
import { backAndForth, goesRound, onlyLooks, addStepNote, interruptedRequests, stepBrief, stepGoal } from '../../src/main/core/step-ledger'

// TASK-56: what kept whole goals from being reached in the closed-loop bench (tests/live/goal-bench-live.test.ts).

const display: DisplaySnapshot = {
  id: 1,
  name: 'Test',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

interface World {
  /** Bumped by whatever changes the picture; `small` counts only for the fine check. */
  big: number
  small: number
  elements: ScreenElement[]
}

type Reply = Partial<ProviderResponse> & { actions: Action[]; fails?: string; hangs?: boolean; takes?: number; startsAtOnce?: boolean; breaksAfter?: string }

async function run(
  replies: Reply[],
  options: {
    elements?: ScreenElement[]
    act?: (action: Action, world: World) => void
    said?: string
    /** The fine check: anywhere on screen, or only away from what was acted on (`far`). */
    fine?: boolean | 'far'
    maxSteps?: number
    mode?: 'drive' | 'dry-run'
    localCommands?: boolean
    /** The brain plans its first step from the list of controls, without the screenshot. */
    textFirst?: boolean
    tick?: (world: World) => void
    /** Instead of saying `said` and `then`. */
    drive?: (orchestrator: Orchestrator, moment: () => Promise<void>) => Promise<void>
    /** Said after the first request ended. */
    then?: string[]
    /** Another connected brain, and what it answers. */
    backup?: Reply[]
    patienceMs?: number
    silenceMs?: number
    /** What the decision model beside the brain picks: the control with this label. */
    picks?: string
    approvalMode?: FreediveSettings['approvalMode']
    /** The app in front, asked again every time. */
    front?: (world: World) => string
    /** Reads aloud: called with each sentence as it begins. */
    speaks?: (sentence: string) => Promise<void> | void
  } = {}
) {
  const world: World = { big: 0, small: 0, elements: options.elements ?? [] }
  // What the driver last read, as on a real Mac: a click does not update it by itself.
  let cached = [...world.elements]
  const requests: ProviderRequest[] = []
  const executed: Action[] = []
  const events: EngineEvent[] = []
  const slept: number[] = []
  const brain = (id: string, script: Reply[]): Provider => ({
    descriptor: {
      id,
      label: id,
      kind: 'turn',
      transport: 'offline',
      description: 'test',
      ...(options.textFirst ? { textFirst: true } : {}),
      capabilities: { vision: true, streaming: options.silenceMs !== undefined, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
    },
    plan: async (request) => {
      // Its own short question beside the decision model's has no idea here.
      if (options.picks && request.turnId.endsWith('-pick')) return { providerId: id, actions: [] }
      requests.push(request)
      asks.push(id)
      const { fails, hangs, takes, startsAtOnce, breaksAfter, ...reply } = script.shift() ?? { actions: [{ type: 'done' } as Action] }
      if (hangs) await new Promise<void>((_, reject) => request.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }))
      if (takes && startsAtOnce) request.onText?.('{"act')
      if (takes) {
        await new Promise((resolve) => setTimeout(resolve, takes))
        if (request.signal.aborted) throw new Error('aborted')
      }
      if (fails) throw new Error(fails)
      if (breaksAfter) {
        request.onText?.(JSON.stringify({ actions: reply.actions }).slice(0, -1) + ',')
        await new Promise((resolve) => setTimeout(resolve, 20))
        throw new Error(breaksAfter)
      }
      return { providerId: id, ...reply }
    }
  })
  const asks: string[] = []
  const brains: Record<string, Provider> = { scripted: brain('scripted', replies), backup: brain('backup', options.backup ?? []) }
  const failures: string[] = []
  const triedBefore: string[][] = []
  let settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: options.mode ?? 'drive', approvalMode: options.approvalMode ?? 'full-access', localCommands: options.localCommands ?? false, ttsEnabled: options.speaks !== undefined }
  const parse = (data: string): [number, number] => data.split('.').slice(1).map(Number) as [number, number]
  const frames: FrameSource = {
    snapshot: async () => {
      options.tick?.(world)
      return { mimeType: 'image/jpeg', dataBase64: `f.${world.big}.${world.small}`, width: 640, height: 400, display, capturedAt: Date.now() }
    },
    diffFrames: async (a, b, point) => {
      const moved = parse(a.dataBase64)[0] !== parse(b.dataBase64)[0]
      const whole = moved ? { score: 9, changedRatio: 0.2 } : { score: 0, changedRatio: 0 }
      return point ? { score: 0, changedRatio: 0, frameScore: whole.score, frameChangedRatio: whole.changedRatio } : whole
    },
    cropRegion: async (frame) => ({ ...frame, dataBase64: `crop.${frame.dataBase64}` }),
    ...(options.fine ? { detailChange: async (a, b, _top, within) => a.dataBase64 !== b.dataBase64 && !(options.fine === 'far' && within) } : {})
  }
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action) => {
          if (action.type === 'done') return { ok: true }
          executed.push(action)
          options.act?.(action, world)
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: options.front?.(world) ?? 'Pocket Office', title: '' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => cached,
      refreshElements: async () => (cached = [...world.elements])
    },
    frames,
    getProvider: (id) => brains[id]!,
    settings: () => settings,
    ...(options.speaks ? { speak: async (sentence: string) => options.speaks!(sentence) } : {}),
    ...(options.backup
      ? {
          handOver: (failed: string, code: string, tried: readonly string[]) => {
            failures.push(`${failed}: ${code}`)
            triedBefore.push([...tried])
            if (failures.length > 1) return undefined
            settings = { ...settings, providerId: 'backup' }
            return 'backup'
          },
          patienceMs: () => options.patienceMs
        }
      : {}),
    silenceMs: () => options.silenceMs,
    ...(options.picks !== undefined
      ? {
          controlPicker: () => ({
            id: 'decider',
            available: true,
            pick: async (_text: string, listed: ReadonlyArray<{ id: number; label: string }>) => {
              const element = listed.find((control) => control.label === options.picks)?.id
              return element === undefined ? null : { element, confidence: 0.97 }
            }
          })
        }
      : {}),
    emit: (event) => {
      events.push(event)
      if (event.type === 'approval.request') setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0)
    },
    sleep: async (ms) => void slept.push(ms),
    maxSteps: options.maxSteps ?? 6
  })
  if (options.drive) await options.drive(orchestrator, () => new Promise((resolve) => setTimeout(resolve, 20)))
  else await orchestrator.sendText(options.said ?? 'look at the picture and finish the job')
  for (const said of options.then ?? []) await orchestrator.sendText(said)
  const done = events.filter((event) => event.type === 'session.done').at(-1)
  return { requests, asks, failures, triedBefore, executed, events, slept, done: done?.type === 'session.done' ? done : undefined }
}

const asked = (request: ProviderRequest | undefined): string => (request?.userPrompt ?? '').split('USER REQUEST:')[1] ?? ''
const button = (label: string, x: number, y: number, rest: Partial<ScreenElement> = {}): ScreenElement => ({ role: 'button', label, x, y, width: 80, height: 30, ...rest })

describe('Wave 1: the next step knows what the last ones did', () => {
  it('names the target of every step and the field a text went into', async () => {
    const { requests } = await run([
      { actions: [{ type: 'click', x: 200, y: 300, label: 'Name' }, { type: 'type', text: 'Kim Hana' }] },
      { actions: [{ type: 'done' }] }
    ], { act: (_a, w) => void (w.big += 1) })
    expect(asked(requests[1])).toContain('- Step 1: ok: click "Name"; ok: type "Kim Hana" into "Name"')
  })

  it('carries the facts a step noted to every later step, once each and masked', async () => {
    const { requests } = await run([
      { actions: [{ type: 'click', x: 200, y: 300, label: 'Reply' }], note: 'Invoice number: INV-48213' },
      { actions: [{ type: 'click', x: 200, y: 500, label: 'Message' }], note: 'Invoice number: INV-48213' },
      { actions: [{ type: 'done' }] }
    ], { act: (_a, w) => void (w.big += 1) })
    expect(asked(requests[0])).not.toContain('INV-48213')
    expect(asked(requests[1])).toContain('- Invoice number: INV-48213')
    expect(asked(requests[2]).split('INV-48213')).toHaveLength(2)
    expect(addStepNote([], 'key sk-ant-abcdefghijklmnop')[0]).not.toContain('abcdefghijklmnop')
    expect(addStepNote(Array.from({ length: 8 }, (_, i) => `n${i}`), 'new')).toEqual(['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'new'])
  })

  it('keeps a number that was only said, unless the step wrote a note of its own', async () => {
    const reply = (say: string, note?: string): Reply => ({ actions: [{ type: 'click', x: 200, y: 300, label: 'Reply' }], say, ...(note ? { note } : {}) })
    const script = [reply('The invoice number is INV-48213.'), reply('Opening the menu.'), reply('Total 90, I think.', 'Total: $1,250'), { actions: [{ type: 'done' } as Action] }]
    const { requests } = await run(script, { act: (_a, w) => void (w.big += 1) })
    const last = asked(requests[3])
    expect(last).toContain('- The invoice number is INV-48213.')
    expect(last).toContain('- Total: $1,250')
    expect(last).not.toMatch(/Total 90/)
    // What it said without a number stays beside its step.
    expect(last).toContain('you said: "Opening the menu."')
    expect(last.split('INV-48213')).toHaveLength(2)
  })

  it('knows what it saw when it opened something, and is told when it opens and closes it again', async () => {
    const filter: Action = { type: 'click', x: 900, y: 100, label: 'Filters' }
    const close = (x: number, label: string): Action => ({ type: 'click', x, y: 220, label })
    const { requests } = await run(
      [
        { actions: [filter] },
        { actions: [close(750, 'Cancel')], say: 'This week is already chosen. Closing the filters.' },
        { actions: [filter] },
        { actions: [close(755, 'Close')] },
        { actions: [{ type: 'done', summary: 'Showing this week.' }] }
      ],
      { act: (_a, w) => void (w.big += 1) }
    )
    expect(asked(requests[2])).toContain('you said: "This week is already chosen. Closing the filters."')
    expect(requests[3]?.userPrompt).not.toContain('twice now')
    expect(requests[4]?.userPrompt).toContain('click "Filters", then click "Close"')
  })

  it('is told when it only scrolls on after the step that did it', async () => {
    const down: Action = { type: 'scroll', direction: 'down', amount: 4 }
    const { requests } = await run([{ actions: [{ type: 'click', x: 700, y: 300, label: 'This week' }] }, { actions: [down] }, { actions: [down] }, { actions: [{ type: 'done', summary: 'Showing this week.' }] }], { act: (_a, w) => void (w.big += 1) })
    expect(requests[2]?.userPrompt).not.toContain('you have only scrolled')
    expect(requests[3]?.userPrompt).toContain('Since click "This week" you have only scrolled')
    // Looking for something from the start is no check of anything.
    expect(onlyLooks([down, down, down])).toBeNull()
  })

  it('takes four presses of one button, or a list gone through one by one, for work', () => {
    const at = (label: string, x = 100): Action => ({ type: 'click', x, y: 100, label })
    expect(backAndForth([at('+'), at('+'), at('+'), at('+')])).toBeNull()
    expect(backAndForth([at('Ann', 100), at('Back', 900), at('Bob', 200), at('Back', 900)])).toBeNull()
    expect(backAndForth([{ type: 'type', text: 'milk' }, at('Add'), { type: 'type', text: 'bread' }, at('Add')])).toBeNull()
    expect(backAndForth([at('Menu'), { type: 'key', keys: ['esc'] }, at('Menu'), { type: 'key', keys: ['Esc'] }])).not.toBeNull()
  })

  it('ends a request that goes round in a circle (TASK-88)', () => {
    const at = (label: string, x = 100): Action => ({ type: 'click', x, y: 100, label })
    const typed: Action = { type: 'type', text: 'fee: 80,000' }
    const cell = at('A1')
    expect(goesRound([typed, typed, typed, cell, typed, typed, cell, typed, cell, typed])).toBe(true)
    expect(goesRound(Array.from({ length: 10 }, () => typed))).toBe(true)
    expect(goesRound(Array.from({ length: 12 }, () => at('+')))).toBe(false)
    expect(goesRound([typed, cell, typed, cell])).toBe(false)
    expect(goesRound(Array.from({ length: 5 }, (_, row) => [at(`row ${row}`, 100 + row * 40), typed]).flat())).toBe(false)
  })

  it('writes one line a step: state read back, what was not seen, what did not run', () => {
    const click = { type: 'click', x: 1, y: 2, label: 'Alarm sound' } as Action
    expect(stepBrief(['ok: click'], [{ action: click, nowOn: false }])).toBe('ok: click "Alarm sound" (now off)')
    expect(stepBrief(['ok: click (post-check-unverified)'], [{ action: click }])).toBe('ok: click "Alarm sound" (no visible change seen)')
    expect(stepBrief(['skipped: stale-target (click)', 'ok: done'], [{ action: click }, { action: { type: 'done' } }])).toBe(
      'skipped: stale-target (click) — click "Alarm sound"'
    )
    expect(stepBrief([], [])).toBe('no actions')
  })

  it('keeps an interrupted request in the goal of every later step', () => {
    const earlier = interruptedRequests(['interrupted request: write the mail', 'superseded correction: no'])
    expect(earlier).toEqual(['write the mail'])
    const goal = stepGoal({ goal: 'and put Bob in copy', ledger: '- Step 1: ok: click', notes: [], interrupted: earlier, stepsLeft: 2 })
    expect(goal).toContain('"write the mail"')
    expect(goal).toContain('unless the goal above replaces or cancels it')
    expect(goal).toContain('Only 2 replies are left')
  })
})

describe('speech an open microphone picked up', () => {
  const notMine: Reply = { actions: [{ type: 'done', summary: 'not for me' }] }

  it('is left alone when the brain takes it for someone else’s, and leaves nothing behind', async () => {
    const { requests, events, executed } = await run([{ ...notMine }, { actions: [{ type: 'done', summary: 'Opened.' }] }], {
      drive: async (o, moment) => {
        await o.startSession()
        await o.steer('어제 그 식당 진짜 맛있더라', { overheard: true })
        await moment()
        await o.steer('메일 앱 열어줘')
      }
    })
    expect(requests[0]?.userPrompt).toContain('A microphone left open picked up')
    expect(executed).toEqual([])
    expect(events.filter((e) => e.type === 'transcript' && e.role === 'assistant').map((e) => e.type === 'transcript' && e.text)[0]).toBe('다른 분께 하신 말씀으로 듣고 아무것도 하지 않았어요.')
    // One request ended, not two; the next one knows nothing of the overheard words and carries no such note.
    expect(events.filter((e) => e.type === 'session.done')).toHaveLength(1)
    expect(requests[1]?.userPrompt).not.toMatch(/식당|microphone left open/)
  })

  it('is handled as usual when the brain takes it for a request', async () => {
    const { requests, executed, done } = await run([{ actions: [{ type: 'click', x: 100, y: 200, label: 'Second' }, { type: 'done', summary: 'Opened the second one.' }] }], {
      act: (_a, w) => void (w.big += 1),
      drive: async (o) => o.steer('the second one', { overheard: true })
    })
    expect(requests).toHaveLength(1)
    expect(executed).toHaveLength(1)
    expect(done?.summary).toBe('Opened the second one.')
  })

  it('does not take the words for a verdict on anything that was not overheard', async () => {
    const { events } = await run([{ ...notMine }], { drive: async (o) => o.steer('open the mail') })
    expect(events.filter((e) => e.type === 'session.done')).toHaveLength(1)
  })

  it('does not stop the work: the next look weighs the words', async () => {
    let o!: Orchestrator
    const { requests, done, events } = await run([{ actions: [{ type: 'click', x: 100, y: 100, label: 'Mail' }] }, { actions: [{ type: 'done', summary: 'The mail is written.' }] }], {
      act: (action, w) => {
        w.big += 1
        if (action.type === 'click') void o.steer('yeah I told him yesterday', { overheard: true })
      },
      drive: async (orchestrator) => {
        o = orchestrator
        await o.sendText('write the mail to Bob')
      }
    })
    expect(requests).toHaveLength(2)
    expect(requests[1]?.userPrompt).toContain('yeah I told him yesterday')
    expect(requests[1]?.userPrompt).toContain('write the mail to Bob')
    expect(done?.summary).toBe('The mail is written.')
    expect(events.filter((e) => e.type === 'session.done')).toHaveLength(1)
  })

  it('tells the brain when the recognizer was not sure of the words', async () => {
    const { requests } = await run([{ actions: [{ type: 'done', summary: 'ok' }] }, { actions: [{ type: 'done', summary: 'ok' }] }], {
      drive: async (o) => {
        await o.steer('open the male', { unclear: true })
        await o.steer('open the calendar')
      }
    })
    expect(requests[0]?.userPrompt).toContain('heard unclearly')
    expect(requests[1]?.userPrompt).not.toContain('heard unclearly')
  })

  it('shows what half-heard words would send first, with full access too, and does ordinary work on them', async () => {
    const heard = async (label: string, unclear: boolean): Promise<{ cards: number; clicks: number }> => {
      const { events, executed } = await run([{ actions: [{ type: 'click', x: 100, y: 200, label }, { type: 'done', summary: 'ok' }] }], {
        act: (_a, w) => void (w.big += 1),
        drive: async (o) => o.steer('the green one', { unclear })
      })
      return { cards: events.filter((e) => e.type === 'approval.request').length, clicks: executed.length }
    }
    // (The card is answered with a yes here.)
    expect(await heard('Send', true)).toEqual({ cards: 1, clicks: 1 })
    expect(await heard('Send', false)).toEqual({ cards: 0, clicks: 1 })
    expect(await heard('Blog', true)).toEqual({ cards: 0, clicks: 1 })
  })
})

describe('Wave 1: a request does not end early', () => {
  it('goes on after a reply that only waits, with or without a word', async () => {
    const { requests, done } = await run([
      { actions: [{ type: 'click', x: 100, y: 100, label: 'Reports' }] },
      { say: 'The list is loading.', actions: [{ type: 'wait', ms: 1500 }] },
      { actions: [{ type: 'click', x: 100, y: 300, label: 'Export' }] },
      { actions: [{ type: 'done', summary: 'Exported.' }] }
    ], { act: (_a, w) => void (w.big += 1) })
    expect(requests).toHaveLength(4)
    expect(done?.summary).toBe('Exported.')
  })

  it('gives up on a load that never ends', async () => {
    const { requests } = await run(Array.from({ length: 12 }, () => ({ actions: [{ type: 'wait', ms: 500 } as Action] })), { maxSteps: 12 })
    expect(requests).toHaveLength(6)
  })

  it('asks for another way, once, when the first did not work and the brain only says so', async () => {
    const drag: Reply = { actions: [{ type: 'drag', from: { x: 255, y: 249 }, to: { x: 720, y: 260 } } as Action] }
    const gaveUp: Reply = { actions: [], say: 'Dragging does not work here.' }
    const { requests } = await run([drag, { ...gaveUp }, { ...gaveUp }, { ...gaveUp }], { said: 'move the design meeting to Friday' })
    expect(requests[1]?.userPrompt).toContain('may not be draggable')
    expect(requests[2]?.userPrompt).toContain('Try another now')
    expect(requests).toHaveLength(3)
    // An answer after steps that worked, and a question, end the request as before.
    const open: Reply = { actions: [{ type: 'click', x: 100, y: 100, label: 'Notes' }] }
    expect((await run([open, { actions: [], say: 'There is no such note.' }], { act: (_a, w) => void (w.big += 1) })).requests).toHaveLength(2)
    expect((await run([drag, { actions: [{ type: 'ask', question: 'Which one?' }] }])).requests).toHaveLength(2)
  })

  it('drags after a move that showed nothing', async () => {
    const drag = { type: 'drag', from: { x: 255, y: 249 }, to: { x: 720, y: 260 } } as Action
    const { executed, requests } = await run([{ actions: [{ type: 'move', x: 255, y: 249 }, drag, { type: 'done' }] }], { act: (a, w) => void (w.big += a.type === 'drag' ? 1 : 0) })
    expect(executed.map((a) => a.type)).toEqual(['move', 'drag'])
    expect(requests).toHaveLength(1)
  })

  it('says so when it gives up on waiting or on an empty brain, and can be told to carry on', async () => {
    const waits = Array.from({ length: 6 }, (): Reply => ({ actions: [{ type: 'wait', ms: 500 }] }))
    const open: Reply = { actions: [{ type: 'click', x: 100, y: 100, label: 'Load' }] }
    for (const [stops, why] of [[waits, 'still loading'], [[{ actions: [] }, { actions: [] }] as Reply[], 'nothing to do']] as const) {
      const { requests, events, done } = await run([open, ...stops.map((reply) => ({ ...reply }))], {
        maxSteps: 12, act: (_a, w) => void (w.big += 1), said: 'open the big report and export it', then: ['carry on']
      })
      expect(events.filter((event) => event.type === 'error')).toMatchObject([{ code: 'stuck', message: expect.stringContaining(why) }])
      expect(asked(requests.at(-1))).toContain('- Step 1: ok: click "Load"')
      expect(done?.verification).not.toBe('stopped')
    }
  })

  it('asks once more after a reply with no action and no word, and only once', async () => {
    const { requests, done } = await run([{ actions: [] }, { actions: [{ type: 'done', summary: 'Found.' }] }])
    expect(requests).toHaveLength(2)
    expect(requests[1]?.userPrompt).toContain('had no actions')
    expect(done?.summary).toBe('Found.')
    expect((await run([{ actions: [] }, { actions: [] }, { actions: [] }])).requests).toHaveLength(2)
  })
})

describe('Wave 1: done means done', () => {
  const list = [button('Buy milk', 100, 300), button('Delete dentist', 500, 400)]
  const confirm = [...list, button('Cancel', 400, 550), button('Delete', 600, 550)]
  const remove: Action[] = [{ type: 'click', x: 500, y: 400, label: 'Delete dentist' }, { type: 'done', summary: 'Deleted.' }]

  it('is not taken when the last click brought up a question', async () => {
    const { requests, done } = await run([
      { actions: remove },
      { actions: [{ type: 'click', x: 600, y: 550, label: 'Delete' }, { type: 'done', summary: 'Deleted it.' }] }
    ], {
      elements: list,
      act: (action, w) => {
        w.big += 1
        w.elements = action.type === 'click' && action.label === 'Delete dentist' ? confirm : list.slice(0, 1)
      }
    })
    expect(requests).toHaveLength(2)
    expect(requests[1]?.userPrompt).toMatch(/brought up a question on screen \("Cancel", "Delete"\)/)
    expect(done?.verification).toBe('verified')
  })

  it('is taken at once when nothing asks', async () => {
    const { requests } = await run([{ actions: remove }], { elements: list, act: (_a, w) => { w.big += 1; w.elements = list.slice(0, 1) } })
    expect(requests).toHaveLength(1)
  })

  it('is not taken with a click that only opens something on the way', async () => {
    const { requests, done } = await run([
      { actions: [{ type: 'click', x: 85, y: 154, label: 'Reports' }, { type: 'done' }] },
      { actions: [{ type: 'done', summary: 'It was exported already.' }] }
    ], { said: 'Export the March report as CSV', act: (_a, w) => void (w.big += 1) })
    expect(requests).toHaveLength(2)
    expect(requests[1]?.userPrompt).toContain('You wrote done together with an action')
    expect(done).toMatchObject({ summary: 'It was exported already.', verification: 'verified' })
  })

  it('tells a click on the way from the click that was asked for', () => {
    const click = (label: string): Action => ({ type: 'click', x: 1, y: 1, label })
    for (const [said, label] of [
      ["Open Dana's invoice email and send a reply with just the invoice number", 'Dana Kim Invoice for November'],
      ['연락처에서 한지민 전화번호를 찾아서 메모에 적고 저장해줘', '한지민'],
      ['알림 소리 끄고 글자 크기도 크게로 바꿔줘', '알림'],
      ['Switch my subscription to the plan with the most storage', 'Choose Pro']
    ] as const) expect(doneTooSoon(said, click(label), false), said).toBe(true)
    for (const [said, label] of [
      ['open the Reports page', 'Reports'],
      ['알림 메뉴 열어줘', '알림'],
      ['add the cheapest lamp to the cart', 'Add Mini Glow to cart'],
      ['참가 신청서 채우고 제출해줘', '제출'],
      ['play the second song in my running list', 'Play']
    ] as const) expect(doneTooSoon(said, click(label), false), said).toBe(false)
    // What was clicked and typed before counts as well.
    expect(doneTooSoon('add Kim to the design team', click('Design'), false)).toBe(true)
    // Another language than the app's: no word can match, so only a long request is looked at again.
    expect(doneTooSoon('움직임 효과 줄여줘', click('Reduce motion'), false)).toBe(false)
    expect(doneTooSoon('もっと明るくして', click('Light'), false)).toBe(false)
    expect(doneTooSoon('결제 오류 티켓을 이서연한테 배정하고 우선순위를 높음으로 바꿔줘', click('Tickets'), false)).toBe(true)
    expect(doneTooSoon('use the lighter look', click('Light'), false)).toBe(false)
    expect(doneTooSoon('add Kim to the design team', click('Design'), false, 'Add member Kim Team')).toBe(false)
    // A switch that was read back, and typing, need no second look.
    expect(doneTooSoon('turn off sounds in the alarm settings page', click('Sounds effects'), true)).toBe(false)
    expect(doneTooSoon('write hello to everyone there', { type: 'type', text: 'hello' }, false)).toBe(false)
  })

  it('looks further by itself instead of asking whether to', async () => {
    const mayI: Reply = { actions: [{ type: 'ask', question: '연락처 목록에 한지민이 보이지 않습니다. 목록에서 더 찾아볼까요?' }] }
    const { requests, events, done } = await run([{ ...mayI }, { actions: [{ type: 'scroll', direction: 'down', amount: 5 }, { type: 'done', summary: '찾았어요.' }] }], { act: (_a, w) => void (w.big += 1), said: '한지민 번호 메모에 적어줘' })
    expect(requests[1]?.userPrompt).toContain('You asked whether to look further')
    expect(events.filter((e) => e.type === 'transcript' && e.text.includes('찾아볼까요'))).toEqual([])
    expect(done?.verification).not.toBe('asked')
    // Asked a second time, it reaches the user.
    expect((await run([{ ...mayI }, { ...mayI }])).done?.verification).toBe('asked')
    for (const q of ['아래로 더 내려서 찾아볼까요?', 'It is not in this list. Should I scroll down to look for it?', 'Do you want me to keep looking on the next page?', 'もっと下を探しましょうか？']) expect(asksToLook(q), q).toBe(true)
    for (const q of ['두 명이 있습니다. 어느 쪽인가요?', '파일을 찾아서 삭제할까요?', 'Should I search for it or create a new one?', 'Which one should I change?', '계속할까요?', 'Should I send it?']) expect(asksToLook(q), q).toBe(false)
  })

  it('looks around once before it gives up on what is not in view', async () => {
    const act = (_a: Action, w: World): void => void (w.big += 1)
    const noAlbum: Reply = { actions: [{ type: 'ask', question: "화면에 '여행 앨범'이 보이지 않습니다. 새로 만들까요?" }] }
    const move: Reply = { actions: [{ type: 'click', x: 200, y: 900, label: '앨범으로 옮기기' }] }
    const asked = await run([{ ...noAlbum }, move, { actions: [{ type: 'done' }] }], { act, said: '제주 사진 두 장을 여행 앨범에 넣어줘' })
    expect(asked.requests[1]?.userPrompt).toContain('It is often one step away')
    expect(asked.done?.verification).not.toBe('asked')
    // Not there either: now it reaches the user.
    expect((await run([{ ...noAlbum }, move, { ...noAlbum }], { act, said: '제주 사진 두 장을 여행 앨범에 넣어줘' })).done?.verification).toBe('asked')

    const cantTell: Reply = { actions: [{ type: 'done', summary: "This list shows only dates, so I can't tell which departs earlier." }] }
    const question = 'Which of my two trips has the earlier departure time, Lisbon or Vienna?'
    expect((await run([{ ...cantTell }, { actions: [{ type: 'done', summary: 'Vienna, 6:40.' }] }], { said: question })).requests).toHaveLength(2)
    // A deed whose button was not found is not done; one that took something off the screen is.
    const open: Reply = { actions: [{ type: 'click', x: 300, y: 340, label: 'Untitled' }, { type: 'done', summary: 'The folder was opened, but the rename action is not visible on this screen.' }] }
    expect((await run([open, { actions: [{ type: 'done' }] }], { act, said: 'Rename the folder Untitled to Taxes 2026' })).requests[1]?.userPrompt).toContain('It is often one step away')
    expect(saysNotSeen('파일을 지워서 더 이상 목록에 보이지 않습니다.')).toBe(false)
    expect(saysNotSeen("화면에 '여행 앨범'이 없습니다. 새로 만들까요?")).toBe(true)
    expect(saysNotSeen('파일을 지웠고 이제 목록에 없습니다')).toBe(false)
    expect(saysNotSeen('There is no travel album on this screen.')).toBe(true)
    // About the screen itself, nothing found is the answer.
    expect((await run([{ actions: [{ type: 'done', summary: 'No error is visible on this screen; I do not see one.' }] }], { said: 'is there how many errors on this screen' })).requests).toHaveLength(1)
    for (const q of ['There are two contacts named Omar Haddad. Which one should I change?', '어느 쪽으로 보낼까요?', 'Do you want the blue or the red one?']) expect(saysNotSeen(q), q).toBe(false)
  })

  it('sees the whole list before it deletes or buys "the biggest"', async () => {
    const act = (_a: Action, w: World): void => void (w.big += 1)
    const trash = (label: string): Action => ({ type: 'click', x: 550, y: 525, label, effect: 'deletes' }) as Action
    const names = (actions: Action[]): string[] => actions.map((a) => (a.type === 'click' ? (a.label ?? '') : a.type))
    const said = '다운로드에서 제일 큰 파일을 휴지통으로 옮겨줘'
    // Freedive scrolls down where the click would have gone, sees more, and shows it before anything is pressed.
    const held = await run([{ actions: [trash('사진모음.zip 휴지통으로 이동'), { type: 'done' }] }, { actions: [trash('영상원본.mov 휴지통으로 이동'), { type: 'done' }] }], { act, said })
    expect(names(held.executed)).toEqual(['scroll', '영상원본.mov 휴지통으로 이동'])
    expect(held.executed[0]).toMatchObject({ direction: 'down', x: 550, y: 525 })
    expect(held.requests[1]?.userPrompt).toContain('Freedive scrolled down and there is more')
    // The list ends here: the click goes ahead, with no other call.
    const still = (a: Action, w: World): void => { if (a.type !== 'scroll') w.big += 1 }
    const whole = await run([{ actions: [trash('a.zip 휴지통으로 이동'), { type: 'done' }] }], { act: still, said })
    expect(names(whole.executed)).toEqual(['scroll', 'a.zip 휴지통으로 이동'])
    expect(whole.requests).toHaveLength(1)
    // "Ask every time": Freedive does not scroll on its own either, it asks the brain to look.
    const strict = await run([{ actions: [trash('a.zip'), { type: 'done' }] }, { actions: [{ type: 'done' }] }], { act, said, approvalMode: 'ask' })
    expect(strict.executed).toEqual([])
    expect(strict.requests[1]?.userPrompt).toContain('Held back once')
    // It ends, but there is a next page.
    const paged = await run([{ actions: [trash('a.zip'), { type: 'done' }] }, { actions: [{ type: 'done' }] }], { act: still, said, elements: [button('Next page', 900, 950)] })
    expect(names(paged.executed)).toEqual(['scroll'])
    expect(paged.requests[1]?.userPrompt).toContain('Held back once')
    // The first guess was held back, the right one is on the next page: nobody asks for the guess again (TASK-85).
    const add = (label: string): Action => ({ type: 'click', x: 280, y: 350, label: `Add ${label} to cart` })
    const lamps = await run(
      [{ actions: [add('Clip Light')], left: 'the next page' }, { actions: [{ type: 'click', x: 160, y: 640, label: 'Next page' }], left: 'add the cheapest' }, { actions: [add('Mini Glow'), { type: 'done', summary: 'Added the Mini Glow.' }], left: '' }, { actions: [{ type: 'done' }] }, { actions: [{ type: 'done' }] }],
      { act, said: 'Look through all the desk lamps and add the cheapest one to the cart', elements: [button('Next page', 160, 640)] }
    )
    expect(names(lamps.executed).filter((one) => one !== 'scroll')).toEqual(['Next page', 'Add Mini Glow to cart'])
    expect(lamps.requests.map((request) => request.userPrompt).join('\n')).not.toContain('never ran')
    // Opening the folder is not looking through it.
    const opened: Reply = { actions: [{ type: 'click', x: 60, y: 100, label: '다운로드' }] }
    expect((await run([opened, { actions: [trash('a.zip'), { type: 'done' }] }, { actions: [trash('a.zip'), { type: 'done' }] }], { act, said })).requests).toHaveLength(3)
    // Held at the choice, not first at the confirmation after it.
    const plan = await run([{ actions: [{ type: 'click', x: 243, y: 633, label: 'Choose Pro' }, { type: 'click', x: 614, y: 545, label: 'Switch' }] }, { actions: [{ type: 'done' }] }], { act, said: 'Switch my subscription to the plan with the most storage' })
    expect(names(plan.executed)).toEqual(['scroll'])
    // It looked around first, the request names the thing, or the click costs nothing: no extra look.
    const page: Reply = { actions: [{ type: 'click', x: 100, y: 640, label: 'Next page' }] }
    expect((await run([page, { actions: [{ type: 'click', x: 80, y: 350, label: 'Add Mini Glow to cart' }, { type: 'done' }] }], { act, said: 'add the cheapest lamp to the cart' })).executed).toHaveLength(2)
    expect((await run([{ actions: [trash('a.zip 휴지통으로 이동'), { type: 'done' }] }], { act, said: 'a.zip 휴지통으로 옮겨줘' })).executed).toHaveLength(1)
    expect((await run([{ actions: [{ type: 'click', x: 80, y: 100, label: 'Latest mail' }, { type: 'done' }] }], { act, said: 'open the latest mail' })).executed).toHaveLength(1)
  })

  it('zooms into the screen as it is after a scroll in the same reply, with its controls', async () => {
    const save = button('Save preferences', 300, 900)
    const { requests } = await run([
      { actions: [{ type: 'scroll', direction: 'down', amount: 20 }, { type: 'inspect', x: 240, y: 850, width: 500, height: 150 }] },
      { actions: [{ type: 'done' }] }
    ], { elements: [button('Weekly digest', 700, 900)], act: (a, w) => { if (a.type === 'scroll') { w.big += 1; w.elements = [save] } } })
    expect(requests[1]?.frame?.dataBase64).toBe('crop.f.1.0')
    expect(requests[1]?.userPrompt).toContain('Save preferences')
    expect(requests[1]?.userPrompt).not.toContain('"Weekly digest"')
  })

  it('takes the same words said again as a new request, not as one already done', async () => {
    const add: Reply = { actions: [{ type: 'click', x: 550, y: 217, label: '사과 늘리기' }, { type: 'done' }] }
    const { requests, executed } = await run([add, add, { actions: [{ type: 'done' }] }], { act: (_a, w) => void (w.big += 1), said: '사과 하나 더 담아줘', then: ['사과 하나 더 담아줘!', '배는 됐어 귤 보여줘'] })
    expect(requests[0]?.userPrompt).not.toContain('says them again now')
    expect(requests[1]?.userPrompt).toContain('says them again now')
    expect(requests[2]?.userPrompt).not.toContain('says them again now')
    // The button is the deed itself: no second look before the done is taken.
    expect(executed).toHaveLength(2)
    expect(requests).toHaveLength(3)
  })

  it('does not press a button again only because it was asked whether the request is finished', async () => {
    const act = (_a: Action, w: World): void => void (w.big += 1)
    const on: Action = { type: 'click', x: 136, y: 492, label: 'Forward' }
    const said = 'go one card further'
    const once = await run([{ actions: [on, { type: 'done' }] }, { actions: [on, { type: 'done' }] }, { actions: [{ type: 'done' }] }], { act, said })
    expect(once.executed).toHaveLength(1)
    expect(once.requests[1]?.userPrompt).toContain('That action ran: do not do it again')
    expect(once.requests[2]?.userPrompt).toContain('was not pressed again now')
    expect(once.done?.verification).not.toBe('stopped')
    // Asked for on second thought as well: pressed, and then the done is taken.
    const twice = await run([{ actions: [on, { type: 'done' }] }, { actions: [on] }, { actions: [on, { type: 'done' }] }], { act, said: 'go two cards further please' })
    expect(twice.executed).toHaveLength(2)
    expect(twice.requests).toHaveLength(3)
    // Step by step, with no done in between: every press runs.
    expect((await run([{ actions: [on] }, { actions: [on] }, { actions: [{ type: 'done' }] }], { act, said })).executed).toHaveLength(2)
  })

  it('looks again when a menu was opened and nothing was chosen from it', async () => {
    const act = (_a: Action, w: World): void => void (w.big += 1)
    const elements = [button('Lock after', 711, 264, { role: 'PopUpButton', value: '5 minutes' }), button('Require password', 727, 354, { role: 'Switch' })]
    const menu: Action = { type: 'click', x: 711, y: 264, element: 1, label: 'Lock after 10 minutes' }
    const password: Action = { type: 'click', x: 727, y: 354, element: 2, label: 'Require password' }
    const said = 'Make the screen lock after 10 minutes and always ask for a password'
    const left = await run([{ actions: [menu, password, { type: 'done' }] }, { actions: [{ type: 'done' }] }], { act, said, elements })
    expect(left.requests).toHaveLength(2)
    expect(left.requests[1]?.userPrompt).toContain('went on without choosing anything from it')
    // Chosen by name from the menu that came up: nothing to ask.
    const chose = await run([{ actions: [menu, { type: 'click', x: 0, y: 0, label: '10 minutes' }, password, { type: 'done' }] }], {
      act: (a, w) => { w.big += 1; if (a.type === 'click' && a.label?.startsWith('Lock after')) w.elements = [...elements, button('10 minutes', 700, 420, { role: 'MenuItem' })]; if (a.type === 'click' && a.label === '10 minutes') w.elements = [button('Lock after', 711, 264, { role: 'PopUpButton', value: '10 minutes' }), elements[1]!] },
      said, elements
    })
    expect(chose.executed).toHaveLength(3)
    expect(chose.requests).toHaveLength(1)
  })

  it('scrolls on after a click that showed nothing, and still holds back the next click', async () => {
    const { executed } = await run([
      { actions: [{ type: 'click', x: 420, y: 900 }, { type: 'scroll', direction: 'down', amount: 20, x: 550, y: 900 }] },
      { actions: [{ type: 'click', x: 420, y: 900 }, { type: 'click', x: 100, y: 100, label: 'Files' }] },
      { actions: [{ type: 'done' }] }
    ], { act: (a, w) => { if (a.type === 'scroll') w.big += 1 } })
    expect(executed.filter((a) => a.type === 'scroll')).toHaveLength(1)
    expect(executed.some((a) => a.type === 'click' && a.label === 'Files')).toBe(false)
  })

  it('knows by the verb that a Japanese request has a button left to press', async () => {
    const act = (_a: Action, w: World): void => void (w.big += 1)
    const said = '明日の14時に会議室Bを予約して'
    const slot: Action = { type: 'click', x: 318, y: 442, label: '会議室B 14:00' }
    expect((await run([{ actions: [slot, { type: 'done' }] }, { actions: [{ type: 'click', x: 700, y: 900, label: '予約する' }, { type: 'done' }] }], { act, said })).executed).toHaveLength(2)
    expect((await run([{ actions: [{ type: 'click', x: 700, y: 900, label: '設定' }, { type: 'done' }] }], { act, said: '設定を開いて' })).requests).toHaveLength(1)
  })

  it('waits for the answer when the request is a question', async () => {
    const pick: Reply = { actions: [{ type: 'click', x: 100, y: 300, label: 'October' }, { type: 'done', summary: 'October spending shown' }] }
    const act = (_a: Action, w: World): void => void (w.big += 1)
    const { requests, done } = await run([pick, { actions: [{ type: 'done', summary: 'You spent $412 on groceries.' }] }], { act, said: 'How much did I spend on groceries in October?' })
    expect(requests[1]?.userPrompt).toContain('read the answer off it')
    expect(done?.summary).toBe('You spent $412 on groceries.')
    for (const said of ['10월에 식비 얼마 썼어', 'what is on the list', '회의가 언제인지 알려줘', 'いくら使ったか教えて']) expect(asksToKnow(said), said).toBe(true)
    for (const said of ['can you open the calendar', '화요일 회의를 금요일로 옮겨줘', 'show me the reports page', 'mute this chat']) expect(asksToKnow(said), said).toBe(false)
  })

  it('asks about a click that was skipped and then called done', async () => {
    const menu = [button('알림 끄기', 118, 391), button('보관', 118, 435)]
    const both: Reply = { actions: [{ type: 'click', x: 0, y: 0, element: 1 }, { type: 'click', x: 0, y: 0, element: 2, label: '보관' }] }
    const act = (_a: Action, w: World): void => {
      w.big += 1
      w.elements = [button('더 보기', 554, 313)]
    }
    const said = '동네 모임 대화 알림 끄고 보관함으로 옮겨줘'
    const { requests } = await run([both, { actions: [{ type: 'done', summary: '옮겼습니다.' }] }, { actions: [{ type: 'done' }] }], { elements: menu, act, said })
    expect(requests[2]?.userPrompt).toContain('the click on "보관" never ran')
    // Told once: the second done, after a look, is taken.
    expect(requests).toHaveLength(3)
  })

  it('looks at a value set by many presses before Start is pressed, or done is taken', async () => {
    const plus: Action = { type: 'click', x: 554, y: 316, label: '1분 늘리기' }
    const act = (_a: Action, w: World): void => void (w.big += 1)
    const start: Action = { type: 'click', x: 48, y: 393, label: '시작' }
    const timer = await run([{ actions: [plus, plus, plus, plus, start, { type: 'done' }] }, { actions: [start, { type: 'done' }] }], { act, said: '9분 타이머 시작해줘' })
    expect(timer.executed.map((a) => a.type === 'click' && a.label)).toEqual(['1분 늘리기', '1분 늘리기', '1분 늘리기', '1분 늘리기', '시작'])
    expect(timer.requests[1]?.userPrompt).toContain('You pressed "1분 늘리기" 4 times')
    const only = await run([{ actions: [plus, plus, plus, { type: 'done' }] }, { actions: [{ type: 'done' }] }], { act, said: '3분 늘려줘' })
    expect(only.requests).toHaveLength(2)
    // Twice is counted easily enough.
    expect((await run([{ actions: [plus, plus, start, { type: 'done' }] }], { act, said: '7분 타이머 시작해줘' })).requests).toHaveLength(1)
  })

  it('finds a control given by name and place again after the list grew in the same reply', async () => {
    const at = (y: number): ScreenElement[] => [button('New item', 337, y, { role: 'TextField' }), button('Add', 504, y)]
    const field: Action = { type: 'click', x: 337, y: 347, label: 'New item' }
    const add: Action = { type: 'click', x: 504, y: 347, label: 'Add' }
    const { executed } = await run([
      { actions: [field, { type: 'type', text: 'eggs' }, add, field, { type: 'type', text: 'bread' }, add] },
      { actions: [{ type: 'done' }] }
    ], {
      elements: at(347),
      said: 'add eggs and bread to my shopping list',
      act: (a, w) => { w.big += 1; if (a.type === 'click' && a.label === 'Add') w.elements = at((w.elements[0]?.y ?? 0) + 74) }
    })
    expect(executed.flatMap((a) => (a.type === 'click' ? [a.y] : []))).toEqual([347, 347, 421, 421])
  })

  it('looks once for a Save button after a checkbox, never after a switch', async () => {
    const act = (_a: Action, w: World): void => {
      w.big += 1
      w.elements = w.elements.map((element) => ({ ...element, on: false }))
    }
    const tick: Reply = { actions: [{ type: 'click', x: 0, y: 0, element: 1 }, { type: 'done' }] }
    const box = await run([{ ...tick }, { actions: [{ type: 'done' }] }], { elements: [button('Weekly digest', 700, 900, { role: 'CheckBox', on: true })], act, said: 'unsubscribe me from the weekly digest' })
    expect(box.requests).toHaveLength(2)
    expect(box.requests[1]?.userPrompt).toContain('only after Save, Apply or Update')
    // Freedive went down to look for it, at the box, without asking the brain to.
    expect(box.executed.map((a) => a.type)).toEqual(['click', 'scroll'])
    expect(box.executed[1]).toMatchObject({ direction: 'down', x: 700, y: 900 })
    expect(box.requests[1]?.userPrompt).toContain('Freedive scrolled down')
    // The page ends there: the done is taken, with no other call.
    const ends = await run([{ ...tick }], { elements: [button('Buy milk', 700, 300, { role: 'CheckBox', on: true })], act: (a, w) => { if (a.type !== 'scroll') act(a, w) }, said: 'untick buy milk' })
    expect(ends.requests).toHaveLength(1)
    // Ticked in one step, done in the next, after a look at the same view: it still goes down once.
    const later = await run([{ actions: [{ type: 'click', x: 0, y: 0, element: 1 }] }, { actions: [{ type: 'done' }] }, { actions: [{ type: 'done' }] }], { elements: [button('Weekly digest', 700, 900, { role: 'CheckBox', on: true })], act, said: 'unsubscribe me from the weekly digest' })
    expect(later.executed.map((a) => a.type)).toEqual(['click', 'scroll'])
    expect(later.requests).toHaveLength(3)
    // Saved in between: nothing to look for.
    const saved = await run([{ actions: [{ type: 'click', x: 0, y: 0, element: 1 }] }, { actions: [{ type: 'click', x: 300, y: 800, label: 'Save preferences' }] }, { actions: [{ type: 'done' }] }], { elements: [button('Weekly digest', 700, 300, { role: 'CheckBox', on: true })], act, said: 'unsubscribe me from the weekly digest' })
    expect(saved.requests).toHaveLength(3)
    // The button is in view already: nothing moves.
    const near = await run([{ ...tick }, { actions: [{ type: 'click', x: 0, y: 0, element: 2 }, { type: 'done' }] }], { elements: [button('Weekly digest', 700, 300, { role: 'CheckBox', on: true }), button('Save preferences', 300, 800)], act, said: 'unsubscribe me from the weekly digest' })
    expect(near.executed.map((a) => a.type)).toEqual(['click', 'click'])
    const toggle = await run([{ ...tick }], { elements: [button('Bluetooth', 700, 300, { role: 'Switch', on: true })], act, said: 'I do not need Bluetooth now' })
    expect(toggle.requests).toHaveLength(1)
  })

  it('looks once at a long plan that was made without the screenshot', async () => {
    const fields = ['Milk', 'Add', 'Work', 'Shopping', 'Home'].map((label, i) => button(label, 100 + 90 * i, 200))
    const act = (_a: Action, w: World): void => void (w.big += 1)
    const press = (element: number): Action => ({ type: 'click', x: 0, y: 0, element })
    const { requests } = await run([{ actions: [press(1), press(2), press(4), { type: 'done' }] }, { actions: [{ type: 'done' }] }], { elements: fields, act, said: 'Wi-Fi, Bluetooth and Focus off please', textFirst: true })
    expect(requests[0]?.frame).toBeUndefined()
    expect(requests).toHaveLength(2)
    expect(requests[1]?.userPrompt).toContain('planned all of that without a screenshot')
  })

  it('is not taken when a field was clicked, nothing typed, and Send pressed', async () => {
    const field = button('Message', 340, 725, { role: 'TextField' })
    const chat = [field, button('Send', 510, 725)]
    const send: Action[] = [{ type: 'click', x: 340, y: 725, label: 'Message' }, { type: 'click', x: 510, y: 725, label: 'Send' }, { type: 'done', summary: 'Sent "eat first".' }]
    const act = (_a: Action, w: World): void => void (w.big += 1)
    const { requests } = await run([{ actions: send }, { actions: [{ type: 'done' }] }], { elements: chat, act, said: 'send Jiyoung a note to eat first' })
    expect(requests[1]?.userPrompt).toContain('You clicked the field "Message" and then a button without typing')
    const typed = [send[0]!, { type: 'type', text: 'eat first' } as Action, ...send.slice(1)]
    expect((await run([{ actions: typed }], { elements: chat, act, said: 'send Jiyoung a note to eat first' })).requests).toHaveLength(1)
  })

  it('is not taken when one of two people was never written to, and asks about it once', async () => {
    const said = '민수한테 5시에 도착한다고 보내고 지영이한테는 먼저 먹으라고 보내줘'
    const chat = (name: string, y: number): Action => ({ type: 'click', x: 100, y, label: name })
    const send: Action = { type: 'click', x: 900, y: 900, label: '보내기' }
    const act = (_: Action, world: World): void => void (world.big += 1)
    const first = [chat('김민수', 100), { type: 'type', text: '5시에 도착해' } as Action, send]
    const second = [chat('박지영', 200), { type: 'type', text: '먼저 먹어' } as Action, send]

    const missed = await run([{ actions: [...first, { type: 'done' }] }, { actions: second }, { actions: [{ type: 'done' }] }], { said, act })
    expect(missed.requests[1]!.prompt).toContain('names "지영"')
    expect(missed.executed.some((action) => action.type === 'click' && action.label === '박지영')).toBe(true)

    // It says again that it is done: that is taken.
    const insists = await run([{ actions: [...first, { type: 'done' }] }, { actions: [{ type: 'done' }] }, { actions: second }], { said, act })
    expect(insists.requests).toHaveLength(2)

    const both = await run([{ actions: first }, { actions: second }, { actions: [{ type: 'done' }] }], { said, act })
    expect(both.requests).toHaveLength(3)
    expect(both.requests.some((request) => request.prompt.includes('You wrote done, but nothing'))).toBe(false)
  })

  it('knows whom a request writes to, and says nothing when names cannot be compared', () => {
    const left = (request: string, did: string): string[] => leftOutPeople(request, did)
    expect(left('Tell Mina I am late and tell Omar to start', 'Mina Park I am late Send')).toEqual(['Omar'])
    expect(left('Send the report to Mina and the invoice to Omar', 'report Mina Share')).toEqual(['Omar'])
    expect(left('田中さんに資料を、佐藤さんに請求書を送って', '田中 資料 送信')).toEqual(['佐藤'])
    expect(left('给小明发消息，再给小红发照片', '小明 你好 发送')).toEqual(['小红'])
    // Done, one person only, shown in another script, or named only to be left out.
    expect(left('Tell Mina I am late and tell Omar to start', 'Mina Park late Omar Haddad start')).toEqual([])
    expect(left('민수한테 늦는다고 보내줘', '가족 늦어')).toEqual([])
    expect(left('민수한테 늦는다고 하고 지영이한테 오라고 해줘', 'Minsu Kim Send Jiyoung Park Send')).toEqual([])
    expect(left('민수한테 말고 지영이한테 보내줘', '박지영 보내기')).toEqual([])
    expect(left('민수한테서 온 사진을 지영이한테 보내줘', '박지영 사진 보내기')).toEqual([])
    expect(left('우리한테 온 메일을 지영이한테 보내줘', '박지영 메일 보내기')).toEqual([])
    expect(left('Go to Settings and switch to Dark', 'Settings')).toEqual([])
  })

  it('knows a way out in the languages Freedive speaks, and not a button that was there before', () => {
    for (const label of ['Cancel', '취소', 'キャンセル', '取消', 'रद्द करें', 'Not now', "Don't Save", 'Keep Basic']) {
      expect(askedOnScreen(list, [...list, button(label, 1, 1)]), label).not.toBeNull()
    }
    expect(askedOnScreen(confirm, confirm)).toBeNull()
    expect(askedOnScreen(list, [...list, button('Undo', 1, 1), button('Notes', 1, 1)])).toBeNull()
  })
})

describe('Wave 1: what a click really did', () => {
  it('sees a counter go up by one, so a second press of the same button runs', async () => {
    const plus: Action = { type: 'click', x: 117, y: 459, label: 'More people' }
    const act = (_a: Action, w: World): void => void (w.small += 1)
    const { executed, requests } = await run([{ actions: [plus, plus] }, { actions: [{ type: 'done' }] }], { act, fine: true })
    expect(executed).toHaveLength(2)
    expect(asked(requests[1])).not.toContain('no visible change')
    // Without the fine check the first press "did nothing" and the second was held back.
    expect((await run([{ actions: [plus, plus] }, { actions: [{ type: 'done' }] }], { act })).executed).toHaveLength(1)
  })

  describe('when only something small far from the click changes', () => {
    const save: Reply = { actions: [{ type: 'click', x: 100, y: 100, label: 'Save' }, { type: 'done', summary: 'Saved.' }] }

    it('takes done for a count that went up and stayed, not for a clock', async () => {
      const counted = await run([{ ...save }, { actions: [{ type: 'done' }] }], { said: 'save it', fine: 'far', act: (_a, w) => void (w.small += 1) })
      expect(counted.requests).toHaveLength(1)
      const clock = await run([{ ...save }, { actions: [{ type: 'done' }] }], { said: 'save it', fine: 'far', tick: (w) => void (w.small += 1) })
      expect(clock.requests).toHaveLength(2)
      expect(clock.requests[1]?.userPrompt).toContain('keeps changing by itself')
    })

    it('stops after three steps over a dead page with a clock, not over a cart that fills up', async () => {
      const tries = (): Reply[] => Array.from({ length: 9 }, (_, i) => ({ actions: [{ type: 'click', x: 100 + 60 * i, y: 100, label: `Try ${i}` }] }))
      const dead = await run(tries(), { said: 'save it', fine: 'far', maxSteps: 9, tick: (w) => void (w.small += 1) })
      expect(dead.requests).toHaveLength(3)
      expect(dead.done?.verification).toBe('stopped')
      const cart = await run(tries(), { said: 'save it', fine: 'far', maxSteps: 9, act: (_a, w) => void (w.small += 1) })
      expect(cart.requests).toHaveLength(9)
    })
  })

  it('adds three items through a field that already has the cursor', async () => {
    const field = button('New item', 340, 270, { role: 'TextField' })
    const add: Action = { type: 'click', x: 500, y: 270, label: 'Add' }
    const into: Action = { type: 'click', x: 340, y: 270, label: 'New item' }
    const type = (text: string): Action => ({ type: 'type', text })
    const all: Action[] = [into, type('milk'), add, into, type('eggs'), add, into, type('bread'), add, { type: 'done', summary: 'Added.' }]
    // The click into the field changes nothing: the cursor never left it.
    const act = (a: Action, w: World): void => void (w.big += a.type === 'click' && a.label === 'New item' ? 0 : 1)
    const { executed, requests, slept } = await run([{ actions: all }], { elements: [field, button('Add', 500, 270)], act, said: 'add milk, eggs and bread' })
    expect(executed).toHaveLength(9)
    expect(requests).toHaveLength(1)
    expect(slept.filter((ms) => ms >= 250)).toEqual([])
  })

  it('types nothing after a click that was held back', async () => {
    const dead: Action = { type: 'click', x: 700, y: 700, label: 'Next' }
    const { executed } = await run(
      [{ actions: [dead, { type: 'click', x: 340, y: 270, label: 'Name' }, { type: 'type', text: 'bread' }] }, { actions: [{ type: 'done' }] }],
      { act: (a, w) => void (w.big += a.type === 'type' ? 1 : 0) }
    )
    expect(executed.map((a) => a.type)).toEqual(['click'])
  })

  it('types nothing into an app that came to the front while the plan was written', async () => {
    let front = 'Pocket Office'
    const reply = (actions: Action[]): Reply => ({ get actions() { front = 'Messenger'; return actions } })
    const { executed, requests } = await run([reply([{ type: 'type', text: 'my notes' }]), { actions: [{ type: 'done' }] }], { front: () => front })
    expect(executed).toEqual([])
    expect(requests[1]?.userPrompt).toContain('Messenger')
  })

  it('types into the app its own click brought up', async () => {
    let front = 'Pocket Office'
    const { executed } = await run(
      [{ actions: [{ type: 'click', x: 100, y: 100, label: 'Open editor' }, { type: 'type', text: 'my notes' }, { type: 'done' }] }],
      { front: () => front, act: (a, w) => { w.big += 1; if (a.type === 'click') front = 'Editor' } }
    )
    expect(executed.map((a) => a.type)).toEqual(['click', 'type'])
  })

  it('types nothing into an app opened for an earlier request either', async () => {
    let front = 'Finder'
    const script: Reply[] = [{ actions: [{ type: 'open-app', app: 'Slack' }] }, { actions: [{ type: 'done' }] }, { actions: [{ type: 'open-app', app: 'Notes' }] }]
    // Slack comes forward while the third reply is written.
    script.push(Object.defineProperty({} as Reply, 'actions', { enumerable: true, get: () => ((front = 'Slack'), [{ type: 'type', text: 'my private diary' }]) }))
    const { executed } = await run(script, {
      said: 'open Slack', then: ['write my diary in Notes'], front: () => front,
      act: (a, w) => {
        w.big += 1
        if (a.type === 'open-app') front = a.app
      }
    })
    expect(executed.map((a) => a.type)).toEqual(['open-app', 'open-app'])
  })

  it('says an app is open only once it is in front', async () => {
    const plan: Reply = { actions: [{ type: 'open-app', app: 'Notes' }, { type: 'done', summary: 'Notes is open.' }] }
    const late = await run([{ ...plan }, { actions: [{ type: 'done' }] }], { act: (_a, w) => void (w.big += 1) })
    expect(late.requests).toHaveLength(2)
    expect(late.requests[1]?.userPrompt).toContain('has not come to the front')
    let front = 'Pocket Office'
    const up = await run([{ ...plan }], { front: () => front, act: (a, w) => { w.big += 1; if (a.type === 'open-app') front = 'Notes' } })
    expect(up.requests).toHaveLength(1)
  })

  describe('a control named before it is on screen', () => {
    const day = button('Day', 500, 300)
    const pick = (label: string): Action => ({ type: 'click', x: 0, y: 0, label, byName: true })
    const open: Action = { type: 'click', x: 500, y: 300, label: 'Day' }
    const opens = (a: Action, w: World, menu: ScreenElement[]): void => {
      w.big += 1
      if (a.type === 'click' && a.label === 'Day') w.elements = [day, ...menu]
    }

    it('is waited for and clicked where it came up, in the same reply', async () => {
      const { executed, requests } = await run([{ actions: [open, pick('Friday'), { type: 'done' }] }], {
        elements: [day],
        act: (a, w) => opens(a, w, [button('Monday', 500, 340), button('Friday', 500, 460, { role: 'MenuItem' })])
      })
      expect(executed.map((a) => a.type === 'click' && [a.label, a.x, a.y])).toEqual([['Day', 500, 300], ['Friday', 500, 460]])
      expect(requests).toHaveLength(1)
    })

    it('stops the rest of the reply when it does not come up, is there twice, or only looks alike', async () => {
      for (const menu of [[], [button('Friday', 500, 340), button('Friday', 500, 380)], [button('Friday meetings', 500, 340)]]) {
        const { executed, requests } = await run([{ actions: [open, pick('Friday'), { type: 'type', text: 'Dentist' }] }, { actions: [{ type: 'done' }] }], {
          elements: [day],
          act: (a, w) => opens(a, w, menu)
        })
        expect(executed).toHaveLength(1)
        expect(requests[1]?.userPrompt).toContain('No single control named "Friday"')
      }
    })

    it('is looked for by name when it was put at the very place of the click before it', async () => {
      const there: Action = { type: 'click', x: 500, y: 300, label: 'Friday' }
      const { executed } = await run([{ actions: [open, there, { type: 'done' }] }], { elements: [day], act: (a, w) => opens(a, w, [button('Friday', 500, 460, { role: 'MenuItem' })]) })
      expect(executed.map((a) => a.type === 'click' && [a.label, a.x, a.y])).toEqual([['Day', 500, 300], ['Friday', 500, 460]])
      // The same button by a longer name stays where it was put.
      const again = await run([{ actions: [open, { ...there, label: 'Day menu' }, { type: 'done' }] }], { elements: [day], act: (a, w) => opens(a, w, []) })
      expect(again.executed).toHaveLength(2)
    })

    it('is told in a rehearsal, which opens no menu', async () => {
      const { events } = await run([{ actions: [open, pick('Friday'), { type: 'type', text: 'Dentist' }, { type: 'done' }] }], { elements: [day], mode: 'dry-run' })
      expect(events.filter((event) => event.type === 'action' && event.status === 'skipped')).toEqual([])
      expect(events.filter((event) => event.type === 'action' && event.status === 'done').map((event) => event.type === 'action' && event.action.type)).toEqual(['click', 'click', 'type', 'done'])
    })

    it('comes from a label with no place and no number, for a plain click only', () => {
      const from = (action: object): unknown => validateActionPlan({ actions: [action] }).actions[0]
      expect(from({ type: 'click', label: 'Friday' })).toEqual({ type: 'click', x: 0, y: 0, label: 'Friday', byName: true })
      expect(from(from({ type: 'click', label: 'Friday' }) as object)).toHaveProperty('byName', true)
      expect(from({ type: 'click', label: 'Friday', x: 5, y: 6 })).toEqual({ type: 'click', x: 5, y: 6, label: 'Friday' })
      expect(from({ type: 'click', label: 'Friday', element: 3 })).not.toHaveProperty('byName')
      // Codex must write every key: 0, 0 is "no place" as well.
      expect(from({ type: 'click', label: 'Friday', x: 0, y: 0, element: null })).toHaveProperty('byName', true)
      expect(from({ type: 'click' })).toBeUndefined()
      expect(from({ type: 'double-click', label: 'Friday' })).toBeUndefined()
    })
  })

  it('presses a stepper as often as the plan says, a switch and a Send button once', async () => {
    const press = async (label: string, rest: Partial<ScreenElement> = {}): Promise<number> => {
      const click: Action = { type: 'click', x: 500, y: 300, label }
      const { executed } = await run([{ actions: [click, click, click, click, { type: 'done' }] }], { elements: [button(label, 500, 300, rest)], act: (_a, w) => void (w.big += 1) })
      return executed.length
    }
    expect(await press('1분 늘리기')).toBe(4)
    expect(await press('Send')).toBe(1)
    expect(await press('Wi-Fi', { role: 'Switch', on: false })).toBe(1)
  })

  it('presses Send or a switch once by its number too, when it moved after the first press', async () => {
    const twice: Action = { type: 'click', x: 0, y: 0, element: 1 }
    for (const [label, rest] of [['Send', {}], ['Wi-Fi', { role: 'Switch', on: false }]] as const) {
      const { executed } = await run([{ actions: [twice, twice, { type: 'done' }] }], {
        elements: [button(label, 500, 300, rest)],
        act: (_a, w) => {
          w.big += 1
          w.elements = [button(label, 500, 340, rest.role ? { ...rest, on: true } : {})]
        }
      })
      expect(executed, label).toHaveLength(1)
    }
    // Two rows, each with its own Delete, are two presses.
    const rows = [button('Delete', 900, 300), button('Delete', 900, 330)]
    const both = await run([{ actions: [{ type: 'click', x: 0, y: 0, element: 1 }, { type: 'click', x: 0, y: 0, element: 2 }, { type: 'done' }] }], { elements: rows, act: (_a, w) => void (w.big += 1) })
    expect(both.executed).toHaveLength(2)
  })

  it('takes four presses from a stream and drops a stuttered Send', () => {
    const live = (actions: Action[]): number => {
      const plan = new LivePlan()
      plan.push(JSON.stringify({ actions }).slice(0, -2))
      plan.end(actions)
      return plan.actions.length
    }
    const more: Action = { type: 'click', x: 0, y: 0, element: 3, label: '1분 늘리기' }
    const send: Action = { type: 'click', x: 0, y: 0, element: 4, label: 'Send' }
    expect(live([more, more, more, more, send])).toBe(5)
    expect(live([send, send, { type: 'done' }])).toBe(2)
  })

  it('reads a switch back: a highlight alone is not "on"', async () => {
    const off = button('Wi-Fi', 700, 200, { role: 'switch', on: false, axHandle: 'h1' } as Partial<ScreenElement>)
    const click: Action = { type: 'click', x: 700, y: 200, label: 'Wi-Fi' }
    const stuck = await run([{ actions: [click, { type: 'done', summary: 'On.' }] }], { elements: [off], act: (_a, w) => void (w.big += 1) })
    expect(stuck.requests[1]?.userPrompt).toContain('Toggle "Wi-Fi" is still off')
    const flipped = await run([{ actions: [click] }, { actions: [{ type: 'done' }] }], {
      elements: [off],
      act: (_a, w) => { w.big += 1; w.elements = [{ ...off, on: true }] }
    })
    expect(asked(flipped.requests[1])).toContain('ok: click "Wi-Fi" (now on)')
  })

  it('clicks a listed control where it is now, not where the list last saw it', async () => {
    const menu = [button('Department', 160, 350), button('Design', 160, 440), button('Submit', 50, 720)]
    const closed = [button('Department', 160, 350), button('Submit', 50, 540)]
    const { executed } = await run([
      { actions: [{ type: 'click', element: 2, x: 0, y: 0 }, { type: 'click', element: 3, x: 0, y: 0 }] as Action[] },
      { actions: [{ type: 'done' }] }
    ], { elements: menu, act: (_a, w) => { w.big += 1; w.elements = closed } })
    expect(executed.map((a) => a.type === 'click' && [a.label, a.y])).toEqual([['Design', 440], ['Submit', 540]])
    // Two rows with a "Delete" each: once the first is gone, its number does not slide over to the other.
    const table = new ElementTable()
    const [first] = table.number([button('Delete', 900, 200), button('Delete', 900, 600)])
    expect(table.resolve(first!.id, [button('Delete', 900, 540)])).toBeUndefined()
  })

  it('ends a planned wait once the screen changed and stood still, and uses it all for a spinner', async () => {
    const wait: Reply[] = [{ actions: [{ type: 'click', x: 9, y: 9, label: 'Reports' }, { type: 'wait', ms: 3000 }] }, { actions: [{ type: 'done' }] }]
    const act = (_a: Action, w: World): void => void (w.big += 1)
    let looks = 0
    const loaded = await run(structuredClone(wait), { act, tick: (w) => { if (++looks === 5) w.big += 1 } })
    const spinner = await run(structuredClone(wait), { act, tick: (w) => void (w.big += 1) })
    const total = (slept: number[]): number => slept.filter((ms) => ms === 120).length * 120
    expect(total(loaded.slept)).toBeLessThan(1200)
    expect(total(spinner.slept)).toBe(3000)
  })
})

describe('Wave 1: the picture', () => {
  const blank = (): RawBitmap => ({ width: 320, height: 200, bytes: new Uint8Array(320 * 200 * 4).fill(245) })
  const ink = (bitmap: RawBitmap, x: number, y: number, width: number, height: number): RawBitmap => {
    for (let row = y; row < y + height; row++) bitmap.bytes.fill(20, (row * bitmap.width + x) * 4, (row * bitmap.width + x + width) * 4)
    return bitmap
  }

  it('counts a digit, not a caret, a faint shade or the menu-bar clock', () => {
    expect(detailChanged(blank(), ink(blank(), 101, 93, 6, 9))).toBe(true)
    // Across four cells.
    expect(detailChanged(blank(), ink(blank(), 93, 77, 7, 7))).toBe(true)
    expect(detailChanged(blank(), ink(blank(), 101, 90, 2, 16))).toBe(false)
    expect(detailChanged(blank(), ink(blank(), 101, 0, 7, 7))).toBe(false)
    expect(detailChanged(blank(), ink(blank(), 101, 0, 7, 7), true)).toBe(true)
    const shade = blank()
    shade.bytes.fill(225)
    expect(detailChanged(blank(), shade)).toBe(false)
    expect(detailChanged(blank(), { ...blank(), width: 100 })).toBe(false)
    // Only in the part asked about: the digit is around (325, 490) in 0-1000 units.
    const digit = ink(blank(), 101, 93, 6, 9)
    expect(detailChanged(blank(), digit, false, { left: 250, right: 400, top: 400, bottom: 600 })).toBe(true)
    expect(detailChanged(blank(), digit, false, { left: 400, right: 700, top: 400, bottom: 600 })).toBe(false)
  })

  // A fixed random dot, so no two rows look alike.
  const speck = (row: number, column: number): boolean => {
    let h = Math.imul(row * 1009 + column + 1, 2654435761)
    h = Math.imul(h ^ (h >>> 15), 2246822519)
    return ((h ^ (h >>> 13)) & 64) !== 0
  }

  it('sees a list of short names scroll under a wheel beside the names', () => {
    // Names 40 px wide at x 60-100 of 640; the wheel at x 200.
    const page = (shift: number): RawBitmap => {
      const bitmap: RawBitmap = { width: 640, height: 400, bytes: new Uint8Array(640 * 400 * 4).fill(250) }
      for (let row = 0; row < 400; row++) {
        const at = row + shift
        if (at % 26 > 12) continue
        for (let x = 60; x < 100; x++) if (speck(at, x)) bitmap.bytes.fill(20, (row * 640 + x) * 4, (row * 640 + x) * 4 + 3)
      }
      return bitmap
    }
    const wheel = { x: 312, y: 500, dy: 1 }
    expect(scrollMotion(page(0), page(100), wheel)).toBe('moved')
    expect(scrollMotion(page(0), page(100), { ...wheel, dy: -1 })).toBe('still')
    expect(scrollMotion(page(0), page(0), wheel)).toBe('still')
    // Nearly a page further: nothing is on both pictures, so it cannot say "still" (that blocked the next scroll).
    expect(scrollMotion(page(0), page(390), wheel)).toBe('unknown')
  })

  it('sends the screenshot when the request compares what is on it', () => {
    for (const text of ['add the cheapest lamp to the cart', 'go through the list and tick them all', '가장 싼 걸로 담아줘', '화요일 회의를 금요일로 옮겨줘', 'move the meeting to Friday', '최신 메일 열어줘', '一番安いのを選んで']) {
      expect(blindStepRequest(text), text).toBe(false)
    }
    for (const text of ['turn on dark mode', '알림 소리 꺼줘', 'open the request form']) expect(blindStepRequest(text), text).toBe(true)
  })
})

describe('Wave 2: another connected brain takes over', () => {
  const click: Action = { type: 'click', x: 100, y: 100, label: 'Reports' }
  const act = (_a: Action, w: World): void => void (w.big += 1)
  const errors = (events: EngineEvent[]): EngineEvent[] => events.filter((event) => event.type === 'error')

  it('asks it the very same step when the plan of the first is used up, and says so', async () => {
    const { asks, failures, requests, executed, events, done } = await run([{ actions: [], fails: 'You have hit your usage limit' }], {
      said: '보고서 열어서 정리해줘',
      act,
      backup: [{ actions: [click] }, { actions: [{ type: 'done', summary: '정리했어요.' }] }]
    })
    expect(asks).toEqual(['scripted', 'backup', 'backup'])
    expect(failures).toEqual(['scripted: provider-rate'])
    expect(requests[1]?.userPrompt).toBe(requests[0]?.userPrompt)
    expect(executed).toHaveLength(1)
    expect(errors(events)).toEqual([])
    expect(events.filter((event) => event.type === 'transcript' && event.role === 'assistant').map((event) => event.type === 'transcript' && event.text)[0]).toContain('이어서 할게요')
    expect(done?.summary).toBe('정리했어요.')
  })

  it('goes on in the middle of a request with what was done so far', async () => {
    const { requests, asks } = await run([{ actions: [click] }, { actions: [], fails: 'HTTP 401 unauthorized' }], { act, backup: [{ actions: [{ type: 'done' }] }] })
    expect(asks).toEqual(['scripted', 'scripted', 'backup'])
    expect(asked(requests[2])).toContain('- Step 1: ok: click "Reports"')
  })

  it('does not wait 90 s for one that hangs', async () => {
    const { asks, failures } = await run([{ actions: [], hangs: true }], { act, patienceMs: 30, backup: [{ actions: [{ type: 'done' }] }] })
    expect(asks).toEqual(['scripted', 'backup'])
    expect(failures).toEqual(['scripted: provider-timeout'])
  })

  it('asks the same one again, once, when it does not say a word and nobody else is there', async () => {
    const { asks, events, executed } = await run([{ actions: [], hangs: true }, { actions: [click] }, { actions: [{ type: 'done' }] }], { act, silenceMs: 30 })
    expect(asks).toEqual(['scripted', 'scripted', 'scripted'])
    expect(executed).toHaveLength(1)
    expect(errors(events)).toEqual([])
    // The second call is not measured by the first one's clock.
    const second = await run([{ actions: [], fails: 'cli returned no action plan' }, { actions: [click], takes: 90 }, { actions: [{ type: 'done' }] }], { act, silenceMs: 60 })
    expect(second.asks).toHaveLength(3)
    expect(second.executed).toHaveLength(1)
    expect(errors(second.events)).toEqual([])
    // One that is writing, however slowly, is left alone.
    const writing = await run([{ actions: [click], takes: 80, startsAtOnce: true }, { actions: [{ type: 'done' }] }], { act, silenceMs: 30 })
    expect(writing.asks).toEqual(['scripted', 'scripted'])
    expect(writing.executed).toHaveLength(1)
  })

  it('ends with the click a decision model picked, once the screen confirms it, and asks the brain when it does not', async () => {
    const elements = [button('Issues', 120, 200), button('Pull requests', 260, 200), button('Buy now', 400, 200)]
    const said = '풀 리퀘스트 열어줘'
    const quick = await run([{ actions: [], hangs: true }], { act, elements, said, picks: 'Pull requests' })
    expect(quick.executed).toMatchObject([{ type: 'click', label: 'Pull requests' }])
    // The plan that was being written is called off, and nobody is asked whether it is done.
    expect(quick.asks).toHaveLength(1)
    expect(quick.done?.verification).toBe('verified')
    const nothing = await run([{ actions: [], hangs: true }, { actions: [{ type: 'done' }] }], { elements, said, picks: 'Pull requests' })
    expect(nothing.asks.length).toBeGreaterThan(1)
    // Not sure of any: the brain's own plan, as ever.
    const brain = await run([{ actions: [{ type: 'click', x: 120, y: 200, label: 'Issues' }, { type: 'done' }] }], { act, elements, said, picks: 'nothing listed' })
    expect(brain.executed).toMatchObject([{ type: 'click', label: 'Issues' }])
    // It decides where to click, never whether that is allowed.
    const risky = await run([{ actions: [], hangs: true }], { act, elements, said: '저거 열어줘', picks: 'Buy now', approvalMode: 'risky-only' })
    expect(risky.events.some((event) => event.type === 'approval.request')).toBe(true)
  })

  it('never repeats actions that ran before a reply broke off', async () => {
    const { asks, executed, requests, events } = await run([{ actions: [click], breaksAfter: 'You have hit your usage limit' }], { act, backup: [{ actions: [{ type: 'done' }] }] })
    expect(asks).toEqual(['scripted', 'backup'])
    expect(executed).toHaveLength(1)
    expect(requests[1]?.userPrompt).toContain('was cut off after its first actions')
    expect(asked(requests[1])).toContain('- Step 1: ok: click "Reports"')
    expect(errors(events)).toEqual([])
  })

  it('is told who failed at this step already, until one has answered', async () => {
    const both = await run([{ actions: [], fails: 'usage limit' }], { backup: [{ actions: [], fails: 'usage limit' }] })
    expect(both.triedBefore).toEqual([[], ['scripted']])
    const later = await run([{ actions: [], fails: 'usage limit' }], { act, backup: [{ actions: [click] }, { actions: [], fails: 'usage limit' }] })
    expect(later.triedBefore).toEqual([[], []])
  })

  it('stops with the reason when nobody is left, and when the person allowed nobody else', async () => {
    const both = await run([{ actions: [], fails: 'usage limit' }], { backup: [{ actions: [], fails: 'usage limit' }] })
    expect(both.asks).toEqual(['scripted', 'backup'])
    expect(errors(both.events)).toMatchObject([{ code: 'provider-rate' }])
    const alone = await run([{ actions: [], fails: 'usage limit' }])
    expect(alone.asks).toEqual(['scripted'])
    expect(errors(alone.events)).toHaveLength(1)
  })
})

describe('Wave 2: a request that stopped half-way', () => {
  const step = (label: string): Reply => ({ actions: [{ type: 'click', x: 100, y: 100, label }] })
  const act = (_a: Action, w: World): void => void (w.big += 1)

  it('is taken up again by "carry on", with its goal, steps and notes', async () => {
    for (const words of ['계속해', 'carry on']) {
      const { requests } = await run([{ ...step('Reports'), note: 'Total: 48,213' }, step('Export'), { actions: [{ type: 'done' }] }], {
        act, maxSteps: 2, said: 'export every report of this year', then: [words]
      })
      expect(requests).toHaveLength(3)
      const goal = asked(requests[2])
      expect(goal).toContain("Continue working toward the user's goal: export every report of this year")
      expect(goal).toContain('- Step 1: ok: click "Reports"')
      expect(goal).toContain('- Step 2: ok: click "Export"')
      expect(goal).toContain('- Total: 48,213')
    }
  })

  it('goes on after the brain failed, when the same words are sent again (Try again)', async () => {
    const said = 'export every report of this year'
    const { requests } = await run([step('Reports'), { actions: [], fails: 'HTTP 401 unauthorized' }, { actions: [{ type: 'done' }] }], { act, said, then: [said] })
    expect(asked(requests[2])).toContain('- Step 1: ok: click "Reports"')
  })

  it('goes on after Stop, but not in a session started on its own', async () => {
    const said = 'export every report of this year'
    const script = (): Reply[] => [step('Reports'), { actions: [], hangs: true }, { actions: [{ type: 'done' }] }]
    for (const words of ['carry on', said]) {
      const { requests } = await run(script(), {
        act,
        drive: async (o, moment) => {
          void o.sendText(said)
          await moment()
          await o.stop('user')
          await moment()
          await o.sendText(words)
        }
      })
      expect(asked(requests[2]), words).toContain('- Step 1: ok: click "Reports"')
    }
    for (const stopFirst of [true, false]) {
      const { requests } = await run(script(), {
        act,
        drive: async (o, moment) => {
          void o.sendText(said)
          await moment()
          if (stopFirst) await o.stop('user')
          await o.startSession()
          await moment()
          await o.sendText('carry on')
        }
      })
      expect(asked(requests[2])).not.toContain(said)
    }
  })

  it('keeps the request and the answer when the person takes over and hands back', async () => {
    const { requests } = await run([step('New event'), { actions: [{ type: 'ask', question: 'What time?' }] }, { actions: [], hangs: true }, { actions: [{ type: 'done' }] }], {
      act,
      drive: async (o, moment) => {
        await o.sendText('put a meeting with Dana in my calendar')
        void o.sendText('three on Friday')
        await moment()
        await o.pause('takeover')
        await moment()
        await o.resume()
        await moment()
      }
    })
    const goal = asked(requests[3])
    expect(goal).toContain('put a meeting with Dana in my calendar')
    expect(goal).toContain('three on Friday')
    expect(goal).toContain('- Step 1: ok: click "New event"')
  })

  it('starts afresh once the request was finished', async () => {
    const said = 'export every report of this year'
    const { requests } = await run([step('Reports'), { actions: [{ type: 'done' }] }, { actions: [{ type: 'done' }] }], { act, said, then: [said] })
    expect(asked(requests[2])).not.toContain('Steps completed so far')
  })

  it('takes the next words as the answer to its question, and keeps what was done before it', async () => {
    const { requests } = await run(
      [step('New event'), { actions: [{ type: 'ask', question: 'What time?' }] }, step('Save'), { actions: [{ type: 'done' }] }, { actions: [{ type: 'done' }] }],
      { act, said: 'put a meeting with Dana in my calendar', then: ['three on Friday', 'and what is this'] }
    )
    const goal = asked(requests[2])
    expect(goal).toContain('put a meeting with Dana in my calendar')
    expect(goal).toContain('You asked the user "What time?" and they said: "three on Friday"')
    expect(goal).toContain('- Step 1: ok: click "New event"')
    // Answered and finished: the words after that are a request of their own.
    expect(asked(requests[4])).not.toContain('Dana')
  })

  it('takes "the second one" for the answer it offered, whatever else has that name or number on screen', async () => {
    const which: Reply = { actions: [{ type: 'ask', question: 'Which calendar?', options: ['Work', 'Personal'] }] }
    for (const [said, meant] of [['the second one', 'Personal'], ['2', 'Personal'], ['첫 번째 거', 'Work'], ['personal', 'Personal'], ['neither, the shared one', 'neither, the shared one']] as const) {
      const { requests } = await run([step('New event'), which, { actions: [{ type: 'done' }] }], { act, said: 'put a meeting with Dana in my calendar', then: [said] })
      expect(asked(requests[2]), said).toContain(`You asked the user "Which calendar?" and they said: "${meant}"`)
    }
  })

  it('begins nothing early while such an answer is still being said', async () => {
    const which: Reply = { actions: [{ type: 'ask', question: 'Which calendar?', options: ['Work', 'Personal'] }] }
    const { requests } = await run([step('New event'), which, { actions: [{ type: 'done' }] }], {
      act,
      drive: async (o, moment) => {
        await o.sendText('put a meeting with Dana in my calendar')
        await o.handlePartialTranscript('the second one')
        await moment()
        await o.sendText('the second one')
      }
    })
    expect(requests).toHaveLength(3)
    expect(asked(requests[2])).toContain('they said: "Personal"')
  })
})

describe('Wave 3: a request said in parts', () => {
  const home = [button('사운드', 100, 100), button('디스플레이', 100, 200)]
  const sound = [...home, button('음소거', 600, 300, { role: 'switch', on: false }), button('경고음', 600, 400)]
  /** Pressing 사운드 brings up its page. */
  const settings = (page: ScreenElement[] = sound) => ({
    elements: home,
    localCommands: true,
    act: (action: Action, world: World): void => {
      world.big += 1
      if (action.type === 'click' && action.label === '사운드') world.elements = page
      else if (action.type === 'click') world.elements = world.elements.map((e) => (e.label === action.label ? { ...e, on: true } : e))
    }
  })
  const pressed = (executed: Action[]): string[] => executed.flatMap((action) => (action.type === 'click' ? [action.label ?? ''] : []))

  it('is done with no brain when every part is one listed control', async () => {
    const { requests, executed, done } = await run([], { ...settings(), said: '소리 설정 열고 음소거 켜줘' })
    expect(pressed(executed)).toEqual(['사운드', '음소거'])
    expect(requests).toHaveLength(0)
    expect(done?.verification).toBe('verified')
  })

  it('presses the first part at once and gives the brain the rest, with what was done', async () => {
    const { requests, executed } = await run([{ actions: [{ type: 'click', x: 600, y: 400, label: '경고음' }] }, { actions: [{ type: 'done' }] }], {
      ...settings(),
      said: '소리 설정 열고 제일 조용한 걸로 해줘'
    })
    expect(pressed(executed)).toEqual(['사운드', '경고음'])
    expect(asked(requests[0])).toContain('제일 조용한 걸로 해줘')
    expect(asked(requests[0])).toContain('- Step 1: ok: click "사운드"')
  })

  it('leaves the next part to the brain when the press did nothing or a question came up', async () => {
    const dead = await run([{ actions: [{ type: 'done' }] }], { ...settings(), act: () => undefined, said: '소리 설정 열고 디스플레이 열어줘' })
    expect(pressed(dead.executed)).toEqual(['사운드'])
    expect(dead.requests.length).toBeGreaterThan(0)

    const question = await run([{ actions: [{ type: 'done' }] }], { ...settings([...sound, button('취소', 500, 500), button('계속', 600, 500)]), said: '소리 설정 열고 음소거 켜줘' })
    expect(pressed(question.executed)).toEqual(['사운드'])
    expect(question.requests.length).toBeGreaterThan(0)
  })

  it('starts nothing when the first part is not one safe listed control, or is as asked already', async () => {
    const first = async (said: string, elements: ScreenElement[]): Promise<string[]> =>
      pressed((await run([{ actions: [{ type: 'done' }] }], { ...settings(), elements, said })).executed)
    expect(await first('소리 설정 열고 음소거 켜줘', [...home, button('Sound', 700, 100)])).toEqual([])
    expect(await first('프린터 설정 열고 음소거 켜줘', home)).toEqual([])
    // One word of it matched well enough to be pressed for the whole request, which was then called done (12-22).
    expect(await first('디스플레이 들어가서 다크 모드로 바꿔줘', home)).toEqual(['디스플레이'])
    expect(await first('음소거 켜고 디스플레이 열어줘', [...home, button('음소거', 600, 300, { role: 'switch', on: true })])).toEqual([])
    expect(await first('Click pay and open display', [button('Pay', 100, 100), button('Display', 100, 200)])).toEqual([])
  })

  it('is not taken for its last part alone, unless one control is called all of it', () => {
    const pick = (said: string, ...labels: string[]): string | undefined => pickControl(said, labels.map((label, i) => button(label, 100, 100 * (i + 1))))?.element.label
    expect(pick('소리 설정 열고 디스플레이 열어줘', '사운드', '디스플레이')).toBeUndefined()
    expect(pick('Open the sound settings and open display', 'Sound', 'Display')).toBeUndefined()
    expect(pick('Click select and start', 'Select', 'Select and start')).toBe('Select and start')
    // Joined by words that are not split: still not one press.
    expect(pick('Print this note and open Quick Notes', 'Quick Notes', 'Print')).toBeUndefined()
    expect(pick('Click Merge pull request and create a new repository', 'Merge pull request')).toBeUndefined()
    expect(pick('스팸메일함 들어가서 주소록 열어줘', '스팸메일함', '받은메일함')).toBeUndefined()
    expect(pick('Open tips and tricks', 'Tips and tricks', 'Tips')).toBe('Tips and tricks')
  })

  it('is still asked about in "ask every time"', async () => {
    const { events } = await run([], { ...settings(), approvalMode: 'ask', said: '소리 설정 열고 음소거 켜줘' })
    expect(events.filter((event) => event.type === 'approval.request').length).toBeGreaterThanOrEqual(2)
  })

  it('ends speech early only once the last part is said in full', async () => {
    const ready: Record<string, boolean> = {}
    await run([], {
      ...settings(),
      drive: async (orchestrator) => {
        await orchestrator.sendText('경고음 눌러줘')
        for (const said of ['소리 설정 열고 음소거 켜줘', '소리 설정 열고', '소리 설정 열고 켜줘', '소리 설정 열고 제일 조용한 걸로', '프린터 설정 열고 음소거 켜줘']) ready[said] = orchestrator.partsReady(said)
      }
    })
    expect(Object.values(ready)).toEqual([true, false, false, false, false])
  })

  it('knows where one part ends, in four languages', () => {
    expect(requestParts('소리 설정 열고 음소거 켜줘')).toEqual(['소리 설정 열어줘', '음소거 켜줘'])
    expect(requestParts('일반 들어가서 정보 누르고 이름 바꿔줘.')).toEqual(['일반 들어가줘', '정보 눌러줘', '이름 바꿔줘'])
    expect(requestParts('스팸메일함 들어가서 주소록 열어줘')).toEqual(['스팸메일함 들어가줘', '주소록 열어줘'])
    expect(requestParts('Open the sound settings, then turn on mute')).toEqual(['Open the sound settings', 'turn on mute'])
    expect(requestParts('go to display and select dark')).toEqual(['go to display', 'select dark'])
    expect(requestParts('サウンドを開いて、消音をオンにして')).toEqual(['サウンドを開いて', '消音をオンにして'])
    expect(requestParts('打开声音设置，然后打开静音')).toEqual(['打开声音设置', '打开静音'])
    for (const whole of ['소리 설정 열어줘', '버튼 누르고 있어줘', '불 켜고 싶어', 'Open privacy and security', 'Turn on Wi-Fi and Bluetooth', '設定を開いてください', '打开声音设置', 'Show me how to open sound and turn on mute']) {
      expect(requestParts(whole), whole).toEqual([])
    }
  })
})

describe('what is read aloud', () => {
  const step = (label: string, say?: string): Reply => ({ ...(say ? { say } : {}), actions: [{ type: 'click', x: 100, y: 100, label }] })
  const act = (_action: Action, w: World): void => void (w.big += 1)

  it('is the first words and how it ended, not a sentence for every click', async () => {
    const spoken: string[] = []
    const { events, executed } = await run([step('Blog', 'Opening the blog.'), step('Write', 'Now the editor.'), step('Title', 'Next the title.'), { say: 'The draft is ready.', actions: [{ type: 'done', summary: 'Draft ready.' }] }], { act, speaks: (sentence) => void spoken.push(sentence) })
    expect(executed.filter((a) => a.type === 'click')).toHaveLength(3)
    expect(spoken).toEqual(['Opening the blog.', 'The draft is ready.'])
    // On screen all of it is there.
    expect(events.flatMap((e) => (e.type === 'transcript' && e.role === 'assistant' ? [e.text] : []))).toContain('Now the editor.')
  })

  it('says how it ended when the brain only wrote it down', async () => {
    const spoken: string[] = []
    await run([step('Blog', 'Opening the blog.'), step('Write'), { actions: [{ type: 'done', summary: 'The editor is open.' }] }], { act, speaks: (sentence) => void spoken.push(sentence) })
    expect(spoken).toEqual(['Opening the blog.', 'The editor is open.'])
  })

  it('does not wait for the voice to click, and drops what it is too late to say', async () => {
    const spoken: string[] = []
    let quiet!: () => void
    const talking = new Promise<void>((done) => (quiet = done))
    let clicks = 0
    await run([step('Blog', 'Opening the blog.'), step('Write'), { actions: [{ type: 'say', text: 'Almost there.' }, { type: 'done', summary: 'Ready.' }] }], {
      act: (action, w) => {
        w.big += 1
        if (action.type === 'click' && (clicks += 1) === 2) quiet()
      },
      speaks: (sentence) => {
        spoken.push(sentence)
        return sentence === 'Opening the blog.' ? talking : undefined
      }
    })
    expect(clicks).toBe(2)
    expect(spoken).toEqual(['Opening the blog.', 'Almost there.'])
  })
})
