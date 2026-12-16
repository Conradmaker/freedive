import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import type { BridgeEvent, DoctorReport, PlatformInfo } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { LocalStt } from '../../src/main/audio/stt'
import { AppController, type AppControllerDeps } from '../../src/main/app/controller'
import type { FrameSource } from '../../src/main/core/orchestrator'
import type { PlatformDriver } from '../../src/main/platform/types'
import { SettingsStore } from '../../src/main/settings/store'

const display: DisplaySnapshot = {
  id: 1,
  name: 'Test Display',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

const platformInfo: PlatformInfo = {
  os: 'macos',
  arch: 'arm64',
  release: 'test',
  inputDriver: 'fake-driver',
  captureDriver: 'fake-capture',
  displays: [display],
  activeDisplayId: 1,
  capabilities: {
    voice: true,
    localStt: true,
    tts: true,
    accessibility: true,
    passwordFieldDetection: true
  }
}

const doctorReport: DoctorReport = { ok: true, checks: [], platform: platformInfo }

interface Harness {
  controller: AppController
  dir: string
  events: BridgeEvent[]
  driver: PlatformDriver
  executed: string[]
  overlayCalls: boolean[]
  captureConfigure: ReturnType<typeof vi.fn>
  captureStart: ReturnType<typeof vi.fn>
  broadcast: ReturnType<typeof vi.fn>
}

const harnesses: Harness[] = []

function makeHarness(now?: () => number, overrides: Partial<AppControllerDeps> = {}): Harness {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-controller-'))
  const store = new SettingsStore(dir)
  const executed: string[] = []
  const overlayCalls: boolean[] = []
  const driver: PlatformDriver = {
    id: 'fake-driver',
    label: 'Fake driver',
    available: true,
    async execute(action) {
      executed.push(action.type)
      return { ok: true, detail: 'fake' }
    },
    async releaseKeys() {
      // no-op
    },
    pointerPosition: () => ({ x: 100, y: 100 }),
    pressedInputs: () => [],
    activeApp: () => ({ name: 'Mail', title: 'Inbox' }),
    isSecureFieldFocused: () => false
  }
  let stamp = 1000
  const frames: FrameSource = {
    snapshot: async () => ({
      mimeType: 'image/jpeg',
      dataBase64: 'AAAA',
      width: 640,
      height: 400,
      display,
      capturedAt: stamp
    })
  }
  const events: BridgeEvent[] = []
  const broadcast = vi.fn((event: BridgeEvent) => {
    events.push(event)
  })
  const captureConfigure = vi.fn()
  const captureStart = vi.fn()
  const deps: AppControllerDeps = {
    version: '9.9.9-test',
    store,
    driver,
    frames,
    capture: {
      configure: captureConfigure,
      start: captureStart,
      stop: vi.fn(),
      invalidate: vi.fn()
    },
    stt: { transcribe: async () => '' } as unknown as LocalStt,
    broadcast,
    platformInfo: () => platformInfo,
    permissions: async () => [
      { kind: 'screen', status: 'granted', canRequest: false, detail: 'Screen Recording' },
      { kind: 'accessibility', status: 'not-determined', canRequest: true, detail: 'Accessibility' }
    ],
    requestPermission: async (kind) => ({
      kind,
      status: 'granted',
      canRequest: true
    }),
    doctor: async () => doctorReport,
    setOverlayInteractive: (interactive) => {
      overlayCalls.push(interactive)
    },
    showMainWindow: vi.fn(),
    now: now ?? (() => (stamp += 0)),
    speakHook: async () => undefined,
    ...overrides
  }
  const controller = new AppController(deps)
  const harness: Harness = { controller, dir, events, driver, executed, overlayCalls, captureConfigure, captureStart, broadcast }
  harnesses.push(harness)
  return harness
}

function makeWindowsHarness(transcribe: () => Promise<string> = async () => ''): Harness {
  return makeHarness(undefined, {
    platformInfo: () => ({ ...platformInfo, os: 'windows' }),
    stt: { transcribe } as unknown as LocalStt
  })
}

async function pendingVoice(controller: AppController): Promise<void> {
  await controller.invoke('audio.startListening', [])
  const pcm = Int16Array.from({ length: 4800 }, (_, i) => Math.round(Math.sin(i * 0.09) * 12000))
  await controller.audio.handleChunk(Buffer.from(pcm.buffer).toString('base64'), 16000)
  await controller.invoke('audio.stopListening', [])
  expect(controller.audio.isTranscribing).toBe(true)
  expect(controller.getState().phase).toBe('transcribing')
}

function engineEvents(events: BridgeEvent[]): EngineEvent[] {
  return events.filter(
    (event): event is EngineEvent =>
      typeof event === 'object' &&
      event !== null &&
      'type' in event &&
      [
        'session.state',
        'session.done',
        'action',
        'approval.request',
        'approval.resolved',
        'latency',
        'egress',
        'budget',
        'transcript',
        'error'
      ].includes(String((event as { type?: unknown }).type))
  )
}

afterEach(() => {
  while (harnesses.length > 0) {
    const harness = harnesses.pop()!
    harness.controller.dispose()
    rmSync(harness.dir, { recursive: true, force: true })
  }
})

describe('AppController bridge', () => {
  it('keeps Windows capture on demand when the desktop app is opened', () => {
    const windows = makeWindowsHarness()
    windows.controller.start()
    expect(windows.captureConfigure).toHaveBeenCalledOnce()
    expect(windows.captureStart).not.toHaveBeenCalled()
    const mac = makeHarness()
    mac.controller.start()
    expect(mac.captureStart).toHaveBeenCalledOnce()
  })

  it('allows offline Electron runs to open without probing providers in the background', async () => {
    const h = makeHarness(undefined, { skipProviderDiscovery: true })
    const legacy = vi.spyOn(h.controller, 'checkProvider').mockResolvedValue({ providerId: 'demo', status: 'ready' })
    const background = vi.spyOn(
      h.controller as unknown as { refreshProviderStatusesInBackground: () => Promise<void> },
      'refreshProviderStatusesInBackground'
    ).mockResolvedValue()
    await h.controller.invoke('providers.status', [])
    const snapshot = await h.controller.invoke('providers.statusV2', [])
    expect(snapshot).toContainEqual(expect.objectContaining({ providerId: 'cli-codex', health: 'unknown' }))
    expect(legacy).not.toHaveBeenCalled()
    expect(background).not.toHaveBeenCalled()
  })

  it('reports app state and provider descriptors', async () => {
    const h = makeHarness()
    const state = h.controller.getState()
    expect(state.version).toBe('9.9.9-test')
    expect(state.phase).toBe('idle')
    expect(state.providerId).toBe('demo')
    expect(state.mode).toBe('dry-run')
    expect(state.settings.providerId).toBe('demo')
    expect(state.platform.os).toBe('macos')

    const listed = (await h.controller.invoke('providers.list', [])) as Array<{ id: string }>
    const ids = listed.map((descriptor) => descriptor.id)
    expect(ids).toEqual(
      expect.arrayContaining(['demo', 'openai', 'anthropic', 'cli-codex', 'cli-claude', 'cli-antigravity'])
    )
    const permissions = (await h.controller.invoke('permissions.get', [])) as Array<{ kind: string }>
    expect(permissions.map((entry) => entry.kind)).toEqual(['screen', 'accessibility'])
    expect(await h.controller.invoke('doctor.run', [])).toEqual(doctorReport)
  })

  it('throws on unknown bridge commands', async () => {
    const h = makeHarness()
    await expect(h.controller.invoke('nope.command', [])).rejects.toThrow('Unknown bridge command')
  })

  it('persists settings updates with private permissions and configures capture', async () => {
    const h = makeHarness()
    const view = (await h.controller.invoke('settings.update', [
      { theme: 'dark', captureFps: 4, approvalCountdownSec: 12 }
    ])) as { theme: string; captureFps: number; approvalCountdownSec: number }
    expect(view.theme).toBe('dark')
    expect(view.captureFps).toBe(4)
    expect(view.approvalCountdownSec).toBe(12)
    expect(h.captureConfigure).toHaveBeenLastCalledWith({ fps: 4, maxEdge: 1280 })

    const settingsFile = join(h.dir, 'settings.json')
    if (process.platform !== 'win32') {
      // POSIX mode bits; Windows relies on per-user profile ACLs instead.
      expect(statSync(settingsFile).mode & 0o777).toBe(0o600)
      expect(statSync(h.dir).mode & 0o777).toBe(0o700)
    }

    const reloaded = new SettingsStore(h.dir)
    expect(reloaded.settings.theme).toBe('dark')
    expect(reloaded.settings.captureFps).toBe(4)

    // Invalid values are rejected and reported as warnings, not persisted.
    const result = await h.controller.invoke('settings.update', [
      { captureFps: 9999, unknownKey: true }
    ])
    expect(result).toMatchObject({ captureFps: 4 })
    expect(new SettingsStore(h.dir).settings.captureFps).toBe(4)
  })


  it('caches provider status for 30s and re-checks after the TTL', async () => {
    let clock = 10_000
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls += 1
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'gpt-test' }, { id: 'gpt-test-mini' }] }),
        text: async () => ''
      } as unknown as Response
    })
    const previous = process.env['OPENAI_API_KEY']
    process.env['OPENAI_API_KEY'] = 'sk-test'
    try {
      const h = makeHarness(() => clock, { fetchImpl: fetchImpl as unknown as AppControllerDeps['fetchImpl'] })
      const first = await h.controller.checkProviderV2Cached('openai')
      expect(first.health).toBe('ready')
      expect(first.models?.map((model) => model.id)).toEqual(['gpt-test', 'gpt-test-mini'])
      expect(calls).toBe(1)

      const cached = await h.controller.checkProviderV2Cached('openai')
      expect(cached).toBe(first)
      expect(calls).toBe(1)
      expect(h.events.filter((event) => 'type' in event && event.type === 'provider.status')).toHaveLength(1)

      clock += 29_999
      await h.controller.checkProviderV2Cached('openai')
      expect(calls).toBe(1)

      clock += 2
      const refreshed = await h.controller.checkProviderV2Cached('openai')
      expect(refreshed.health).toBe('ready')
      expect(calls).toBe(2)
    } finally {
      if (previous === undefined) delete process.env['OPENAI_API_KEY']
      else process.env['OPENAI_API_KEY'] = previous
    }
  })

  it('single-flights concurrent cached checks and manual model refresh bypasses the TTL', async () => {
    let clock = 50_000
    let release: (() => void) | undefined
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls += 1
      if (calls === 1) {
        await new Promise<void>((resolve) => {
          release = resolve
        })
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'gpt-test' }] }),
        text: async () => ''
      } as unknown as Response
    })
    const previous = process.env['OPENAI_API_KEY']
    process.env['OPENAI_API_KEY'] = 'sk-test'
    try {
      const h = makeHarness(() => clock, { fetchImpl: fetchImpl as unknown as AppControllerDeps['fetchImpl'] })
      const first = h.controller.checkProviderV2Cached('openai')
      const second = h.controller.checkProviderV2Cached('openai')
      const third = h.controller.checkProviderV2('openai')
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(calls).toBe(1)
      release?.()
      const [a, b, c] = await Promise.all([first, second, third])
      expect(a).toBe(b)
      expect(b).toBe(c)
      expect(calls).toBe(1)
      const progressEvent = h.events.find((event) => 'type' in event && event.type === 'provider.status' && 'statusV2' in event)
      expect(progressEvent).toMatchObject({ statusV2: { providerId: 'openai', health: 'ready' } })

      const refreshed = await h.controller.refreshProviderModelsV2('openai')
      expect(refreshed.health).toBe('ready')
      expect(calls).toBe(2)
    } finally {
      if (previous === undefined) delete process.env['OPENAI_API_KEY']
      else process.env['OPENAI_API_KEY'] = previous
    }
  })

  it('runs provider checks with bounded concurrency and emits monotonic progress', async () => {
    let active = 0
    let maxActive = 0
    const fetchImpl = vi.fn(async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 15))
      active -= 1
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'model-a' }] }),
        text: async () => ''
      } as unknown as Response
    })
    const previous = {
      openai: process.env['OPENAI_API_KEY'],
      anthropic: process.env['ANTHROPIC_API_KEY'],
      gemini: process.env['GEMINI_API_KEY']
    }
    process.env['OPENAI_API_KEY'] = 'sk-test'
    process.env['ANTHROPIC_API_KEY'] = 'sk-ant-test'
    process.env['GEMINI_API_KEY'] = 'AIza-test'
    try {
      const h = makeHarness(undefined, { fetchImpl: fetchImpl as unknown as AppControllerDeps['fetchImpl'] })
      const compatible = (await h.controller.invoke('settings.updateV2', [
        { provider: { providerId: 'openai-compatible', baseUrl: 'http://localhost:11434/v1' } }
      ])) as { view: { providers?: Record<string, { baseUrl?: string }> } }
      expect(compatible.view.providers?.['openai-compatible']?.baseUrl).toBe('http://localhost:11434/v1')

      const run = h.controller as unknown as {
        runProviderChecksWithConcurrency(ids: string[]): Promise<Array<{ providerId: string }>>
      }
      const ids = ['openai', 'anthropic', 'gemini', 'openai-compatible', 'openai-realtime']
      const statuses = await run.runProviderChecksWithConcurrency(ids)
      expect(statuses.map((status) => status.providerId)).toEqual(ids)
      expect(fetchImpl).toHaveBeenCalledTimes(5)
      expect(maxActive).toBeLessThanOrEqual(4)
      expect(maxActive).toBe(4)

      const progress = h.events
        .filter(
          (event): event is Extract<BridgeEvent, { type: 'provider.status' }> =>
            'type' in event && event.type === 'provider.status' && 'progress' in event
        )
        .map((event) => event.progress)
        .filter((item): item is { completed: number; total: number } => Boolean(item))
      expect(progress).toHaveLength(5)
      expect(progress.every((item) => item.total === 5)).toBe(true)
      expect(progress.map((item) => item.completed).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5])
    } finally {
      for (const [name, value] of Object.entries({
        OPENAI_API_KEY: previous.openai,
        ANTHROPIC_API_KEY: previous.anthropic,
        GEMINI_API_KEY: previous.gemini
      })) {
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
      }
    }
  })

  it('runs a demo session end to end and records activity', async () => {
    const h = makeHarness()
    const started = (await h.controller.invoke('session.start', [{ text: 'summarize this page' }])) as {
      sessionId: string
    }
    expect(started.sessionId).toBeTruthy()
    await vi.waitFor(
      () => {
        expect(engineEvents(h.events).some((event) => event.type === 'session.done')).toBe(true)
      },
      { timeout: 5000 }
    )
    const done = engineEvents(h.events).find((event) => event.type === 'session.done')
    expect(done && done.type === 'session.done' && done.summary).toBe('Finished the demo task.')
    expect(h.executed.length).toBeGreaterThan(0)
    expect(engineEvents(h.events).some((event) => event.type === 'latency')).toBe(true)
    expect(h.controller.getState().phase).toBe('done')

    const activity = (await h.controller.invoke('activity.list', [])) as Array<{ type: string; summary: string }>
    expect(activity.length).toBeGreaterThan(0)
    expect(activity[0]?.type).toBe('session')
    expect(activity.some((entry) => entry.type === 'transcript')).toBe(true)
  })

  it('routes approval requests through the overlay and resolves them via the bridge', async () => {
    const h = makeHarness()
    await h.controller.invoke('settings.update', [{ mode: 'drive', actionSpeed: 'fast' }])
    await h.controller.invoke('session.start', [{}])
    await h.controller.invoke('session.sendText', [{ text: 'send the email' }])

    await vi.waitFor(
      () => {
        expect(engineEvents(h.events).some((event) => event.type === 'approval.request')).toBe(true)
      },
      { timeout: 5000 }
    )
    const request = engineEvents(h.events).find((event) => event.type === 'approval.request')
    expect(request && request.type === 'approval.request' && request.request.risk).not.toBe('destructive')
    // TASK-18: approval alone must NOT make the fullscreen overlay
    // interactive; only the renderer's pointer hit-test may (via the
    // overlay.setInteractive bridge command -> deps).
    expect(h.overlayCalls).toEqual([])
    await h.controller.invoke('overlay.setInteractive', [true])
    expect(h.overlayCalls).toEqual([true])
    await h.controller.invoke('overlay.setInteractive', [false])
    expect(h.overlayCalls).toEqual([true, false])
    expect(h.controller.getState().pendingApproval).toBeTruthy()

    // Approve session-wide: the same signature should not ask again.
    await h.controller.invoke('approval.respond', [
      { requestId: request && request.type === 'approval.request' ? request.request.id : '', allow: true, scope: 'session' }
    ])
    await vi.waitFor(
      () => {
        expect(engineEvents(h.events).filter((event) => event.type === 'approval.request').length).toBeGreaterThanOrEqual(2)
      },
      { timeout: 5000 }
    )
    const requests = engineEvents(h.events).filter((event) => event.type === 'approval.request')
    const second = requests[1]
    await h.controller.invoke('approval.respond', [
      { requestId: second && second.type === 'approval.request' ? second.request.id : '', allow: true, scope: 'once' }
    ])
    await vi.waitFor(
      () => {
        expect(engineEvents(h.events).some((event) => event.type === 'session.done')).toBe(true)
      },
      { timeout: 5000 }
    )
    expect(h.overlayCalls).toEqual([true, false])
    expect(h.controller.getState().pendingApproval).toBeUndefined()
  })

  it('cancels an ordinary Windows Drive action immediately when switching to Dry run', async () => {
    const h = makeWindowsHarness()
    let active: AbortSignal | undefined
    h.driver.execute = async (_action, context) => {
      active = context.signal
      if (!active.aborted) await new Promise<void>(resolve => {
        context.signal.addEventListener('abort', () => resolve(), { once: true })
      })
      return { ok: false, detail: 'stopped' }
    }
    await h.controller.invoke('settings.update', [{ mode: 'drive' }])
    await h.controller.invoke('session.start', [{ text: 'wait 2000 ms' }])
    await vi.waitFor(() => expect(active?.aborted).toBe(false))
    await h.controller.invoke('settings.update', [{ mode: 'dry-run' }])
    expect(active?.aborted).toBe(true)
    await vi.waitFor(() => expect(h.controller.getState().phase).toBe('idle'))
    expect(h.events.filter(event => event.type === 'session.done')).toHaveLength(1)
  })

  it('stops a running session and reports the stop reason', async () => {
    const h = makeHarness()
    await h.controller.invoke('settings.update', [{ mode: 'drive' }])
    await h.controller.invoke('session.start', [{}])
    await h.controller.invoke('session.sendText', [{ text: 'send the email' }])
    await vi.waitFor(
      () => {
        expect(engineEvents(h.events).some((event) => event.type === 'approval.request')).toBe(true)
      },
      { timeout: 5000 }
    )
    await h.controller.invoke('session.stop', [{ reason: 'user' }])
    const done = engineEvents(h.events).filter((event) => event.type === 'session.done').pop()
    expect(done && done.type === 'session.done' && done.summary).toBe('Stopped (user)')
    expect(h.controller.getState().pendingApproval).toBeUndefined()
  })

  it.each(['escape', 'success', 'empty', 'error', 'replacement'] as const)(
    'keeps Esc available during final transcription and drops stale voice commands (%s)',
    async outcome => {
      let finish!: (text: string) => void
      const delayed = new Promise<string>(resolve => { finish = resolve })
      const h = makeWindowsHarness(async () => {
        const text = await delayed
        if (outcome === 'error') throw new Error('No transcription')
        return text
      })
      const controller = h.controller
      await pendingVoice(controller)
      const sessionId = controller.getState().sessionId
      expect(await controller.invoke('session.sendProposal', [
        { sessionId, mode: 'dry-run', approvalMode: 'risky-only', text: 'scroll down 1' }
      ])).toBe(false)
      if (outcome === 'escape') await controller.invoke('session.stop', [{ reason: 'escape' }])
      if (outcome === 'replacement') await controller.invoke('session.start', [{}])
      finish(outcome === 'empty' ? '' : 'scroll down 1')
      await delayed
      await new Promise<void>(resolve => setTimeout(resolve, 1))
      await vi.waitFor(() => expect(controller.getState().phase).toBe(outcome === 'success' ? 'done' : 'idle'))
      expect(h.executed).toEqual(outcome === 'success' ? ['scroll'] : [])
      expect(controller.audio.isTranscribing).toBe(false)
      if (outcome === 'escape') expect(controller.getState().sessionId).toBeUndefined()
      if (outcome === 'success') {
        await controller.invoke('audio.startListening', [])
        expect(controller.getState().phase).toBe('listening')
      }
    }
  )

  it.each([
    ['session.skipStep', 'skipped', false],
    ['session.skipStep', 'skipped', true],
    ['audio.interrupt', 'interrupted', false],
    ['audio.interrupt', 'interrupted', true]
  ] as const)('discards pending speech on %s (%s, STT failure: %s)', async (channel, reason, fails) => {
    let finish!: () => void
    const delayed = new Promise<void>(resolve => { finish = resolve })
    const { controller, events, executed } = makeWindowsHarness(async () => {
      await delayed
      if (fails) throw new Error('Late transcription failure')
      return 'scroll down 1'
    })
    await pendingVoice(controller)
    const pending = controller.invoke(channel, [])
    const cancelledBeforeAwait = !controller.audio.isTranscribing
    await pending
    finish()
    await new Promise<void>(resolve => setImmediate(resolve))
    expect(events.some(event => event.type === 'error' && event.code === 'stt-error')).toBe(false)
    expect(events.some(event => event.type === 'transcript')).toBe(false)
    expect(events.filter(event => event.type === 'session.done')).toMatchObject([{ summary: `Stopped (${reason})` }])
    expect(controller.getState().sessionId).toBeUndefined()
    expect(executed).toEqual([])
    expect(cancelledBeforeAwait).toBe(true)
  })

  it.each([true, false])('only accepts a spoken stop from the current recording (replaced=%s)', async replaced => {
    let finish!: (text: string) => void
    const delayed = new Promise<string>(resolve => { finish = resolve })
    const { controller, events, executed } = makeWindowsHarness(() => delayed)
    await pendingVoice(controller)
    if (replaced) await controller.invoke('session.start', [{}])
    const id = controller.getState().sessionId
    finish('stop')
    await new Promise<void>(resolve => setImmediate(resolve))
    const stops = events.filter(e => e.type === 'session.done' && e.summary === 'Stopped (voice)')
    expect(stops).toHaveLength(replaced ? 0 : 1)
    expect(controller.getState().sessionId).toBe(replaced ? id : undefined)
    expect(executed).toEqual([])
  })

  it.each(['session.steer', 'session.sendText'])('lets %s replace a pending voice command', async channel => {
    let finish!: (text: string) => void
    const delayed = new Promise<string>(resolve => { finish = resolve })
    const { controller, events, executed } = makeWindowsHarness(() => delayed)
    await pendingVoice(controller)
    const replacement = controller.invoke(channel, [{ text: 'scroll up 1' }])
    const cancelledBeforeAwait = !controller.audio.isTranscribing
    await replacement
    await vi.waitFor(() => expect(controller.getState().phase).toBe('done'))
    finish('scroll down 1')
    await new Promise<void>(resolve => setImmediate(resolve))
    expect(events.filter(event => event.type === 'transcript' && event.role === 'user')).toMatchObject([{ text: 'scroll up 1' }])
    expect(executed).toEqual(['scroll'])
    expect(cancelledBeforeAwait).toBe(true)
  })

  it('toggles audio listening commands without throwing', async () => {
    const h = makeHarness()
    await h.controller.invoke('audio.startListening', [])
    expect(h.controller.audio.isListening).toBe(true)
    await h.controller.invoke('audio.stopListening', [])
    expect(h.controller.audio.isListening).toBe(false)
    expect(h.controller.getState().sessionId).toBeTruthy()
  })
})
