import { afterEach, expect, it, vi } from 'vitest'
import type { Action } from '@shared/actions'
import { runLiveSelfTest } from '../../src/cli/live-self-test'

const execute = vi.fn(async (_action: Action) => ({ ok: true }))
const create = vi.fn()
const focused = vi.fn(() => true)
const clicks = vi.fn(() => 1)
const fieldFocused = vi.fn(() => true)

vi.mock('../../src/main/platform/factory', () => ({
  currentPlatform: () => 'windows',
  createPlatformDriver: () => ({ available: true, id: 'windows-sendinput', execute })
}))

vi.mock('../../src/main/capture/capture-controller', () => ({
  CaptureController: class {
    stats = { lastSourceName: 'Screen', lastBytes: 180, lastCaptureMs: 1 }
    snapshot = () => ({ width: 640, height: 480, dataBase64: 'x'.repeat(240) })
    stop() {}
  }
}))

vi.mock('electron', () => ({
  app: { focus() {} },
  desktopCapturer: { getSources: () => [{ name: 'Freedive Live Self-Test' }] },
  screen: {
    getCursorScreenPoint: () => ({ x: 20, y: 15 }),
    getPrimaryDisplay: () => ({
      id: 1,
      bounds: { x: 0, y: 0, width: 1280, height: 720 },
      workArea: { x: 0, y: 0, width: 1280, height: 680 },
      scaleFactor: 1
    })
  },
  BrowserWindow: class {
    constructor() { create() }
    loadURL() {}
    show() {}
    focus() {}
    once() {}
    isFocused = focused
    isDestroyed = () => false
    destroy() {}
    getContentBounds = () => ({ x: 10, y: 10, width: 500, height: 320 })
    webContents = {
      executeJavaScript(script: string) {
        if (script === 'window.__clicks') return clicks()
        if (script.includes('activeElement')) return fieldFocused()
        if (script === 'window.__value') {
          const typed = execute.mock.calls.find(([action]) => action.type === 'type')?.[0]
          return typed?.type === 'type' ? typed.text : ''
        }
        return { x: 60, y: 50 }
      }
    }
  }
}))

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

async function runWithWindow() {
  vi.useFakeTimers()
  const result = runLiveSelfTest()
  await vi.runAllTimersAsync()
  return result
}

it('fails the live self-test when no test window can be created', async () => {
  create.mockImplementationOnce(() => { throw new Error('Window creation failed') })
  const report = await runLiveSelfTest()
  expect(report.ok).toBe(false)
  expect(report.checks).toContainEqual(
    expect.objectContaining({ passed: false, detail: expect.stringContaining('Window creation failed') })
  )
})

it('never dispatches input to an unfocused test window', async () => {
  focused.mockReturnValueOnce(false)
  expect((await runWithWindow()).ok).toBe(false)
  expect(execute).not.toHaveBeenCalled()
})

it('stops after a missed button click', async () => {
  clicks.mockReturnValueOnce(0)
  expect((await runWithWindow()).ok).toBe(false)
  expect(execute.mock.calls.map(([action]) => action.type)).toEqual(['click'])
})

it('requires the test field to have focus before typing', async () => {
  fieldFocused.mockReturnValueOnce(false)
  expect((await runWithWindow()).ok).toBe(false)
  expect(execute.mock.calls.some(([action]) => action.type === 'type')).toBe(false)
})

it('round-trips non-ASCII input through the test field', async () => {
  const report = await runWithWindow()
  expect(report.ok).toBe(true)
  expect(execute).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'type', text: expect.stringContaining('안녕하세요') }),
    expect.anything()
  )
})
