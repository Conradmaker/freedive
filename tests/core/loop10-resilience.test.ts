import { describe, expect, it, vi } from 'vitest'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest } from '@shared/provider'
import { PROVIDER_DESCRIPTORS } from '@shared/provider-descriptors'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const DESC = PROVIDER_DESCRIPTORS.find((d) => d.id === 'openai')!

function makeFrame(tag = 'same-frame'): ObservedFrame {
  return {
    mimeType: 'image/jpeg',
    dataBase64: Buffer.from(tag).toString('base64'),
    width: 1280,
    height: 800,
    capturedAt: Date.now(),
    display: {
      id: 1,
      name: 'Display 1',
      bounds: { x: 0, y: 0, width: 1280, height: 800 },
      workArea: { x: 0, y: 0, width: 1280, height: 760 },
      scaleFactor: 1,
      primary: true
    }
  }
}

describe('Loop 10: multi-step step ledger & 3-no-change circuit breaker', () => {
  it('passes completed step summaries into step 2 prompt ledger', async () => {
    const prompts: string[] = []
    let callCount = 0
    const provider: Provider = {
      descriptor: DESC,
      plan: async (req: ProviderRequest) => {
        prompts.push(req.prompt)
        callCount += 1
        if (callCount === 1) {
          return { providerId: 'openai', actions: [{ type: 'click', x: 200, y: 300 }] }
        }
        return { providerId: 'openai', actions: [{ type: 'done', summary: 'All set' }] }
      }
    }
    const events: EngineEvent[] = []
    let snap = 0
    const orchestrator = new Orchestrator({
      platform: {
        driver: {
          id: 'test',
          execute: async () => ({ ok: true }),
          releaseKeys: async () => undefined
        }
      },
      frames: {
        snapshot: async () => makeFrame(`frame-${++snap}`),
        diffFrames: async (a, b) => {
          const changed = a.dataBase64 !== b.dataBase64
          return { changed, score: changed ? 0.25 : 0, changedRatio: changed ? 0.25 : 0 }
        }
      },
      getProvider: () => provider,
      settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'openai', mode: 'drive', approvalMode: 'full-access' }),
      emit: (event) => events.push(event),
      sleep: async () => undefined,
      maxSteps: () => 5
    })
    await orchestrator.startSession({ mode: 'drive' })
    await orchestrator.sendText('Submit form')
    expect(prompts).toHaveLength(2)
    expect(prompts[1]).toContain('Steps completed so far:')
    expect(prompts[1]).toContain('Step 1: ok: click')
    expect(events.some((e) => e.type === 'session.done' && e.summary === 'All set')).toBe(true)
  })

  it('says the step limit stopped it, not the last step narration', async () => {
    const provider: Provider = {
      descriptor: DESC,
      plan: async () => ({ providerId: 'openai', say: 'Scrolling down', actions: [{ type: 'scroll', direction: 'down', amount: 3 }] })
    }
    const events: EngineEvent[] = []
    let snap = 0
    const orchestrator = new Orchestrator({
      platform: { driver: { id: 'test', execute: async () => ({ ok: true }), releaseKeys: async () => undefined } },
      frames: {
        snapshot: async () => makeFrame(`frame-${++snap}`),
        diffFrames: async () => ({ changed: true, score: 0.25, changedRatio: 0.25 })
      },
      getProvider: () => provider,
      settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'openai', mode: 'drive', approvalMode: 'full-access' }),
      emit: (event) => events.push(event),
      sleep: async () => undefined,
      maxSteps: () => 2
    })
    await orchestrator.startSession({ mode: 'drive' })
    await orchestrator.sendText('Find the pricing table')
    const done = events.find((e) => e.type === 'session.done')
    expect(done && done.type === 'session.done' && [done.summary, done.verification]).toEqual([
      'Stopped after reaching the 2-step limit.',
      'stopped'
    ])
  })

  it('trips circuit breaker after 3 consecutive mutating steps with no visible screen change', async () => {
    let step = 0
    const planSpy = vi.fn(async () => {
      step += 1
      return { providerId: 'openai', actions: [{ type: 'click' as const, x: 100 + step * 50, y: 200 }] }
    })
    const provider: Provider = {
      descriptor: DESC,
      plan: planSpy
    }
    const events: EngineEvent[] = []
    const orchestrator = new Orchestrator({
      platform: {
        driver: {
          id: 'test',
          execute: async () => ({ ok: true }),
          releaseKeys: async () => undefined
        }
      },
      frames: {
        snapshot: async () => makeFrame('unchanged-screen'),
        diffFrames: async () => ({ changed: false, score: 0, changedRatio: 0 })
      },
      getProvider: () => provider,
      settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'openai', mode: 'drive', approvalMode: 'full-access' }),
      emit: (event) => events.push(event),
      sleep: async () => undefined,
      maxSteps: () => 10
    })
    await orchestrator.startSession({ mode: 'drive' })
    await orchestrator.sendText('Click the dead button')
    expect(planSpy).toHaveBeenCalledTimes(3)
    expect(events.some((e) => e.type === 'error' && e.code === 'stuck')).toBe(true)
    // It stopped before finishing, so the verdict says so rather than "done but unchecked".
    expect(events.some((e) => e.type === 'session.done' && e.verification === 'stopped')).toBe(true)
  })

  it('stops after 3 failed steps in a row', async () => {
    let step = 0
    const planSpy = vi.fn(async () => {
      step += 1
      return { providerId: 'openai', actions: [{ type: 'click' as const, x: 100 + step * 50, y: 200 }] }
    })
    const events: EngineEvent[] = []
    let snap = 0
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'test', execute: async () => ({ ok: false, detail: 'no target' }), releaseKeys: async () => undefined }
      },
      frames: {
        snapshot: async () => makeFrame(`frame-${++snap}`),
        diffFrames: async () => ({ changed: true, score: 0.25, changedRatio: 0.25 })
      },
      getProvider: () => ({ descriptor: DESC, plan: planSpy }),
      settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'openai', mode: 'drive', approvalMode: 'full-access' }),
      emit: (event) => events.push(event),
      sleep: async () => undefined,
      maxSteps: () => 10
    })
    await orchestrator.startSession({ mode: 'drive' })
    await orchestrator.sendText('Click the missing button')
    expect(planSpy).toHaveBeenCalledTimes(3)
    expect(events.some((e) => e.type === 'error' && e.code === 'stuck')).toBe(true)
    expect(events.find((e) => e.type === 'session.done')).toMatchObject({ summary: 'Stopped after 3 failed steps in a row.', verification: 'stopped' })
  })
})
