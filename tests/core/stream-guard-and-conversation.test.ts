import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider, ProviderDescriptor } from '@shared/provider'
import { compatPresetFor } from '@shared/compat-presets'
import {
  ANTHROPIC_DESCRIPTOR,
  GEMINI_DESCRIPTOR,
  GEMINI_LIVE_DESCRIPTOR,
  OPENAI_COMPATIBLE_DESCRIPTOR,
  OPENAI_DESCRIPTOR
} from '@shared/provider-descriptors'
import { isScreenFreeFollowUp } from '../../src/main/core/conversation'
import { LivePlan } from '../../src/main/core/action-stream'
import { withMemory } from '../../src/main/core/memory'
import { historyText, Orchestrator, type InputDriver } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { StreamGuard } from '../../src/main/core/stream-guard'

describe('StreamGuard (Iter 32)', () => {
  it('deduplicates immediate duplicate click stutters while allowing repeated scrolls', () => {
    const guard = new StreamGuard()
    const click: Action = { type: 'click', x: 100, y: 200, label: 'Send' }
    const scroll: Action = { type: 'scroll', direction: 'down', amount: 3 }
    expect(guard.accept(click)).toBe(true)
    expect(guard.accept(click)).toBe(false)
    expect(guard.accept(scroll)).toBe(true)
    expect(guard.accept(scroll)).toBe(true)
  })

  it('reconciles LivePlan tail cleanly and refuses diverged suffix', () => {
    const live = new LivePlan()
    const c1: Action = { type: 'click', x: 10, y: 20 }
    const c2: Action = { type: 'click', x: 30, y: 40 }
    // Duplicate stutter in stream is dropped automatically by StreamGuard.
    live.push(`{"actions":[${JSON.stringify(c1)},${JSON.stringify(c1)}`)
    expect(live.actions).toEqual([c1])
    live.end([c1, c2])
    expect(live.actions).toEqual([c1, c2])
  })
})

describe('Screen-free conversational follow-ups (Iter 33)', () => {
  it('detects history follow-ups across languages and ignores screen-referencing prompts', () => {
    const history = [
      { role: 'user' as const, text: 'open settings' },
      { role: 'assistant' as const, text: 'Opened settings.' }
    ]
    expect(isScreenFreeFollowUp('why did you do that?', history)).toBe(true)
    expect(isScreenFreeFollowUp('방금 뭐 했어?', history)).toBe(true)
    expect(isScreenFreeFollowUp('왜 그렇게 했어?', history)).toBe(true)
    expect(isScreenFreeFollowUp('what did I just ask?', history)).toBe(true)
    expect(isScreenFreeFollowUp('why did you do that?', [])).toBe(false)
    expect(isScreenFreeFollowUp('what did you do on this screen?', history)).toBe(false)
    expect(isScreenFreeFollowUp('click the save button', history)).toBe(false)
  })

  it('skips screen capture and image upload on screen-free follow-up turn', async () => {
    let snapshots = 0
    const seenFrames: Array<boolean> = []
    const display: DisplaySnapshot = {
      id: 1,
      name: 'Main',
      bounds: { x: 0, y: 0, width: 1000, height: 1000 },
      workArea: { x: 0, y: 0, width: 1000, height: 1000 },
      scaleFactor: 1,
      primary: true
    }
    const descriptor: ProviderDescriptor = {
      id: 'conv-test',
      label: 'Conv Test',
      kind: 'turn',
      transport: 'offline',
      description: 'test',
      capabilities: {
        vision: true,
        streaming: true,
        voiceInput: false,
        voiceOutput: false,
        structuredOutput: true,
        tools: false,
        requiresApiKey: false,
        requiresCli: false
      }
    }
    const driver: InputDriver = {
      id: 'fake',
      execute: async () => ({ ok: true }),
      releaseKeys: async () => undefined
    }
    const provider: Provider = {
      descriptor,
      plan: async (req) => {
        seenFrames.push(Boolean(req.frame))
        return {
          providerId: 'conv-test',
          say: seenFrames.length === 1 ? 'Scrolled.' : 'I scrolled down because you asked.',
          actions:
            seenFrames.length === 1
              ? [{ type: 'scroll', direction: 'down', amount: 3 }, { type: 'done' }]
              : [{ type: 'done' }]
        }
      }
    }
    const orchestrator = new Orchestrator({
      platform: { driver, activeApp: () => ({ name: 'Safari' }), isSecureFieldFocused: () => false },
      frames: {
        snapshot: async () => {
          snapshots += 1
          return { mimeType: 'image/jpeg', dataBase64: 'AAA', width: 1000, height: 1000, display, capturedAt: Date.now() }
        }
      },
      getProvider: () => provider,
      settings: () => ({ ...DEFAULT_SETTINGS, mode: 'drive', providerId: 'conv-test', approvalMode: 'full-access', localCommands: false }),
      emit: () => undefined
    })

    await orchestrator.sendText('scroll down the page')
    const afterFirst = snapshots
    expect(afterFirst).toBeGreaterThanOrEqual(1)
    expect(seenFrames).toEqual([true])

    await orchestrator.sendText('why did you do that?')
    // Second turn is a pure conversational follow-up: ZERO extra snapshot, ZERO frame uploaded!
    expect(snapshots).toBe(afterFirst)
    expect(seenFrames).toEqual([true, false])
  })
})

describe('Provider descriptors, presets, history outcomes, and routine exclusion (Iter 30-31)', () => {
  it('marks streaming HTTP providers as streaming: true and Gemini Live with duplex model + voiceOutput', () => {
    expect(OPENAI_DESCRIPTOR.capabilities.streaming).toBe(true)
    expect(ANTHROPIC_DESCRIPTOR.capabilities.streaming).toBe(true)
    expect(GEMINI_DESCRIPTOR.capabilities.streaming).toBe(true)
    expect(OPENAI_COMPATIBLE_DESCRIPTOR.capabilities.streaming).toBe(true)
    expect(GEMINI_LIVE_DESCRIPTOR.capabilities.voiceOutput).toBe(true)
    expect(GEMINI_LIVE_DESCRIPTOR.models).toContain('gemini-live-duplex-1')
    expect(compatPresetFor('https://api.trustedrouter.ai/v1')?.id).toBe('trustedrouter')
  })

  it('excludes local routine notes from withMemory prompt injection', () => {
    expect(
      withMemory({
        customInstructions: 'Be brief',
        memory: ['Use Apple Mail', 'When I say “morning”, open Mail and Calendar']
      })
    ).toBe('Be brief\nUse Apple Mail')
  })

  it('includes failed/blocked/unverified outcomes in historyText when provided', () => {
    const line = historyText(
      'Tried clicking Save.',
      [{ type: 'click', x: 100, y: 200, label: 'Save' }],
      ['ok: click (post-check-unverified)', 'blocked: secure-field']
    )
    expect(line).toContain('Issues: ok: click (post-check-unverified); blocked: secure-field')
  })
})
