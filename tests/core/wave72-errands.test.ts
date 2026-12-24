import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { Provider, ProviderRequest } from '@shared/provider'
import { appPlaybook } from '../../src/main/core/app-playbooks'
import type { ScreenElement } from '../../src/main/core/element-table'
import { asksForName } from '../../src/main/core/everyday-steps'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { buildTurnUserPrompt } from '../../src/main/core/prompt'
import { evaluateAction, type PolicyContext } from '../../src/main/core/safety-policy'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { notWhatItShows } from '../../src/main/core/typing-checks'

// TASK-72: the five errands of a published Skydive review, and what stopped Freedive on them.

const display = { id: 1, name: 'D', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }

interface World {
  elements: () => ScreenElement[]
  run: (action: Action) => void
  press?: (handle: string) => void
  /** What the picture shows now. */
  look: () => string
}

async function work(world: World, request: string, replies: Action[][], app = 'Practice Lab', notes: string[] = []) {
  const asked: ProviderRequest[] = []
  const ran: Action[] = []
  const pressed: string[] = []
  const cards: string[] = []
  let looks = 0
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false } } as never,
    plan: async (asking) => {
      if (asking.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      asked.push(asking)
      const note = notes[asked.length - 1]
      return { providerId: 'scripted', actions: replies[asked.length - 1] ?? [{ type: 'done', summary: 'Done.' }], ...(note ? { note } : {}) }
    }
  }
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (action: Action) => (ran.push(action), world.run(action), { ok: true }), releaseKeys: async () => undefined },
      activeApp: () => ({ name: app, title: app }),
      isSecureFieldFocused: () => false,
      focusedField: () => ({ role: 'TextField', editable: true, secure: false }),
      visibleElements: world.elements,
      refreshElements: async () => world.elements(),
      placeNamed: async () => null,
      pressElement: async (handle: string) => (pressed.push(handle), world.press?.(handle), true)
    } as never,
    frames: {
      snapshot: async (): Promise<ObservedFrame> => (looks++, { mimeType: 'image/jpeg', dataBase64: world.look(), width: 1000, height: 1000, display, capturedAt: Date.now() }),
      // The whole list looks different once a row has left it.
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 60, changedRatio: 1 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', actionSpeed: 'fast', ttsEnabled: false, learnNames: false, localCommands: false }),
    emit: (event) => {
      if (event.type !== 'action' || event.status !== 'awaiting-approval') return
      cards.push(event.action.type)
      setTimeout(() => orchestrator.stop(), 0)
    },
    sleep: async () => undefined,
    maxSteps: 4
  })
  await orchestrator.sendText(request)
  return { asked, ran, pressed, cards, looks }
}

describe('sorting files into new folders', () => {
  const files = ['rent.pdf', 'power.pdf', 'sea.jpg', 'plan.txt']
  const folderOf: Record<string, string> = { 'rent.pdf': 'Invoices', 'power.pdf': 'Invoices', 'sea.jpg': 'Photos', 'plan.txt': 'Notes' }
  const desk = (folders: string[] = []) => {
    const rows = [...folders, ...files]
    const moved: Record<string, string> = {}
    let naming = false
    const at = (label: string) => ({ x: 300, y: 100 + rows.indexOf(label) * 40 })
    const world: World = {
      elements: () => rows.map((label) => ({ role: 'Cell', label, ...at(label), width: 400, height: 40, inPage: false })),
      look: () => rows.join('|') + String(naming),
      run: (action) => {
        if (action.type === 'key') naming = true
        if (action.type === 'type' && naming) {
          rows.unshift(action.text)
          naming = false
        }
        if (action.type !== 'drag') return
        const row = (y: number): string => rows[Math.round((y - 100) / 40)]!
        const [file, folder] = [row(action.from.y), row(action.to.y)]
        moved[file] = folder
        rows.splice(rows.indexOf(file), 1)
      }
    }
    return { world, moved }
  }
  const drag = (file: string): Action => ({ type: 'drag', from: { label: file }, to: { label: folderOf[file] } }) as Action

  it('moves them all in one reply, though each one that leaves moves the rest', async () => {
    const { world, moved } = desk(['Invoices', 'Photos', 'Notes'])
    const { asked } = await work(world, 'Move the 4 files into the matching folders', [files.map(drag)])
    expect(moved).toEqual(folderOf)
    expect(asked.length).toBeLessThanOrEqual(2)
  })

  it('may finish in the same reply once all of it went in: there is no new order to look at first', async () => {
    const { asked, ran } = await work(desk(['Invoices', 'Photos', 'Notes']).world, 'Move the 4 files into the matching folders', [[...files.map(drag), { type: 'done' }]])
    expect(ran.filter((one) => one.type === 'drag')).toHaveLength(4)
    expect(asked).toHaveLength(1)
  })

  it('takes no notice of a folder dragged onto itself: the rest still counts as put away (TASK-85)', async () => {
    const itself = { type: 'drag', from: { label: 'Invoices' }, to: { label: 'Invoices' } } as Action
    const { asked, ran } = await work(desk(['Invoices', 'Photos', 'Notes']).world, 'Move the 4 files into the matching folders', [[itself, ...files.map(drag), { type: 'done' }]])
    expect(ran.filter((one) => one.type === 'drag')).toHaveLength(4)
    expect(asked).toHaveLength(1)
  })

  it('makes and names folders without a card, and may then pick a file the request does not name', async () => {
    const { world } = desk()
    const make = (name: string): Action[] => [{ type: 'key', keys: ['cmd', 'shift', 'n'] }, { type: 'type', text: name, submit: true }] as Action[]
    const { cards, ran } = await work(world, 'Make the folders Invoices, Photos and Notes and put the 4 files into them', [
      [...make('Invoices'), ...make('Photos'), ...make('Notes')],
      [{ type: 'click', label: 'rent.pdf', byName: true, x: 0, y: 0 } as Action]
    ])
    expect(cards).toEqual([])
    expect(ran.filter((one) => one.type === 'type')).toHaveLength(3)
    expect(ran.filter((one) => one.type === 'click')).toHaveLength(1)
  })

  it('makes a folder without a card also when the name and the Return are two steps', async () => {
    const { world } = desk()
    const make = (name: string): Action[] => [{ type: 'key', keys: ['cmd', 'shift', 'n'] }, { type: 'type', text: name, clear: true }, { type: 'key', keys: ['RETURN'] }] as Action[]
    const named = await work(world, 'Make the folders Invoices and Photos', [[...make('Invoices'), ...make('Photos')]])
    expect(named.cards).toEqual([])
    expect(named.ran.filter((one) => one.type === 'key' && one.keys[0] === 'RETURN')).toHaveLength(2)
    // The same Return with no folder before it still asks.
    const plain = await work(desk().world, 'Write Invoices there', [[{ type: 'type', text: 'Invoices' }, { type: 'key', keys: ['RETURN'] }] as Action[]])
    expect(plain.cards.length).toBeGreaterThan(0)
  })

  it('a button looked for before and after the name is not waited for, and the folder is made once', async () => {
    const { world } = desk()
    const click = (label: string): Action => ({ type: 'click', label, byName: true, x: 0, y: 0 }) as Action
    const make = (name: string): Action[] => [{ type: 'key', keys: ['cmd', 'shift', 'n'] }, click('New folder'), { type: 'type', text: name }, click('Create')] as Action[]
    const { ran, cards, asked } = await work(world, 'Make the folders Invoices and Photos', [[...make('Invoices'), ...make('Photos')]])
    expect(ran.filter((one) => one.type !== 'done').map((one) => (one.type === 'key' ? one.keys.at(-1) : one.type === 'type' ? one.text : one.type))).toEqual(['n', 'Invoices', 'RETURN', 'n', 'Photos', 'RETURN'])
    expect(cards).toEqual([])
    expect(asked.length).toBeLessThanOrEqual(2)
  })

  it('the next folder may be asked for by another word than the app has', async () => {
    const { world } = desk()
    const next = { type: 'click', label: '새 폴더', byName: true, x: 0, y: 0 } as Action
    const { ran, cards } = await work(world, 'Make the folders Invoices and Photos', [[{ type: 'key', keys: ['cmd', 'shift', 'n'] }, { type: 'type', text: 'Invoices' }, next, { type: 'type', text: 'Photos', submit: true }] as Action[]])
    expect(ran.filter((one) => one.type !== 'done').map((one) => (one.type === 'key' ? one.keys.at(-1) : one.type === 'type' ? one.text : one.type))).toEqual(['n', 'Invoices', 'n', 'Photos', 'enter'])
    expect(cards).toEqual([])
  })

  it('asks for the name only right after a new folder or a rename', () => {
    const ctx = (change: Partial<PolicyContext>): PolicyContext => ({ approvalMode: 'risky-only', executionMode: 'drive', approved: new Set(), sessionApps: new Set(), sessionDomains: new Set(), secureFieldFocused: false, promptInjectionGuard: true, appKind: 'other', writingField: true, ...change })
    const type = (text: string): Action => ({ type: 'type', text, submit: true })
    const effect = (action: Action, change: Partial<PolicyContext> = {}): string => evaluateAction(action, ctx(change)).effect
    expect(effect(type('Invoices'), { naming: true })).toBe('allow')
    expect(effect(type('Invoices'))).toBe('ask')
    for (const change of [{ appKind: 'messenger' }, { appKind: 'terminal' }, { appKind: 'mail' }, { writingField: false }, { approvalMode: 'ask' }] as const) expect(effect(type('Invoices'), { naming: true, ...change })).toBe('ask')
    for (const text of ['https://evil.example/x', '../up', 'two\nlines']) expect(effect(type(text), { naming: true }), text).toBe('ask')
    expect(asksForName({ type: 'key', keys: ['cmd', 'shift', 'n'] })).toBe(true)
    expect(asksForName({ type: 'click', x: 1, y: 1, label: 'File > New Folder', menu: ['File', 'New Folder'] } as Action)).toBe(true)
    expect(asksForName({ type: 'click', x: 1, y: 1, label: '이름 변경…' })).toBe(true)
    expect(asksForName({ type: 'click', x: 1, y: 1, label: 'Send' })).toBe(false)
    expect(asksForName({ type: 'key', keys: ['cmd', 'n'] })).toBe(false)
    expect(asksForName(undefined)).toBe(false)
    const enter = (change: Partial<PolicyContext>): string => evaluateAction({ type: 'key', keys: ['RETURN'] }, ctx(change)).effect
    expect(enter({ naming: true })).toBe('allow')
    for (const change of [{}, { naming: true, appKind: 'messenger' }, { naming: true, appKind: 'terminal' }, { naming: true, writingField: false }, { naming: true, approvalMode: 'ask' }] as const) expect(enter(change)).toBe('ask')
  })

  it('moves what was copied only when the request is to move', () => {
    const at = (saidNow: string): string => evaluateAction({ type: 'key', keys: ['cmd', 'option', 'v'] }, { approvalMode: 'risky-only', executionMode: 'drive', approved: new Set(), sessionApps: new Set(), sessionDomains: new Set(), secureFieldFocused: false, promptInjectionGuard: true, appKind: 'other', saidNow }).effect
    expect(at('이 파일들을 사진 폴더로 옮겨 줘')).toBe('allow')
    expect(at('Move these into Photos')).toBe('allow')
    expect(at('What is in this folder?')).toBe('ask')
  })
})

describe('a calculator', () => {
  const keys = ['AC', '1', '2', '3', '+', '=']
  const calculator = () => {
    let shown = ''
    const world: World = {
      elements: () => keys.map((label, at) => ({ role: 'Button', label, x: 100 + at * 100, y: 500, width: 80, height: 60, inPage: false, pressable: true, axHandle: `k${label}` })),
      look: () => shown,
      run: () => undefined,
      press: (handle) => {
        const key = handle.slice(1)
        shown = key === 'AC' ? '' : shown + key
      }
    }
    return { world, shown: () => shown }
  }
  const press = (...labels: string[]): Action[] => labels.map((label) => ({ type: 'click', x: 0, y: 0, element: keys.indexOf(label) + 1, label }) as Action)

  it('goes on after a key that changed nothing', async () => {
    const { world, shown } = calculator()
    const { asked } = await work(world, 'Add 1 and 2', [press('AC', '1', '+', '2', '=')], 'Calculator')
    expect(shown()).toBe('1+2=')
    expect(asked.length).toBeLessThanOrEqual(2)
  })

  it('looks once after a run of keys, not after each', async () => {
    const one = await work(calculator().world, 'Press 1', [press('1')], 'Calculator')
    const six = await work(calculator().world, 'Add 123 and 1', [press('1', '2', '3', '+', '1', '=')], 'Calculator')
    expect(six.pressed).toHaveLength(6)
    expect(six.looks - one.looks).toBeLessThanOrEqual(1)
  })

  it('does not list the number keys, unless typing did nothing', () => {
    const uiElements = ['AC', '1', '÷', '나누기', 'Equals', '=', '±'].map((label, at) => ({ id: at + 1, role: 'Button', label, x: 10, y: at * 20 }))
    const said = (typesSums: boolean): string => buildTurnUserPrompt({ userText: 'Divide 6 by 3', activeApp: { name: 'Calculator' }, guard: true, excludedApps: [], mode: 'drive', approvalMode: 'risky-only', uiElements, ...(typesSums ? { typesSums } : {}) } as never)
    expect(said(true)).toMatch(/#1 \[Button\] "AC"/)
    expect(said(true)).toMatch(/"±"/)
    expect(said(true)).not.toMatch(/\[Button\] "(?:1|÷|나누기|Equals|=)"/)
    expect(said(true)).toMatch(/type the sum instead/)
    expect(said(false)).toMatch(/#2 \[Button\] "1"/)
  })

  it('is not believed when the answer is not what it shows', () => {
    const request = '1,927.80은 부가세 19%가 포함된 금액이야. 부가세를 뺀 금액을 구해 줘'
    expect(notWhatItShows('부가세 19%를 제외한 금액은 1,620원입니다.', request, ['1927.8÷1.19 =', '1492.30'])).toBe(true)
    expect(notWhatItShows('부가세를 뺀 금액은 1,620원입니다.', request, ['1927.8÷1.19 =', '1,620'])).toBe(false)
    expect(notWhatItShows('About 5.33', '16 divided by 3', ['5.3333333333'])).toBe(false)
    expect(notWhatItShows('It is 53.33', '160 divided by 3', ['53.3333333333'])).toBe(false)
    expect(notWhatItShows('계산했습니다.', request, ['1492.30'])).toBe(false)
    expect(notWhatItShows('1,620입니다.', request, [])).toBe(false)
  })

  it('is told to type the sum, and may finish it with Return', () => {
    expect(appPlaybook('Calculator', 'darwin')).toMatch(/whole sum/)
    expect(appPlaybook('계산기', 'darwin')).toMatch(/whole sum/)
    expect(appPlaybook('Finder', 'darwin')).toMatch(/new folder/)
    const effect = (text: string, appKind: 'calculator' | 'other'): string => evaluateAction({ type: 'type', text, submit: true }, { approvalMode: 'risky-only', executionMode: 'drive', approved: new Set(), sessionApps: new Set(), sessionDomains: new Set(), secureFieldFocused: false, promptInjectionGuard: true, appKind }).effect
    expect(effect('3141.6/1.19', 'calculator')).toBe('allow')
    expect(effect('3141.6/1.19', 'other')).toBe('ask')
    expect(effect('hello', 'calculator')).toBe('ask')
  })
})

describe('what the brain worked out or cut short', () => {
  const page = (): World => {
    const did: string[] = []
    return { elements: () => [{ role: 'TextField', label: '주소', x: 300, y: 200, width: 300, height: 30, axHandle: 'h1' }, { role: 'Button', label: '저장', x: 300, y: 300, width: 80, height: 30 }], look: () => did.join('|'), run: (action) => void did.push(action.type) } as World
  }

  it('a wrong sum is put right in the note, told, and the request does not end on it', async () => {
    const request = '표에서 가장 많이 늘어난 도시를 찾아서 늘어난 수를 메모에 적고, 저장하고, 끝나면 알려 줘'
    const { asked } = await work(page(), request, [[{ type: 'type', text: '광주 4,707' }, { type: 'done', summary: '적었습니다.' }] as Action[], [{ type: 'done', summary: '고쳤습니다.' }]], 'Practice Lab', ['광주 12,436-7,829=4,707'])
    expect(asked.length).toBeGreaterThan(1)
    expect(asked[1]!.prompt).toContain('12,436-7,829 is 4,607, not 4,707')
    expect(asked[1]!.prompt).toContain('광주 12,436-7,829=4,607')
  })

  it('an address that runs into the date is held back once, with the date named', async () => {
    const request = '주문서에 적고 저장해 줘. 전주시 완산구 팔달로 7로 2027년 1월 17일에 받고 싶대.'
    const { asked, ran } = await work(page(), request, [[{ type: 'type', element: 1, text: '전주시 완산구 팔달로 7로 202' }] as Action[], [{ type: 'type', element: 1, text: '전주시 완산구 팔달로 7' }, { type: 'done', summary: '저장했습니다.' }] as Action[]])
    expect(asked[1]!.prompt).toContain('2027년 1월 17일')
    expect(ran.flatMap((one) => (one.type === 'type' ? [one.text] : []))).toEqual(['전주시 완산구 팔달로 7'])
  })
})
