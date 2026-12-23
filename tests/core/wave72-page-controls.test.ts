import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator } from '../../src/main/core/orchestrator'
import type { PageName } from '../../src/main/core/page-names'
import { assessAction } from '../../src/main/core/risk'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-72, from 26 kinds of web control pressed in a real Chrome: 20 were reached at first. These hold the ones the engine lost.
const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const control = (label: string, more: Partial<ScreenElement> = {}): ScreenElement => ({ role: 'Button', label, x: 500, y: 500, width: 80, height: 30, axHandle: `h:${label}`, pressable: true, ...more })
const named = (label: string): Action => ({ type: 'click', x: 0, y: 0, label, byName: true })

interface Page {
  inView?: ScreenElement[]
  below?: ScreenElement[]
  names?: PageName[]
  /** Where plain words stand, at each time of asking. */
  words?: Array<{ x: number; y: number } | null>
  /** The picture changes with each click, and while a card is up when this is set. */
  changesUnderCard?: boolean
}

async function run(replies: Action[][], page: Page = {}) {
  let view = page.inView ?? [control('정렬')]
  let frame = 0
  const did: string[] = []
  const revealed: string[] = []
  const cards: string[] = []
  const prompts: string[] = []
  const words = [...(page.words ?? [])]
  const rest = [...replies]
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      prompts.push(request.prompt)
      return { providerId: 'scripted', actions: rest.shift() ?? [{ type: 'done' }] }
    }
  }
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (a) => { if (a.type === 'click') { did.push(`${a.label ?? ''}@${a.x},${a.y}`); frame += 1 } return { ok: true } }, releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Google Chrome', title: 'Shop' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => view,
      refreshElements: async () => view,
      readPageNames: async () => page.names ?? [],
      placeNamed: async () => words.shift() ?? null,
      revealNamed: async (label) => {
        revealed.push(label)
        const found = (page.below ?? []).find((one) => one.label === label)
        if (found) view = [...view, found]
        return Boolean(found)
      }
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${frame}`, width: 640, height: 640, display, capturedAt: Date.now() }),
      detailChange: async (a, b) => a.dataBase64 !== b.dataBase64,
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 40, changedRatio: 0.5, frameScore: 40, frameChangedRatio: 0.5 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', actionSpeed: 'balanced', ttsEnabled: false, learnNames: false }),
    emit: (event: EngineEvent) => {
      if (event.type !== 'approval.request') return
      const action = event.request.action
      cards.push('label' in action ? String(action.label) : action.type)
      setTimeout(() => {
        if (page.changesUnderCard) frame += 1
        orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' })
      }, 5)
    },
    sleep: async () => undefined,
    maxSteps: 4
  })
  await orchestrator.sendText('please do what this page needs next')
  return { did, revealed, cards, prompts }
}

describe('words that are no control', () => {
  it('are clicked after their own card when they stand where the card said', async () => {
    const { did, cards } = await run([[named('설정 초기화'), { type: 'done' }]], { words: [{ x: 240, y: 120 }, { x: 240, y: 121 }] })
    expect(cards).toEqual(['설정 초기화'])
    expect(did).toEqual(['설정 초기화@240,120'])
  })

  it('are left alone when they moved or went away while the card was up', async () => {
    for (const after of [{ x: 240, y: 400 }, null]) {
      const { did, prompts } = await run([[named('설정 초기화')], [{ type: 'done' }]], { words: [{ x: 240, y: 120 }, after] })
      expect(did).toEqual([])
      expect(prompts[1]).toContain('disappeared while waiting for approval')
    }
  })
})

describe('out of view on the page', () => {
  it('a box to tick is scrolled to like any other control, and still asked about', async () => {
    const terms = control('약관 모두 동의', { role: 'CheckBox', y: 700 })
    const { did, revealed, cards } = await run([[named('약관 모두 동의'), { type: 'done' }]], { below: [terms], names: [{ label: '약관 모두 동의', role: 'CheckBox' }] })
    expect([revealed, cards]).toEqual([['약관 모두 동의'], ['약관 모두 동의']])
    expect(did).toEqual(['약관 모두 동의@500,700'])
  })

  it('what is hard to take back is brought into view and not clicked: the brain looks first', async () => {
    const { did, revealed, cards, prompts } = await run([[named('계정 삭제')], [{ type: 'done' }]], { below: [control('계정 삭제', { y: 800 })], names: [{ label: '계정 삭제', role: 'Button' }] })
    expect(revealed).toEqual(['계정 삭제'])
    expect([did, cards]).toEqual([[], []])
    expect(prompts[1]).toContain('scrolled into view and not clicked')
  })
})

describe('an approved click after another one in the same reply', () => {
  const page = { inView: [control('색상 고르기', { y: 300 }), control('주문 확인하기', { y: 600 })] }

  it('is compared with the screen the card stood on, not with the one before the first click', async () => {
    const { did, cards } = await run([[named('색상 고르기'), named('주문 확인하기'), { type: 'done' }]], page)
    expect(cards).toEqual(['주문 확인하기'])
    expect(did).toEqual(['색상 고르기@500,300', '주문 확인하기@500,600'])
  })

  it('is still refused when the screen changed under the card', async () => {
    const { did } = await run([[named('색상 고르기'), named('주문 확인하기')], [{ type: 'done' }]], { ...page, changesUnderCard: true })
    expect(did).toEqual(['색상 고르기@500,300'])
  })
})

describe('pages about money', () => {
  const risk = (label: string): string => assessAction({ type: 'click', x: 1, y: 1, label }).risk
  it('open without a card; paying keeps its card', () => {
    for (const label of ['결제 수단 바꾸기', '구매 내역', '주문 내역 보기', 'Payment methods', 'View order history', '支払い方法', '支付方式']) expect(risk(label), label).toBe('safe')
    for (const label of ['결제하기', '바로 구매', '구매 확정', '주문 확인하기', '결제', 'Pay now', 'Place order', 'Confirm payment']) expect(risk(label), label).toBe('destructive')
    for (const label of ['결제 정보 전송', '송금', 'Purchase and send', '제출']) expect(risk(label), label).not.toBe('safe')
  })
})
