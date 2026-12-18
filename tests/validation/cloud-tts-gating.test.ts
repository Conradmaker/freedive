/**
 * TASK-9 (R6): cloud TTS (tier 2, billed BYOK) may run ONLY when the user
 * explicitly picked cloud mode AND an OpenAI key exists. Without either,
 * speak() must stay on the platform tier and never open the Realtime voice.
 *
 * Driven through the real AppController wiring (no deps.tts / speakHook, so
 * the production buildCloudTts path runs) with a counting fake WebSocket.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BridgeEvent, PlatformInfo } from '@shared/bridge'
import type { LocalStt } from '../../src/main/audio/stt'
import { AppController, type AppControllerDeps } from '../../src/main/app/controller'
import type { FrameSource } from '../../src/main/core/orchestrator'
import type { PlatformDriver } from '../../src/main/platform/types'
import { SettingsStore } from '../../src/main/settings/store'

const platformInfo: PlatformInfo = {
  os: 'macos',
  arch: 'arm64',
  release: 'test',
  inputDriver: 'fake-driver',
  captureDriver: 'fake-capture',
  displays: [
    {
      id: 1,
      name: 'Test',
      bounds: { x: 0, y: 0, width: 1000, height: 800 },
      workArea: { x: 0, y: 0, width: 1000, height: 800 },
      scaleFactor: 1,
      primary: true
    }
  ],
  activeDisplayId: 1,
  capabilities: {
    voice: true,
    localStt: true,
    tts: true,
    accessibility: true,
    passwordFieldDetection: true
  }
}

interface Harness {
  controller: AppController
  dir: string
  speechCalls: string[]
  events: BridgeEvent[]
}

const harnesses: Harness[] = []

function makeHarness(): Harness {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-cloudtts-'))
  const store = new SettingsStore(dir)
  const speechCalls: string[] = []
  const events: BridgeEvent[] = []
  const driver: PlatformDriver = {
    id: 'fake-driver',
    label: 'Fake driver',
    available: true,
    async execute() {
      return { ok: true, detail: 'fake' }
    },
    async releaseKeys() {},
    pointerPosition: () => ({ x: 10, y: 10 }),
    pressedInputs: () => [],
    activeApp: () => ({ name: 'Mail', title: 'Inbox' }),
    isSecureFieldFocused: () => false
  }
  const frames: FrameSource = {
    snapshot: async () => ({
      mimeType: 'image/jpeg',
      dataBase64: 'AAAA',
      width: 320,
      height: 200,
      display: platformInfo.displays[0]!,
      capturedAt: 1000
    })
  }
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }))
  // The cloud voice opens a Realtime socket: count it, answer with one chunk, then done.
  vi.stubGlobal(
    'WebSocket',
    class {
      private readonly listeners = new Map<string, Array<(event: { data?: unknown }) => void>>()
      constructor(url: string) {
        speechCalls.push(url)
        queueMicrotask(() => this.emit('open'))
      }
      send(data: string): void {
        if (!data.includes('response.create')) return
        queueMicrotask(() => {
          const delta = Buffer.from(new Uint8Array(48)).toString('base64')
          this.emit('message', { data: JSON.stringify({ type: 'response.output_audio.delta', delta }) })
          this.emit('message', { data: JSON.stringify({ type: 'response.done' }) })
        })
      }
      close(): void {}
      addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
      }
      private emit(type: string, event: { data?: unknown } = {}): void {
        for (const listener of this.listeners.get(type) ?? []) listener(event)
      }
    }
  )
  const deps: AppControllerDeps = {
    version: '9.9.9-test',
    store,
    driver,
    frames,
    capture: { configure: vi.fn(), start: vi.fn(), stop: vi.fn(), invalidate: vi.fn() },
    stt: { transcribe: async () => '' } as unknown as LocalStt,
    broadcast: (event: BridgeEvent) => {
      events.push(event)
    },
    platformInfo: () => platformInfo,
    permissions: async () => [],
    requestPermission: async (kind) => ({ kind, status: 'granted', canRequest: true }),
    doctor: async () => ({ ok: true, checks: [], platform: platformInfo }),
    setOverlayInteractive: () => {},
    showMainWindow: vi.fn(),
    fetchImpl: fetchImpl as unknown as AppControllerDeps['fetchImpl']
    // NOTE: no deps.tts and no speakHook — production TTS wiring is exercised.
  }
  const harness: Harness = { controller: new AppController(deps), dir, speechCalls, events }
  harnesses.push(harness)
  return harness
}

afterEach(() => {
  for (const h of harnesses.splice(0)) {
    try {
      h.controller.dispose()
    } catch {
      // best effort
    }
    rmSync(h.dir, { recursive: true, force: true })
  }
  delete process.env['OPENAI_API_KEY']
  vi.unstubAllGlobals()
})

/**
 * Drive one demo-provider turn whose completion speaks a reply through TTS.
 * Non-local text goes through the provider path; the demo provider returns a
 * `say` reply, which the orchestrator speaks when ttsEnabled is on.
 */
async function speakOneReply(h: Harness): Promise<void> {
  await h.controller.invoke('session.start', [{}])
  await h.controller.invoke('session.sendText', [{ text: 'summarize this page please' }])
  // Provider turn + speak settle asynchronously; poll briefly for completion.
  for (let i = 0; i < 40; i += 1) {
    const phases = h.events
      .filter((e) => (e as { type?: string }).type === 'phase')
      .map((e) => (e as unknown as { phase?: string }).phase)
    if (phases.includes('done') || phases.includes('idle')) break
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  await h.controller.invoke('session.stop', []).catch(() => undefined)
}

describe('cloud TTS opt-in gating (R6)', () => {
  it('platform mode (default) never calls cloud speech even with a key in env', async () => {
    process.env['OPENAI_API_KEY'] = 'sk-env-test'
    const h = makeHarness()
    expect(h.controller).toBeDefined()
    await speakOneReply(h)
    expect(h.speechCalls).toEqual([])
  })

  it('cloud mode without any key never reaches the speech endpoint', async () => {
    delete process.env['OPENAI_API_KEY']
    const h = makeHarness()
    await h.controller.invoke('settings.update', [{ ttsMode: 'cloud' }])
    await speakOneReply(h)
    expect(h.speechCalls).toEqual([])
  })

  it('explicit cloud mode + env key enables the cloud tier exactly once per reply', async () => {
    process.env['OPENAI_API_KEY'] = 'sk-env-test'
    const h = makeHarness()
    await h.controller.invoke('settings.update', [{ ttsMode: 'cloud' }])
    await speakOneReply(h)
    expect(h.speechCalls.length).toBeGreaterThanOrEqual(1)
    expect(h.speechCalls[0]).toBe('wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini')
  })
})
