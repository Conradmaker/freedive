import { describe, expect, it, vi } from 'vitest'
import type { EngineEvent } from '../../src/shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '../../src/shared/provider'
import { withMemory } from '../../src/main/core/memory'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { HAS_DEICTIC } from '../../src/main/core/prompt'
import { evaluateAction, isSystemAuthApp, type PolicyContext } from '../../src/main/core/safety-policy'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import {
  compileWorkflow,
  extractWorkflowParams,
  parseWorkflowCommand,
  WorkflowRegistry,
  workflowFromNote,
  workflowToNote
} from '../../src/main/core/workflows'

const DISPLAY = {
  id: 1,
  label: 'Main',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

function makeFrame(tag: string, at = 1000): ObservedFrame {
  return {
    mimeType: 'image/jpeg',
    dataBase64: Buffer.from(tag).toString('base64'),
    width: 1000,
    height: 1000,
    display: DISPLAY,
    capturedAt: at
  }
}

function mockProvider(handler: (req: ProviderRequest, call: number) => ProviderResponse): Provider {
  let calls = 0
  return {
    descriptor: {
      id: 'openai',
      label: 'Mock',
      kind: 'turn',
      transport: 'offline',
      description: 'mock',
      capabilities: {
        vision: true,
        voiceInput: false,
        voiceOutput: false,
        structuredOutput: true,
        streaming: false,
        tools: false,
        requiresApiKey: false,
        requiresCli: false
      }
    },
    async plan(req: ProviderRequest) {
      calls += 1
      return handler(req, calls)
    }
  }
}

function makePolicyCtx(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return {
    approvalMode: 'full-access',
    executionMode: 'drive',
    approved: new Set(),
    sessionApps: new Set(),
    sessionDomains: new Set(),
    secureFieldFocused: false,
    sensitiveTitle: false,
    promptInjectionGuard: true,
    ...overrides
  }
}

describe('Wave 2: Loop velocity, auth guard, workflows & deictic grounding', () => {
  it('blocks input actions in OS authentication and security dialogs (ADOPT_NEVER)', () => {
    expect(isSystemAuthApp({ name: 'SecurityAgent' })).toBe(true)
    expect(isSystemAuthApp({ name: 'CoreServicesUIAgent', title: 'Authentication' })).toBe(true)
    expect(isSystemAuthApp({ name: 'Keychain Access' })).toBe(true)
    expect(isSystemAuthApp({ name: 'CredentialUIBroker' })).toBe(true)
    expect(isSystemAuthApp({ name: 'Safari', title: 'Google' })).toBe(false)

    const ctx = makePolicyCtx({ systemAuthApp: true })
    expect(evaluateAction({ type: 'type', text: '1234' }, ctx).effect).toBe('block')
    expect(evaluateAction({ type: 'key', keys: ['enter'] }, ctx).effect).toBe('block')
    expect(evaluateAction({ type: 'click', x: 500, y: 500, label: 'Allow' }, ctx).effect).toBe('block')
    // Non-input observe/say actions remain allowed so the copilot can explain why it stopped.
    expect(evaluateAction({ type: 'say', text: 'Please authenticate manually.' }, ctx).effect).toBe('allow')
  })

  it('trips REFUSED_TURNS_LIMIT after 3 consecutive steps where all mutating actions are blocked', async () => {
    const events: EngineEvent[] = []
    let calls = 0
    const provider = mockProvider(() => {
      calls += 1
      return {
        providerId: 'openai',
        actions: [
          { type: 'type', text: 'secret' },
          // Even if the model tries to append done, blocked mutating action prevents confirmedDone.
          { type: 'done', summary: 'Tried typing' }
        ]
      }
    })
    const execute = vi.fn().mockResolvedValue({ ok: true })
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'mock', execute, releaseKeys: vi.fn().mockResolvedValue(undefined) },
        activeApp: () => ({ name: 'SecurityAgent' })
      },
      frames: {
        snapshot: vi.fn().mockResolvedValue(makeFrame('auth-dialog', 1000))
      },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        approvalMode: 'full-access',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: false
      }),
      emit: (ev) => events.push(ev),
      now: () => 1200,
      sleep: async () => undefined,
      maxSteps: 6
    })

    await orchestrator.sendText('Enter passcode')
    expect(calls).toBe(3)
    expect(execute).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'type' }), expect.anything())
    expect(events.some((e) => e.type === 'error' && e.code === 'stuck' && e.message.includes('3 consecutive'))).toBe(true)
  })

  it('pushes BACKGROUND_OPENED feedback after open-app succeeds in Background mode', async () => {
    const requests: ProviderRequest[] = []
    const provider = mockProvider((req, call) => {
      requests.push(req)
      if (call === 1) return { providerId: 'openai', actions: [{ type: 'open-app', app: 'Notes' }] }
      return { providerId: 'openai', actions: [{ type: 'done', summary: 'Opened Notes' }] }
    })
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'mock', execute: vi.fn().mockResolvedValue({ ok: true }), releaseKeys: vi.fn().mockResolvedValue(undefined) },
        inBackground: () => true,
        activeApp: () => ({ name: 'Safari' })
      },
      frames: {
        snapshot: vi.fn().mockResolvedValue(makeFrame('bg', 1000))
      },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        approvalMode: 'full-access',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: false,
        promptInjectionGuard: false
      }),
      emit: () => undefined,
      now: () => 1100,
      sleep: async () => undefined,
      maxSteps: 3
    })

    await orchestrator.sendText('Open Notes')
    expect(requests[1]?.prompt).toContain('Opened "Notes" while in Background mode')
  })

  it('deduplicates refocusTarget across chained key/type actions and re-checks after a click', async () => {
    const refocusTarget = vi.fn().mockResolvedValue(true)
    const provider = mockProvider(() => ({
      providerId: 'openai',
      actions: [
        { type: 'key', keys: ['cmd', 'a'] },
        { type: 'type', text: 'hello' },
        { type: 'key', keys: ['enter'] },
        // Click moves focus, so the key after it must call refocusTarget again!
        { type: 'click', x: 500, y: 500, label: 'Body' },
        { type: 'type', text: 'world' },
        { type: 'done', summary: 'Typed both' }
      ]
    }))
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'mock', execute: vi.fn().mockResolvedValue({ ok: true }), releaseKeys: vi.fn().mockResolvedValue(undefined) },
        activeApp: () => ({ name: 'Notes' }),
        refocusTarget
      },
      frames: {
        snapshot: vi.fn().mockResolvedValue(makeFrame('notes', 1000))
      },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        approvalMode: 'full-access',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: false
      }),
      emit: () => undefined,
      now: () => 1100,
      sleep: async () => undefined,
      maxSteps: 2
    })

    await orchestrator.sendText('Replace text and type world')
    // 4 key/type actions, but only 2 refocusTarget calls: before first key, and after the focus-moving click!
    expect(refocusTarget).toHaveBeenCalledTimes(2)
  })

  it('checks fast key/scroll post-checks at 60 ms first and caps adaptive settle to 2 looks after fast steps', async () => {
    const sleeps: number[] = []
    let snapIdx = 0
    const provider = mockProvider((_req, call) => {
      if (call === 1) return { providerId: 'openai', actions: [{ type: 'scroll', direction: 'down', amount: 3 }] }
      return { providerId: 'openai', actions: [{ type: 'done', summary: 'Scrolled' }] }
    })
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'mock', execute: vi.fn().mockResolvedValue({ ok: true }), releaseKeys: vi.fn().mockResolvedValue(undefined) },
        activeApp: () => ({ name: 'Safari' })
      },
      frames: {
        snapshot: vi.fn().mockImplementation(async () => {
          snapIdx += 1
          // Snap 1: initial; Snap 2: immediate post-check (same as 1); Snap 3: after 60ms wait (changed!);
          // Snaps 4..6: step 2 continuous animation (changed every time -> should stop after 2 settles, not 4!).
          if (snapIdx <= 2) return makeFrame('initial', 1000)
          return makeFrame(`frame-${snapIdx}`, 1000 + snapIdx * 50)
        }),
        diffFrames: vi.fn().mockImplementation(async (a: ObservedFrame, b: ObservedFrame) =>
          a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 15, changedRatio: 0.2 }
        )
      },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        approvalMode: 'full-access',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: false
      }),
      emit: () => undefined,
      now: () => 1200,
      sleep: async (ms) => {
        sleeps.push(ms)
      },
      maxSteps: 3
    })

    await orchestrator.sendText('scroll down and check')
    // Post-check verified on the 60ms check without ever waiting 120ms.
    expect(sleeps).toContain(60)
    expect(sleeps).not.toContain(120)
    // Adaptive settle capped at 2 looks (2 × 150ms) after the fast scroll step!
    expect(sleeps.filter((ms) => ms === 150)).toHaveLength(2)
  })

  it('parses, compiles, persists, and runs parameterized multi-step voice workflows through Orchestrator', async () => {
    expect(extractWorkflowParams(['Open {{app}}', 'Search {{query}} in {{app}}'])).toEqual(['app', 'query'])
    const reg = new WorkflowRegistry()
    const saved = reg.save('lookup', ['Open {{app}}', 'Search for {{topic}}'])
    expect(saved).not.toBeNull()

    const note = workflowToNote(saved!)
    expect(workflowFromNote(note)).toEqual(saved)
    expect(withMemory({ customInstructions: 'Be concise', memory: ['Prefer dark mode', note] })).toBe(
      'Be concise\nPrefer dark mode'
    )

    expect(compileWorkflow(saved!, { app: 'Safari' })).toEqual({ ok: false, missing: ['topic'] })
    const ok = compileWorkflow(saved!, { app: 'Safari', topic: 'TypeScript 6' })
    expect(ok.ok).toBe(true)
    if (ok.ok) expect(ok.goal).toContain('1. Open Safari 2. Search for TypeScript 6')

    expect(parseWorkflowCommand('워크플로우 데일리 저장: 슬랙 열기 다음 {{team}} 채널 열기')).toMatchObject({
      kind: 'save',
      name: '데일리',
      steps: ['슬랙 열기', '{{team}} 채널 열기']
    })

    // End-to-end save -> list -> run -> delete inside Orchestrator!
    const events: EngineEvent[] = []
    const seenGoals: string[] = []
    const remembered: string[] = []
    const provider = mockProvider((req) => {
      seenGoals.push(req.prompt)
      return { providerId: 'openai', actions: [{ type: 'done', summary: 'Workflow ran' }] }
    })
    const execute = vi.fn().mockResolvedValue({ ok: true })
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'mock', execute, releaseKeys: vi.fn().mockResolvedValue(undefined) },
        activeApp: () => ({ name: 'Slack' })
      },
      frames: { snapshot: vi.fn().mockResolvedValue(makeFrame('slack', 1000)) },
      remember: (n) => {
        remembered.push(n)
        return true
      },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        approvalMode: 'full-access',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: true,
        memory: remembered
      }),
      emit: (ev) => events.push(ev),
      now: () => 1100,
      sleep: async () => undefined
    })

    await orchestrator.sendText('save workflow standup: open Slack then type Morning {{team}}')
    expect(remembered.some((m) => m.startsWith('Workflow “standup”:'))).toBe(true)

    await orchestrator.sendText('list workflows')
    expect(events.some((e) => e.type === 'transcript' && e.role === 'assistant' && e.text.includes('standup (team)'))).toBe(true)

    await orchestrator.sendText('run workflow standup')
    expect(events.some((e) => e.type === 'transcript' && e.role === 'assistant' && e.text.includes('needs: team'))).toBe(true)

    // TASK-54: both steps are ones Freedive does itself, so they run in order with no model call.
    await orchestrator.sendText('run workflow standup with team=core')
    expect(seenGoals).toHaveLength(0)
    const ran = execute.mock.calls.map(([action]) => action as { type: string; app?: string; text?: string })
    expect(ran.filter((a) => a.type !== 'done').map((a) => a.app ?? a.text)).toEqual(['Slack', 'Morning core'])
    expect(events.some((e) => e.type === 'transcript' && e.role === 'assistant' && e.text.includes('Workflow “standup” done'))).toBe(true)

    // A step the model has to do still reaches it; the scroll after it runs with no model (TASK-55).
    await orchestrator.sendText('save workflow recap: summarize the open document then scroll down')
    const before = execute.mock.calls.length
    await orchestrator.sendText('run workflow recap')
    expect(seenGoals[0]).toContain('Now do only step 1. summarize the open document, then stop')
    expect(seenGoals[0]).not.toContain('scroll down')
    expect(seenGoals).toHaveLength(1)
    expect(execute.mock.calls.slice(before).some(([action]) => (action as { type: string }).type === 'scroll')).toBe(true)

    await orchestrator.sendText('delete workflow standup')
    expect(events.some((e) => e.type === 'transcript' && e.role === 'assistant' && e.text.includes('Deleted workflow'))).toBe(true)
  })

  it('injects Element directly under pointer into prompt when user speaks a deictic pronoun', async () => {
    expect(HAS_DEICTIC.test('click this')).toBe(true)
    expect(HAS_DEICTIC.test('이거 눌러줘')).toBe(true)
    expect(HAS_DEICTIC.test('open Safari')).toBe(false)

    const requests: ProviderRequest[] = []
    const provider = mockProvider((req) => {
      requests.push(req)
      return { providerId: 'openai', actions: [{ type: 'done', summary: 'Checked' }] }
    })
    const orchestrator = new Orchestrator({
      platform: {
        driver: {
          id: 'mock',
          execute: vi.fn().mockResolvedValue({ ok: true }),
          releaseKeys: vi.fn().mockResolvedValue(undefined),
          pointerPosition: () => ({ x: 500, y: 300 })
        },
        activeApp: () => ({ name: 'Mail' }),
        visibleElements: () => [
          { role: 'Button', label: 'Archive', x: 500, y: 300, width: 80, height: 32 },
          { role: 'Button', label: 'Reply', x: 100, y: 100, width: 80, height: 32 }
        ]
      },
      frames: { snapshot: vi.fn().mockResolvedValue(makeFrame('mail', 1000)) },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        approvalMode: 'full-access',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: false
      }),
      emit: () => undefined,
      now: () => 1100,
      sleep: async () => undefined
    })

    await orchestrator.sendText('이거 눌러줘')
    const mainRequests1 = requests.filter((r) => Boolean(r.frame))
    expect(mainRequests1[0]?.prompt).toContain('Element directly under user\'s pointer: #1 [Button] "Archive" @ (500, 300)')

    await orchestrator.sendText('Open settings')
    const mainRequests2 = requests.filter((r) => Boolean(r.frame))
    expect(mainRequests2[1]?.prompt).not.toContain('Element directly under user\'s pointer')
  })
})
