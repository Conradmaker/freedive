import { describe, expect, it, vi } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderDescriptor, ProviderRequest, ProviderResponse } from '@shared/provider'
import { DemoProvider } from '../../src/main/core/demo-provider'
import { sanitizeEventForLog } from '../../src/main/core/event-log'
import {
  Orchestrator,
  type OrchestratorDeps,
  type DispatchContext,
  type DispatchResult,
  type FrameSource,
  type InputDriver,
  type PlatformAdapter
} from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const display: DisplaySnapshot = {
  id: 1,
  name: 'Test Display',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

class FakeDriver implements InputDriver {
  readonly id = 'fake'
  executed: Array<{ action: Action; dryRun: boolean }> = []
  releaseCalls = 0
  delayMs = 0
  anchorAfter = true

  async execute(action: Action, ctx: DispatchContext): Promise<DispatchResult> {
    if (this.anchorAfter) ctx.onAnchor({ x: 10, y: 10 })
    if (this.delayMs > 0) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, this.delayMs)
        ctx.signal.addEventListener('abort', () => {
          clearTimeout(timer)
          resolve()
        })
      })
    }
    this.executed.push({ action, dryRun: ctx.dryRun })
    return { ok: true, detail: ctx.dryRun ? 'dry-run' : 'executed' }
  }

  async releaseKeys(): Promise<void> {
    this.releaseCalls += 1
  }
}

class ScriptedProvider implements Provider {
  readonly descriptor: ProviderDescriptor = {
    id: 'scripted',
    label: 'Scripted',
    kind: 'turn',
    transport: 'offline',
    description: 'test provider',
    capabilities: {
      vision: false,
      streaming: false,
      voiceInput: false,
      voiceOutput: false,
      structuredOutput: true,
      tools: false,
      requiresApiKey: false,
      requiresCli: false
    }
  }
  planCalls = 0
  lastRequest?: ProviderRequest

  constructor(private readonly handler: (request: ProviderRequest) => Promise<ProviderResponse> | ProviderResponse) {}

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    this.planCalls += 1
    this.lastRequest = request
    return this.handler(request)
  }
}

interface HarnessOptions {
  beforeStep?: OrchestratorDeps['beforeStep']
  settings?: Partial<FreediveSettings>
  provider?: Provider
  secureField?: boolean
  checkField?: () => Promise<boolean>
  driver?: FakeDriver
  speak?: (text: string, signal: AbortSignal) => void | Promise<void>
  stopSpeaking?: () => void | Promise<void>
  startNow?: number
  earlyStart?: boolean
}

function makeHarness(options: HarnessOptions = {}) {
  const driver = options.driver ?? new FakeDriver()
  const demo = new DemoProvider()
  const provider = options.provider ?? demo
  const events: EngineEvent[] = []
  let settings: FreediveSettings = {
    ...DEFAULT_SETTINGS,
    providerId: provider.descriptor.id,
    localCommands: false,
    ...options.settings
  }
  let nowValue = options.startNow ?? 1000
  const frames: FrameSource = {
    snapshot: async () => ({
      mimeType: 'image/jpeg',
      dataBase64: 'AAAA',
      width: 640,
      height: 400,
      display,
      capturedAt: nowValue
    })
  }
  let driverRef = driver
  const platform: PlatformAdapter = {
    get driver() {
      return driverRef
    },
    activeApp: () => ({ name: 'Mail', title: 'Inbox' }),
    isSecureFieldFocused: options.checkField ?? (() => options.secureField ?? false)
  }
  const orchestrator = new Orchestrator({
    beforeStep: options.beforeStep,
    earlyStart: () => options.earlyStart ?? false,
    platform,
    frames,
    getProvider: () => provider,
    settings: () => settings,
    emit: (event) => events.push(event),
    speak: options.speak,
    stopSpeaking: options.stopSpeaking,
    now: () => nowValue,
    sleep: async (ms, signal) => {
      if (signal.aborted) return
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, Math.min(ms, 5))
        signal.addEventListener('abort', () => {
          clearTimeout(timer)
          resolve()
        })
      })
    },
    newId: (() => {
      let n = 0
      return (prefix: string) => `${prefix}-${++n}`
    })()
  })
  return {
    orchestrator,
    frames,
    driver,
    demo,
    events,
    get settings() {
      return settings
    },
    updateSettings(patch: Partial<FreediveSettings>) {
      settings = { ...settings, ...patch }
    },
    advance(ms: number) {
      nowValue += ms
    },
    setDriver(next: FakeDriver) {
      driverRef = next
    }
  }
}

function approvals(events: EngineEvent[]) {
  return events.filter(
    (e): e is Extract<EngineEvent, { type: 'approval.request' }> => e.type === 'approval.request'
  )
}

function actionEvents(events: EngineEvent[]) {
  return events.filter(
    (e): e is Extract<EngineEvent, { type: 'action' }> => e.type === 'action'
  )
}

async function waitFor(check: () => boolean, timeout = 1500): Promise<void> {
  await vi.waitFor(() => {
    if (!check()) throw new Error('condition not met yet')
  }, { timeout, interval: 2 })
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('Local drafts from MCP', () => {
  const draft = { text: 'wait 100 ms', mode: 'dry-run', approvalMode: 'risky-only' } as const

  it('waits for a final Windows command before sending the first wheel event', async () => {
    const beforeStep = vi.fn(async () => () => true)
    const h = makeHarness({
      settings: { mode: 'drive', localCommands: true, approvalMode: 'risky-only' },
      earlyStart: true, beforeStep
    })
    await h.orchestrator.startSession()
    h.orchestrator.setListening(true)
    await h.orchestrator.handlePartialTranscript('scroll down')
    expect(h.driver.executed).toEqual([])
    h.orchestrator.setListening(false)
    await h.orchestrator.sendText('scroll down')
    expect(beforeStep).toHaveBeenCalledOnce()
    expect(h.driver.executed).toHaveLength(1)
  })

  it('uses the primary display and selected window for a regular local Drive click', async () => {
    const target = () => true
    const h = makeHarness({
      settings: { mode: 'drive', localCommands: true, approvalMode: 'risky-only' },
      beforeStep: async () => target
    })
    h.frames.primaryDisplay = () => display
    const execute = vi.spyOn(h.driver, 'execute')
    await h.orchestrator.sendText('click 500 500')
    expect(execute).toHaveBeenCalledWith({ type: 'click', x: 500, y: 500 }, expect.objectContaining({ display, targetActive: target }))
  })

  it('stops regular Drive before unguarded input', async () => {
    const h = makeHarness({
      settings: { mode: 'drive', localCommands: true, approvalMode: 'risky-only' },
      beforeStep: async () => undefined
    })
    await h.orchestrator.sendText('scroll down 1')
    expect(h.driver.executed).toEqual([])
    expect(actionEvents(h.events).at(-1)?.status).toBe('skipped')
  })

  it.each([true, false])('drops a post-action observation that settles after Esc (success=%s)', async success => {
    let resolve!: () => void
    const delay = new Promise<void>(done => { resolve = done })
    const h = makeHarness({ settings: { mode: 'drive', localCommands: true, approvalMode: 'risky-only' } })
    const capture = vi.spyOn(h.frames, 'snapshot').mockImplementation(async () => {
      await delay
      if (!success) throw new Error('capture ended')
      return null
    })
    const run = h.orchestrator.sendText('scroll down 1')
    await waitFor(() => capture.mock.calls.length === 1)
    await h.orchestrator.stop('escape')
    const id = await h.orchestrator.startSession()
    const count = h.events.length
    resolve()
    await run
    expect(h.orchestrator.currentSessionId).toBe(id)
    expect(h.orchestrator.currentPhase).toBe('idle')
    expect(h.events.slice(count)).toEqual([])
  })

  it('serializes a replacement session behind stop and releases the old session only once', async () => {
    let finish!: () => void
    const speech = new Promise<void>(resolve => { finish = resolve })
    const { orchestrator, driver, events } = makeHarness({ stopSpeaking: () => speech })
    const previous = await orchestrator.startSession()
    const a = orchestrator.stop('escape')
    const b = orchestrator.stop('user')
    const replacement = orchestrator.startSession()
    finish()
    const [, , next] = await Promise.all([a, b, replacement])
    expect(next).not.toBe(previous)
    expect(orchestrator.currentSessionId).toBe(next)
    expect(driver.releaseCalls).toBe(1)
    expect(events.filter(event => event.type === 'session.done')).toHaveLength(1)
  })

  it('checks the session budget again after the user chooses the target', async () => {
    const h = makeHarness({
      settings: { localCommands: true, mode: 'drive', sessionBudgetMinutes: 1, approvalMode: 'risky-only' },
      beforeStep: async () => { h.advance(61_000); return () => true }
    })
    expect(await h.orchestrator.sendProposal({ ...draft, mode: 'drive', text: ['scroll up', 'wait 2'] })).toBe(true)
    await waitFor(() => h.orchestrator.currentPhase === 'done')
    expect(h.driver.executed).toEqual([])
    expect(actionEvents(h.events).filter(e => e.status === 'skipped')).toHaveLength(2)
  })

  it('skips the click when the main display changes between preview and F8', async () => {
    let changed = false
    const h = makeHarness({
      settings: { localCommands: true, mode: 'drive', approvalMode: 'risky-only' },
      beforeStep: async () => { changed = true; return () => true }
    })
    h.frames.primaryDisplay = () => ({ ...display, scaleFactor: changed ? 2 : 1 })
    expect(await h.orchestrator.sendProposal({ ...draft, mode: 'drive', text: 'click 500 500' })).toBe(true)
    await waitFor(() => h.orchestrator.currentPhase === 'done')
    expect(h.driver.executed).toEqual([])
    expect(actionEvents(h.events).at(-1)?.detail).toMatch(/display/i)
  })

  it('does not partially run a sequence containing a malformed or non-navigation command', async () => {
    const { orchestrator, events, driver } = makeHarness({
      settings: { localCommands: true, mode: 'dry-run', approvalMode: 'risky-only' }
    })
    for (const text of [['scroll up', 'type text'], ['wait 1', 'open Calculator'], Array(9).fill('scroll up')]) {
      expect(await orchestrator.sendProposal({ ...draft, text })).toBe(false)
    }
    expect(events).toEqual([])
    expect(driver.executed).toEqual([])
  })

  it.each(['result', 'exception', 'cancel'] as const)('stops a sequence on %s and records each terminal state once', async kind => {
    const { orchestrator, events, driver } = makeHarness({
      settings: { localCommands: true, mode: 'dry-run', approvalMode: 'risky-only' }
    })
    const execute = vi.spyOn(driver, 'execute').mockResolvedValueOnce({ ok: true }).mockImplementationOnce(async () => {
      if (kind === 'exception') throw new Error('Unavailable')
      if (kind === 'cancel') await orchestrator.stop('escape')
      return { ok: false }
    })
    const text = ['scroll down', 'wait 5', 'scroll up']
    expect(await orchestrator.sendProposal({ ...draft, text })).toBe(true)
    const terminal = () => actionEvents(events).filter(e => ['done', 'error', 'skipped'].includes(e.status))
    await waitFor(() => terminal().length >= 3)
    expect(execute).toHaveBeenCalledTimes(2)
    expect(terminal().map(e => e.status)).toEqual(['done', kind === 'cancel' ? 'skipped' : 'error', 'skipped'])
    expect(new Set(terminal().map(e => e.actionId)).size).toBe(3)
    expect(events).not.toContainEqual(expect.objectContaining({ type: 'session.done', summary: 'Task finished.' }))
  })

  it('never reuses a prior frame for a local MCP approval', async () => {
    const h = makeHarness({ settings: { localCommands: true, mode: 'drive', approvalMode: 'ask' } })
    h.frames.cropPreview = vi.fn(async () => ({ dataUrl: 'data:image/png;base64,OLD', width: 20, height: 20 }))
    const input = { text: 'type local text', mode: 'drive', approvalMode: 'ask' } as const
    expect(await h.orchestrator.sendProposal(input)).toBe(true)
    await waitFor(() => approvals(h.events).length === 1)
    const request = approvals(h.events)[0]!.request
    h.orchestrator.respondToApproval({ requestId: request.id, allow: false })
    await waitFor(() => h.orchestrator.currentPhase === 'done')
    expect(h.frames.cropPreview).not.toHaveBeenCalled()
    expect(request.targetCrop).toBeUndefined()
    expect(h.driver.executed).toEqual([])
  })

  it('does not let a late local field check replace a newer approval', async () => {
    let finish!: (secure: boolean) => void
    const h = makeHarness({
      settings: { localCommands: true, mode: 'drive', approvalMode: 'ask' },
      checkField: vi.fn().mockImplementationOnce(() => new Promise<boolean>(resolve => { finish = resolve }))
        .mockResolvedValue(false)
    })
    const input = { text: 'type first', mode: 'drive', approvalMode: 'ask' } as const
    expect(await h.orchestrator.sendProposal(input)).toBe(true)
    await waitFor(() => Boolean(finish))
    await h.orchestrator.stop('escape')
    expect(await h.orchestrator.sendProposal({ ...input, text: 'type second' })).toBe(true)
    await waitFor(() => approvals(h.events).length === 1)
    const active = approvals(h.events)[0]!.request
    finish(false)
    await sleep(5)
    expect(approvals(h.events)).toHaveLength(1)
    h.orchestrator.respondToApproval({ requestId: active.id, allow: false })
    await waitFor(() => h.orchestrator.currentPhase === 'done')
    expect(h.driver.executed).toEqual([])
  })

  it('discards a pending approval when Stop wins the preview race', async () => {
    const provider = new ScriptedProvider(() => ({ providerId: 'scripted', actions: [{ type: 'type', text: 'example-private-text' }] }))
    const h = makeHarness({ provider, settings: { approvalMode: 'ask' } })
    let complete!: (result: null) => void
    h.frames.cropPreview = vi.fn(() => new Promise<null>(resolve => { complete = resolve }))
    const turn = h.orchestrator.sendText('write the text')
    await waitFor(() => Boolean(complete))
    await h.orchestrator.stop('escape')
    complete(null)
    await Promise.resolve()
    expect(approvals(h.events)).toEqual([])
    expect(h.orchestrator.currentPhase).toBe('idle')
    await turn
    expect(h.driver.executed).toEqual([])
  })

  it('shows a provider preview only in the approval UI, outside the event log', async () => {
    const provider = new ScriptedProvider(() => ({ providerId: 'scripted', actions: [{ type: 'type', text: 'example-private-text' }] }))
    const h = makeHarness({ provider, settings: { approvalMode: 'ask' } })
    const crop = { dataUrl: 'data:image/png;base64,TEST', width: 20, height: 20 }
    h.frames.cropPreview = async () => crop
    const turn = h.orchestrator.sendText('write the text')
    await waitFor(() => approvals(h.events).length === 1)
    const request = approvals(h.events)[0]!.request
    h.orchestrator.respondToApproval({ requestId: request.id, allow: false })
    await turn
    expect(request.targetCrop).toEqual(crop)
    expect(request.mcpProposal).toBeFalsy()
    const records = JSON.stringify(h.events.map(sanitizeEventForLog))
    expect(records).not.toContain(crop.dataUrl)
    expect(records).not.toContain('example-private-text')
    expect(request.targetCrop).toEqual(crop)
  })

  it('keeps typed drafts visible for review but out of serialized events and saved approvals', async () => {
    const { orchestrator, events, driver } = makeHarness({
      settings: { mode: 'drive', approvalMode: 'risky-only', localCommands: true }
    })
    const text = 'sample-private https://private-sample.example'
    expect(await orchestrator.sendProposal({ ...draft, mode: 'drive', text: 'type ' + text })).toBe(true)
    await waitFor(() => approvals(events).length === 1)
    const { request } = approvals(events)[0]!
    expect(request.mcpProposal).toBe(true)
    expect(request.preview.join(' ')).toContain('sample-private')
    expect(request.preview.every(row => typeof row === 'string')).toBe(true)
    expect(driver.executed).toEqual([])
    orchestrator.respondToApproval({ requestId: request.id, allow: true, scope: 'once' })
    await waitFor(() => orchestrator.currentPhase === 'done')
    expect(driver.executed).toEqual([{ action: { type: 'type', text }, dryRun: false }])
    expect(JSON.stringify(events.map(sanitizeEventForLog))).not.toMatch(/sample-private|private-sample/)
    expect(request.scopes).toEqual(['once'])
    expect(orchestrator.approvedSignatures).toEqual([])
  })

  it('rejects a late approval even before the expiry callback runs', async () => {
    const h = makeHarness({ settings: { mode: 'drive', approvalMode: 'risky-only', localCommands: true } })
    expect(await h.orchestrator.sendProposal({ ...draft, mode: 'drive', text: 'type example' })).toBe(true)
    await waitFor(() => approvals(h.events).length === 1)
    const { request } = approvals(h.events)[0]!
    h.advance(request.countdownMs)
    h.orchestrator.respondToApproval({ requestId: request.id, allow: true, scope: 'once' })
    await waitFor(() => h.orchestrator.currentPhase === 'done')
    expect(h.driver.executed).toEqual([])
    expect(h.events).toContainEqual(expect.objectContaining({
      type: 'approval.resolved', requestId: request.id, decision: 'expired'
    }))
  })

  it('rejects an attempt to remember approval for proposed text', async () => {
    const { orchestrator, events, driver } = makeHarness({
      settings: { mode: 'drive', approvalMode: 'risky-only', localCommands: true }
    })
    expect(await orchestrator.sendProposal({ ...draft, text: 'type example', mode: 'drive' })).toBe(true)
    await waitFor(() => approvals(events).length === 1)
    orchestrator.respondToApproval({ requestId: approvals(events)[0]!.request.id, allow: true, scope: 'always' })
    await waitFor(() => orchestrator.currentPhase === 'done')
    expect(orchestrator.approvedSignatures).toEqual([])
    expect(driver.executed).toEqual([])
  })

  it('rejects invalid edits, stale context, disabled shortcuts and voice input before dispatch', async () => {
    const provider = new ScriptedProvider(() => ({ providerId: 'scripted', actions: [] }))
    const { orchestrator, updateSettings, events, driver } = makeHarness({ provider })
    expect(await orchestrator.sendProposal(draft)).toBe(false)
    updateSettings({ localCommands: true, mode: draft.mode, approvalMode: draft.approvalMode })
    expect(await orchestrator.sendProposal({ ...draft, text: 'ask a model' })).toBe(false)
    expect(await orchestrator.sendProposal({ ...draft, mode: 'drive' })).toBe(false)
    expect(await orchestrator.sendProposal({ ...draft, approvalMode: 'ask' })).toBe(false)
    expect(events).toEqual([])
    const sessionId = await orchestrator.startSession()
    expect(await orchestrator.sendProposal(draft)).toBe(false)
    orchestrator.setListening(true)
    expect(await orchestrator.sendProposal({ ...draft, sessionId })).toBe(false)
    expect(driver.executed).toEqual([])
    expect(provider.planCalls).toBe(0)
    expect(events.some(event => event.type === 'transcript')).toBe(false)
  })

  it('does not send a provider click without a matching frame for the current turn', async () => {
    const provider = new ScriptedProvider(() => ({
      providerId: 'scripted', actions: [{ type: 'click', x: 500, y: 500 }]
    }))
    const h = makeHarness({ provider, settings: { mode: 'drive' }, beforeStep: async () => () => true })
    h.frames.primaryDisplay = () => display
    await h.orchestrator.sendText('first click')
    expect(h.driver.executed).toHaveLength(1)
    h.frames.snapshot = async () => null
    await h.orchestrator.sendText('second click')
    expect(h.driver.executed).toHaveLength(1)
  })

  it.each(['moved', 'missing', 'inconclusive', 'cancelled'] as const)(
    'does not click if the provider target cannot be confirmed after F8 (%s)',
    async reason => {
      const provider = new ScriptedProvider(() => ({
        providerId: 'scripted', actions: [{ type: 'click', x: 500, y: 500 }]
      }))
      let selected = false
      const h = makeHarness({
        provider, settings: { mode: 'drive' },
        beforeStep: async () => {
          selected = true
          h.advance(2000)
          return () => true
        }
      })
      h.frames.primaryDisplay = () => display
      const snapshot = h.frames.snapshot
      h.frames.snapshot = async () => {
        const frame = await snapshot()
        if (!selected || !frame) return frame
        return reason === 'missing' ? null : { ...frame, dataBase64: 'MOVED' }
      }
      h.frames.diffFrames = async () => {
        if (reason === 'inconclusive') return null
        if (reason === 'cancelled') {
          await h.orchestrator.stop('escape')
          return { score: 0, changedRatio: 0 }
        }
        return { score: 10, changedRatio: 0.2 }
      }
      await h.orchestrator.sendText('click the button')
      expect(selected).toBe(true)
      expect(h.driver.executed).toEqual([])
      expect(actionEvents(h.events).some(e => e.status === 'executing')).toBe(false)
    }
  )

  it('keeps reviewed scrolls out of the voice repeat command', async () => {
    const provider = new ScriptedProvider(() => ({ providerId: 'scripted', actions: [{ type: 'done' }] }))
    const h = makeHarness({
      provider, settings: { mode: 'drive', approvalMode: 'risky-only', localCommands: true },
      beforeStep: async () => () => true
    })
    expect(await h.orchestrator.sendProposal({ ...draft, mode: 'drive', text: 'scroll up 2' })).toBe(true)
    await waitFor(() => h.orchestrator.currentPhase === 'done')
    await h.orchestrator.sendText('again')
    expect(h.driver.executed.map(step => step.action.type)).toEqual(['scroll', 'done'])
    expect(provider.planCalls).toBe(1)
  })

  it('uses current primary display geometry for a first click without taking a screenshot', async () => {
    const { orchestrator, frames, driver } = makeHarness({
      settings: { approvalMode: 'risky-only', mode: 'drive', localCommands: true }
    })
    const execute = vi.spyOn(driver, 'execute')
    const capture = vi.spyOn(frames, 'snapshot')
    frames.diffFrames = vi.fn(async () => null)
    frames.primaryDisplay = () => display
    expect(await orchestrator.sendProposal({ ...draft, text: 'click 500 500', mode: 'drive' })).toBe(true)
    await waitFor(() => orchestrator.currentPhase === 'done')
    expect(execute).toHaveBeenCalledWith({ type: 'click', x: 500, y: 500 }, expect.objectContaining({ display }))
    expect(capture).not.toHaveBeenCalled()
    expect(frames.diffFrames).not.toHaveBeenCalled()
  })

  it('does not send a live click to a guessed display', async () => {
    const { orchestrator, events, driver } = makeHarness({
      settings: { approvalMode: 'risky-only', mode: 'drive', localCommands: true }
    })
    expect(await orchestrator.sendProposal({ ...draft, text: 'click 500 500', mode: 'drive' })).toBe(true)
    await waitFor(() => orchestrator.currentPhase === 'done')
    expect(driver.executed).toEqual([])
    expect(actionEvents(events)).toContainEqual(expect.objectContaining({ status: 'error', detail: 'Primary display unavailable' }))
  })

  it.each([
    { mode: 'dry-run' as const }, { localCommands: false }, { approvalMode: 'ask' as const }
  ])('drops a pending local action if settings change before approval (%#)', async patch => {
    const { orchestrator, events, driver, updateSettings } = makeHarness({
      settings: { approvalMode: 'risky-only', mode: 'drive', localCommands: true }
    })
    const input = { ...draft, text: 'type example', mode: 'drive' as const }
    expect(await orchestrator.sendProposal(input)).toBe(true)
    await waitFor(() => approvals(events).length === 1)
    updateSettings(patch)
    orchestrator.respondToApproval({ requestId: approvals(events)[0]!.request.id, allow: true, scope: 'once' })
    await waitFor(() => orchestrator.currentPhase === 'done')
    expect(driver.executed).toEqual([])
    expect(orchestrator.approvedSignatures).toEqual([])
    expect(actionEvents(events).at(-1)).toMatchObject({ status: 'skipped', detail: 'Local command settings changed' })
  })

  it('keeps accepted text out of later provider history and respects normal approval', async () => {
    const provider = new ScriptedProvider(() => ({ providerId: 'scripted', actions: [] }))
    const { orchestrator, events, driver } = makeHarness({
      provider, settings: { mode: 'drive', localCommands: true, approvalMode: 'ask' }
    })
    const input = { text: 'type example-local-text', mode: 'drive', approvalMode: 'ask' } as const
    expect(await orchestrator.sendProposal(input)).toBe(true)
    await waitFor(() => approvals(events).length === 1)
    expect(provider.planCalls).toBe(0)
    expect(driver.executed).toEqual([])
    expect(await orchestrator.sendProposal({ ...input, sessionId: orchestrator.currentSessionId })).toBe(false)
    orchestrator.respondToApproval({ requestId: approvals(events)[0]!.request.id, allow: false })
    await waitFor(() => orchestrator.currentPhase === 'done')
    expect(driver.executed).toEqual([])
    await orchestrator.sendText('describe the screen')
    expect(provider.planCalls).toBe(1)
    expect(JSON.stringify(provider.lastRequest)).not.toContain('example-local-text')
  })
})

describe('Orchestrator', () => {
  it('runs a full demo turn in dry-run mode with latency and egress events', async () => {
    const h = makeHarness({ settings: { mode: 'dry-run', providerId: 'demo' } })
    await h.orchestrator.sendText('summarize this page')

    expect(h.demo.planCalls).toBe(1)
    expect(h.driver.executed).toHaveLength(4)
    expect(h.driver.executed.every((e) => e.dryRun)).toBe(true)

    const statuses = actionEvents(h.events).map((e) => e.status)
    expect(statuses).toEqual([
      'planned',
      'executing',
      'done',
      'planned',
      'executing',
      'done',
      'planned',
      'executing',
      'done',
      'planned',
      'executing',
      'done'
    ])

    const latency = h.events.find((e) => e.type === 'latency')
    expect(latency && latency.type === 'latency' && latency.clocks).toMatchObject({
      observeMs: 0,
      dispatchMs: 0
    })
    const egress = h.events.find((e) => e.type === 'egress')
    expect(egress && egress.type === 'egress' && egress.summary.totalFrames).toBe(1)
    const done = h.events.find((e) => e.type === 'session.done')
    expect(done && done.type === 'session.done' && done.summary).toBe('Finished the demo task.')
    expect(h.orchestrator.currentPhase).toBe('done')
    const states = h.events.filter((e) => e.type === 'session.state').map((e) => e.type === 'session.state' && e.state)
    expect(states).toContain('thinking')
    expect(states).toContain('acting')
    expect(states).toContain('done')
  })

  it('asks before risky actions and remembers session-scoped approvals', async () => {
    const h = makeHarness({ settings: { approvalMode: 'risky-only' } })
    const turn1 = h.orchestrator.sendText('send the email')
    await waitFor(() => approvals(h.events).length === 1)
    const first = approvals(h.events)[0]!
    expect(first.request.action.type).toBe('type')
    expect(first.request.scopes).toEqual(['once', 'session', 'always'])
    h.orchestrator.respondToApproval({
      requestId: first.request.id,
      allow: true,
      scope: 'session'
    })
    await waitFor(() => approvals(h.events).length === 2)
    const second = approvals(h.events)[1]!
    expect(second.request.action.type).toBe('key')
    h.orchestrator.respondToApproval({ requestId: second.request.id, allow: false })
    await turn1

    let statuses = actionEvents(h.events).filter((e) => e.turnId === first.request.turnId)
    expect(statuses.find((e) => e.action.type === 'key' && e.status === 'skipped')?.detail).toBe(
      'Denied by user'
    )
    expect(statuses.some((e) => e.action.type === 'type' && e.status === 'done')).toBe(true)

    // Turn 2: the typed text was approved for the session, so only the key asks again.
    const turn2 = h.orchestrator.sendText('send the email again')
    await waitFor(() => approvals(h.events).length === 3)
    const third = approvals(h.events)[2]!
    expect(third.request.action.type).toBe('key')
    h.orchestrator.respondToApproval({ requestId: third.request.id, allow: true, scope: 'once' })
    await turn2
    expect(h.driver.executed.filter((e) => e.action.type === 'type')).toHaveLength(2)
  })

  it('expires approval requests after the countdown', async () => {
    const h = makeHarness({ settings: { approvalCountdownSec: 0.02 } })
    await h.orchestrator.sendText('send the email')
    const resolved = h.events.find((e) => e.type === 'approval.resolved')
    expect(resolved && resolved.type === 'approval.resolved' && resolved.decision).toBe('expired')
    expect(actionEvents(h.events).some((e) => e.status === 'skipped')).toBe(true)
    expect(h.driver.executed.some((e) => e.action.type === 'type')).toBe(false)
  })

  it('aborts speech immediately when stopped (barge-in)', async () => {
    let speakStarted = false
    let speakAborted = false
    let stopSpeakingCalls = 0
    const h = makeHarness({
      settings: { providerId: 'demo', ttsEnabled: true },
      speak: (_text, signal) =>
        new Promise<void>((resolve) => {
          speakStarted = true
          signal.addEventListener(
            'abort',
            () => {
              speakAborted = true
              resolve()
            },
            { once: true }
          )
        }),
      stopSpeaking: () => {
        stopSpeakingCalls += 1
      }
    })
    const turn = h.orchestrator.sendText('Send the email')
    await waitFor(() => speakStarted)
    expect(h.orchestrator.snapshot.phase).toBe('speaking')
    await h.orchestrator.stop('interrupted')
    await turn
    expect(speakAborted).toBe(true)
    expect(stopSpeakingCalls).toBe(1)
    expect(h.orchestrator.snapshot.phase).toBe('idle')
    const done = h.events.filter((event) => event.type === 'session.done').at(-1)
    expect(done && done.type === 'session.done' ? done.summary : '').toBe('Stopped (interrupted)')
  })

  it('reports the feedback clock without the time spent waiting on approval', async () => {
    const h = makeHarness({ settings: { approvalMode: 'risky-only' } })
    const turn = h.orchestrator.sendText('send the email')
    await waitFor(() => approvals(h.events).length === 1)
    h.advance(9000)
    h.orchestrator.respondToApproval({ requestId: approvals(h.events)[0]!.request.id, allow: true, scope: 'session' })
    await waitFor(() => approvals(h.events).length === 2)
    h.advance(9000)
    h.orchestrator.respondToApproval({ requestId: approvals(h.events)[1]!.request.id, allow: true, scope: 'once' })
    await turn
    const latency = h.events.filter((e) => e.type === 'latency').pop()
    expect(latency?.type).toBe('latency')
    if (latency?.type === 'latency') {
      expect(latency.clocks.feedbackMs).toBe(0)
      expect(latency.clocks.dispatchMs).toBe(0)
    }
  })

  it('pins destructive actions and rejects an always scope', async () => {
    const h = makeHarness({ settings: { approvalMode: 'full-access' } })
    const turn = h.orchestrator.sendText('delete the selected text')
    await waitFor(() => approvals(h.events).length === 1)
    const request = approvals(h.events)[0]!
    expect(request.request.risk).toBe('destructive')
    expect(request.request.scopes).toEqual(['once'])
    h.orchestrator.respondToApproval({ requestId: request.request.id, allow: true, scope: 'always' })
    await turn
    const resolved = h.events.find((e) => e.type === 'approval.resolved')
    expect(resolved && resolved.type === 'approval.resolved' && resolved.decision).toBe('deny')
    expect(h.driver.executed.some((e) => e.action.type === 'key')).toBe(false)

    // Approve once on the second turn: destructive actions still ask every time.
    const turn2 = h.orchestrator.sendText('delete the selected text')
    await waitFor(() => approvals(h.events).length === 2)
    const request2 = approvals(h.events)[1]!
    h.orchestrator.respondToApproval({ requestId: request2.request.id, allow: true, scope: 'once' })
    await turn2
    expect(h.driver.executed.some((e) => e.action.type === 'key')).toBe(true)
  })

  it('blocks typing into a secure password field without asking', async () => {
    const h = makeHarness({ settings: { approvalMode: 'full-access' }, secureField: true })
    await h.orchestrator.sendText('send the email')
    expect(approvals(h.events)).toHaveLength(0)
    expect(actionEvents(h.events).some((e) => e.status === 'blocked')).toBe(true)
    const blocked = actionEvents(h.events).find((e) => e.status === 'blocked')
    expect(blocked?.action.type).toBe('type')
    expect(blocked?.detail).toContain('password field')
    expect(h.driver.executed.some((e) => e.action.type === 'type')).toBe(false)
    expect(h.driver.executed.some((e) => e.action.type === 'key')).toBe(true)
  })

  it('asks when opening an app outside the session scope, then remembers it', async () => {
    const h = makeHarness({ settings: { approvalMode: 'risky-only' } })
    const turn1 = h.orchestrator.sendText('open Calculator')
    await waitFor(() => approvals(h.events).length === 1)
    const first = approvals(h.events)[0]!
    expect(first.request.reason).toContain('outside this session')
    const provenance = h.events.find((e) => e.type === 'provenance')
    expect(provenance && provenance.type === 'provenance' && provenance.decision).toBe(
      'requires-approval'
    )
    h.orchestrator.respondToApproval({ requestId: first.request.id, allow: true, scope: 'session' })
    await turn1

    await h.orchestrator.sendText('open Calculator')
    expect(approvals(h.events)).toHaveLength(1)
    expect(h.driver.executed.filter((e) => e.action.type === 'open-app')).toHaveLength(2)
  })

  it('asks when typing a link to a new domain', async () => {
    const provider = new ScriptedProvider(() => ({
      providerId: 'scripted',
      actions: [{ type: 'type', text: 'open https://new.example/path' }]
    }))
    const h = makeHarness({ provider, settings: { approvalMode: 'full-access' } })
    const turn = h.orchestrator.sendText('type the link')
    await waitFor(() => approvals(h.events).length === 1)
    const request = approvals(h.events)[0]!
    expect(request.request.reason).toContain('new.example')
    h.orchestrator.respondToApproval({ requestId: request.request.id, allow: false })
    await turn
    expect(h.driver.executed).toHaveLength(0)
  })

  it('stop cancels in-flight actions, skips the rest and releases keys', async () => {
    const driver = new FakeDriver()
    driver.delayMs = 80
    const h = makeHarness({ driver, settings: { actionSpeed: 'fast' } })
    const turn = h.orchestrator.sendText('summarize this page')
    await waitFor(() => actionEvents(h.events).some((e) => e.status === 'executing'))
    await h.orchestrator.stop('user')
    await turn

    expect(driver.releaseCalls).toBeGreaterThanOrEqual(1)
    expect(h.orchestrator.currentSessionId).toBeUndefined()
    expect(h.orchestrator.currentPhase).toBe('idle')
    const skipped = actionEvents(h.events).filter((e) => e.status === 'skipped')
    expect(skipped.length).toBeGreaterThanOrEqual(3)
    expect(skipped.some((e) => e.detail === 'Cancelled mid-action')).toBe(true)
    expect(h.events.some((e) => e.type === 'session.done' && e.summary?.includes('Stopped'))).toBe(true)
  })

  it('discards a late provider response after stop', async () => {
    const provider = new ScriptedProvider(async (request) => {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 60)
        request.signal.addEventListener('abort', () => {
          clearTimeout(timer)
          resolve()
        })
      })
      return { providerId: 'scripted', actions: [{ type: 'click', x: 10, y: 10 }] }
    })
    const h = makeHarness({ provider })
    const turn = h.orchestrator.sendText('click something')
    await waitFor(() => h.events.some((e) => e.type === 'tool_call'))
    await h.orchestrator.stop('user')
    await turn
    await sleep(30)
    expect(actionEvents(h.events).some((e) => e.status === 'executing')).toBe(false)
    expect(h.driver.executed).toHaveLength(0)
  })

  it('pauses on user takeover and never resumes on its own', async () => {
    const driver = new FakeDriver()
    driver.delayMs = 60
    const h = makeHarness({
      driver,
      settings: { approvalMode: 'full-access', promptInjectionGuard: false }
    })
    const turn = h.orchestrator.sendText('open Calculator')
    await waitFor(() => actionEvents(h.events).some((e) => e.status === 'executing'))
    h.orchestrator.notifyPointerSample({ x: 500, y: 500, at: 1 })
    await turn
    expect(h.orchestrator.currentPhase).toBe('paused')
    expect(h.events.some((e) => e.type === 'error' && e.code === 'session-paused')).toBe(true)
    expect(driver.releaseCalls).toBeGreaterThanOrEqual(1)
    const executedBeforeResume = driver.executed.length
    await sleep(20)
    expect(driver.executed.length).toBe(executedBeforeResume)

    await h.orchestrator.resume()
    expect(h.orchestrator.currentPhase).toBe('idle')
  })

  it('reports provider errors and stays recoverable', async () => {
    const h = makeHarness()
    await h.orchestrator.sendText('please fail now')
    const error = h.events.find((e) => e.type === 'error')
    expect(error && error.type === 'error' && error.code).toBe('provider-error')
    expect(h.orchestrator.currentPhase).toBe('idle')
  })

  it('rejects invalid plans from a model', async () => {
    const provider = new ScriptedProvider(() => ({
      providerId: 'scripted',
      actions: [{ type: 'teleport', x: 1 } as unknown as Action]
    }))
    const h = makeHarness({ provider })
    await h.orchestrator.sendText('do something')
    const error = h.events.find((e) => e.type === 'error')
    expect(error && error.type === 'error' && error.code).toBe('invalid-plan')
    expect(h.driver.executed).toHaveLength(0)
  })

  it('uses the local fast path without calling the provider', async () => {
    const h = makeHarness({ settings: { localCommands: true } })
    await h.orchestrator.sendText('scroll down')
    expect(h.demo.planCalls).toBe(0)
    expect(h.driver.executed[0]?.action).toEqual({ type: 'scroll', direction: 'down', amount: 3 })
    const latency = h.events.find((e) => e.type === 'latency')
    expect(latency && latency.type === 'latency' && latency.clocks.inferenceMs).toBe(0)
    const egress = h.events.find((e) => e.type === 'egress')
    expect(egress && egress.type === 'egress' && egress.summary.totalFrames).toBe(0)
  })

  it('warns and then blocks turns when the session budget is exhausted', async () => {
    const h = makeHarness({ settings: { sessionBudgetMinutes: 1, warnAtPercent: 80 } })
    await h.orchestrator.sendText('summarize this page')
    h.advance(50_000)
    await h.orchestrator.sendText('summarize this page')
    expect(h.events.some((e) => e.type === 'budget' && e.level === 'warn')).toBe(true)
    h.advance(20_000)
    const plansBefore = h.demo.planCalls
    await h.orchestrator.sendText('summarize this page')
    expect(h.demo.planCalls).toBe(plansBefore)
    expect(h.events.some((e) => e.type === 'budget' && e.level === 'exceeded')).toBe(true)
    expect(h.events.some((e) => e.type === 'error' && e.code === 'budget-exceeded')).toBe(true)
  })

  it('records pacing between actions according to action speed', async () => {
    const delays: number[] = []
    const provider = new ScriptedProvider(() => ({
      providerId: 'scripted',
      actions: [
        { type: 'click', x: 1, y: 1 },
        { type: 'click', x: 2, y: 2 },
        { type: 'click', x: 3, y: 3 }
      ]
    }))
    const driver = new FakeDriver()
    const events: EngineEvent[] = []
    const platform: PlatformAdapter = { driver, activeApp: () => null }
    const orchestrator = new Orchestrator({
      platform,
      frames: { snapshot: async () => null },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        providerId: 'scripted',
        localCommands: false,
        actionSpeed: 'deliberate',
        mode: 'dry-run'
      }),
      emit: (event) => events.push(event),
      sleep: async (ms) => {
        delays.push(ms)
      },
      now: () => 1
    })
    await orchestrator.sendText('click three things')
    expect(driver.executed).toHaveLength(3)
    expect(delays).toEqual([700, 700])
  })
})
