import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { MemoryFact } from '@shared/facts'
import type { Provider, ProviderRequest } from '@shared/provider'
import type { RunRecord } from '@shared/runs'
import { MemoryKeeper } from '../../src/main/core/memory-keeper'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-89: the engine and what it knows of the person. A request never waits for the memory; the memory waits for every request.
const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const fact = (text: string, cues: string[], does?: MemoryFact['does']): MemoryFact => ({ id: text, text, cues, from: 'said', at: 0, ...(does ? { does } : {}) })

function desk(options: { facts?: MemoryFact[]; runs?: RunRecord[]; kind?: 'turn' | 'cli'; note?: string; slow?: boolean } = {}) {
  let facts = options.facts ?? []
  const order: string[] = []
  const prompts: string[] = []
  const says: string[] = []
  const asides: ProviderRequest[] = []
  let let_go: (() => void) | undefined
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: options.kind ?? 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false } },
    plan: async (request) => {
      if (request.aside) {
        asides.push(request)
        order.push('memory asks')
        if (options.slow) await new Promise<void>((resolve) => { let_go = resolve; request.signal.addEventListener('abort', () => resolve(), { once: true }) })
        return { providerId: 'scripted', actions: [], rawText: options.note ?? '{"items":[]}' }
      }
      order.push('request asks')
      prompts.push(request.prompt)
      return { providerId: 'scripted', actions: [{ type: 'done', summary: 'All done' }] }
    }
  } as Provider
  const keeper = new MemoryKeeper({ enabled: () => true, facts: () => facts, save: (next) => { facts = next }, ask: (prompt, signal) => orchestrator.askQuietly(prompt, signal) }, 5)
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (_action: Action) => ({ ok: true }), releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Google Chrome', title: 'Start' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => [],
      refreshElements: async () => []
    },
    frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'f', width: 640, height: 640, capturedAt: Date.now(), display }), detailChange: async () => false, diffFrames: async () => ({ score: 0, changedRatio: 0 }) },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', ttsEnabled: false, learnNames: false }),
    memory: keeper,
    pastRuns: () => options.runs ?? [],
    emit: (event: EngineEvent) => { if (event.type === 'transcript' && event.role === 'assistant') says.push(event.text) },
    sleep: async () => undefined,
    maxSteps: 3
  })
  const idle = async (): Promise<void> => { while (orchestrator.working) await new Promise((done) => setTimeout(done, 1)) }
  const quiet = (): Promise<void> => new Promise((done) => setTimeout(done, 40))
  return { orchestrator, keeper, order, prompts, says, asides, idle, quiet, facts: () => facts, letGo: () => let_go?.() }
}

describe('beside the work', () => {
  it('looks at what was said only when the request is done', async () => {
    const { orchestrator, order, idle, quiet, facts } = desk({ note: JSON.stringify({ items: [{ n: 1, tells: '나 새우 알레르기 있는데', lasts: true, op: 'add', text: '새우 알레르기가 있다', for: ['음식'] }] }) })
    await orchestrator.sendText('나 새우 알레르기 있는데 근처에 갈 만한 식당 좀 골라줘')
    await idle()
    expect(order).toEqual(['request asks'])
    await quiet()
    expect(order).toEqual(['request asks', 'memory asks'])
    expect(facts().map((one) => one.text)).toEqual(['새우 알레르기가 있다'])
  })

  it('drops its own question for the next request', async () => {
    const { orchestrator, asides, idle, quiet, keeper } = desk({ slow: true })
    await orchestrator.sendText('나 새우 알레르기 있는데 근처에 갈 만한 식당 좀 골라줘')
    await idle()
    await quiet()
    expect(asides.length).toBe(1)
    await orchestrator.sendText('이번 주 일정이 어떻게 되는지 정리해 줄래')
    expect(asides[0]!.signal.aborted).toBe(true)
    expect(keeper.pending).toBe(1)
    await idle()
    keeper.close()
  })

  it('asks a command line brain nothing on the thread of the requests', async () => {
    const { orchestrator, asides, idle, quiet } = desk({ kind: 'cli' })
    await orchestrator.sendText('나 새우 알레르기 있는데 근처에 갈 만한 식당 좀 골라줘')
    await idle()
    await quiet()
    expect(asides).toEqual([])
  })

  it('answers a mere statement with no model', async () => {
    const { orchestrator, order, says, keeper } = desk()
    await orchestrator.sendText('나 넷플릭스 구독하고 있어')
    expect(says).toEqual(['기억해 둘게요.'])
    expect(order).toEqual([])
    expect(keeper.facts().map((one) => one.does?.where)).toEqual(['netflix'])
    keeper.close()
  })
})

describe('in a request', () => {
  it('what matters comes first, with the page to look on', async () => {
    const { orchestrator, prompts, idle } = desk({ facts: [fact('반려견 이름은 콩이', ['사료']), fact('지도는 네이버 지도로 본다', ['맛집', '근처'], { what: 'maps', where: 'navermap' })] })
    await orchestrator.sendText('회사 근처에서 저녁 먹을 만한 곳 좀 골라줘')
    await idle()
    const known = prompts[0]!.split('\n').filter((line) => /네이버 지도로|콩이/.test(line))
    expect(known[0]).toContain('open-app "https://map.naver.com/p/search/WORDS"')
    expect(known[1]).toContain('콩이')
  })

  it('the way that worked before is told', async () => {
    const step = (action: object): RunRecord['steps'][number] => ({ action: action as Action })
    const runs: RunRecord[] = [{ id: 'r', at: 0, ms: 5000, request: '연습 표에 지난주 매출 정리해 줘', end: 'verified', allowed: 0, refused: 0, apps: [], steps: [step({ type: 'open-app', app: '연습 표' }), step({ type: 'click', x: 1, y: 1, label: '새 시트' }), step({ type: 'type', text: '' })] }]
    const { orchestrator, prompts, idle } = desk({ runs })
    await orchestrator.sendText('연습 표에 이번달 지출 정리해 줘')
    await idle()
    expect(prompts[0]).toContain('open-app "연습 표"; click "새 시트"; type what this request asks for')
    expect(prompts.slice(1).some((prompt) => prompt.includes('새 시트'))).toBe(false)
  })
})
