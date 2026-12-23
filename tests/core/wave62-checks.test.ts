import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-62: gpt-6-luna ended three of fourteen runs "verified" with the wrong result.

const display = { id: 1, name: 'D', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const control = (label: string, x: number, y: number, extra: Partial<ScreenElement> = {}): ScreenElement => ({ role: 'Button', label, x, y, width: 80, height: 30, axHandle: label, pressable: true, inPage: false, ...extra })
interface World { look: number; texts: string[] | null; elements: ScreenElement[]; slept: number; asked: number }
type Reply = { actions: Action[]; say?: string }

async function run(options: { still?: string; said: string; replies: Reply[]; elements?: ScreenElement[]; texts?: string[] | null; act?: (what: string, world: World) => void; sleep?: (world: World) => void; onAsk?: (time: number, world: World) => void; maxSteps?: number; handOver?: () => string; cropRegion?: () => ObservedFrame }) {
  const world: World = { look: 0, texts: options.texts === undefined ? [] : options.texts, elements: options.elements ?? [], slept: 0, asked: 0 }
  const did: string[] = []
  const asked: ProviderRequest[] = []
  const events: EngineEvent[] = []
  const act = (what: string): void => { did.push(what); if (what !== options.still) world.look += 1; options.act?.(what, world) }
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false }, models: [], defaultModel: 'm' } as unknown as Provider['descriptor'],
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      world.asked = asked.push(request)
      options.onAsk?.(world.asked, world)
      return { providerId: 'scripted', ...(options.replies[asked.length - 1] ?? { actions: [{ type: 'done', summary: 'Finished.' }] }) }
    }
  }
  const orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (a) => { if (a.type !== 'done') act('label' in a && a.label ? `${a.type} ${a.label}` : a.type); return { ok: true } }, releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Practice Lab', title: 'Practice Lab' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => world.elements,
      refreshElements: async () => world.elements,
      pressElement: async (handle) => { act(`press ${handle}`); return true },
      readTexts: async () => world.texts
    },
    frames: {
      snapshot: async (): Promise<ObservedFrame> => ({ mimeType: 'image/jpeg', dataBase64: `f${world.look}`, width: 1000, height: 1000, display, capturedAt: Date.now() }),
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 0.5, changedRatio: 0.5 }),
      ...(options.cropRegion ? { cropRegion: async () => options.cropRegion!() } : {})
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', actionSpeed: 'fast', ttsEnabled: false, learnNames: false, localCommands: false }),
    emit: (event) => { events.push(event) },
    sleep: async (ms) => { world.slept += ms; options.sleep?.(world) },
    ...(options.handOver ? { handOver: options.handOver } : {}),
    maxSteps: options.maxSteps ?? 5
  })
  await orchestrator.sendText(options.said)
  const end = events.findLast((event) => event.type === 'session.done')
  return { did, calls: asked.length, asked, world, verification: end?.type === 'session.done' ? end.verification : undefined }
}
const click = (label: string, x: number, y: number): Action => ({ type: 'click', x, y, label })
const drag = (from: number, to: number): Action => ({ type: 'drag', from: { x: 120, y: from }, to: { x: 120, y: to } })
const done: Action = { type: 'done', summary: 'Reordered and pressed Done.' }

describe('things dragged one after another', () => {
  const said = 'Put the five tasks in the order lunch, room, badges, roster, projector, then press the Done button'
  const elements = [control('Done', 500, 800)]
  it('are looked at before anything is built on them', async () => {
    const ran = await run({ said, elements, replies: [{ actions: [drag(340, 210), drag(460, 340), drag(270, 460), click('Done', 500, 800), done] }, { actions: [drag(400, 270), click('Done', 500, 800), done] }, { actions: [click('Done', 500, 800), done] }] })
    // The one that was to put it right is looked at too (TASK-65: it went wrong as well, and Done was pressed on it).
    expect(ran.did).toEqual(['drag', 'drag', 'drag', 'drag', 'press Done'])
    expect(ran.asked[1]?.userPrompt).toContain('Compare it with the request item by item')
    expect(ran.asked[1]?.userPrompt).toContain('skipped: not run yet (click) — click "Done"')
    expect(ran.asked[2]?.userPrompt).toContain('Compare it with the request item by item')
    expect(ran.calls).toBe(3)
    expect(ran.verification).toBe('verified')
  })
  it('and a done alone is not taken while the button was never pressed', async () => {
    const ran = await run({ said, elements, replies: [{ actions: [drag(340, 210), drag(460, 340), click('Done', 500, 800), done] }, { actions: [done] }, { actions: [click('Done', 500, 800), done] }] })
    expect(ran.asked[2]?.userPrompt).toContain('the click on "Done" never ran')
    expect(ran.did).toEqual(['drag', 'drag', 'press Done'])
  })
  it('also when the done follows at once, and not after a single one', async () => {
    expect((await run({ said: 'Sort these', replies: [{ actions: [drag(340, 210), drag(460, 340), done] }] })).calls).toBe(2)
    expect((await run({ said, elements, replies: [{ actions: [drag(340, 210), click('Done', 500, 800), done] }] })).calls).toBe(1)
  })
})

describe('a done that says the result is not as asked', () => {
  const miss: Reply = { actions: [{ type: 'done', summary: 'Done.' }], say: 'The order was saved, but it doesn’t match the requested sequence.' }
  const said = 'Put the lunch first and press the Done button'
  it('is not taken: it is told to put it right', async () => {
    const ran = await run({ said, elements: [control('Done', 500, 800)], replies: [{ actions: [click('Done', 500, 800)] }, miss, { actions: [drag(340, 210), done] }] })
    expect(ran.asked[2]?.userPrompt).toContain('you say yourself that the result is not what was asked for')
    expect(ran.did).toEqual(['press Done', 'drag'])
    expect(ran.verification).toBe('verified')
  })
  it('ends the request the second time, but not as verified', async () => {
    const ran = await run({ said, elements: [control('Done', 500, 800)], replies: [{ actions: [click('Done', 500, 800)] }, miss, miss] })
    expect(ran.calls).toBe(3)
    expect(ran.verification).toBe('unverified')
  })
})

describe('a choice in a pop-up', () => {
  const said = 'Set the priority to Urgent and press Apply'
  const popup = (value: string): ScreenElement => control('Priority', 260, 340, { role: 'PopUpButton', value })
  const apply = control('Apply', 570, 150)
  const act = (what: string, world: World): void => { if (what === 'press Priority') world.elements = [popup('Normal'), apply, control('Urgent', 260, 420, { role: 'MenuItem' })] }
  const replies: Reply[] = [{ actions: [click('Priority', 260, 340), { type: 'click', x: 0, y: 0, label: 'Urgent', byName: true } as Action, click('Apply', 570, 150), done] }]
  it('has been taken before the next button is pressed', async () => {
    let read = ''
    const ran = await run({
      said, replies, elements: [popup('Normal'), apply],
      act: (what, world) => { act(what, world); if (what === 'press Urgent') { world.slept = 0; read = 'closing' } if (what === 'press Apply') read = world.elements[0]!.value! },
      sleep: (world) => { if (read === 'closing' && world.slept >= 200) world.elements = [popup('Urgent'), apply] }
    })
    expect(ran.did).toEqual(['press Priority', 'press Urgent', 'press Apply'])
    expect(read).toBe('Urgent')
  })
  it('that was not taken stops the reply there, and the brain is told', async () => {
    const ran = await run({ said, replies, elements: [popup('Normal'), apply], act })
    expect(ran.did).toEqual(['press Priority', 'press Urgent'])
    expect(ran.asked[1]?.userPrompt).toContain('"Priority" still reads "Normal"')
  })
})

describe('a button that ran and was asked about', () => {
  it('is pressed once, also when the brain tries it again', async () => {
    const submit = control('Submit', 313, 331)
    const ran = await run({
      said: 'Fill in nothing and press Submit once', elements: [submit], maxSteps: 7,
      replies: [
        { actions: [click('Submit', 313, 331), { type: 'done', summary: 'Sent.', when: 'Workspace created' } as Action] },
        { actions: [click('Submit', 313, 331)] },
        { actions: [done] },
        { actions: [click('Submit', 313, 331), done] }
      ]
    })
    expect(ran.did).toEqual(['press Submit'])
    expect(ran.asked[2]?.userPrompt).toContain('was pressed in the step before, so it was not pressed again now')
    expect(ran.asked.map((one) => one.userPrompt).join()).not.toContain('never ran')
  })
})

// gemma4:31b, two-app bench 2026-12-23: the choice was named three times running, the list that holds it never.
describe('a choice named while its list is still shut', () => {
  const popup = (value: string, label = 'Status', y = 340): ScreenElement => control(label, 260, y, { role: 'PopUpButton', value, axHandle: label })
  const save = control('Save', 570, 150)
  const item = (label: string, y: number): ScreenElement => control(label, 260, y, { role: 'MenuItem' })
  const opened = [popup('New'), save, item('New', 380), item('Shipped', 420), item('On hold', 460)]
  const choose = (label: string): Reply => ({ actions: [{ type: 'click', x: 0, y: 0, label, byName: true } as Action, click('Save', 570, 150), done] })
  const act = (what: string, world: World): void => {
    if (/^(?:click|press) Status$/.test(what)) world.elements = opened
    if (what === 'key') world.elements = [popup('New'), save]
    if (what === 'press Shipped') world.elements = [popup('Shipped'), save]
    if (what === 'press On hold') world.elements = [popup('On hold'), save]
  }
  it('opens the only list of the window and picks it, in the same reply', async () => {
    const ran = await run({ said: 'Set the status to Shipped and save', replies: [choose('Shipped')], elements: [popup('New'), save], act })
    expect(ran.did).toEqual(['click Status', 'press Shipped', 'press Save'])
  })
  it('is picked although the click on its row showed nothing', async () => {
    const row = control('Order 1', 120, 500, { role: 'Row', pressable: false })
    const ran = await run({
      said: 'Set order 1 to Shipped and save', elements: [row, popup('New'), save], act,
      replies: [{ actions: [click('Order 1', 120, 500), ...choose('Shipped').actions] }], still: 'click Order 1'
    })
    expect(ran.did).toEqual(['click Order 1', 'click Status', 'press Shipped', 'press Save'])
  })
  const twoLists = (value: string): ScreenElement[] => [popup(value), popup('Solo', 'Plan', 500), save]
  const row = (selected: boolean): ScreenElement => control('Order 1', 120, 500, { role: 'Row', pressable: false, ...(selected ? { selected: true } : {}) })
  const again = { actions: [click('Order 1', 120, 500), click('Save', 570, 150), done] }
  it('goes on after a click on the row that was chosen already, and only then', async () => {
    const chosen = await run({ said: 'Save order 1', elements: [row(true), ...twoLists('New')], replies: [again], still: 'click Order 1' })
    expect(chosen.did).toEqual(['click Order 1', 'press Save'])
    const missed = await run({ said: 'Save order 1', elements: [row(false), ...twoLists('New')], replies: [again], still: 'click Order 1' })
    expect(missed.did[1]).not.toBe('press Save')
  })
  it('is not stopped for steps that left one thing out and did the rest', async () => {
    const tiles = ['Red', 'Green', 'Blue', 'Grey'].map((name, at) => control(name, 300 + at * 100, 700))
    // Held back, done but for one click, held back: three steps with something left out, and no three failed ones in a row.
    const part = (tile: ScreenElement): Reply => ({ actions: [click('Order 1', 120, 500), click(tile.label, tile.x, tile.y)] })
    const ran = await run({ said: 'Use the tiles for this', elements: [row(false), ...tiles], replies: [{ actions: [click('Order 1', 120, 500)] }, ...tiles.map(part), { actions: [done] }], still: 'click Order 1', maxSteps: 8 })
    expect(ran.did.filter((one) => one.startsWith('press')).length).toBeGreaterThanOrEqual(2)
    expect(ran.verification).not.toBe('stopped')
  })
  it('takes the item that was meant', async () => {
    const ran = await run({ said: 'Put it on hold until stock arrives and save', replies: [choose('On hold until stock arrives')], elements: [popup('New'), save], act })
    expect(ran.did).toEqual(['click Status', 'press On hold', 'press Save'])
  })
  it('shuts a list without that name again and presses nothing after it', async () => {
    const ran = await run({ said: 'Set the status to Lost and save', replies: [choose('Lost')], elements: [popup('New'), save], act })
    expect(ran.did).toEqual(['click Status', 'key'])
    expect(ran.asked[1]?.userPrompt).toContain('No single control named "Lost"')
  })
  const numbered = (label: string): Reply => ({ actions: [{ type: 'click', element: 1, label } as Action, click('Save', 570, 150), done] })
  it("is picked when it was written on the list's own number", async () => {
    const ran = await run({ said: 'Set the status to Shipped and save', replies: [numbered('Shipped')], elements: [popup('New'), save], act })
    expect(ran.did).toEqual(['press Status', 'press Shipped', 'press Save'])
  })
  it('stops the reply when the list has no such choice', async () => {
    const ran = await run({ said: 'Set the status to Lost and save', replies: [numbered('Lost')], elements: [popup('New'), save], act })
    expect(ran.did).toEqual(['press Status'])
    expect(ran.asked[1]?.userPrompt).toContain('has no "Lost". It has: "New", "Shipped", "On hold"')
  })
  it('opens nothing when there are two lists to choose from', async () => {
    const ran = await run({ said: 'Set the status to Shipped and save', replies: [choose('Shipped')], elements: [popup('New'), popup('Solo', 'Plan', 500), save], act })
    expect(ran.did).toEqual([])
  })
  it('opens nothing for a name that needs a card', async () => {
    const ran = await run({ said: 'Delete the order', replies: [choose('Delete order')], elements: [popup('New'), save], act })
    expect(ran.did.filter((one) => /Status/.test(one))).toEqual([])
  })
})

describe('what the window writes after the last button', () => {
  const said = 'Point at the strip along the top of the window, where small buttons come up, and click the Pin button once'
  const pin = [control('Pin', 400, 190), control('Later', 700, 190)]
  const press: Reply = { actions: [click('Pin', 400, 190), done] }
  it('ends the request without another question', async () => {
    const ran = await run({ said, elements: pin, replies: [press], act: (_, world) => { world.texts = ['Pin: done'] } })
    expect([ran.calls, ran.verification]).toEqual([1, 'verified'])
  })
  it('is asked about when it writes nothing, was there before, or cannot be read', async () => {
    expect((await run({ said, elements: pin, replies: [press] })).calls).toBe(2)
    expect((await run({ said, elements: pin, replies: [press], texts: ['Pin: done'] })).calls).toBe(2)
    expect((await run({ said, elements: pin, replies: [press], texts: null })).calls).toBe(2)
  })
  it('is no end when more was asked for after that button', async () => {
    const ran = await run({ said: 'Click the Pin button on the first card and then mark the second card as read', elements: pin, replies: [press], act: (_, world) => { world.texts = ['Pin: done'] } })
    expect(ran.calls).toBe(2)
  })
  it('is not taken for finished when it writes of a problem', async () => {
    const ran = await run({ said: 'Fill in the form and press Submit', elements: [control('Submit', 400, 190)], replies: [{ actions: [click('Submit', 400, 190), done] }, { actions: [{ type: 'done', summary: 'It was sent after all.' }] }], act: (_, world) => { world.texts = ['Email is required'] } })
    expect(ran.calls).toBe(2)
    expect(ran.asked[1]?.userPrompt).toContain('reads like a problem')
  })
  it('holds while a notice that came up meanwhile is sent away', async () => {
    const notice = (text: string) => run({ said, elements: pin, replies: [{ actions: [click('Pin', 400, 190)] }, { actions: [click('Later', 700, 190), done] }], act: (what, world) => { if (what === 'press Pin') world.texts = [text] } })
    expect((await notice('Pin: done')).calls).toBe(2)
    expect((await notice('Pinning')).calls).toBe(3)
  })
})

describe('a rest on a thing for its tooltip', () => {
  const said = 'Rest the pointer on the flag and read the code in its tooltip, then type it into the field'
  const move: Action = { type: 'move', x: 130, y: 225 }
  it('is waited out before the brain is asked again', async () => {
    let cameAt = 0
    await run({ said, replies: [{ actions: [move] }], act: (_, world) => { world.look = 0; world.slept = 0 }, sleep: (world) => { if (world.look === 0 && world.slept >= 1000) { world.look = 1; cameAt = world.asked } } })
    expect(cameAt).toBe(1)
  })
  it('is short when something else follows', async () => {
    const ran = await run({ said, replies: [{ actions: [move, { type: 'key', keys: ['a'] }] }], act: (what, world) => { if (what === 'move') { world.look = 0; world.slept = 0 } else if (what === 'key') world.texts = [String(world.slept)] } })
    expect(Number(ran.world.texts?.[0])).toBeLessThan(400)
  })
})

describe('a click the request needs that was skipped', () => {
  const said = 'Sign up for the Studio plan, tick the weekly digest and press Sign up'
  // The box is gone while a cookie notice is up; the brain then forgets it.
  const box = control('Weekly digest', 340, 400, { role: 'CheckBox', on: false })
  const others = [control('Only necessary', 330, 470), control('Sign up', 110, 450)]
  const replies = (second: Action[]): Reply[] => [{ actions: [{ type: 'click', x: 0, y: 0, element: 7, label: 'Weekly digest' } as Action] }, { actions: second }, { actions: [{ type: 'done', summary: 'Signed up with the digest.' }] }]
  it('is asked about at the end, however many steps later', async () => {
    const ran = await run({ said, elements: others, replies: replies([click('Only necessary', 330, 470), click('Sign up', 110, 450)]) })
    expect(ran.asked[3]?.userPrompt).toContain('the click on "Weekly digest" never ran')
  })
  it('is not when it was made since', async () => {
    const ran = await run({ said, elements: others, onAsk: (time, world) => { if (time === 2) world.elements = [box, ...others] }, act: (what, world) => { if (what.includes('Weekly')) world.elements = [{ ...box, on: true }, ...others] }, replies: replies([click('Weekly digest', 340, 400), click('Sign up', 110, 450)]) })
    expect(ran.did.filter((what) => what.includes('Weekly'))).toHaveLength(1)
    expect(ran.calls).toBe(3)
  })
})

describe('a second problem after the first was put right', () => {
  const said = 'Fill in the form with my details and press Submit'
  const elements = [control('Email', 400, 100, { role: 'TextField' }), control('Submit', 400, 190)]
  const submit = [click('Submit', 400, 190), done]
  const retype: Action[] = [{ type: 'type', text: 'a@example.org', element: 1 } as unknown as Action]
  const after = (...texts: string[][]) => {
    let presses = 0
    return (what: string, world: World): void => { if (what.includes('Submit')) world.texts = texts[Math.min(presses++, texts.length - 1)]! }
  }
  it('is told as well, whether the window writes something new or the same thing still', async () => {
    for (const second of ['Password must contain 8 characters', 'Email is required']) {
      const ran = await run({ said, elements, act: after(['Email is required'], [second], ['Submitted']), replies: [{ actions: submit }, { actions: retype }, { actions: submit }, { actions: submit }] })
      expect(ran.asked[3]?.userPrompt, second).toContain('reads like a problem')
      expect(ran.verification).toBe('verified')
    }
  })
  it('and a request is never called finished on top of it', async () => {
    const ran = await run({ said, elements, maxSteps: 7, act: after(['Email is required']), replies: Array.from({ length: 9 }, (_, index) => ({ actions: index % 2 ? retype : submit })) })
    expect(ran.calls).toBe(7)
    expect(ran.verification).toBe('unverified')
  })
})

describe('another brain that takes over after a closer look was asked for', () => {
  it('gets the magnified picture as well, not only the words about it', async () => {
    let failed = false
    const crop: ObservedFrame = { mimeType: 'image/jpeg', dataBase64: 'crop', width: 200, height: 200, display, capturedAt: 0 }
    const ran = await run({ said: 'Read the small print and tell me the date', cropRegion: () => crop, handOver: () => 'backup', replies: [{ actions: [{ type: 'inspect', x: 400, y: 400, width: 100, height: 100 } as Action] }], onAsk: (time) => { if (time === 2 && !failed) { failed = true; throw new Error('HTTP 402: no credits left') } } })
    const pictures = ran.asked.map((request) => JSON.stringify(request).includes('"crop"'))
    expect(pictures.slice(0, 3)).toEqual([false, true, true])
  })
})

// TASK-75: gpt-6-luna, 2026-12-23.
describe('nothing done, or nothing written', () => {
  it('"Switched to Family" as the whole first reply is held once, and never called finished when it stays so', async () => {
    const elements = [control('Family', 400, 100), control('Pro', 400, 190)]
    const claims: Action = { type: 'done', summary: 'Switched to Family plan' }
    const then = await run({ said: 'Switch to the Family plan', elements, replies: [{ actions: [claims] }, { actions: [click('Family', 400, 100), claims] }] })
    expect(then.asked[1]?.userPrompt).toContain('nothing was pressed, typed or opened')
    expect(then.did).toHaveLength(1)
    const stays = await run({ said: 'Switch to the Family plan', elements, replies: [{ actions: [claims] }, { actions: [claims] }] })
    expect([stays.calls, stays.verification]).toEqual([2, 'unverified'])
    // The same without a done: it ended the request as if it had been a question (gpt-6.1-terra).
    const talked = await run({ said: '가족 요금제로 바꿔 줘', elements, replies: [{ actions: [], say: '가족 요금제를 눌렀지만 화면이 바뀌지 않았습니다.' }, { actions: [click('Family', 400, 100), done] }] })
    expect(talked.asked[1]?.userPrompt).toContain('nothing was pressed, typed or opened')
    expect(talked.did).toHaveLength(1)
    const already = await run({ said: 'Switch to the Family plan', elements, replies: [{ actions: [{ type: 'done', summary: 'You are on Family already.' }] }] })
    expect([already.calls, already.verification]).toEqual([1, 'verified'])
  })
  it('Send waits for the code that was held back to be read closer', async () => {
    const elements = [control('Message', 400, 100, { role: 'TextArea' }), control('Send', 400, 190)]
    const code: Action = { type: 'type', text: 'INV-48213', element: 1 } as unknown as Action
    const send = [click('Send', 400, 190), done]
    const ran = await run({ said: 'Send a reply with just the invoice number', elements, maxSteps: 6, replies: [{ actions: [code] }, { actions: send }, { actions: [code, ...send] }] })
    expect(ran.asked[1]?.userPrompt).toContain('read off the small picture')
    expect(ran.asked[2]?.userPrompt).toContain('was never typed, that step was skipped')
    expect(ran.did.filter((what) => /Send/.test(what))).toHaveLength(1)
    expect(ran.did.findIndex((what) => what.startsWith('type'))).toBeLessThan(ran.did.findIndex((what) => /Send/.test(what)))
    // Pressed again: it was meant.
    const meant = await run({ said: 'Send a reply with just the invoice number', elements, maxSteps: 6, replies: [{ actions: [code] }, { actions: send }, { actions: send }] })
    expect(meant.did.filter((what) => /Send/.test(what))).toHaveLength(1)
  })
})
