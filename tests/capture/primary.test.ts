import { beforeEach, expect, it, vi } from 'vitest'
import { CaptureController } from '../../src/main/capture/capture-controller'

const sources = vi.fn()
const displays = vi.fn()
const bounds = { x: 0, y: 0, width: 640, height: 480 }
const primary = { id: 42, scaleFactor: 1, bounds, workArea: bounds }

vi.mock('electron', () => ({
  desktopCapturer: { getSources: () => sources() },
  screen: { getPrimaryDisplay: () => primary, getAllDisplays: () => displays() },
  nativeImage: {}
}))

function source(id: string, name = 'Screen ' + id) {
  return {
    display_id: id,
    name,
    thumbnail: {
      isEmpty: () => false,
      resize: ({ width, height }: { width: number; height: number }) => ({
        toBitmap: () => Buffer.alloc(width * height * 4)
      }),
      toBitmap: () => Buffer.from(name),
      toJPEG: () => Buffer.from(name),
      getSize: () => bounds
    }
  }
}

beforeEach(() => {
  sources.mockReset()
  displays.mockReset().mockReturnValue([primary, { ...primary, id: 12 }])
})

it('selects the primary display by ID, independent of source order', async () => {
  const capture = new CaptureController()
  sources.mockResolvedValue([source('12'), source('42')])
  const frame = await capture.snapshot()
  expect(frame?.display.id).toBe(42)
  expect(frame?.dataBase64).toBe(Buffer.from('Screen 42').toString('base64'))
})

it('accepts an unnamed display ID only with a single screen and a single source', async () => {
  const capture = new CaptureController()
  displays.mockReturnValue([primary])
  sources.mockResolvedValue([source('')])
  expect(await capture.snapshot()).not.toBeNull()
  sources.mockResolvedValue([source('12')])
  expect(await capture.snapshot()).toBeNull()
  expect(capture.peek()).toBeNull()
})

it('discards prior frames when capture fails or the primary screen is ambiguous', async () => {
  const capture = new CaptureController({ excludedSourceNames: ['excluded'] })
  for (const missing of [[source('12')], [source('')], [source('42', 'excluded')], []]) {
    sources.mockResolvedValueOnce([source('42')]).mockResolvedValueOnce(missing)
    expect(await capture.snapshot()).not.toBeNull()
    expect(await capture.snapshot()).toBeNull()
    expect(capture.peek()).toBeNull()
  }
  sources.mockResolvedValueOnce([source('42')]).mockRejectedValueOnce(new Error('no screen'))
  expect(await capture.snapshot()).not.toBeNull()
  expect(await capture.snapshot()).toBeNull()
  expect(capture.peek()).toBeNull()
})
