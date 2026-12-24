import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-88: items that show what is in them beside the list, and an answer from several pages worked out once more.
const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
type Reply = { actions: Action[]; say?: string; left?: string }

const CLAIMS = [
  { name: 'Taxi to the trade fair $58.75 Ben Achterberg Waiting', shows: 'Receipt | ride.pdf' },
  { name: 'Hotel in the old town $398.00 Iris Cole Waiting', shows: 'Receipt | None attached' },
  { name: 'Dinner with the client $276.00 Omar Fakhri Waiting', shows: 'Receipt | dinner.jpg' }
]
const PAGES: Record<string, string> = { '귤밭과 돌담길': '귤밭과 돌담길\n58,000원\n점심 포함', '동굴과 폭포': '동굴과 폭포\n64,000원\n점심 포함' }

async function run(said: string, replies: Reply[], options: { links?: boolean; aside?: string } = {}) {
  let open = ''
  let frame = 0
  const did: string[] = []
  const prompts: string[] = []
  const asides: string[] = []
  const answers: string[] = []
  const rest = [...replies]
  const elements = (): ScreenElement[] =>
    options.links
      ? Object.keys(PAGES).map((label, at): ScreenElement => ({ role: 'Link', label, x: 200, y: 100 + at * 50, width: 200, height: 30, axHandle: `a:${label}`, inPage: true, pressable: true }))
      : [
          ...CLAIMS.map((one, at): ScreenElement => ({ role: 'Button', label: one.name, x: 200, y: 100 + at * 60, width: 340, height: 50, axHandle: `h:${one.name}`, inPage: true, pressable: true })),
          ...(open ? [{ role: 'Button', label: 'Approve', x: 700, y: 400, width: 80, height: 30, axHandle: 'h:Approve', inPage: true, pressable: true } satisfies ScreenElement] : [])
        ]
  const press = (label: string): void => { frame += 1; did.push(label); if (label !== 'Approve') open = label }
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false } },
    plan: async (request) => {
      if (/-(?:pick|rows)$/.test(request.turnId)) return { providerId: 'scripted', actions: [] }
      if (request.turnId.endsWith('-aside')) { asides.push(request.userPrompt ?? ''); return { providerId: 'scripted', actions: [], rawText: options.aside ?? '' } }
      prompts.push(request.prompt)
      const next = rest.shift() ?? { actions: [{ type: 'done', summary: 'All done' }] }
      return { providerId: 'scripted', actions: next.actions, ...(next.say ? { assistantSay: next.say } : {}), ...(next.left !== undefined ? { left: next.left } : {}) }
    }
  } as Provider
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (action) => { if (action.type === 'click') { const own = elements().find((one) => Math.hypot(one.x - action.x, one.y - action.y) < 5); if (own) press(own.label) } return { ok: true } }, releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Google Chrome', title: 'Claims' }),
      isSecureFieldFocused: () => false,
      visibleElements: elements,
      refreshElements: async () => elements(),
      pressElement: async (handle) => { press(handle.slice(2)); return true },
      readPageNames: async () => elements().map((one) => ({ label: one.label, role: one.role, several: true })),
      readPageText: async () => (options.links ? ['섬 여행 상품 목록 - 원하는 상품을 눌러 자세한 내용을 확인하세요', ...Object.keys(PAGES).map((name) => `${name} | 하루 일정 | 50,000원부터`)].join('\n') : ['Claims', ...CLAIMS.map((one) => one.name), ...(open ? [CLAIMS.find((one) => one.name === open)!.shows] : [])].join('\n')),
      rowTexts: async (handles) => handles.map(() => []),
      linkTargets: async (handles, labels) => [...handles.map((handle) => (options.links ? `https://trips.example/${encodeURIComponent(handle.slice(2))}` : null)), ...labels.map((label) => (options.links && label in PAGES ? `https://trips.example/${encodeURIComponent(label)}` : null))]
    },
    readPages: async (addresses) => addresses.map((address) => ({ title: '', text: PAGES[decodeURIComponent(address.split('/').at(-1)!)] ?? '' })),
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${frame}`, width: 640, height: 640, capturedAt: Date.now(), display }),
      detailChange: async (a, b) => a.dataBase64 !== b.dataBase64,
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', ttsEnabled: false, learnNames: false }),
    emit: (event: EngineEvent) => {
      if (event.type === 'approval.request') setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0)
      if (event.type === 'session.done') answers.push(`${event.verification}: ${event.summary ?? ''}`)
    },
    // Waits for the screen are over at once; the limit on a question asked beside the plan is not.
    sleep: async (ms) => { if (ms >= 3000) await new Promise((done) => setTimeout(done, 300)) },
    maxSteps: 6
  })
  await orchestrator.sendText(said)
  return { did, prompts, asides, answers }
}

describe('items that show what is in them beside the list', () => {
  const asked = 'Approve the expense claims waiting here that have a receipt, all of them'
  it('are opened in turn for one read, and the brain gets what each shows', async () => {
    const { did, prompts } = await run(asked, [{ actions: [{ type: 'read', links: [1, 2, 3] }] }, { actions: [{ type: 'done', summary: 'Looked at them' }] }])
    expect(did.slice(0, 3)).toEqual(CLAIMS.map((one) => one.name))
    expect(prompts[1]).toContain(`Shown on this page for "${CLAIMS[1]!.name}"`)
    expect(prompts[1]).toContain('Receipt | None attached')
    expect(prompts[1]).toContain('3 items were opened in turn')
  })
  it('are found by how their name begins', async () => {
    const { did } = await run(asked, [{ actions: [{ type: 'click', x: 0, y: 0, label: 'Taxi to the trade fair', byName: true }] }])
    expect(did[0]).toBe(CLAIMS[0]!.name)
  })
})

describe('a list whose items have pages of their own', () => {
  const answer = (summary: string): Reply => ({ actions: [{ type: 'done', summary }] })
  it('is not answered from alone when only those pages say what was asked about', async () => {
    const { prompts, answers } = await run('점심이 나오는 여행 중에 가장 싼 게 뭔지 알려줘', [answer('귤밭과 돌담길이 동굴과 폭포보다 쌉니다'), answer('귤밭과 돌담길, 58,000원입니다')], { links: true })
    expect(prompts).toHaveLength(2)
    expect(prompts[1]).toContain('the list says nothing about "점심"')
    expect(prompts[1]).toContain('점심 포함')
    expect(answers).toEqual(['verified: 귤밭과 돌담길, 58,000원입니다'])
  })
  it('is answered from when they say nothing more about it', async () => {
    const { prompts } = await run('둘 중에 가장 싼 게 뭔지 알려줘', [answer('귤밭과 돌담길이 동굴과 폭포보다 쌉니다')], { links: true })
    expect(prompts).toHaveLength(1)
  })
})

describe('an answer from several pages', () => {
  const asked = '점심이 나오는 여행 중에 가장 싼 게 뭔지 알려줘'
  const read: Reply = { actions: [{ type: 'read', links: [1, 2] }] }
  const answer = (summary: string): Reply => ({ actions: [{ type: 'done', summary }] })
  it('is worked out once more, and put right when something else comes out', async () => {
    const { prompts, asides, answers } = await run(asked, [read, answer('동굴과 폭포, 64,000원입니다'), answer('귤밭과 돌담길, 58,000원입니다')], { links: true, aside: '{"work":"귤밭 58,000 / 동굴 64,000","result":"귤밭과 돌담길, 58,000원","right":"no","actions":[]}' })
    expect(asides).toHaveLength(1)
    expect(asides[0]).toContain('Answer to check: 동굴과 폭포')
    expect(prompts.at(-1)).toContain('something else came out: 귤밭과 돌담길, 58,000원')
    expect(answers.at(-1)).toBe('verified: 귤밭과 돌담길, 58,000원입니다')
  })
  it('is given at once when it agrees, or when nothing came back', async () => {
    for (const aside of ['{"work":"…","result":"귤밭과 돌담길","right":"yes"}', '']) {
      const { prompts, answers } = await run(asked, [read, answer('귤밭과 돌담길, 58,000원입니다')], { links: true, aside })
      expect(prompts).toHaveLength(2)
      expect(answers).toEqual(['verified: 귤밭과 돌담길, 58,000원입니다'])
    }
  })
})

describe('the parts of a date field', () => {
  /** A browser's own date field: its parts take no number from outside, only the keys of someone who clicked there. */
  async function fill(taken: boolean) {
    const value: Record<string, string> = { 'Year First day': '0', 'Month First day': '0', 'Day First day': '0' }
    const names = Object.keys(value)
    const did: string[] = []
    let focused: string | undefined
    let frame = 0
    const elements = (): ScreenElement[] => names.map((label, at) => ({ role: 'Incrementor', label, x: 100 + at * 60, y: 300, width: 40, height: 20, axHandle: `d:${label}`, inPage: true, value: value[label]! }))
    const replies: Action[][] = [names.map((_, at): Action => ({ type: 'type', element: at + 1, text: ['2027', '2', '6'][at]! })), [{ type: 'done', summary: 'Filled in' }]]
    const orchestrator: Orchestrator = new Orchestrator({
      platform: {
        driver: {
          id: 'fake',
          execute: async (action) => {
            if (action.type === 'click') { focused = names[Math.round((action.x - 100) / 60)]; did.push(`click ${focused}`) }
            if (action.type === 'type' && focused) { did.push(`type ${action.text}`); if (taken) { value[focused] = String(Number(action.text)); frame += 1 } }
            return { ok: true }
          },
          releaseKeys: async () => undefined
        },
        activeApp: () => ({ name: 'Google Chrome', title: 'Hold' }),
        isSecureFieldFocused: () => false,
        visibleElements: elements,
        refreshElements: async () => elements(),
        setElement: async () => undefined
      },
      frames: {
        snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${frame}`, width: 640, height: 640, capturedAt: Date.now(), display }),
        detailChange: async (a, b) => a.dataBase64 !== b.dataBase64,
        diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
      },
      getProvider: () => ({ descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false } }, plan: async () => ({ providerId: 'scripted', actions: replies.shift() ?? [{ type: 'done', summary: 'Filled in' }] }) }) as unknown as Provider,
      settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', ttsEnabled: false, learnNames: false }),
      emit: () => undefined,
      sleep: async () => undefined,
      maxSteps: 3
    })
    await orchestrator.sendText('Put the first day down as 6 February 2027')
    return { did, value }
  }
  it('are clicked and typed into one after the other', async () => {
    const { did, value } = await fill(true)
    expect(did).toEqual(['click Year First day', 'type 2027', 'click Month First day', 'type 2', 'click Day First day', 'type 6'])
    expect(value).toEqual({ 'Year First day': '2027', 'Month First day': '2', 'Day First day': '6' })
  })
  it('do not pass for filled in when they still read what they did', async () => {
    const { did, value } = await fill(false)
    expect(value['Year First day']).toBe('0')
    // It stops at the first that takes nothing, and does not type the month into nowhere.
    expect(did).toEqual(['click Year First day', 'type 2027'])
  })
})

describe('settings that are not saved yet', () => {
  /** Two switches and Save on one page, a link to the next page. */
  async function run(replies: Action[][]) {
    const on = new Set<string>()
    const did: string[] = []
    const prompts: string[] = []
    let title = 'Privacy'
    let frame = 0
    const elements = (): ScreenElement[] => [
      { role: 'Link', label: 'Ads', x: 100, y: 50, width: 60, height: 20, axHandle: 'l:Ads', inPage: true, pressable: true },
      ...['Hide phone', 'Hide birthday'].map((label, at): ScreenElement => ({ role: 'CheckBox', label, x: 100, y: 200 + at * 60, width: 200, height: 20, axHandle: `c:${label}`, inPage: true, pressable: true, on: on.has(label) })),
      { role: 'Button', label: 'Save', x: 100, y: 500, width: 60, height: 20, axHandle: 'b:Save', inPage: true, pressable: true }
    ]
    const press = (label: string): void => { did.push(label); frame += 1; if (label === 'Ads') title = 'Ads'; else if (label !== 'Save') on.add(label) }
    const rest = [...replies]
    const orchestrator: Orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'fake', execute: async (action) => { if (action.type === 'click') { const own = elements().find((one) => Math.hypot(one.x - action.x, one.y - action.y) < 5); if (own) press(own.label) } return { ok: true } }, releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Google Chrome', title }),
        isSecureFieldFocused: () => false,
        visibleElements: elements,
        refreshElements: async () => elements(),
        pressElement: async (handle) => { press(handle.slice(2)); return true }
      },
      frames: {
        snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${frame}`, width: 640, height: 640, capturedAt: Date.now(), display }),
        detailChange: async (a, b) => a.dataBase64 !== b.dataBase64,
        diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
      },
      getProvider: () => ({ descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false } }, plan: async (request: { prompt: string }) => { prompts.push(request.prompt); return { providerId: 'scripted', actions: rest.shift() ?? [{ type: 'done', summary: 'Saved' }] } } }) as unknown as Provider,
      settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', ttsEnabled: false, learnNames: false }),
      emit: (event: EngineEvent) => { if (event.type === 'approval.request') setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0) },
      sleep: async () => undefined,
      maxSteps: 6
    })
    await orchestrator.sendText('Hide my phone and birthday, save, then switch off the ads')
    return { did, prompts }
  }
  const click = (element: number, label: string): Action => ({ type: 'click', x: 0, y: 0, element, label })
  it('are saved before the page is left', async () => {
    // The third press goes nowhere, and Save after it is held with it.
    const { did, prompts } = await run([[click(2, 'Hide phone'), click(3, 'Hide birthday'), click(40, 'Hide year'), click(4, 'Save')], [click(1, 'Ads')], [click(4, 'Save'), click(1, 'Ads')], [{ type: 'done', summary: 'Saved' }]])
    expect(prompts[2]).toContain('"Save" was held back here and never pressed')
    expect(did).toEqual(['Hide phone', 'Hide birthday', 'Save', 'Ads'])
  })
  it('hold nothing up when Save was pressed', async () => {
    const { did, prompts } = await run([[click(2, 'Hide phone'), click(3, 'Hide birthday'), click(4, 'Save')], [click(1, 'Ads')], [{ type: 'done', summary: 'Saved' }]])
    expect(did).toEqual(['Hide phone', 'Hide birthday', 'Save', 'Ads'])
    expect(prompts.join('\n')).not.toContain('was held back here')
  })
})

describe('a question that comes up over the next button', () => {
  it('is seen before that button is pressed beneath it', async () => {
    const did: string[] = []
    const prompts: string[] = []
    let asking: string | undefined
    let frame = 0
    const elements = (): ScreenElement[] => [
      ...['Order A', 'Order B'].map((label, at): ScreenElement => ({ role: 'Button', label, x: 500, y: 200 + at * 60, width: 100, height: 20, axHandle: `b:${label}`, inPage: true, pressable: true })),
      ...(asking ? [{ role: 'Button', label: 'Send order', x: 320, y: 400, width: 80, height: 20, axHandle: 'b:Send order', inPage: true, pressable: true, dialog: 1 } as ScreenElement] : [])
    ]
    // The list as it was last read: it does not have the question until it is read again.
    let read = elements()
    const press = (label: string): void => {
      frame += 1
      if (label === 'Send order') { did.push(`sent ${asking}`); asking = undefined } else { did.push(label); asking = label }
    }
    const replies: Action[][] = [
      [{ type: 'click', x: 0, y: 0, element: 1, label: 'Order A' }, { type: 'click', x: 0, y: 0, element: 2, label: 'Order B' }],
      [{ type: 'click', x: 0, y: 0, element: 3, label: 'Send order' }],
      [{ type: 'click', x: 0, y: 0, element: 2, label: 'Order B' }],
      [{ type: 'click', x: 0, y: 0, element: 3, label: 'Send order' }]
    ]
    const orchestrator: Orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'fake', execute: async (action) => { if (action.type === 'click') { const own = elements().find((one) => Math.hypot(one.x - action.x, one.y - action.y) < 5); if (own) press(own.label) } return { ok: true } }, releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Google Chrome', title: 'Pharmacy' }),
        isSecureFieldFocused: () => false,
        visibleElements: () => read,
        refreshElements: async () => (read = elements()),
        reachesElement: async (handle) => !asking || handle === 'b:Send order',
        pressIfCovered: async (handle) => { if (!asking || handle === 'b:Send order') return false; press(handle.slice(2)); return true },
        pressElement: async (handle) => { press(handle.slice(2)); return true }
      },
      frames: {
        snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${frame}`, width: 640, height: 640, capturedAt: Date.now(), display }),
        detailChange: async (a, b) => a.dataBase64 !== b.dataBase64,
        diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
      },
      getProvider: () => ({ descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false } }, plan: async (request: { prompt: string }) => { prompts.push(request.prompt); return { providerId: 'scripted', actions: replies.shift() ?? [{ type: 'done', summary: 'Ordered' }] } } }) as unknown as Provider,
      settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', ttsEnabled: false, learnNames: false }),
      emit: (event: EngineEvent) => { if (event.type === 'approval.request') setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0) },
      sleep: async () => undefined,
      maxSteps: 7
    })
    await orchestrator.sendText('Order A and B')
    expect(did.slice(0, 2)).toEqual(['Order A', 'sent Order A'])
    expect(did).toContain('sent Order B')
  })
})
