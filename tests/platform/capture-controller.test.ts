import { describe, expect, it, vi } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import {
  CaptureController,
  type CaptureBackend,
  type CaptureImage,
  type CaptureSource
} from '../../src/main/capture/capture-controller'
import {
  nearestDisplayToPoint,
  resolveCaptureSource,
  selectTargetDisplay,
  thumbnailSizeForDisplay,
  type CaptureDisplay
} from '../../src/main/platform/displays'

const primaryDisplay: CaptureDisplay = {
  id: 1,
  label: 'Built-in',
  bounds: { x: 0, y: 0, width: 1440, height: 900 },
  workArea: { x: 0, y: 0, width: 1440, height: 870 },
  scaleFactor: 2
}

const externalDisplay: CaptureDisplay = {
  id: 2,
  label: 'External',
  bounds: { x: 1440, y: -200, width: 2560, height: 1440 },
  workArea: { x: 1440, y: -200, width: 2560, height: 1400 },
  scaleFactor: 1
}

class FakeImage implements CaptureImage {
  constructor(
    readonly width: number,
    readonly height: number,
    readonly fill = 40
  ) {}

  isEmpty(): boolean {
    return this.width <= 0 || this.height <= 0
  }

  toBitmap(): Buffer {
    const bitmap = Buffer.alloc(Math.max(1, this.width * this.height * 4))
    bitmap.fill(this.fill)
    return bitmap
  }

  getSize(): { width: number; height: number } {
    return { width: this.width, height: this.height }
  }

  resize(options: {
    width: number
    height: number
    quality?: 'good' | 'better' | 'best'
  }): CaptureImage {
    return new FakeImage(options.width, options.height, this.fill)
  }

  toJPEG(quality: number): Buffer {
    return Buffer.from(`jpeg:${this.width}x${this.height}:q${quality}:fill${this.fill}`)
  }
}

interface FakeBackend extends CaptureBackend {
  cursor: { x: number; y: number }
  sources: CaptureSource[]
  requests: Array<{ width: number; height: number }>
}

function makeBackend(options: {
  displays?: CaptureDisplay[]
  sources?: CaptureSource[]
  cursor?: { x: number; y: number }
  primary?: CaptureDisplay
} = {}): FakeBackend {
  const displays = options.displays ?? [primaryDisplay, externalDisplay]
  const primary = options.primary ?? displays[0] ?? primaryDisplay
  const backend: FakeBackend = {
    cursor: options.cursor ?? { x: 100, y: 100 },
    sources: options.sources ?? [],
    requests: [],
    getDisplays: () => displays,
    getPrimaryDisplay: () => primary,
    getCursorPoint: () => backend.cursor,
    async getSources(request) {
      backend.requests.push({ ...request.thumbnailSize })
      return backend.sources
    }
  }
  return backend
}

function source(
  name: string,
  displayId: string,
  width = 2560,
  height = 1440,
  fill = 10
): CaptureSource {
  return {
    name,
    display_id: displayId,
    thumbnail: new FakeImage(width, height, fill)
  }
}

function controllerFor(
  backend: FakeBackend,
  now: () => number = () => 1000
): CaptureController {
  return new CaptureController({ maxEdge: 1280, backend, now })
}

describe('CaptureController multi-monitor consistency', () => {
  it('matches the source display_id to the display under the cursor and labels the frame honestly', async () => {
    const backend = makeBackend({
      cursor: { x: 2000, y: 100 },
      sources: [source('Built-in screen', '1', 2880, 1800), source('External screen', '2', 2560, 1440)]
    })
    const controller = controllerFor(backend)
    expect(controller.currentTargetDisplay()?.id).toBe(2)
    const frame = await controller.snapshot()
    expect(frame).not.toBeNull()
    expect(frame!.display.id).toBe(2)
    expect(frame!.display.primary).toBe(false)
    expect(frame!.display.bounds).toEqual(externalDisplay.bounds)
    expect(frame!.width).toBe(1280)
    expect(frame!.height).toBe(720)
    expect(backend.requests[0]).toEqual({ width: 1280, height: 720 })
    expect(controller.stats).toMatchObject({
      captures: 1,
      emitted: 1,
      lastSourceName: 'External screen',
      lastDisplayId: 2,
      lastTargetDisplayId: 2,
      lastMatch: 'display-id',
      lastFallback: false,
      fallbacks: 0,
      mismatches: 0,
      lastThumbnailWidth: 1280,
      lastThumbnailHeight: 720
    })
    expect(controller.stats.lastIssue).toBeUndefined()
  })

  describe('with the front window on another display than the mouse (Opensky)', () => {
    const sources = () => [source('Built-in screen', '1', 2880, 1800), source('External screen', '2', 2560, 1440)]
    const onExternal = { x: 1700, y: 0, width: 900, height: 700 }

    it('looks at the window, and at the mouse only when the request points with it or no window is in front', async () => {
      let front: typeof onExternal | null = onExternal
      const backend = makeBackend({ cursor: { x: 100, y: 100 }, sources: sources() })
      const controller = new CaptureController({ backend, now: () => 1000, followFrontWindow: true, frontWindow: () => front })
      expect(controller.currentDisplay()?.id).toBe(2)
      expect((await controller.snapshot())!.display.id).toBe(2)
      controller.followPointer(true)
      expect(controller.currentDisplay()?.id).toBe(1)
      expect((await controller.snapshot())!.display.id).toBe(1)
      controller.followPointer(false)
      front = null
      expect(controller.currentDisplay()?.id).toBe(1)
    })

    it('asks which window is in front before a look, so a just-opened app is seen at once', async () => {
      let front = { x: 100, y: 100, width: 600, height: 500 }
      const refreshFrontWindow = vi.fn(async () => (front = onExternal))
      const controller = new CaptureController({
        backend: makeBackend({ cursor: { x: 100, y: 100 }, sources: sources() }),
        now: () => 1000,
        followFrontWindow: true,
        frontWindow: () => front,
        refreshFrontWindow
      })
      expect((await controller.snapshot())!.display.id).toBe(2)
      expect(refreshFrontWindow).toHaveBeenCalledTimes(1)
    })

    it('does not wait on a window that never answers, and asks nothing with one display', async () => {
      const refreshFrontWindow = vi.fn(() => new Promise<never>(() => undefined))
      const options = { now: () => 1000, followFrontWindow: true, frontWindow: () => onExternal, refreshFrontWindow }
      const two = new CaptureController({ backend: makeBackend({ sources: sources() }), ...options })
      expect((await two.snapshot())!.display.id).toBe(2)
      refreshFrontWindow.mockClear()
      const one = new CaptureController({ backend: makeBackend({ displays: [primaryDisplay], sources: sources().slice(0, 1) }), ...options })
      expect((await one.snapshot())!.display.id).toBe(1)
      expect(refreshFrontWindow).not.toHaveBeenCalled()
    })
  })

  it('prefers an explicit target display over the cursor and sizes thumbnails from that display', async () => {
    const backend = makeBackend({
      cursor: { x: 100, y: 100 },
      sources: [source('Built-in screen', '1', 2880, 1800), source('External screen', '2', 2560, 1440)]
    })
    const controller = controllerFor(backend)
    controller.setTargetDisplayId(2)
    const frame = await controller.snapshot()
    expect(frame!.display.id).toBe(2)
    expect(backend.requests[0]).toEqual({ width: 1280, height: 720 })

    controller.setTargetDisplayId(undefined)
    const primaryFrame = await controller.snapshot()
    expect(primaryFrame!.display.id).toBe(1)
    expect(primaryFrame!.display.primary).toBe(true)
    expect(backend.requests[1]).toEqual({ width: 1280, height: 800 })
    expect(primaryFrame!.width).toBe(1280)
    expect(primaryFrame!.height).toBe(800)
  })

  it('maps sources positionally only when all display_ids are empty and counts match', async () => {
    const backend = makeBackend({
      cursor: { x: 2000, y: 100 },
      sources: [
        source('Display A', '', 2880, 1800),
        source('Display B', '', 2560, 1440)
      ]
    })
    const controller = controllerFor(backend)
    const frame = await controller.snapshot()
    expect(frame!.display.id).toBe(2)
    expect(frame!.display.primary).toBe(false)
    expect(controller.stats.lastMatch).toBe('index')
    expect(controller.stats.mismatches).toBe(0)
  })

  it('never labels an unmatched source as the primary display', async () => {
    const backend = makeBackend({
      cursor: { x: 2000, y: 100 },
      sources: [source('Mystery screen', '99', 2560, 1440)]
    })
    const controller = controllerFor(backend)
    const frame = await controller.snapshot()
    expect(frame).toBeNull()
    expect(controller.peek()).toBeNull()
    expect(controller.stats.captures).toBe(0)
    expect(controller.stats.mismatches).toBe(1)
    expect(controller.stats.lastMatch).toBe('none')
    expect(controller.stats.lastIssue).toBe('source-unresolved')
  })

  it('does not guess an index mapping when source and display counts differ', async () => {
    const backend = makeBackend({
      cursor: { x: 2000, y: 100 },
      sources: [source('Only screen', '', 2560, 1440)]
    })
    const controller = controllerFor(backend)
    expect(await controller.snapshot()).toBeNull()
    expect(controller.stats.mismatches).toBe(1)
    expect(controller.stats.lastIssue).toBe('source-unresolved')
  })

  it('falls back to a known source with its real display metadata, flagged as fallback', async () => {
    const backend = makeBackend({
      cursor: { x: 2000, y: 100 },
      sources: [source('Built-in screen', '1', 2880, 1800)]
    })
    const controller = controllerFor(backend)
    const frame = await controller.snapshot()
    expect(frame).not.toBeNull()
    expect(frame!.display.id).toBe(1)
    expect(frame!.display.primary).toBe(true)
    expect(controller.stats.lastTargetDisplayId).toBe(2)
    expect(controller.stats.lastDisplayId).toBe(1)
    expect(controller.stats.lastFallback).toBe(true)
    expect(controller.stats.fallbacks).toBe(1)
    expect(controller.stats.lastIssue).toBe('target-unmatched')
  })

  it('resets the change gate when the captured display switches', async () => {
    let now = 1000
    const samePixels = () => new FakeImage(2560, 1440, 42)
    const backend = makeBackend({
      cursor: { x: 100, y: 100 },
      sources: [
        { name: 'Built-in screen', display_id: '1', thumbnail: samePixels() },
        { name: 'External screen', display_id: '2', thumbnail: samePixels() }
      ]
    })
    const controller = controllerFor(backend, () => now)

    const first = await controller.snapshot()
    expect(first!.display.id).toBe(1)
    expect(controller.stats.emitted).toBe(1)

    now = 1500
    await controller.snapshot()
    expect(controller.stats.emitted).toBe(1)
    expect(controller.peek()!.display.id).toBe(1)

    backend.cursor = { x: 2000, y: 100 }
    now = 1600
    const switched = await controller.snapshot()
    expect(switched!.display.id).toBe(2)
    expect(controller.stats.emitted).toBe(2)
    expect(controller.peek()!.display.id).toBe(2)

    backend.cursor = { x: 100, y: 100 }
    now = 1700
    const back = await controller.snapshot()
    expect(back!.display.id).toBe(1)
    expect(controller.stats.emitted).toBe(3)
  })

  it('returns null from diffFrames for frames captured on different displays', async () => {
    const controller = controllerFor(makeBackend())
    const base = {
      mimeType: 'image/jpeg' as const,
      dataBase64: 'AAAA',
      width: 1280,
      height: 720,
      capturedAt: 1
    }
    const displayOne: DisplaySnapshot = {
      id: 1,
      bounds: primaryDisplay.bounds,
      workArea: primaryDisplay.workArea,
      scaleFactor: primaryDisplay.scaleFactor,
      primary: true
    }
    const displayTwo: DisplaySnapshot = {
      id: 2,
      bounds: externalDisplay.bounds,
      workArea: externalDisplay.workArea,
      scaleFactor: externalDisplay.scaleFactor,
      primary: false
    }
    expect(
      await controller.diffFrames(
        { ...base, display: displayOne },
        { ...base, display: displayTwo }
      )
    ).toBeNull()
  })

  it('diffs cached captured frames in memory without JPEG decoding and reuses fresh frames within window', async () => {
    let now = 1000
    const backend = makeBackend({
      cursor: { x: 100, y: 100 },
      sources: [source('Built-in screen', '1', 1280, 800, 10)]
    })
    const controller = controllerFor(backend, () => now)
    const a = await controller.snapshot()
    expect(a).not.toBeNull()
    now = 1100
    // Within 180ms reuse window, returns cached frame without calling backend again.
    const reused = await controller.snapshot({ reuseWithinMs: 180 })
    expect(reused).toBe(a)
    expect(backend.requests).toHaveLength(1)

    // Fresh capture sees new pixels and diffs in-memory via cached thumbs (no Electron nativeImage decode).
    backend.sources = [source('Built-in screen', '1', 1280, 800, 200)]
    now = 1120
    const b = await controller.snapshot({ fresh: true })
    expect(b).not.toBeNull()
    expect(backend.requests).toHaveLength(2)
    const diff = await controller.diffFrames(a!, b!)
    expect(diff).not.toBeNull()
    expect(diff!.score).toBeGreaterThan(100)
    expect(diff!.changedRatio).toBe(1)
  })
})

describe('display helpers', () => {
  const primarySnapshot = {
    id: 1,
    bounds: primaryDisplay.bounds,
    workArea: primaryDisplay.workArea,
    scaleFactor: primaryDisplay.scaleFactor,
    primary: true
  }
  const externalSnapshot = {
    id: 2,
    bounds: externalDisplay.bounds,
    workArea: externalDisplay.workArea,
    scaleFactor: externalDisplay.scaleFactor,
    primary: false
  }

  it('selects displays by point including negative origins and gap fallback', () => {
    expect(selectTargetDisplay([primarySnapshot, externalSnapshot], { point: { x: 1500, y: -100 } })?.id).toBe(2)
    expect(selectTargetDisplay([primarySnapshot, externalSnapshot], { point: { x: 100, y: 100 } })?.id).toBe(1)
    // A point just outside the external display on the top-left picks the nearest display.
    expect(nearestDisplayToPoint([primarySnapshot, externalSnapshot], { x: 1440, y: -250 })?.id).toBe(2)
    expect(
      selectTargetDisplay([primarySnapshot, externalSnapshot], {
        point: { x: 100, y: 100 },
        preferredId: 2
      })?.id
    ).toBe(2)
    expect(selectTargetDisplay([], { point: { x: 0, y: 0 } })).toBeUndefined()
  })

  it('computes thumbnail sizes from bounds × scaleFactor and clamps proportionally', () => {
    expect(thumbnailSizeForDisplay(primaryDisplay)).toEqual({ width: 2880, height: 1800 })
    expect(thumbnailSizeForDisplay(externalDisplay)).toEqual({ width: 2560, height: 1440 })
    expect(
      thumbnailSizeForDisplay({
        bounds: { x: 0, y: 0, width: 2560, height: 1600 },
        scaleFactor: 2
      })
    ).toEqual({ width: 3456, height: 2160 })
    expect(
      thumbnailSizeForDisplay({
        bounds: { x: 0, y: 0, width: 1000, height: 800 },
        scaleFactor: 0
      })
    ).toEqual({ width: 1000, height: 800 })
  })

  it('resolves capture sources without relabeling unmatched sources as primary', () => {
    const displays: DisplaySnapshot[] = [
      { ...primarySnapshot, name: 'Built-in' },
      { ...externalSnapshot, name: 'External' }
    ]
    const exact = resolveCaptureSource(
      displays,
      [
        { name: 'Primary', display_id: '1' },
        { name: 'External', display_id: '2' }
      ],
      { targetId: 2 }
    )
    expect(exact.match?.display.id).toBe(2)
    expect(exact.match?.matchedBy).toBe('display-id')
    expect(exact.match?.fallback).toBe(false)

    const fallback = resolveCaptureSource(displays, [{ name: 'Primary', display_id: '1' }], {
      targetId: 2
    })
    expect(fallback.match?.display.id).toBe(1)
    expect(fallback.match?.fallback).toBe(true)
    expect(fallback.reason).toBe('target-unmatched')

    const unresolved = resolveCaptureSource(displays, [{ name: 'Unknown', display_id: '9' }], {
      targetId: 2
    })
    expect(unresolved.match).toBeUndefined()
    expect(unresolved.reason).toBe('source-unresolved')
  })
})

describe('CaptureController stalls', () => {
  it('gives up on a capture that hangs, keeps the last frame, and captures again next time', async () => {
    const backend = makeBackend({ sources: [source('Built-in screen', '1', 2880, 1800)] })
    const controller = controllerFor(backend)
    const first = await controller.snapshot()
    expect(first).not.toBeNull()
    const working = backend.getSources
    backend.getSources = (request) => {
      backend.requests.push({ ...request.thumbnailSize })
      return new Promise(() => undefined)
    }
    vi.useFakeTimers()
    try {
      const stalled = controller.snapshot()
      await vi.advanceTimersByTimeAsync(5000)
      expect(await stalled).toBe(first)
    } finally {
      vi.useRealTimers()
    }
    backend.getSources = working
    const before = backend.requests.length
    expect(await controller.snapshot()).not.toBeNull()
    expect(backend.requests.length).toBe(before + 1)
  })
})

describe('CaptureController background mode', () => {
  const locked = { windowId: 42, bounds: { x: 1500, y: 100, width: 800, height: 600 } }

  it('captures only the locked window and frames clicks by its bounds', async () => {
    const backend = makeBackend({
      sources: [
        { id: 'window:7:0', name: 'Other', thumbnail: new FakeImage(800, 600, 1) },
        { id: 'window:42:0', name: 'Mail', thumbnail: new FakeImage(800, 600, 9) }
      ]
    })
    const controller = new CaptureController({ maxEdge: 1280, backend, targetWindow: () => locked })
    const frame = await controller.snapshot()
    expect(frame!.display.id).toBe(2)
    expect(frame!.display.bounds).toEqual(locked.bounds)
    expect(Buffer.from(frame!.dataBase64, 'base64').toString()).toContain('fill9')
    expect(backend.requests.at(-1)).toEqual({ width: 800, height: 600 })
  })

  it('sends nothing when the locked window is gone', async () => {
    const backend = makeBackend({ sources: [{ id: 'window:7:0', name: 'Other', thumbnail: new FakeImage(800, 600) }] })
    const controller = new CaptureController({ maxEdge: 1280, backend, targetWindow: () => locked })
    expect(await controller.snapshot()).toBeNull()
  })
})
