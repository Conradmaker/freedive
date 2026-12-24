import { describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DisplaySnapshot, PlatformInfo } from '@shared/bridge'
import { abilitiesOf } from '../../src/main/platform/abilities'
import { wrapDriverWithEscapeGuard } from '../../src/main/platform/guarded-driver'
import { MacOsAxClient } from '../../src/main/platform/macos-ax'
import type { PlatformDriver } from '../../src/main/platform/types'
import { AppController } from '../../src/main/app/controller'
import { SettingsStore } from '../../src/main/settings/store'

const TEST_DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Test Display',
  bounds: { x: 0, y: 0, width: 1000, height: 800 },
  workArea: { x: 0, y: 0, width: 1000, height: 800 },
  scaleFactor: 1,
  primary: true
}

const TEST_PLATFORM_INFO: PlatformInfo = {
  os: 'macos',
  arch: 'arm64',
  release: 'test',
  inputDriver: 'fake',
  captureDriver: 'fake',
  displays: [TEST_DISPLAY],
  activeDisplayId: 1,
  capabilities: {
    voice: true,
    localStt: true,
    tts: true,
    accessibility: true,
    passwordFieldDetection: true
  }
}

function makeFakeAxChild() {
  const emitter = new EventEmitter()
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  const sent: Array<Record<string, unknown>> = []
  let buf = ''
  stdin.setEncoding('utf8')
  stdin.on('data', (chunk: string) => {
    buf += chunk
    for (let nl = buf.indexOf('\n'); nl !== -1; nl = buf.indexOf('\n')) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line) continue
      const req = JSON.parse(line) as Record<string, unknown>
      sent.push(req)
      stdout.write(
        JSON.stringify({
          id: req['id'],
          ok: true,
          secure: false,
          app: { name: 'Safari', pid: 42 },
          elements: []
        }) + '\n'
      )
    }
  })
  const child = Object.assign(emitter, {
    stdin,
    stdout,
    stderr,
    kill: vi.fn(() => true)
  }) as unknown as ChildProcessWithoutNullStreams
  setTimeout(() => stdout.write(JSON.stringify({ ready: true, trusted: true }) + '\n'), 0)
  return { child, sent }
}

describe('Wave 1 production wiring: wrapDriverWithEscapeGuard + AppController + MacOsAxClient', () => {
  it('forwards every optional PlatformDriver capability through the Escape guard', async () => {
    const refreshElements = vi.fn(async () => [{ role: 'Button', label: 'Save', x: 100, y: 200 }])
    const invalidateElements = vi.fn()
    const pressElement = vi.fn(async () => true)
    const focusElement = vi.fn(async () => true)
    const activateApp = vi.fn(async () => true)
    const focusedField = vi.fn(() => ({ role: 'SearchField', editable: true, secure: false, label: 'Search' }))
    const frontWindowBounds = vi.fn(() => ({ x: 0, y: 0, width: 1200, height: 800 }))
    const appBehindFreedive = vi.fn(() => 'Google Chrome')
    const dispose = vi.fn()
    const base: PlatformDriver = {
      id: 'fake',
      label: 'Fake',
      available: true,
      execute: vi.fn(async () => ({ ok: true })),
      releaseKeys: vi.fn(async () => undefined),
      pointerPosition: () => ({ x: 10, y: 20 }),
      pressedInputs: () => [],
      isSecureFieldFocused: () => false,
      focusedField,
      activeApp: () => ({ name: 'Google Chrome' }),
      frontWindowBounds,
      appBehindFreedive,
      lockTarget: vi.fn(async () => undefined),
      backgroundTarget: () => null,
      visibleElements: () => [{ role: 'Button', label: 'Save', x: 100, y: 200 }],
      refreshElements,
      invalidateElements,
      pressElement,
      focusElement,
      activateApp,
      dispose,
      resolveApp: () => ({
        ok: true,
        app: { id: 'safari', name: 'Safari', path: '/Applications/Safari.app', aliases: ['safari'] }
      })
    }

    const suppress = vi.fn()
    const restore = vi.fn()
    const guarded = wrapDriverWithEscapeGuard(base, { suppress, restore })

    expect(await guarded.refreshElements?.({ x: 0, y: 0, width: 1000, height: 800 })).toHaveLength(1)
    guarded.invalidateElements?.()
    expect(await guarded.pressElement?.('1:0')).toBe(true)
    expect(await guarded.focusElement?.('1:0')).toBe(true)
    expect(await guarded.activateApp?.('Safari')).toBe(true)
    expect(guarded.focusedField?.()).toMatchObject({ role: 'SearchField', editable: true })
    expect(guarded.frontWindowBounds?.()).toMatchObject({ width: 1200 })
    expect(guarded.appBehindFreedive?.()).toBe('Google Chrome')
    guarded.dispose?.()

    expect(refreshElements).toHaveBeenCalledTimes(1)
    expect(invalidateElements).toHaveBeenCalledTimes(1)
    expect(pressElement).toHaveBeenCalledWith('1:0')
    expect(focusElement).toHaveBeenCalledWith('1:0')
    expect(activateApp).toHaveBeenCalledWith('Safari')
    expect(dispose).toHaveBeenCalledTimes(1)

    const ac = new AbortController()
    await guarded.execute(
      { type: 'key', keys: ['escape'] },
      { dryRun: false, signal: ac.signal, display: TEST_DISPLAY, onAnchor: () => undefined }
    )
    expect(suppress).toHaveBeenCalledTimes(1)
    expect(restore).toHaveBeenCalledTimes(1)

    await guarded.execute(
      { type: 'key', keys: ['escape'] },
      { dryRun: true, signal: ac.signal, display: TEST_DISPLAY, onAnchor: () => undefined }
    )
    expect(suppress).toHaveBeenCalledTimes(1)
  })

  it('wires appBehindFreedive from driver through AppController so local browser web search works in Electron', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-w1-'))
    try {
      const store = new SettingsStore(dir)
      const executed: unknown[] = []
      const dispose = vi.fn()
      const driver = wrapDriverWithEscapeGuard(
        {
          id: 'fake',
          label: 'Fake',
          available: true,
          execute: async (action) => {
            executed.push(action)
            return { ok: true }
          },
          releaseKeys: async () => undefined,
          activeApp: () => ({ name: 'Safari' }),
          appBehindFreedive: () => 'Safari',
          dispose
        },
        { suppress: () => undefined, restore: () => undefined }
      )
      const showPanel = vi.fn()
      const controller = new AppController({
        version: '0.3.0',
        store,
        driver,
        frames: {
          snapshot: async () => ({
            mimeType: 'image/jpeg',
            dataBase64: '',
            width: 1000,
            height: 800,
            display: TEST_DISPLAY,
            capturedAt: Date.now()
          })
        },
        broadcast: () => undefined,
        platformInfo: () => TEST_PLATFORM_INFO,
        permissions: async () => [],
        requestPermission: async (kind) => ({ kind, status: 'granted', canRequest: false }),
        doctor: async () => ({ platform: TEST_PLATFORM_INFO, checks: [], ok: true }),
        showPanel
      })
      await controller.invoke('settings.update', [{ mode: 'drive', approvalMode: 'risky-only', localCommands: true }])
      await controller.invoke('panel.show', [{ focus: false }])
      expect(showPanel).toHaveBeenCalledWith(false)

      await controller.orchestrator.sendText('search for tokyo weather')
      expect(executed).toEqual([{ type: 'open-app', app: 'https://www.google.com/search?q=tokyo%20weather', browser: 'Safari' }])

      controller.dispose()
      expect(dispose).toHaveBeenCalledTimes(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('forwards excludePid to native freedive-ax helper on active() and query()', async () => {
    const fake = makeFakeAxChild()
    const client = new MacOsAxClient('/fake/freedive-ax', () => fake.child)
    await client.active(undefined, { excludePid: 9999 })
    await client.query({ x: 0, y: 0, width: 1440, height: 900 }, { excludePid: 9999 })
    expect(fake.sent[0]).toMatchObject({ cmd: 'active', excludePid: 9999 })
    expect(fake.sent[1]).toMatchObject({ cmd: 'query', excludePid: 9999 })
    client.close()
  })
})

describe('what the driver can do reaches the engine whole (TASK-88)', () => {
  it('hands on every ability with all it is given, and none that is not there', async () => {
    const calls: unknown[][] = []
    const driver = {
      id: 'macos',
      label: 'Fake',
      available: true,
      execute: async () => ({ ok: true }),
      releaseKeys: async () => undefined,
      revealNamed: async (...given: unknown[]) => (calls.push(given), true),
      linkTargets: async (...given: unknown[]) => (calls.push(given), ['https://a.example/']),
      resolveApp: async (...given: unknown[]) => (calls.push(given), { ok: false, reason: 'not-found', candidates: [] })
    } as unknown as PlatformDriver
    const handed = abilitiesOf(wrapDriverWithEscapeGuard(driver, { suppress: () => undefined, restore: () => undefined }))
    const bounds = { x: 0, y: 0, width: 10, height: 10 }
    await handed.revealNamed!('Follow', bounds, 'Ann')
    await handed.linkTargets!(['a1'], ['News'])
    await handed.resolveApp!('Figma', true)
    expect(calls).toEqual([['Follow', bounds, 'Ann'], [['a1'], ['News']], ['Figma', true]])
    expect(Object.keys(handed).sort()).toEqual(['linkTargets', 'resolveApp', 'revealNamed'])
  })
})
