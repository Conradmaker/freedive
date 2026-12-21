import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DisplaySnapshot, PlatformInfo } from '@shared/bridge'
import type { Provider, ProviderResponse } from '@shared/provider'
import {
  CLAUDE_CLI_DESCRIPTOR,
  CODEX_CLI_DESCRIPTOR,
  ANTIGRAVITY_CLI_DESCRIPTOR,
  GEMINI_CLI_DESCRIPTOR,
  COPILOT_CLI_DESCRIPTOR,
  OPENCODE_CLI_DESCRIPTOR,
  CURSOR_CLI_DESCRIPTOR,
  KIMI_CLI_DESCRIPTOR,
  QWEN_CLI_DESCRIPTOR
} from '../../src/shared/provider-descriptors'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { AppController } from '../../src/main/app/controller'
import { SettingsStore } from '../../src/main/settings/store'

const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 1,
  primary: true
}

const PLATFORM_INFO: PlatformInfo = {
  os: 'macos',
  arch: 'arm64',
  release: 'test',
  inputDriver: 'fake',
  captureDriver: 'fake',
  displays: [DISPLAY],
  activeDisplayId: 1,
  capabilities: { voice: true, localStt: true, tts: true, accessibility: true, passwordFieldDetection: true }
}

describe('Wave 4: provider caching, textFirst CLI expansion, and abortDestructive protection', () => {
  it('enables textFirst across all subscription CLIs; Claude interrupts a stopped step, so it is not abortDestructive (TASK-55)', () => {
    expect(CLAUDE_CLI_DESCRIPTOR.abortDestructive).toBeUndefined()
    for (const desc of [
      CODEX_CLI_DESCRIPTOR,
      CLAUDE_CLI_DESCRIPTOR,
      ANTIGRAVITY_CLI_DESCRIPTOR,
      GEMINI_CLI_DESCRIPTOR,
      COPILOT_CLI_DESCRIPTOR,
      OPENCODE_CLI_DESCRIPTOR,
      CURSOR_CLI_DESCRIPTOR,
      KIMI_CLI_DESCRIPTOR,
      QWEN_CLI_DESCRIPTOR
    ]) {
      expect(desc.textFirst, desc.id).toBe(true)
    }
  })

  it('skips speculative partial/prefetch LLM calls on abortDestructive providers to protect a warm resident process', async () => {
    const planCalls = vi.fn(async (): Promise<ProviderResponse> => ({
      providerId: 'cli-claude',
      actions: [{ type: 'done', summary: 'ok' }]
    }))
    const provider: Provider = {
      descriptor: { ...CLAUDE_CLI_DESCRIPTOR, abortDestructive: true },
      plan: planCalls
    }
    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      mode: 'drive',
      approvalMode: 'full-access',
      streamingIntentEnabled: true,
      localCommands: false,
      providerId: 'cli-claude'
    }
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'fake', execute: async () => ({ ok: true }), releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Safari' })
      },
      frames: {
        snapshot: async () => ({
          mimeType: 'image/jpeg',
          dataBase64: 'AAA',
          width: 1280,
          height: 800,
          display: DISPLAY,
          capturedAt: Date.now()
        })
      },
      getProvider: () => provider,
      settings: () => settings,
      earlyStart: () => true,
      emit: () => undefined
    })

    await orchestrator.startSession()
    await orchestrator.handlePartialTranscript('open Spotify and')
    await orchestrator.handlePartialTranscript('scroll down')
    await orchestrator.prefetchPlan('open the preferences panel')
    // Zero speculative LLM calls that could kill the warm Claude slot!
    expect(planCalls).not.toHaveBeenCalled()

    // Normal finalized turn still executes cleanly.
    await orchestrator.sendText('open the preferences panel')
    expect(planCalls).toHaveBeenCalledTimes(1)
  })

  it('caches turn provider instances in AppController so warm() and reasoning capability persist', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-w4-'))
    try {
      const store = await SettingsStore.open(dir, {
        isAvailable: async () => true,
        encrypt: async (v) => Buffer.from(v, 'utf8'),
        decrypt: async (b) => b.toString('utf8')
      })
      const fetchCalls: string[] = []
      const fetchImpl = vi.fn(async (input: string | URL | Request) => {
        fetchCalls.push(String(input))
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({ data: [] }),
          text: async () => JSON.stringify({ data: [] })
        } as unknown as Response
      })
      const controller = new AppController({
        version: '0.3.0',
        store,
        fetchImpl,
        driver: { id: 'fake', label: 'Fake', available: true, execute: async () => ({ ok: true }), releaseKeys: async () => undefined },
        frames: {
          snapshot: async () => ({
            mimeType: 'image/jpeg',
            dataBase64: '',
            width: 1280,
            height: 800,
            display: DISPLAY,
            capturedAt: Date.now()
          })
        },
        broadcast: () => undefined,
        platformInfo: () => PLATFORM_INFO,
        permissions: async () => [],
        requestPermission: async (kind) => ({ kind, status: 'granted', canRequest: false }),
        doctor: async () => ({ platform: PLATFORM_INFO, checks: [], ok: true })
      })
      await controller.invoke('settings.update', [{ providerId: 'openai', model: 'gpt-6-luna', apiKey: 'sk-test-1234567890' }])
      const resolve = (controller as unknown as { resolveProvider: (id: string) => Provider }).resolveProvider.bind(controller)
      const first = resolve('openai')
      const second = resolve('openai')
      expect(second).toBe(first)

      // Switching model invalidates cache and produces a fresh configured provider.
      await controller.invoke('settings.update', [{ providerId: 'openai', model: 'gpt-6.1-terra' }])
      const third = resolve('openai')
      expect(third).not.toBe(first)

      // Session startup invokes warm() on the cached HTTP provider.
      await controller.invoke('session.start', [{}])
      await vi.waitFor(() => expect(fetchCalls.length).toBeGreaterThanOrEqual(1))
      controller.dispose()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
