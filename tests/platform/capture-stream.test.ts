import { afterEach, describe, expect, it, vi } from 'vitest'
import { CaptureController, type CaptureImage, type CaptureOptions } from '../../src/main/capture/capture-controller'
import type { EyesTarget, Look, Waited } from '../../src/main/capture/eyes'

// TASK-96: while Freedive works its pictures come from a stream of the screen, and are captured one by one only where there is none.
const made: Array<{ width: number; height: number }> = []
vi.mock('electron', () => ({
  desktopCapturer: {},
  screen: {},
  nativeImage: { createFromBitmap: (bytes: Buffer, size: { width: number; height: number }) => { made.push(size); return picture(size.width, size.height, bytes[0]!) } }
}))
const jpegs: number[] = []
function picture(width: number, height: number, fill: number): CaptureImage {
  return {
    isEmpty: () => false,
    getSize: () => ({ width, height }),
    toBitmap: () => Buffer.alloc(width * height * 4, fill),
    resize: (to: { width: number; height: number }) => picture(to.width, to.height, fill),
    crop: (to: { width: number; height: number }) => picture(to.width, to.height, fill),
    toJPEG: () => { jpegs.push(fill); return Buffer.from(`jpeg ${width}x${height} ${fill}`) }
  } as unknown as CaptureImage
}
const screenOf = (id: number, x: number) => ({ id, label: `Screen ${id}`, bounds: { x, y: 0, width: 1440, height: 900 }, workArea: { x, y: 0, width: 1440, height: 870 }, scaleFactor: 2 })

function sit(options: CaptureOptions = {}, now = { at: 1_000 }) {
  const asked: string[] = []
  const waits: Array<Parameters<NonNullable<CaptureOptions['eyes']>['wait']>[0]> = []
  let target: string | undefined
  let open: string | undefined
  /** What the stream shows; the same object as long as nothing moves. */
  let shown: Look | null = { seq: 3, age: 0, width: 1280, height: 800, bytes: Buffer.alloc(8, 50) }
  let answer: Waited | null = { seq: 3, moved: false, done: false }
  const cursor = { x: 100, y: 100 }
  const eyes = {
    open: async (to: EyesTarget) => { target = JSON.stringify(to); asked.push(`open ${to.display}`); return true },
    ready: (to: EyesTarget) => open !== undefined && open === JSON.stringify(to),
    close: async () => { asked.push('close'); open = target = undefined },
    look: async () => { asked.push('look'); return shown },
    wait: async (one: (typeof waits)[number]) => { waits.push(one); return answer },
    dispose: () => { asked.push('dispose') }
  }
  const capture = new CaptureController({
    eyes,
    maxEdge: 1280,
    now: () => now.at,
    backend: {
      getDisplays: () => [screenOf(1, 0), screenOf(2, 1440)],
      getPrimaryDisplay: () => screenOf(1, 0),
      getCursorPoint: () => cursor,
      getSources: async () => { asked.push('capture'); return [1, 2].map((id) => ({ name: `Screen ${id}`, display_id: String(id), thumbnail: picture(1280, 800, 90) })) }
    },
    ...options
  } as CaptureOptions)
  controllers.push(capture)
  return {
    capture, asked, waits, cursor, now,
    /** The helper has opened what it was asked for. */
    opened: () => { open = target },
    target: () => (target ? (JSON.parse(target) as EyesTarget) : undefined),
    shows: (look: Look | null) => { shown = look },
    answers: (one: Waited | null) => { answer = one }
  }
}
const controllers: CaptureController[] = []
afterEach(() => { for (const one of controllers.splice(0)) one.stop(); made.length = jpegs.length = 0 })
const FRESH = { fresh: true, diffOnly: true }

describe('pictures from the stream', () => {
  it('are captured as before until it is open, and come from it then', async () => {
    const { capture, asked, opened, target } = sit({ shownWindows: () => [42] })
    capture.start()
    expect(asked).toEqual(['open 1'])
    // In the size the brain sees them, without Freedive's own windows but for the one it shows.
    expect(target()).toEqual({ display: 1, width: 1280, height: 800, without: [process.pid], but: [42] })
    expect((await capture.snapshot(FRESH))?.display.id).toBe(1)
    expect([asked.includes('capture'), asked.includes('look'), capture.stats.lastSourceName]).toEqual([true, false, 'Screen 1'])

    opened()
    asked.length = 0
    const frame = await capture.snapshot(FRESH)
    expect([frame?.width, frame?.height, frame?.display.id, frame?.dataBase64]).toEqual([1280, 800, 1, ''])
    expect([asked, capture.stats.lastSourceName]).toEqual([['look'], 'stream'])
    expect(Buffer.from((await capture.encodeFrame(frame!))!.dataBase64, 'base64').toString()).toBe('jpeg 1280x800 50')
  })

  it('without being started, or once stopped, there is none', async () => {
    const { capture, asked, opened } = sit()
    expect(await capture.motion(0)).toBeNull()
    await capture.snapshot(FRESH)
    expect(asked).toEqual(['capture'])
    capture.start()
    opened()
    expect(await capture.motion(0)).toBe(false)
    capture.stop()
    expect(asked.at(-1)).toBe('close')
    expect(await capture.motion(0)).toBeNull()
    capture.dispose()
    expect(asked.at(-1)).toBe('dispose')
  })

  it('make no new image of one that has not changed, and know it for the same', async () => {
    const { capture, opened, shows } = sit()
    capture.start()
    opened()
    const [one, two] = [await capture.snapshot(FRESH), await capture.snapshot(FRESH)]
    expect(made).toHaveLength(1)
    expect(await capture.detailChange(one!, two!)).toBe(false)
    expect(await capture.diffFrames(one!, two!)).toMatchObject({ changedRatio: 0 })
    shows({ seq: 4, age: 0, width: 1280, height: 800, bytes: Buffer.alloc(8, 200) })
    const three = await capture.snapshot(FRESH)
    expect(made).toHaveLength(2)
    expect(await capture.detailChange(two!, three!)).toBe(true)
  })

  it('are not compared letter by letter with one that was captured: the colours are a shade off', async () => {
    const { capture, opened, shows } = sit()
    capture.start()
    const captured = await capture.snapshot(FRESH)
    opened()
    shows({ seq: 4, age: 0, width: 1280, height: 800, bytes: Buffer.alloc(8, 93) })
    const streamed = await capture.snapshot(FRESH)
    expect(await capture.detailChange(captured!, streamed!)).toBeNull()
  })

  it('when the stream gives none are captured, at once', async () => {
    const { capture, asked, opened, shows } = sit()
    capture.start()
    opened()
    shows(null)
    expect((await capture.snapshot(FRESH))?.width).toBe(1280)
    expect(asked.slice(-2)).toEqual(['look', 'capture'])
  })

  it('follow the work to another display: captured there until its stream is open', async () => {
    const { capture, asked, waits, opened, cursor, target } = sit()
    capture.start()
    opened()
    await capture.snapshot(FRESH)
    cursor.x = 2_000
    asked.length = 0
    expect((await capture.snapshot(FRESH))?.display.id).toBe(2)
    expect(asked).toEqual(['open 2', 'capture'])
    expect(await capture.motion(50)).toBeNull()
    opened()
    // What was looked at last was a picture of the other stream: its number says nothing here.
    await capture.motion(50)
    expect(waits.at(-1)).toEqual({ ms: 50 })
    expect([(await capture.snapshot(FRESH))?.display.id, asked.at(-1), target()?.display]).toEqual([2, 'look', 2])
  })

  it('of one window in the background are captured: the stream shows the display', async () => {
    const window = { windowId: 77, bounds: { x: 0, y: 0, width: 800, height: 600 } }
    const { capture, asked } = sit({ targetWindow: () => window })
    capture.start()
    expect(await capture.motion(0)).toBeNull()
    await capture.snapshot(FRESH)
    expect([asked.some((what) => /open|look/.test(what)), asked.includes('capture')]).toEqual([false, true])
  })
})

describe('waiting for something to move', () => {
  it('counts from the picture that was looked at last, then from the one that was said to have moved', async () => {
    const { capture, waits, opened, answers } = sit()
    capture.start()
    opened()
    await capture.snapshot(FRESH)
    answers({ seq: 7, moved: true, done: true })
    expect(await capture.motion(300)).toBe(true)
    // Not looked at in between: the same movement is not told twice.
    answers({ seq: 7, moved: false, done: false })
    expect(await capture.motion(299.6)).toBe(false)
    expect(waits).toEqual([{ since: 3, ms: 300 }, { since: 7, ms: 300 }])
  })

  it('whether it stands still is asked of the window in front, and says nothing about what was seen', async () => {
    const { capture, waits, opened, answers } = sit({ frontWindow: () => ({ x: 144, y: 90, width: 720, height: 450 }) })
    capture.start()
    opened()
    await capture.snapshot(FRESH)
    answers({ seq: 9, moved: true, done: true })
    expect(await capture.motion(500, 80)).toBe(true)
    answers({ seq: 9, moved: true, done: false })
    expect(await capture.motion(500, 80)).toBe(false)
    expect(waits[0]).toEqual({ since: 3, ms: 500, still: 80, area: [128, 80, 640, 400] })
    expect(waits[1]!.since).toBe(3)
    answers(null)
    expect(await capture.motion(500, 80)).toBeNull()
  })

  it('a look of its own accord does not count as one', async () => {
    vi.useFakeTimers()
    try {
      const { capture, waits, opened, shows, asked } = sit({ fps: 2 })
      capture.start()
      opened()
      await capture.snapshot(FRESH)
      shows({ seq: 8, age: 0, width: 1280, height: 800, bytes: Buffer.alloc(8, 200) })
      const looks = asked.length
      await vi.advanceTimersByTimeAsync(600)
      expect(asked.length).toBeGreaterThan(looks)
      await capture.motion(100)
      expect(waits).toEqual([{ since: 3, ms: 100 }])
    } finally {
      vi.useRealTimers()
    }
  })
})
