import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { Provider } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { sanitizeFocusedField } from '../../src/main/platform/macos-ax'
import type { FocusedFieldInfo } from '../../src/main/platform/types'

// TASK-73, from pages that move, redraw or open something under the click (31 web controls in Chrome and WebKit).
const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const control = (label: string, more: Partial<ScreenElement> = {}): ScreenElement => ({ role: 'Button', label, x: 500, y: 500, width: 80, height: 30, axHandle: `h:${label}`, pressable: true, inPage: true, ...more })
const named = (label: string): Action => ({ type: 'click', x: 0, y: 0, label, byName: true })
const type = (text: string, more: object = {}): Action => ({ type: 'type', text, ...more }) as Action

interface Page {
  goal?: string
  controls: ScreenElement[]
  /** What the list reads once a control's place was asked for. */
  redrawn?: ScreenElement[]
  now?: { x: number; y: number } | 'gone' | null
  words?: { x: number; y: number }
  /** Where the cursor is, by how long ago the last click was. */
  field?: (sinceClick: number, clicks: number) => FocusedFieldInfo | null
  title?: (did: readonly string[]) => string
}

async function run(replies: Action[][], page: Page) {
  let view = page.controls
  let [frame, clock, clickedAt, clicks] = [0, 1_000_000, 0, 0]
  const did: string[] = []
  const prompts: string[] = []
  const rest = [...replies]
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      prompts.push(request.prompt)
      return { providerId: 'scripted', actions: rest.shift() ?? [{ type: 'done' }] }
    }
  }
  const field = (): FocusedFieldInfo | null => page.field?.(clock - clickedAt, clicks) ?? null
  const orchestrator: Orchestrator = new Orchestrator({
    now: () => clock,
    platform: {
      driver: {
        id: 'fake',
        execute: async (a) => {
          if (a.type === 'click') { did.push(`${a.label ?? ''}@${a.x},${a.y}`); clickedAt = clock; clicks += 1 }
          if (a.type === 'type') did.push(`type ${a.text} in ${field()?.label ?? 'nothing'}`)
          if (a.type === 'click' || a.type === 'type') frame += 1
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: 'Google Chrome', title: page.title?.(did) ?? 'Shop' }),
      refreshActiveApp: async () => ({ name: 'Google Chrome', title: page.title?.(did) ?? 'Shop' }),
      isSecureFieldFocused: () => false,
      focusedField: field,
      visibleElements: () => view,
      refreshElements: async () => view,
      readPageNames: async () => [],
      revealNamed: async () => false,
      placeNamed: async () => page.words ?? null,
      placeNow: async () => { if (page.redrawn) view = page.redrawn; return page.now ?? null }
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${frame}`, width: 640, height: 640, display, capturedAt: clock }),
      detailChange: async (a, b) => a.dataBase64 !== b.dataBase64,
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 40, changedRatio: 0.5, frameScore: 40, frameChangedRatio: 0.5 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', actionSpeed: 'balanced', ttsEnabled: false, learnNames: false }),
    emit: () => undefined,
    sleep: async (ms) => { clock += ms },
    maxSteps: 6
  })
  await orchestrator.sendText(page.goal ?? 'please do what this page needs next')
  return { did, prompts }
}

describe('a click goes where the control is now', () => {
  const add = control('장바구니 담기')

  it('follows one that was pushed down, and one that was drawn anew', async () => {
    expect((await run([[named('장바구니 담기')]], { controls: [add], now: { x: 500, y: 620 } })).did).toEqual(['장바구니 담기@500,620'])
    expect((await run([[named('장바구니 담기')]], { controls: [add], now: 'gone', redrawn: [{ ...add, y: 560, axHandle: 'h2' }] })).did).toEqual(['장바구니 담기@500,560'])
  })

  it('is not made when the control is gone, or two others could be meant', async () => {
    const two = [{ ...add, y: 300, axHandle: 'h2' }, { ...add, y: 700, axHandle: 'h3' }]
    for (const redrawn of [[], two]) {
      const { did, prompts } = await run([[named('장바구니 담기')]], { controls: [add], now: 'gone', redrawn })
      expect(did).toEqual([])
      expect(prompts[1]).toContain('no longer on screen')
    }
  })

  it('goes to the words in view before a list is opened to look for them', async () => {
    const picker = control('정렬', { role: 'PopUpButton', value: '추천순', y: 200 })
    expect((await run([[named('옵션 초기화')]], { controls: [picker], words: { x: 240, y: 120 } })).did).toEqual(['옵션 초기화@240,120'])
  })
})

describe('a search box that only opens the real one', () => {
  const box = control('상품 검색창', { role: 'TextField', y: 80 })
  const shut: FocusedFieldInfo = { role: 'TextField', editable: true, secure: false, readOnly: true, label: '상품 검색창' }
  const real: FocusedFieldInfo = { role: 'TextField', editable: true, secure: false, label: '검색어' }

  it('is typed into when the real one has the cursor, and is not clicked twice', async () => {
    const { did } = await run([[named('상품 검색창'), type('러그', { submit: true })]], { controls: [box], field: (since, clicks) => (clicks && since >= 350 ? real : clicks ? shut : null) })
    expect(did.slice(0, 2)).toEqual(['상품 검색창@500,80', 'type 러그 in 검색어'])
  })

  it('does not hold up a field that has the cursor already', async () => {
    const { did } = await run([[named('상품 검색창'), type('러그')]], { controls: [box], field: () => real })
    expect(did).toEqual(['상품 검색창@500,80', 'type 러그 in 검색어'])
  })

  it('is known by what the helper says of it', () => {
    expect(sanitizeFocusedField({ role: 'TextField', editable: true, secure: false, readOnly: true })).toMatchObject({ readOnly: true })
    expect(sanitizeFocusedField({ role: 'TextField', editable: true, secure: false })).not.toHaveProperty('readOnly')
  })
})

describe('the same words with Return into the same field', () => {
  const field = control('검색', { role: 'TextField', y: 80 })
  const again = (): Action[] => [type('러그', { submit: true, element: 1 })]
  const cursor = (): FocusedFieldInfo => ({ role: 'TextField', editable: true, secure: false, label: '검색' })
  const typed = (did: string[]): number => did.filter((one) => one.startsWith('type')).length

  it('are typed twice at most while the page stays the same, and the model is told', async () => {
    const { did, prompts } = await run([again(), again(), again()], { controls: [field], field: cursor })
    expect(typed(did)).toBe(2)
    expect(prompts.some((prompt) => prompt.includes('typed those very words there with Return twice'))).toBe(true)
    expect(prompts.some((prompt) => prompt.includes('was never typed'))).toBe(false)
  })

  it('are not searched for again on the page of their results: fewer words may find it (TASK-85)', async () => {
    const { did, prompts } = await run([again(), again()], { controls: [field], field: cursor, title: (so) => (typed([...so]) > 0 ? '러그 검색 결과 - Shop' : 'Shop') })
    expect(typed(did)).toBe(1)
    expect(prompts.some((prompt) => prompt.includes('search with fewer words'))).toBe(true)
  })

  it('are typed as often as was asked, or on each new page', async () => {
    expect(typed((await run([again(), again(), again()], { goal: '러그를 세 번 입력해줘', controls: [field], field: cursor })).did)).toBe(3)
    let page = 0
    expect(typed((await run([again(), again(), again()], { controls: [field], field: cursor, title: () => `Page ${(page += 1)}` })).did)).toBe(3)
  })
})
