import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import type { BridgeEvent, DoctorReport, PlatformInfo } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { LocalStt } from '../../src/main/audio/stt'
import { AppController, IDLE_CAPTURE_STOP_MS, TTS_ECHO_TAIL_MS, type AppControllerDeps } from '../../src/main/app/controller'
import type { FrameSource } from '../../src/main/core/orchestrator'
import type { PlatformDriver } from '../../src/main/platform/types'
import { SettingsStore } from '../../src/main/settings/store'
import { callControl } from '../../src/main/app/control-server'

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

function pcmBase64(samples: Int16Array): string {
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64')
}

function speechChunk(ms = 300, sampleRate = 16000): string {
  const count = Math.round((ms / 1000) * sampleRate)
  const samples = new Int16Array(count)
  for (let i = 0; i < count; i += 1) {
    samples[i] = Math.round(Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 12000)
  }
  return pcmBase64(samples)
}

function silenceChunk(ms = 1000, sampleRate = 16000): string {
  return pcmBase64(new Int16Array(Math.round((ms / 1000) * sampleRate)))
}

function ttsStops(events: BridgeEvent[]): number {
  return events.filter((event) => event.type === 'tts' && event.action === 'stop').length
}

function userTranscripts(events: BridgeEvent[]): string[] {
  return events
    .filter(
      (event): event is Extract<EngineEvent, { type: 'transcript' }> =>
        'type' in event && event.type === 'transcript' && event.role === 'user' && event.final
    )
    .map((event) => event.text)
}

interface Harness {
  controller: AppController
  dir: string
  events: BridgeEvent[]
  driver: PlatformDriver
  executed: string[]
  overlayCalls: boolean[]
  captureConfigure: ReturnType<typeof vi.fn>
  captureStart: ReturnType<typeof vi.fn>
  captureStop: ReturnType<typeof vi.fn>
  captureInvalidate: ReturnType<typeof vi.fn>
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
  const captureStop = vi.fn()
  const captureInvalidate = vi.fn()
  const deps: AppControllerDeps = {
    version: '9.9.9-test',
    store,
    driver,
    frames,
    capture: {
      configure: captureConfigure,
      start: captureStart,
      stop: captureStop,
      invalidate: captureInvalidate
    },
    stt: {
      transcribe: async () => ''
    } as unknown as LocalStt,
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
  const harness: Harness = {
    controller,
    dir,
    events,
    driver,
    executed,
    overlayCalls,
    captureConfigure,
    captureStart,
    captureStop,
    captureInvalidate,
    broadcast
  }
  harnesses.push(harness)
  return harness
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
        'error',
        'mic'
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
  it('lets go of the background window as soon as background mode is turned off', async () => {
    const locks: boolean[] = []
    const h = makeHarness(undefined, {
      driver: {
        id: 'fake-driver',
        label: 'Fake driver',
        available: true,
        execute: async () => ({ ok: true }),
        releaseKeys: async () => undefined,
        lockTarget: async (on) => void locks.push(on)
      }
    })
    await h.controller.invoke('settings.update', [{ backgroundMode: true }])
    expect(locks).toEqual([])
    await h.controller.invoke('settings.update', [{ backgroundMode: false }])
    expect(locks).toEqual([false])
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

  it('says the shortcut is taken until a new one registers (Opensky HOME-3)', async () => {
    let store: SettingsStore | undefined
    const harness = makeHarness(undefined, {
      // As the app does: a shortcut that registers is no longer taken.
      registerHotkey: () => {
        store!.hotkeyTaken = false
      }
    })
    store = (harness.controller as unknown as { store: SettingsStore }).store
    store.hotkeyTaken = true
    expect(harness.controller.getState().settings.hotkeyTaken).toBe(true)
    const view = (await harness.controller.invoke('settings.update', [{ hotkey: 'Alt+Space' }])) as { hotkeyTaken?: boolean }
    expect(view.hotkeyTaken).toBeUndefined()
  })

  it('opens the endpoint for other apps only while the setting is on', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'fd-ctl-')), 'control.json')
    const h = makeHarness(undefined, { controlFile: file })
    h.controller.start()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(existsSync(file)).toBe(false)
    await h.controller.invoke('settings.updateV2', [{ allowControl: true }])
    await vi.waitFor(() => expect(existsSync(file)).toBe(true))
    await expect(callControl(file, 'status')).resolves.toMatchObject({ last: null })
    await h.controller.invoke('settings.updateV2', [{ allowControl: false }])
    await vi.waitFor(() => expect(existsSync(file)).toBe(false))
    h.controller.dispose()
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
    expect(h.captureConfigure).toHaveBeenLastCalledWith({ fps: 4, maxEdge: 1280, frontOnly: false })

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


  it('passes on that the OS blocked the mic, so the panel can say why', async () => {
    const h = makeHarness()
    await h.controller.invoke('audio.stopListening', [{ blocked: true }])
    expect(h.events.filter((event) => event.type === 'mic').at(-1)).toMatchObject({ listening: false, blocked: true })
  })

  it('tells every window when settings change, so the panel and overlay follow motion and language', async () => {
    const h = makeHarness()
    await h.controller.invoke('settings.updateV2', [{ reducedMotion: 'full', locale: 'ja' }])
    const changed = h.events.filter((event) => event.type === 'settings.changed')
    expect(changed.at(-1)).toMatchObject({ settings: { reducedMotion: 'full', locale: 'ja' } })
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

  it('hands the keyboard back when a run ends, unless Keep focus is off (Skydive)', async () => {
    const returnFocus = vi.fn()
    const h = makeHarness(undefined, { returnFocus })
    await h.controller.invoke('session.start', [{ text: 'summarize this page' }])
    await vi.waitFor(() => expect(returnFocus).toHaveBeenCalledTimes(1), { timeout: 5000 })

    await h.controller.invoke('settings.updateV2', [{ keepFocus: false }])
    await h.controller.invoke('session.start', [{ text: 'summarize this page' }])
    await vi.waitFor(() => expect(engineEvents(h.events).filter((event) => event.type === 'session.done')).toHaveLength(2), {
      timeout: 5000
    })
    expect(returnFocus).toHaveBeenCalledTimes(1)
  })

  it('keeps the daily update check off until you turn it on (Opensky UPD-1)', async () => {
    const h = makeHarness()
    expect(await h.controller.invoke('settings.getV2', [])).toMatchObject({ updateCheckDaily: false })
    await h.controller.invoke('settings.updateV2', [{ updateCheckDaily: true }])
    expect(await h.controller.invoke('settings.getV2', [])).toMatchObject({ updateCheckDaily: true })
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

  describe('an approval card answered by voice', () => {
    async function withCard(heard: () => string, sure = 1) {
      let clock = 1000
      const h = makeHarness(() => clock, { stt: { hear: vi.fn(async () => ({ text: heard(), sure })) } as unknown as LocalStt })
      await h.controller.invoke('settings.update', [{ mode: 'drive', pushToTalk: false, autoListen: true }])
      await h.controller.invoke('session.start', [{}])
      await h.controller.invoke('audio.startListening', [])
      const card = async (): Promise<void> => {
        await h.controller.invoke('session.sendText', [{ text: 'send the email' }])
        await vi.waitFor(() => expect(h.controller.getState().pendingApproval).toBeDefined(), { timeout: 5000 })
      }
      const answer = vi.spyOn(h.controller.orchestrator, 'respondToApproval')
      const chunk = (data: string): Promise<unknown> => h.controller.audio.handleChunk(data, 16000)
      return { h, card, answer, chunk, wait: (ms: number) => (clock += ms) }
    }

    it('"네" ends at the short pause, not after 0.9 s', async () => {
      const { card, answer, chunk, wait } = await withCard(() => '네')
      await card()
      wait(500)
      await chunk(speechChunk())
      await chunk(silenceChunk(200))
      await new Promise((resolve) => setTimeout(resolve, 0))
      await chunk(silenceChunk(100))
      await vi.waitFor(() => expect(answer).toHaveBeenCalledWith(expect.objectContaining({ allow: true })))
    })

    it('is not approved by a "네" that was only half heard, but refused by one', async () => {
      let words = '네'
      const { h, card, answer, chunk, wait } = await withCard(() => words, 0.7)
      await card()
      wait(500)
      await chunk(speechChunk())
      await chunk(silenceChunk())
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(answer).not.toHaveBeenCalled()
      expect(h.controller.getState().pendingApproval).toBeDefined()
      words = '아니'
      await chunk(speechChunk())
      await chunk(silenceChunk())
      await vi.waitFor(() => expect(answer).toHaveBeenCalledWith(expect.objectContaining({ allow: false })))
    })

    it('stays open while the room talks, and closes on a correction', async () => {
      let words = '그 식당 진짜 맛있더라'
      const { h, card, answer, chunk, wait } = await withCard(() => words)
      const steer = vi.spyOn(h.controller.orchestrator, 'steer')
      await card()
      steer.mockClear()
      wait(500)
      await chunk(speechChunk())
      await chunk(silenceChunk())
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(answer).not.toHaveBeenCalled()
      expect(steer).not.toHaveBeenCalled()
      expect(h.controller.getState().pendingApproval).toBeDefined()
      words = '아니 그거 말고 저장 눌러줘'
      await chunk(speechChunk())
      await chunk(silenceChunk())
      await vi.waitFor(() => expect(steer).toHaveBeenCalled())
    })

    it('is not approved by words begun before it came up', async () => {
      const { h, card, answer, chunk, wait } = await withCard(() => '네')
      await chunk(speechChunk())
      wait(100)
      await card()
      wait(500)
      await chunk(silenceChunk())
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(answer).not.toHaveBeenCalled()
      expect(h.controller.getState().pendingApproval).toBeDefined()
    })
  })

  it('an answer typed under an open card answers it; anything else is what to do instead', async () => {
    let clock = 1000
    const h = makeHarness(() => clock)
    await h.controller.invoke('settings.update', [{ mode: 'drive' }])
    await h.controller.invoke('session.start', [{}])
    const answer = vi.spyOn(h.controller.orchestrator, 'respondToApproval')
    const steer = vi.spyOn(h.controller.orchestrator, 'steer')
    const card = async (): Promise<void> => {
      await h.controller.invoke('session.sendText', [{ text: 'send the email' }])
      await vi.waitFor(() => expect(h.controller.getState().pendingApproval).toBeDefined(), { timeout: 5000 })
    }
    const type = (text: string): Promise<unknown> => h.controller.invoke('session.steer', [{ text }])

    await card()
    // Sent the moment the card came up: written before it, so it allows nothing.
    await type('네')
    expect(answer).not.toHaveBeenCalled()
    clock += 5000
    await type('네')
    expect(answer).toHaveBeenLastCalledWith(expect.objectContaining({ allow: true, scope: 'once' }))
    expect(steer).not.toHaveBeenCalled()

    await vi.waitFor(() => expect(h.controller.getState().pendingApproval).toBeDefined(), { timeout: 5000 })
    clock += 5000
    await type('취소')
    expect(answer).toHaveBeenLastCalledWith(expect.objectContaining({ allow: false }))

    await card()
    clock += 5000
    answer.mockClear()
    await type('Say Friday instead')
    expect(steer).toHaveBeenCalledWith('Say Friday instead')
    expect(answer.mock.calls.some(([decision]) => decision.allow)).toBe(false)
  })

  it('Stop drops what was being said instead of running it as the next task', async () => {
    const transcribe = vi.fn(async () => 'open Safari')
    const h = makeHarness(undefined, { stt: { transcribe } as unknown as LocalStt })
    const steer = vi.spyOn(h.controller.orchestrator, 'steer')
    await h.controller.invoke('audio.startListening', [])
    await h.controller.audio.handleChunk(speechChunk(), 16000)
    await h.controller.invoke('session.stop', [{ reason: 'user' }])
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(steer).not.toHaveBeenCalled()
    expect(userTranscripts(h.events)).toEqual([])
  })

  it('"remember that …" is saved to memory, apart from the instructions, not run as a task', async () => {
    const h = makeHarness()
    const steer = vi.spyOn(h.controller.orchestrator, 'steer')
    await h.controller.invoke('session.sendText', [{ text: 'Remember that I use Apple Mail for email' }])
    await vi.waitFor(async () => {
      const view = (await h.controller.invoke('settings.getV2', [])) as { customInstructions?: string; memory?: string[] }
      expect(view.memory).toEqual(['I use Apple Mail for email'])
      expect(view.customInstructions).toBe('')
    })
    expect(steer).not.toHaveBeenCalled()
    expect(h.executed).toEqual([])
    const replies = engineEvents(h.events).filter((e) => e.type === 'transcript' && e.role === 'assistant')
    expect(replies.map((e) => (e.type === 'transcript' ? e.text : ''))).toEqual(['Got it. I’ll remember that.'])
  })

  it('"when I say …" saves a routine, and the phrase alone then runs it with no model call (Opensky workflows)', async () => {
    const h = makeHarness()
    await h.controller.invoke('session.sendText', [{ text: 'When I say "page down", scroll down' }])
    await vi.waitFor(async () => {
      const view = (await h.controller.invoke('settings.getV2', [])) as { memory?: string[] }
      expect(view.memory).toEqual(['When I say “page down”, scroll down'])
    })
    expect(h.executed).toEqual([])
    await h.controller.invoke('session.sendText', [{ text: 'Page down.' }])
    await vi.waitFor(() => expect(h.executed).toEqual(['scroll']))

    // The request just made can be kept the same way.
    await h.controller.invoke('session.sendText', [{ text: 'save that as a routine called more' }])
    await vi.waitFor(async () => {
      const view = (await h.controller.invoke('settings.getV2', [])) as { memory?: string[] }
      expect(view.memory).toContain('When I say “more”, scroll down')
    })
  })

  it('"slow down" saves a slower pacing at once, with no model call (Skydive mouse speed, by voice)', async () => {
    const h = makeHarness()
    await h.controller.invoke('settings.update', [{ localCommands: true }])
    const submit = vi.spyOn(h.controller.orchestrator as unknown as { submitTurn: () => Promise<void> }, 'submitTurn')
    await h.controller.invoke('session.sendText', [{ text: '천천히 해' }])
    await vi.waitFor(async () => {
      const view = (await h.controller.invoke('settings.getV2', [])) as { actionSpeed?: string }
      expect(view.actionSpeed).toBe('deliberate')
    })
    expect(submit).not.toHaveBeenCalled()
  })

  it('toggles audio listening commands without throwing', async () => {
    const h = makeHarness()
    await h.controller.invoke('audio.startListening', [])
    expect(h.controller.audio.isListening).toBe(true)
    await h.controller.invoke('audio.stopListening', [])
    expect(h.controller.audio.isListening).toBe(false)
    expect(h.controller.getState().sessionId).toBeTruthy()
  })

  it('routes voice transcripts through orchestrator.steer', async () => {
    const stt = {
      transcribe: vi.fn(async () => 'scroll the page down')
    } as unknown as LocalStt
    const h = makeHarness(undefined, { stt })
    await h.controller.invoke('settings.update', [{ autoListen: false }])
    const steer = vi.spyOn(h.controller.orchestrator, 'steer').mockResolvedValue(undefined)
    await h.controller.invoke('session.start', [{}])
    h.controller.audio.startListening()
    await h.controller.audio.handleChunk(speechChunk(), 16000)
    await h.controller.audio.handleChunk(silenceChunk(), 16000)
    await vi.waitFor(() => {
      expect(steer).toHaveBeenCalledWith('scroll the page down')
    })
    expect(h.controller.audio.isListening).toBe(false)
  })

  it('ends the utterance early for "hide numbers", and for "clear that" and "make it red" only while marks are on screen', async () => {
    const h = makeHarness()
    await h.controller.invoke('settings.update', [{ localCommands: true }])
    const isInstant = (h.controller.audio as unknown as { deps: { isInstant: (text: string) => boolean } }).deps.isInstant
    expect(isInstant('지워줘')).toBe(false)
    expect(isInstant('make it red')).toBe(false)
    expect(isInstant('번호 숨겨')).toBe(true)
    expect(isInstant('뭐라고 했어?')).toBe(true)
    expect(isInstant('받아쓰기 시작')).toBe(true)
    expect(isInstant('계속해')).toBe(false)
    vi.spyOn(h.controller.orchestrator, 'marksOnScreen', 'get').mockReturnValue(true)
    expect(isInstant('지워줘')).toBe(true)
    expect(isInstant('make it red')).toBe(true)
    expect(isInstant('make it nicer')).toBe(false)
    // One everyday thing, whole as it is.
    expect(isInstant('make it bigger')).toBe(true)
    expect(isInstant('scroll down')).toBe(true)
    vi.spyOn(h.controller.orchestrator, 'currentPhase', 'get').mockReturnValue('paused')
    expect(isInstant('계속해')).toBe(true)
  })

  it('tells the renderer when the mic opens and closes', async () => {
    const h = makeHarness()
    await h.controller.invoke('audio.startListening', [])
    await h.controller.invoke('audio.stopListening', [])
    const mic = engineEvents(h.events).filter((event) => event.type === 'mic')
    expect(mic.map((event) => event.type === 'mic' && event.listening)).toEqual([true, false])
  })

  it('closes a quiet mic after 2 minutes with no task, and speech restarts the count (idle listening costs)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const h = makeHarness()
      await h.controller.invoke('audio.startListening', [])
      await vi.advanceTimersByTimeAsync(100_000)
      await h.controller.audio.handleChunk(speechChunk(), 16000)
      await vi.advanceTimersByTimeAsync(100_000)
      expect(h.controller.audio.isListening).toBe(true)
      await vi.advanceTimersByTimeAsync(21_000)
      expect(h.controller.audio.isListening).toBe(false)
      expect(engineEvents(h.events).filter((event) => event.type === 'mic').at(-1)).toMatchObject({ listening: false, idle: true })
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps listening after a correction when "keep listening" is on', async () => {
    const stt = { transcribe: vi.fn(async () => 'use the other account') } as unknown as LocalStt
    const h = makeHarness(undefined, { stt })
    await h.controller.invoke('settings.update', [{ pushToTalk: false, autoListen: true }])
    const steer = vi.spyOn(h.controller.orchestrator, 'steer').mockResolvedValue(undefined)
    await h.controller.invoke('session.start', [{}])
    await h.controller.invoke('audio.startListening', [])
    await h.controller.audio.handleChunk(speechChunk(), 16000)
    await h.controller.audio.handleChunk(silenceChunk(), 16000)
    await vi.waitFor(() => expect(steer).toHaveBeenCalledWith('use the other account'))
    expect(h.controller.audio.isListening).toBe(true)
  })

  it('marks later words that sound like no request as overheard, never the first ones, a command or an answer', async () => {
    let heard = '그 식당 진짜 맛있더라'
    const h = makeHarness(undefined, { stt: { transcribe: vi.fn(async () => heard) } as unknown as LocalStt })
    await h.controller.invoke('settings.update', [{ pushToTalk: false, autoListen: true }])
    const steer = vi.spyOn(h.controller.orchestrator, 'steer').mockResolvedValue(undefined)
    await h.controller.invoke('session.start', [{}])
    const say = async (words: string): Promise<unknown> => {
      heard = words
      steer.mockClear()
      await h.controller.audio.handleChunk(speechChunk(), 16000)
      await h.controller.audio.handleChunk(silenceChunk(), 16000)
      await vi.waitFor(() => expect(steer).toHaveBeenCalledTimes(1))
      return steer.mock.calls[0]?.[1]
    }
    await h.controller.invoke('audio.startListening', [])
    expect(await say('그 식당 진짜 맛있더라')).toBeUndefined()
    expect(await say('엄마 나 지금 회의 중이야')).toEqual({ overheard: true })
    expect(await say('메일 앱 열어줘')).toBeUndefined()
    // Opened again by hand: the first words are yours again.
    await h.controller.invoke('audio.stopListening', [{}])
    await h.controller.invoke('audio.startListening', [])
    expect(await say('두 번째 거')).toBeUndefined()
  })

  describe('words heard over music', () => {
    const hear = async (sure: number, words: string, more: { working?: boolean; dictating?: boolean } = {}) => {
      const h = makeHarness(undefined, { stt: { hear: vi.fn(async () => ({ text: words, sure })) } as unknown as LocalStt })
      await h.controller.invoke('settings.update', [{ pushToTalk: false, autoListen: true }])
      const orchestrator = h.controller.orchestrator
      const steer = vi.spyOn(orchestrator, 'steer').mockResolvedValue(undefined)
      const sayUnclear = vi.spyOn(orchestrator, 'sayUnclear')
      vi.spyOn(orchestrator, 'working', 'get').mockReturnValue(more.working ?? false)
      vi.spyOn(orchestrator, 'inDictation', 'get').mockReturnValue(more.dictating ?? false)
      await h.controller.invoke('session.start', [{}])
      await h.controller.invoke('audio.startListening', [])
      await h.controller.audio.handleChunk(speechChunk(), 16000)
      await h.controller.audio.handleChunk(silenceChunk(), 16000)
      await new Promise((done) => setTimeout(done, 20))
      return { call: steer.mock.calls[0], saidSo: sayUnclear.mock.calls.length }
    }

    it('start nothing and stop nothing when they could not be made out', async () => {
      expect(await hear(0.4, 'Take me e a')).toEqual({ call: undefined, saidSo: 1 })
      expect(await hear(0.4, 'Take me e a', { working: true })).toEqual({ call: undefined, saidSo: 0 })
      expect((await hear(0.95, 'T.', { working: true })).call).toBeUndefined()
      // Half sure and not a request: a lyric does not interrupt the work.
      expect((await hear(0.7, '다 사랑', { working: true })).call).toBeUndefined()
    })

    it('go to the brain with a warning when some may be wrong, and as they are when they are sure', async () => {
      expect((await hear(0.7, '세상에서 다크 모드 켜줘')).call).toEqual(['세상에서 다크 모드 켜줘', { unclear: true }])
      expect((await hear(0.95, '설정에서 다크 모드 켜줘')).call).toEqual(['설정에서 다크 모드 켜줘'])
    })

    it('are taken as they come while dictating, and an instant command is known by its words', async () => {
      expect((await hear(0.4, '오늘은 비가 왔다', { dictating: true })).call?.[0]).toBe('오늘은 비가 왔다')
      expect((await hear(0.5, '아래로 스크롤해줘', { working: true })).call?.[0]).toBe('아래로 스크롤해줘')
    })
  })

  it('leaves the app that was worked in where it is after a spoken request, and hands the keyboard back after a typed one', async () => {
    const returnFocus = vi.fn()
    const h = makeHarness(undefined, { returnFocus, stt: { transcribe: vi.fn(async () => '아래로 스크롤해줘') } as unknown as LocalStt })
    await h.controller.invoke('settings.update', [{ providerId: 'ollama', pushToTalk: false, autoListen: true, localCommands: true }])
    await h.controller.invoke('session.start', [{}])
    await h.controller.invoke('session.setMode', [{ mode: 'drive' }])
    await h.controller.invoke('audio.startListening', [])
    await h.controller.audio.handleChunk(speechChunk(), 16000)
    await h.controller.audio.handleChunk(silenceChunk(), 16000)
    await vi.waitFor(() => expect(returnFocus).toHaveBeenCalledTimes(1), { timeout: 5000 })
    expect(h.executed).toContain('scroll')
    expect(returnFocus).toHaveBeenLastCalledWith(false)
    await h.controller.invoke('session.sendText', [{ text: '아래로 스크롤해줘' }])
    await vi.waitFor(() => expect(returnFocus).toHaveBeenCalledTimes(2), { timeout: 5000 })
    expect(returnFocus).toHaveBeenLastCalledWith(true)
  })

  it('tells the microphone when another app plays sound, also when that starts later', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      let music: boolean | null = false
      const h = makeHarness(undefined, { soundPlaying: async () => music })
      const mics = (): unknown[] => h.events.flatMap((e) => (e.type === 'mic' ? [[e.listening, e.music ?? false]] : []))
      await h.controller.invoke('audio.startListening', [])
      await vi.advanceTimersByTimeAsync(100)
      expect(mics()).toEqual([[true, false]])
      music = true
      await vi.advanceTimersByTimeAsync(3100)
      expect(mics()).toEqual([[true, false], [true, true]])
      await h.controller.invoke('audio.stopListening', [{}])
      await h.controller.invoke('audio.startListening', [])
      await vi.advanceTimersByTimeAsync(100)
      expect(mics().slice(2)).toEqual([[false, false], [true, true]])
      // Closed before the answer came: it does not open again.
      void h.controller.invoke('audio.startListening', [])
      await h.controller.invoke('audio.stopListening', [{}])
      await vi.advanceTimersByTimeAsync(10_000)
      expect(mics().at(-1)).toEqual([false, false])
    } finally {
      vi.useRealTimers()
    }
  })

  it('routes the session.steer bridge command through orchestrator.steer', async () => {
    const h = makeHarness()
    const steer = vi.spyOn(h.controller.orchestrator, 'steer').mockResolvedValue(undefined)
    await h.controller.invoke('session.start', [{}])
    await h.controller.invoke('session.steer', [{ text: '  use the other account  ' }])
    expect(steer).toHaveBeenCalledWith('use the other account')
  })

  it('ignores echo transcripts while TTS is speaking in auto mode', async () => {
    const spoken = 'Clicking the main area and checking the result.'
    const transcribe = vi.fn(async () => spoken)
    let aborts = 0
    let startSpeak!: () => void
    const speakStarted = new Promise<void>((resolve) => {
      startSpeak = resolve
    })
    const h = makeHarness(undefined, {
      stt: { transcribe } as unknown as LocalStt,
      speakHook: (_text, signal) =>
        new Promise<void>((resolve) => {
          startSpeak()
          signal.addEventListener(
            'abort',
            () => {
              aborts += 1
              resolve()
            },
            { once: true }
          )
        })
    })
    await h.controller.invoke('settings.update', [
      { localCommands: false, ttsEnabled: true, approvalMode: 'full-access', actionSpeed: 'fast' }
    ])
    const turn = h.controller.orchestrator.sendText('summarize this page')
    await speakStarted

    h.controller.audio.startListening()
    await h.controller.audio.handleChunk(speechChunk(), 16000)
    await h.controller.audio.handleChunk(silenceChunk(), 16000)
    await vi.waitFor(() => {
      expect(transcribe).toHaveBeenCalled()
    })
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(aborts).toBe(0)
    expect(ttsStops(h.events)).toBe(0)
    expect(userTranscripts(h.events)).toEqual(['summarize this page'])

    await h.controller.invoke('session.stop', [{ reason: 'test' }])
    await turn
  })

  it('stops TTS and steers on real (non-echo) speech in auto mode', async () => {
    const transcribe = vi.fn(async () => 'scroll down')
    let aborts = 0
    let startSpeak!: () => void
    const speakStarted = new Promise<void>((resolve) => {
      startSpeak = resolve
    })
    let speakCalls = 0
    const h = makeHarness(undefined, {
      stt: { transcribe } as unknown as LocalStt,
      speakHook: (_text, signal) => {
        speakCalls += 1
        if (speakCalls === 1) {
          startSpeak()
          return new Promise<void>((resolve) => {
            signal.addEventListener(
              'abort',
              () => {
                aborts += 1
                resolve()
              },
              { once: true }
            )
          })
        }
        return undefined
      }
    })
    await h.controller.invoke('settings.update', [
      { localCommands: false, ttsEnabled: true, approvalMode: 'full-access', actionSpeed: 'fast' }
    ])
    const turn = h.controller.orchestrator.sendText('summarize this page')
    await speakStarted

    h.controller.audio.startListening()
    await h.controller.audio.handleChunk(speechChunk(), 16000)
    await h.controller.audio.handleChunk(silenceChunk(), 16000)
    await vi.waitFor(() => {
      expect(aborts).toBe(1)
    })
    await vi.waitFor(() => {
      expect(userTranscripts(h.events)).toContain('scroll down')
    })
    await vi.waitFor(() => {
      expect(speakCalls).toBe(2)
    })
    expect(ttsStops(h.events)).toBeGreaterThanOrEqual(1)
    await turn
    await h.controller.invoke('session.stop', [{ reason: 'test' }])
  })

  it('honors bargeInMode always (VAD speech-start barge-in) and off (echo-only ignore)', async () => {
    for (const mode of ['always', 'off'] as const) {
      let startSpeak!: () => void
      const speakStarted = new Promise<void>((resolve) => {
        startSpeak = resolve
      })
      let transcribeText = mode === 'always' ? 'echo phrase' : 'scroll down'
      const transcribe = vi.fn(async () => transcribeText)
      let aborts = 0
      const h = makeHarness(undefined, {
        stt: { transcribe } as unknown as LocalStt,
        speakHook: (_text, signal) => {
          startSpeak()
          return new Promise<void>((resolve) => {
            signal.addEventListener(
              'abort',
              () => {
                aborts += 1
                resolve()
              },
              { once: true }
            )
          })
        }
      })
      await h.controller.invoke('settings.update', [
        {
          localCommands: false,
          ttsEnabled: true,
          approvalMode: 'full-access',
          actionSpeed: 'fast',
          bargeInMode: mode
        }
      ])
      const turn = h.controller.orchestrator.sendText('summarize this page')
      await speakStarted
      h.controller.audio.startListening()
      await h.controller.audio.handleChunk(speechChunk(), 16000)
      if (mode === 'always') {
        // Speech-start alone barges in immediately, before any transcript.
        await vi.waitFor(() => {
          expect(ttsStops(h.events)).toBeGreaterThanOrEqual(1)
        })
        expect(transcribe).not.toHaveBeenCalled()
      } else {
        // Off ignores non-stop speech while TTS is active (no stop/steer).
        await h.controller.audio.handleChunk(silenceChunk(), 16000)
        await vi.waitFor(() => {
          expect(transcribe).toHaveBeenCalled()
        })
        await new Promise((resolve) => setTimeout(resolve, 20))
        expect(ttsStops(h.events)).toBe(0)
        expect(aborts).toBe(0)
        expect(userTranscripts(h.events)).toEqual(['summarize this page'])

        // Whole-utterance stop phrases still work in off mode.
        transcribeText = 'stop'
        await h.controller.audio.handleChunk(speechChunk(), 16000)
        await h.controller.audio.handleChunk(silenceChunk(), 16000)
        await vi.waitFor(() => {
          expect(h.controller.orchestrator.currentPhase).toBe('idle')
        })
        expect(ttsStops(h.events)).toBeGreaterThanOrEqual(1)
      }
      await h.controller.invoke('session.stop', [{ reason: 'test' }])
      await turn
    }
  })

  it('"stop" with nothing of Freedive\'s under way is said to the song that plays (TASK-92)', async () => {
    const h = makeHarness(undefined, { stt: { transcribe: vi.fn(async () => '멈춰') } as unknown as LocalStt })
    await h.controller.invoke('settings.update', [{ pushToTalk: false, autoListen: true }])
    await h.controller.invoke('session.start', [{}])
    const steer = vi.spyOn(h.controller.orchestrator, 'steer').mockResolvedValue(undefined)
    const stop = vi.spyOn(h.controller.orchestrator, 'stop').mockResolvedValue(undefined)
    const plays = vi.spyOn(h.controller.orchestrator, 'stopsWhatPlays').mockReturnValue(true)
    const say = async (): Promise<void> => {
      await h.controller.invoke('audio.startListening', [])
      await h.controller.audio.handleChunk(speechChunk(), 16000)
      await h.controller.audio.handleChunk(silenceChunk(), 16000)
    }
    await say()
    await vi.waitFor(() => expect(steer).toHaveBeenCalledWith('멈춰'))
    expect(stop).not.toHaveBeenCalled()
    plays.mockReturnValue(false)
    await say()
    await vi.waitFor(() => expect(stop).toHaveBeenCalledWith('voice'))
    expect(steer).toHaveBeenCalledTimes(1)
  })

  it('tracks the TTS speaking tail and lets speech through after it expires', async () => {
    let now = 1000
    const spoken = 'Clicking the main area and checking the result.'
    const transcribe = vi.fn(async () => spoken)
    const h = makeHarness(
      () => now,
      {
        stt: { transcribe } as unknown as LocalStt,
        speakHook: async () => undefined
      }
    )
    const steer = vi.spyOn(h.controller.orchestrator, 'steer').mockResolvedValue(undefined)
    await h.controller.invoke('settings.update', [
      { localCommands: false, ttsEnabled: true, approvalMode: 'full-access', actionSpeed: 'fast' }
    ])
    await h.controller.orchestrator.sendText('summarize this page')

    h.controller.audio.startListening()
    await h.controller.audio.handleChunk(speechChunk(), 16000)
    await h.controller.audio.handleChunk(silenceChunk(), 16000)
    await vi.waitFor(() => {
      expect(transcribe).toHaveBeenCalled()
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(steer).not.toHaveBeenCalled()

    now += TTS_ECHO_TAIL_MS + 1
    h.controller.audio.startListening()
    await h.controller.audio.handleChunk(speechChunk(), 16000)
    await h.controller.audio.handleChunk(silenceChunk(), 16000)
    await vi.waitFor(() => {
      expect(transcribe).toHaveBeenCalledTimes(2)
      expect(steer).toHaveBeenCalledWith(spoken)
    })
  })

  it('pauses active work via session.pause and waits for hand back before planning again', async () => {
    let startSpeak!: () => void
    const speakStarted = new Promise<void>((resolve) => {
      startSpeak = resolve
    })
    const h = makeHarness(undefined, {
      speakHook: (_text, signal) =>
        new Promise<void>((resolve) => {
          startSpeak()
          signal.addEventListener('abort', () => resolve(), { once: true })
        })
    })
    await h.controller.invoke('settings.update', [
      { localCommands: false, ttsEnabled: true, approvalMode: 'full-access', actionSpeed: 'fast' }
    ])
    const turn = h.controller.orchestrator.sendText('summarize this page')
    await speakStarted
    h.controller.audio.startListening()
    await h.controller.invoke('session.pause', [{ reason: 'takeover' }])
    expect(h.controller.orchestrator.currentPhase).toBe('paused')
    expect(h.controller.audio.isListening).toBe(false)
    expect(
      engineEvents(h.events).some(
        (event) => event.type === 'error' && event.code === 'session-paused'
      )
    ).toBe(true)
    await turn
    // Speech no longer holds actions back, so some may run before the pause.
    const ranBeforePause = h.executed.length
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.executed).toHaveLength(ranBeforePause)
    // Hand back plans the request again from a fresh look; nothing from the old plan is replayed.
    await h.controller.invoke('session.resume', [])
    expect(h.controller.orchestrator.currentPhase).not.toBe('paused')
  })

  it('takes a new spoken request while paused, but still not its own voice', async () => {
    let words = 'Clicking the main area and checking the result.'
    const transcribe = vi.fn(async () => words)
    const h = makeHarness(undefined, { stt: { transcribe } as unknown as LocalStt })
    const steer = vi.spyOn(h.controller.orchestrator, 'steer').mockResolvedValue(undefined)
    await h.controller.invoke('settings.update', [{ localCommands: false, ttsEnabled: true, approvalMode: 'full-access', actionSpeed: 'fast' }])
    // Demo says that sentence aloud; the tail of its own voice is still in the room.
    await h.controller.orchestrator.sendText('summarize this page')
    await h.controller.invoke('session.pause', [{ reason: 'takeover' }])
    vi.spyOn(h.controller.orchestrator, 'currentPhase', 'get').mockReturnValue('paused')
    const say = async (text: string): Promise<void> => {
      words = text
      const before = transcribe.mock.calls.length
      h.controller.audio.startListening()
      await h.controller.audio.handleChunk(speechChunk(), 16000)
      await h.controller.audio.handleChunk(silenceChunk(), 16000)
      await vi.waitFor(() => expect(transcribe.mock.calls.length).toBeGreaterThan(before))
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    await say(words)
    expect(steer).not.toHaveBeenCalled()
    await say('open the calendar instead')
    expect(steer).toHaveBeenCalledWith('open the calendar instead')
  })

  it('stops idle capture after 30s and resumes with invalidation on session or panel activity', async () => {
    vi.useFakeTimers()
    try {
      const h = makeHarness()
      await h.controller.invoke('settings.update', [{ autoListen: false }])
      h.controller.start()
      expect(h.captureStart).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(IDLE_CAPTURE_STOP_MS - 1)
      expect(h.captureStop).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(h.captureStop).toHaveBeenCalledTimes(1)

      await h.controller.invoke('session.start', [{}])
      expect(h.captureStart).toHaveBeenCalledTimes(2)
      expect(h.captureInvalidate).toHaveBeenCalledTimes(1)
      await h.controller.invoke('session.stop', [{ reason: 'user' }])
      await vi.advanceTimersByTimeAsync(IDLE_CAPTURE_STOP_MS)
      expect(h.captureStop).toHaveBeenCalledTimes(2)

      await h.controller.invoke('panel.show', [])
      expect(h.captureStart).toHaveBeenCalledTimes(3)
      expect(h.captureInvalidate).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('never stops capture while an approval is pending', async () => {
    vi.useFakeTimers()
    try {
      const h = makeHarness()
      await h.controller.invoke('settings.update', [
        {
          mode: 'drive',
          actionSpeed: 'fast',
          localCommands: false,
          approvalCountdownSec: 60
        }
      ])
      h.controller.start()
      await h.controller.invoke('session.start', [{}])
      await h.controller.invoke('session.sendText', [{ text: 'send the email' }])
      for (let i = 0; i < 20; i += 1) {
        if (h.controller.getState().pendingApproval) break
        await vi.advanceTimersByTimeAsync(100)
      }
      expect(h.controller.getState().pendingApproval).toBeTruthy()
      const stopsBefore = h.captureStop.mock.calls.length
      await vi.advanceTimersByTimeAsync(IDLE_CAPTURE_STOP_MS)
      expect(h.controller.getState().pendingApproval).toBeTruthy()
      expect(h.captureStop).toHaveBeenCalledTimes(stopsBefore)
      await h.controller.invoke('session.stop', [{ reason: 'test' }])
    } finally {
      vi.useRealTimers()
    }
  })

  it('ignores pointer samples while a Freedive window has focus', async () => {
    vi.useFakeTimers()
    try {
      let focused = true
      const h = makeHarness(undefined, { isOwnWindowFocused: () => focused })
      let pointer = { x: 10, y: 10 }
      h.driver.pointerPosition = () => pointer
      const notify = vi.spyOn(h.controller.orchestrator, 'notifyPointerSample')
      h.controller.start()
      await vi.advanceTimersByTimeAsync(50)
      pointer = { x: 20, y: 10 }
      await vi.advanceTimersByTimeAsync(50)
      expect(notify).not.toHaveBeenCalled()

      focused = false
      pointer = { x: 30, y: 10 }
      await vi.advanceTimersByTimeAsync(50)
      expect(notify).toHaveBeenCalledWith({ x: 30, y: 10, at: expect.any(Number) })
    } finally {
      vi.useRealTimers()
    }
  })

  it('passes saved or runtime STT consent into LocalStt options on settings updates', async () => {
    const updateOptions = vi.fn()
    const h = makeHarness(undefined, {
      stt: { transcribe: async () => '', updateOptions } as unknown as LocalStt
    })
    await h.controller.invoke('settings.update', [{ sttConsent: true }])
    expect(updateOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({ consent: true })
    )

    const hookUpdate = vi.fn()
    const getSttConsent = vi.fn(() => false)
    const prompted = makeHarness(undefined, {
      stt: { transcribe: async () => '', updateOptions: hookUpdate } as unknown as LocalStt,
      getSttConsent
    })
    await prompted.controller.invoke('settings.update', [{ sttConsent: true }])
    expect(getSttConsent).toHaveBeenCalled()
    expect(hookUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ consent: false }))
  })

  it('does not record audio egress for local STT with a BYOK text provider', async () => {
    const h = makeHarness()
    await h.controller.invoke('session.start', [{}])
    h.controller.audio.startListening()
    const chunk = pcmBase64(new Int16Array(16000))
    await h.controller.invoke('audio.chunk', [{ pcm16Base64: chunk, sampleRate: 16000 }])
    await h.controller.invoke('session.stop', [{ reason: 'test' }])
    expect(h.controller.getEgress()?.totalAudioSeconds ?? 0).toBe(0)
  })

  it('records only audio actually sent to a realtime provider and follows provider switches', async () => {
    const h = makeHarness()
    const record = vi.spyOn(h.controller.orchestrator, 'recordAudioEgress')
    let connected = true
    let accept = true
    const fakeResident = {
      get isConnected() {
        return connected
      },
      sendAudio: vi.fn(() => accept),
      bargeIn: vi.fn(),
      invalidate: vi.fn(),
      close: vi.fn(async () => undefined)
    }
    await h.controller.invoke('settings.update', [{ providerId: 'openai-realtime' }])
    ;(h.controller as unknown as { residentRealtime: unknown }).residentRealtime = fakeResident
    h.controller.audio.startListening()
    const oneSecond = pcmBase64(new Int16Array(16000))
    await h.controller.invoke('audio.chunk', [{ pcm16Base64: oneSecond, sampleRate: 16000 }])
    expect(record).toHaveBeenCalledWith('openai-realtime', 1)
    expect(record).toHaveBeenCalledTimes(1)

    accept = false
    await h.controller.invoke('audio.chunk', [{ pcm16Base64: oneSecond, sampleRate: 16000 }])
    expect(record).toHaveBeenCalledTimes(1)

    accept = true
    await h.controller.invoke('settings.update', [{ providerId: 'demo' }])
    await h.controller.invoke('audio.chunk', [{ pcm16Base64: oneSecond, sampleRate: 16000 }])
    expect(record).toHaveBeenCalledTimes(1)
  })
})
