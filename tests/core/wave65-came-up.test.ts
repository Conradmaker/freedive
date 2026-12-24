import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest } from '@shared/provider'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { dialogsCameUp, keepsChange, withoutClosed } from '../../src/main/core/came-up'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-65: a cookie window came up over a sign-up form, the buttons under it were pressed all the same, and the request
// ended "verified" (gpt-6-luna, two of two).

const display = { id: 1, name: 'D', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const control = (label: string, x: number, y: number, extra: Partial<ScreenElement> = {}): ScreenElement => ({ role: 'Button', label, x, y, width: 80, height: 30, axHandle: label, pressable: true, inPage: true, ...extra })
interface World { look: number; elements: ScreenElement[]; calls: number }

async function run(options: {
  said: string
  replies: Action[][]
  elements: ScreenElement[]
  act?: (what: string, world: World) => void
  /** The answer to every approval card is yes; this happens while it is up. */
  approve?: (world: World) => void
  reaches?: boolean
  /** Before each fresh reading of the list. */
  look?: (world: World) => void
  places?: Record<string, { x: number; y: number }>
  /** What the window's own texts say; the part of the screen that changes with every action. */
  texts?: string[]
  box?: { x: number; y: number; width: number; height: number }
  closeUp?: boolean
}) {
  const world: World = { look: 0, elements: options.elements, calls: 0 }
  const did: string[] = []
  const asked: ProviderRequest[] = []
  const events: EngineEvent[] = []
  const act = (what: string): void => { did.push(what); world.look += 1; options.act?.(what, world) }
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, closeUp: options.closeUp ?? false }, models: [], defaultModel: 'm' } as unknown as Provider['descriptor'],
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      world.calls = asked.push(request)
      return { providerId: 'scripted', actions: options.replies[asked.length - 1] ?? [{ type: 'done', summary: 'Finished.' }] }
    }
  }
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (a) => { if (a.type !== 'done') act('x' in a && 'label' in a && a.label ? `${a.type} ${a.label} ${a.x},${a.y}` : a.type === 'type' ? `type ${a.text}` : a.type); return { ok: true } }, releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Practice Lab', title: 'Practice Lab' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => world.elements,
      refreshElements: async () => { options.look?.(world); return world.elements },
      pressElement: async (handle) => { act(`press ${handle}`); return true },
      reachesElement: async () => options.reaches ?? false,
      revealNamed: async () => false,
      placeNamed: async (label) => options.places?.[label] ?? null,
      ...(options.texts ? { readTexts: async () => options.texts! } : {})
    },
    frames: {
      snapshot: async (): Promise<ObservedFrame> => ({ mimeType: 'image/jpeg', dataBase64: `f${world.look}`, width: 1000, height: 1000, display, capturedAt: Date.now() }),
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 0.5, changedRatio: 0.5, ...(options.box ? { changedBox: options.box } : {}) }),
      cropRegion: async (frame, rect) => ({ ...frame, dataBase64: `cut ${rect.x},${rect.y} ${rect.width}x${rect.height}` })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: options.approve ? 'risky-only' : 'full-access', actionSpeed: 'fast', ttsEnabled: false, learnNames: false, localCommands: false }),
    emit: (event) => {
      events.push(event)
      if (event.type === 'approval.request') setTimeout(() => { options.approve?.(world); orchestrator.respondToApproval({ requestId: event.request.id, allow: true }) }, 0)
    },
    sleep: async () => undefined,
    maxSteps: 5
  })
  await orchestrator.sendText(options.said)
  const end = events.findLast((event) => event.type === 'session.done')
  return { did, asked, calls: asked.length, verification: end?.type === 'session.done' ? end.verification : undefined }
}

// Named, as a brain picks from the list of controls.
const click = (label: string): Action => ({ type: 'click', x: 0, y: 0, label, byName: true })
const done: Action = { type: 'done', summary: 'Signed up.' }
const form = [control('Email', 300, 300, { role: 'TextField' }), control('Weekly digest', 300, 400, { role: 'CheckBox', on: false }), control('Sign up', 120, 460)]
const ticked = form.map((one) => (one.on === undefined ? one : { ...one, on: true }))
const cookies = [control('Accept all', 400, 500, { dialog: 1 }), control('Only necessary', 520, 500, { dialog: 1 })]
const said = 'Tick the weekly digest and press Sign up'

describe('dialogs that came up', () => {
  it('are those with nothing in them that was in a dialog before', () => {
    expect(dialogsCameUp(form, form)).toBeNull()
    expect(dialogsCameUp(form, [...form, ...cookies])).toEqual({ dialogs: new Set([1]), names: ['Accept all', 'Only necessary'] })
    // Its number says nothing: another dialog in front changes it.
    expect(dialogsCameUp([...form, ...cookies], [...form, ...cookies.map((one) => ({ ...one, dialog: 2 }))])).toBeNull()
    expect(dialogsCameUp(undefined, [...form, ...cookies])).toBeNull()
  })

  it('stop what was planned for the page under them', async () => {
    const ran = await run({
      said, elements: form,
      replies: [[click('Weekly digest'), click('Sign up'), done], [click('Only necessary'), click('Sign up'), done]],
      act: (what, world) => { world.elements = what === 'press Weekly digest' ? [...form, ...cookies] : what === 'press Only necessary' ? form : world.elements }
    })
    expect(ran.did).toEqual(['press Weekly digest', 'press Only necessary', 'press Sign up'])
    expect(ran.asked[1]?.userPrompt).toContain('A dialog came up ("Accept all", "Only necessary") before "Sign up" was pressed')
    expect(ran.verification).toBe('verified')
  })

  it('stop it also when they came up behind the approval card', async () => {
    const ran = await run({
      said: 'Press Sign up', elements: form,
      replies: [[click('Sign up'), done]],
      approve: (world) => { if (world.calls === 1) world.elements = [...form, ...cookies] }
    })
    expect(ran.did).toEqual([])
    expect(ran.asked[1]?.userPrompt).toContain('A dialog came up')
  })

  it('are seen before a done that came with the last click is taken', async () => {
    const ran = await run({
      said: 'Press Sign up', elements: form,
      replies: [[click('Sign up'), done], [click('Only necessary'), click('Sign up'), done]],
      act: (what, world) => { world.elements = what === 'press Sign up' && world.calls === 1 ? [...form, ...cookies] : form }
    })
    expect(ran.did).toEqual(['press Sign up', 'press Only necessary', 'press Sign up'])
    expect(ran.asked[1]?.userPrompt).toContain('brought up a question on screen ("Accept all", "Only necessary")')
  })

  it('are new again when the same one closed in between', async () => {
    const both = [...form, ...cookies]
    expect(withoutClosed(both, form)).toEqual(form)
    expect(withoutClosed(both, both)).toBe(both)
    expect(withoutClosed(both, null)).toBe(both)
    // One "Save, Don't Save" for each note: the second came up over a done that was then taken for "verified".
    const notes = [control('Hiring plan', 100, 200), control('Budget draft', 100, 300), control('Done', 700, 800)]
    const ask = [control('Save', 500, 500, { dialog: 1 }), control('Don’t Save', 600, 500, { dialog: 1 }), control('Cancel', 400, 500, { dialog: 1 })]
    const ran = await run({
      said: 'Archive Hiring plan, rename Budget draft, then press Done', elements: notes,
      replies: [[click('Done'), done], [click('Save'), click('Budget draft'), click('Done'), done], [click('Save'), done]],
      act: (what, world) => { world.elements = what === 'press Done' ? [...notes, ...ask] : notes }
    })
    expect(ran.did).toEqual(['press Done', 'press Save', 'press Budget draft', 'press Done', 'press Save'])
    expect(ran.asked[2]?.userPrompt).toContain('brought up a question on screen')
  })

  it('are told by name when they took the place of what was next', async () => {
    const rows = [control('Hiring plan', 150, 200, { role: 'Row' }), control('Title', 450, 200, { role: 'TextField' }), control('Done', 700, 800)]
    const ran = await run({
      said: 'Open Hiring plan and press Done', elements: rows,
      replies: [[{ type: 'click', x: 0, y: 0, element: 1 }, { type: 'click', x: 0, y: 0, element: 3 }, done], [click('Save'), click('Done'), done]],
      act: (what, world) => { world.elements = what === 'press Hiring plan' ? [control('Save', 500, 500, { dialog: 1 }), control('Cancel', 400, 500, { dialog: 1 })] : rows }
    })
    expect(ran.asked[1]?.userPrompt).toContain('A dialog came up ("Save", "Cancel") before "Done" was pressed')
    expect(ran.did).toEqual(['press Hiring plan', 'press Save', 'press Done'])
  })

  it('do not stop what goes on inside them, or what a click still gets to', async () => {
    const inside = await run({
      said: 'Close the draft', elements: [control('Close', 100, 100)],
      replies: [[click('Close'), click('Keep draft'), done]],
      act: (what, world) => { world.elements = what === 'press Close' ? [control('Close', 100, 100), control('Keep draft', 500, 500, { dialog: 1 })] : [control('Close', 100, 100)] }
    })
    expect(inside.did).toEqual(['press Close', 'press Keep draft'])
    const bubble = await run({
      said, elements: form, reaches: true,
      replies: [[click('Weekly digest'), click('Sign up'), done]],
      act: (what, world) => { if (what === 'press Weekly digest') world.elements = [...ticked, control('Chat with us', 900, 900, { dialog: 1 })] }
    })
    expect(bubble.did).toEqual(['press Weekly digest', 'press Sign up'])
  })
})

describe('a question whether to save what the request changed', () => {
  const notes = [control('Hiring plan', 100, 200, { role: 'Row' }), control('Team lunch', 100, 300, { role: 'Row' }), control('Title', 450, 200, { role: 'TextField' }), control('Done', 700, 800)]
  const ask = [control('Save', 500, 500, { dialog: 1 }), control('Don’t Save', 600, 500, { dialog: 1 }), control('Cancel', 400, 500, { dialog: 1 })]
  const write = (text: string): Action => ({ type: 'type', text, element: 3, clear: true })
  const request = 'Change the title of Hiring plan to Cedar notes, then press Done'

  it('is told from any other question', () => {
    expect(keepsChange(notes, [...notes, ...ask], request)).toBe('Save')
    expect(keepsChange(notes, [...notes, ...ask], 'Close it without saving')).toBeUndefined()
    expect(keepsChange(notes, [...notes, ...cookies], request)).toBeUndefined()
    // Which name and folder is not for Freedive to pick.
    expect(keepsChange(notes, [...notes, ...ask, control('Save As', 500, 400, { role: 'TextField', dialog: 1 })], request)).toBeUndefined()
    const korean = ['저장', '취소', '저장 안 함'].map((name, at) => control(name, 400 + at * 100, 500, { dialog: 1 }))
    expect(keepsChange(notes, [...notes, ...korean], '제목을 바꾸고 완료 눌러줘')).toBe('저장')
    expect(keepsChange(notes, [...notes, ...korean], '저장하지 말고 닫아줘')).toBeUndefined()
  })

  it('is answered without another call, and the done stands', async () => {
    const ran = await run({
      said: request, elements: notes,
      replies: [[write('Cedar notes'), click('Done'), done]],
      act: (what, world) => { world.elements = what === 'press Done' ? [...notes, ...ask] : notes }
    })
    expect(ran.did.at(-1)).toMatch(/Save/)
    expect(ran.calls).toBe(1)
    expect(ran.verification).toBe('verified')
  })

  it('is answered between two changes, and the brain goes on from there', async () => {
    const ran = await run({
      said: 'Change the title of Hiring plan to Cedar notes and of Team lunch to Oak notes, then press Done', elements: notes,
      replies: [[write('Cedar notes'), click('Team lunch'), click('Done'), done], [write('Oak notes'), click('Done'), done]],
      act: (what, world) => { world.elements = what === 'press Team lunch' ? [...notes, ...ask] : notes }
    })
    expect(ran.did.filter((what) => /Save/.test(what))).toHaveLength(1)
    expect(ran.calls).toBe(2)
    expect(ran.asked[1]?.userPrompt).toContain('Freedive answered it with "Save"')
  })

  it('is answered as well when it is still sliding in as the next control is looked for', async () => {
    let looks = 0
    const ran = await run({
      said: 'Change the title of Hiring plan to Cedar notes and of Team lunch to Oak notes, then press Done', elements: notes,
      replies: [[write('Cedar notes'), { type: 'click', x: 0, y: 0, element: 2 }, write('Oak notes'), done], [write('Oak notes'), click('Done'), done]],
      act: (what, world) => { world.elements = what === 'press Team lunch' ? [] : notes; looks = what === 'press Team lunch' ? 1 : 0 },
      look: (world) => { if (looks > 0 && (looks += 1) > 2 && world.elements.length === 0) world.elements = ask }
    })
    expect(ran.did.filter((what) => /Save/.test(what))).toHaveLength(1)
    expect(ran.calls).toBe(2)
  })

  it('is the brain’s when the request changed nothing, and when the press did not close it', async () => {
    const unasked = await run({
      said: 'Press Done', elements: notes,
      replies: [[click('Done'), done], [click('Cancel'), done]],
      act: (what, world) => { world.elements = what === 'press Done' ? [...notes, ...ask] : notes }
    })
    expect(unasked.did).toEqual(['press Done', 'press Cancel'])
    const stuck = await run({
      said: request, elements: notes,
      replies: [[write('Cedar notes'), click('Done'), done], [click('Cancel'), done]],
      act: (what, world) => { if (what === 'press Done') world.elements = [...notes, ...ask]; else if (/Cancel/.test(what)) world.elements = notes }
    })
    expect(stuck.did.filter((what) => /Save/.test(what))).toHaveLength(1)
    expect(stuck.calls).toBeGreaterThan(1)
  })
})

describe('text that was skipped', () => {
  it('is asked about before the request ends', async () => {
    const elements = [control('Harbor list', 100, 200), control('Title', 300, 200, { role: 'TextField' }), control('Save', 500, 800), control('Done', 700, 800)]
    const ran = await run({
      said: 'Change the title of the note to Pier list, then save it and press Done', elements,
      replies: [
        [click('Gone'), { type: 'type', text: 'Pier list' }, click('Save')],
        [click('Save'), click('Done'), done],
        [{ type: 'type', text: 'Pier list' }, click('Save'), click('Done'), done]
      ]
    })
    expect(ran.asked[2]?.userPrompt).toContain('"Pier list" for "Gone" was never typed')
    expect(ran.did.at(-3)).toBe('type Pier list')
    expect(ran.verification).toBe('verified')
  })
})

describe('typing into a form', () => {
  const elements = [control('Code', 100, 200, { role: 'TextField' }), control('Submit', 300, 200)]
  const code: Action = { type: 'type', text: 'LL-7866', element: 1, submit: true }

  it('with Return is not the button the request names', async () => {
    const ran = await run({ said: 'Type LL-7866 into the Code field and press Submit once', elements, replies: [[code, done], [click('Submit'), done]] })
    expect(ran.asked[1]?.userPrompt).toContain('"Submit", which the user said to press, is still there and was never pressed')
    expect(ran.did.at(-1)).toBe('press Submit')
    expect(ran.verification).toBe('verified')
  })

  it('with Return ends the request when that button went with the form, or nobody named it', async () => {
    const gone = await run({ said: 'Type LL-7866 into the Code field and press Submit', elements, replies: [[code, done]], act: (what, world) => { if (what === 'key') world.elements = [control('Back', 100, 100)] } })
    expect([gone.calls, gone.verification]).toEqual([1, 'verified'])
    const search = await run({ said: 'Search for LL-7866', elements, replies: [[code, done]] })
    expect([search.calls, search.verification]).toEqual([1, 'verified'])
  })

  it('takes out what is there when the request says what it is to read', async () => {
    const type: Action = { type: 'type', text: 'Archived', element: 1 }
    const set = await run({ said: 'Change Code to Archived', elements, replies: [[type, done]] })
    expect(set.did.slice(-3)).toEqual(['key', 'key', 'type Archived'])
    const added = await run({ said: 'Type Archived into Code', elements, replies: [[type, done]] })
    expect(added.did).not.toContain('key')
  })
})

describe('a request that is finished', () => {
  const elements = [control('Save', 500, 500), control('Done', 700, 800)]
  // Save changes the screen; Done has nothing left to do.
  const quiet = (what: string, world: World): void => { if (what === 'press Done' && world.calls > 1) world.look -= 1 }

  it('ends when its last button has nothing left to do', async () => {
    const ran = await run({ said: 'Press Done when it is saved', elements, replies: [[click('Done')], [click('Done'), done], [done]], act: quiet })
    expect(ran.asked[2]?.userPrompt).toContain('You pressed "Done" before in this request, and pressing it again changed nothing')
    expect([ran.calls, ran.verification]).toEqual([3, 'verified'])
  })

  it('ends, not checked, when that button is all that is written with done', async () => {
    const ran = await run({ said: 'Press Done when it is saved', elements, replies: [[click('Done')], [click('Done'), done], [click('Done'), done]], act: quiet })
    expect([ran.calls, ran.did.length, ran.verification]).toEqual([3, 2, 'unverified'])
  })
})

describe('the same request a second time', () => {
  it('is not over with a press on Done alone', async () => {
    const elements = [control('Hiring plan', 150, 200, { role: 'Row' }), control('Status', 450, 200, { role: 'TextField' }), control('Done', 700, 800)]
    const type: Action = { type: 'type', text: 'Archived', element: 2 }
    const ran = await run({
      said: 'Change the status of the note Hiring plan to Archived, keep the change, then press Done', elements,
      replies: [[click('Done'), done], [click('Hiring plan'), type, click('Done'), done]]
    })
    expect(ran.asked[1]?.userPrompt).toContain('nothing else was done for this request')
    expect(ran.did).toContain('type Archived')
    expect(ran.verification).toBe('verified')
  })
})

describe('small print', () => {
  const elements = [control('Code', 200, 400, { role: 'TextField' }), control('Submit', 350, 400)]
  const said = 'Rest the pointer on the flag, type the code of its tooltip into Code and press Submit'
  const type = (text: string): Action => ({ type: 'type', text, element: 1 })
  const wrote = (did: string[]): string[] => did.filter((what) => /^(?:type|press) /.test(what))
  const box = { x: 141, y: 250, width: 93, height: 50 }

  it('comes magnified beside the screen once the pointer brought it up', async () => {
    const ran = await run({ said, elements, box, closeUp: true, replies: [[{ type: 'move', x: 130, y: 240 }], [type('LL-7866'), click('Submit'), done]] })
    expect(ran.asked[0]?.frame?.closeUp).toBeUndefined()
    expect(ran.asked[1]?.frame).toMatchObject({ dataBase64: 'f1', closeUp: { dataBase64: 'cut 88,210 200x130' } })
    expect(ran.asked[1]?.userPrompt).toContain('A second image magnifies what showed up under the pointer')
    expect(wrote(ran.did)).toEqual(['type LL-7866', 'press Submit'])
  })

  it('is not sent to a brain that takes one picture, and the code it read is looked at again', async () => {
    const ran = await run({ said, elements, box, replies: [[{ type: 'move', x: 130, y: 240 }], [type('LI-7866'), click('Submit'), done], [{ type: 'inspect', x: 88, y: 210, width: 200, height: 130 }], [type('LL-7866'), click('Submit'), done]] })
    expect(ran.asked[1]?.frame?.closeUp).toBeUndefined()
    expect(ran.asked[2]?.userPrompt).toContain('read off the small picture')
    expect(wrote(ran.did)).toEqual(['type LL-7866', 'press Submit'])
  })

  it('is typed at once when the window says it in text, and the second time in any case', async () => {
    const listed = await run({ said, elements, texts: ['Reference code LL-7866'], replies: [[type('LL-7866'), click('Submit'), done]] })
    expect(wrote(listed.did)).toEqual(['type LL-7866', 'press Submit'])
    const sure = await run({ said, elements, texts: ['Tools'], replies: [[type('LL-7866'), click('Submit'), done], [type('LL-7866'), click('Submit'), done]] })
    expect([wrote(sure.did), sure.asked.length >= 2]).toEqual([['type LL-7866', 'press Submit'], true])
  })
})

describe('a row the request does not name', () => {
  it('is held back once', async () => {
    const elements = ['Budget draft', 'Hiring plan', 'Office move'].map((label, at) => control(label, 150, 200 + at * 40, { role: 'Row' }))
    const row = (element: number): Action => ({ type: 'click', x: 0, y: 0, element })
    const put = await run({ said: 'Open the note Hiring plan', elements, replies: [[row(3), done], [row(2), done]] })
    expect(put.asked[1]?.userPrompt).toContain('you picked the row "Office move", but the request names "Hiring plan"')
    expect(put.did).toEqual(['press Hiring plan'])
    const meant = await run({ said: 'Open the note Hiring plan', elements, replies: [[row(3), done], [row(3), done]] })
    expect(meant.did).toEqual(['press Office move'])
  })
})

describe('words with something behind them that is no control', () => {
  const pin = control('Pin', 400, 190)
  it('are pointed at by name', async () => {
    const ran = await run({
      said: 'Point at Actions and click the Pin button', elements: [control('Later', 700, 700)], places: { Actions: { x: 620, y: 150 } },
      replies: [[{ type: 'move', x: 0, y: 0, label: 'Actions', byName: true }, click('Pin'), done]],
      act: (what, world) => { if (what.startsWith('move')) world.elements = [pin] }
    })
    expect(ran.did).toEqual(['move Actions 620,150', 'press Pin'])
  })

  it('are clicked when nothing else has the name', async () => {
    const ran = await run({
      said: 'Show the older posts', elements: [control('Later', 700, 700)], places: { 'Older posts': { x: 300, y: 900 } },
      replies: [[click('Older posts'), done]]
    })
    expect(ran.did).toEqual(['click Older posts 300,900'])
  })

  it('are never a point at the corner of the screen', async () => {
    const ran = await run({
      said: 'Point at Actions', elements: [control('Later', 700, 700)],
      replies: [[{ type: 'move', x: 0, y: 0, label: 'Actions', byName: true }]]
    })
    expect(ran.did).toEqual([])
    expect(ran.asked[1]?.userPrompt).toContain('is called "Actions"')
  })

  it('keep the mark when a plan is checked again', () => {
    const once = validateActionPlan({ actions: [{ type: 'move', label: 'Actions' }] })
    expect(once.ok && once.actions).toEqual([{ type: 'move', x: 0, y: 0, label: 'Actions', byName: true }])
    const twice = once.ok ? validateActionPlan({ actions: once.actions }) : once
    expect(twice.ok && twice.actions).toEqual(once.ok && once.actions)
    const both = validateActionPlan({ actions: [{ type: 'move', x: 10, y: 20, label: 'Actions' }] })
    expect(both.ok && both.actions).toEqual([{ type: 'move', x: 10, y: 20, label: 'Actions' }])
  })
})
