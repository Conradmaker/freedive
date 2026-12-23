import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { Provider } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-72: with a decision model connected, a brain with a key lost its own short question, and moved later than without one.

const display = { id: 1, name: 'D', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const names = ['Search', 'Popular', 'About']
const elements: ScreenElement[] = names.map((label, at) => ({ role: 'Link', label, x: 100 + at * 200, y: 100, width: 80, height: 20 }))

async function pick(options: { picks: string | null; confidence: number; brainPicks: string; kind?: 'turn' | 'cli' }) {
  const asked: string[] = []
  const clicked: string[] = []
  let shown = 'before'
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: options.kind ?? 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false } } as never,
    plan: async ({ turnId, signal }) => {
      const quick = turnId.endsWith('-pick')
      asked.push(quick ? 'short' : 'plan')
      if (quick) return { providerId: 'scripted', actions: [{ type: 'click', element: names.indexOf(options.brainPicks) + 1 } as never] }
      // The full plan takes its time, and is called off when a pick wins.
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 150)
        signal?.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true })
      })
      return { providerId: 'scripted', actions: [{ type: 'click', x: 500, y: 100, label: 'About' }, { type: 'done', summary: 'Done.' }] as Action[] }
    }
  }
  const orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (action: Action) => (action.type === 'click' && (clicked.push(action.label ?? ''), (shown = 'after')), { ok: true }), releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Practice', title: shown === 'after' ? 'Popular' : 'Practice' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => elements,
      refreshElements: async () => elements
    } as never,
    frames: {
      snapshot: async (): Promise<ObservedFrame> => ({ mimeType: 'image/jpeg', dataBase64: shown, width: 1000, height: 1000, display, capturedAt: Date.now() }),
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 60, changedRatio: 1 })
    },
    getProvider: () => provider,
    controlPicker: () => ({ id: 'decider', available: true, sureAt: 0.9, pick: async () => (options.picks === null ? null : { element: names.indexOf(options.picks) + 1, confidence: options.confidence }) }),
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', actionSpeed: 'fast', ttsEnabled: false, learnNames: false, localCommands: false }),
    emit: () => undefined,
    sleep: async () => undefined,
    maxSteps: 2
  })
  await orchestrator.sendText('show me what people downloaded most')
  return { asked, first: clicked[0] }
}

describe('a decision model beside a brain that has a key', () => {
  it('leaves the brain its own short answer when it is not sure or has no idea', async () => {
    for (const one of [{ picks: 'Popular', confidence: 0.72 }, { picks: null, confidence: 0 }]) {
      const { asked, first } = await pick({ ...one, brainPicks: 'Popular' })
      expect(first).toBe('Popular')
      expect(asked.filter((name) => name === 'short')).toHaveLength(1)
    }
  })

  it('is taken at once when it is sure', async () => {
    expect((await pick({ picks: 'Popular', confidence: 0.95, brainPicks: 'Search' })).first).toBe('Popular')
  })

  it('asks a subscription CLI nothing extra', async () => {
    const { asked, first } = await pick({ picks: 'Popular', confidence: 0.72, brainPicks: 'Popular', kind: 'cli' })
    expect(asked).not.toContain('short')
    expect(first).toBe('About')
  })
})
