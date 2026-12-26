// Perceptual frame gate and target-patch comparison adapted from Freefall
// `capture/gate.py`, `server/dispatch.py` and Opensky `controls/guard.js` (MIT)
// — see THIRD_PARTY_NOTICES.md. While Freedive works, its pictures come from a stream (`eyes.ts`) where there is one.
import { desktopCapturer, nativeImage, screen, type NativeImage } from 'electron'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { ApprovalRequest } from '@shared/events'
import type { FrameSource, ObservedFrame } from '../core/orchestrator'
import { bitmapToGray, detailChanged, diffGrayThumbs, type DetailArea, type FrameDiffResult, type GrayThumb } from '../core/frame-compare'
import { scrollMotion, type MotionBitmap, type ScrollAt, type ScrollMotion } from '../core/scroll-motion'
import {
  resolveCaptureSource,
  selectTargetDisplay,
  thumbnailSizeForDisplay,
  toDisplaySnapshot,
  type CaptureDisplay,
  type CaptureSourceLike
} from '../platform/displays'
import type { Eyes, EyesTarget } from './eyes'
import { FrameGate, hashFrame, maskOutside, targetSize, windowRectInFrame, type PixelRect } from './frame-pipeline'

/** Longest a single screen capture may take before the last frame is used instead. */
const CAPTURE_TIMEOUT_MS = 4000
/** Asking which window is in front takes under 5 ms with the native helper; never hold a capture for it. */
const FRONT_WINDOW_WAIT_MS = 100
/** The strip of screen an approval card shows, in the pixels of the frame the brain gets. */
const PREVIEW = { width: 480, height: 132 }
const PERCEPTUAL_THUMB_WIDTH = 96
const PERCEPTUAL_THUMB_HEIGHT = 60
// Target patch size for stale-target / post-check comparison (Freefall stale()).
const PATCH_SIZE = 17
const FRAME_THUMB_WIDTH = 64
const FRAME_THUMB_HEIGHT = 40

function grayThumbnail(image: CaptureImage, width: number, height: number): GrayThumb {
  const bitmap = image.resize({ width, height, quality: 'good' }).toBitmap()
  return bitmapToGray(bitmap, width, height)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export interface CaptureImage {
  isEmpty(): boolean
  toBitmap(): Buffer
  getSize(): { width: number; height: number }
  resize(options: {
    width: number
    height: number
    quality?: 'good' | 'better' | 'best'
  }): CaptureImage
  crop?(rect: { x: number; y: number; width: number; height: number }): CaptureImage
  toJPEG(quality: number): Buffer
}

export interface CaptureSource extends CaptureSourceLike {
  id?: string
  name: string
  display_id?: string
  thumbnail: CaptureImage
}

export interface CaptureBackend {
  getDisplays(): CaptureDisplay[]
  getPrimaryDisplay(): CaptureDisplay
  getCursorPoint(): { x: number; y: number }
  getSources(options: {
    types: ['screen'] | ['window']
    thumbnailSize: { width: number; height: number }
    fetchWindowIcons: boolean
  }): Promise<CaptureSource[]>
}

function electronBackend(): CaptureBackend {
  return {
    getDisplays: () => screen.getAllDisplays(),
    getPrimaryDisplay: () => screen.getPrimaryDisplay(),
    getCursorPoint: () => screen.getCursorScreenPoint(),
    getSources: (options) => desktopCapturer.getSources(options)
  }
}

export type CaptureIssue =
  | 'no-displays'
  | 'no-sources'
  | 'target-unmatched'
  | 'source-unresolved'
  | 'empty-thumbnail'
  | 'no-front-window'

export interface CaptureStats {
  captures: number
  emitted: number
  lastCaptureMs: number
  lastBytes: number
  lastSourceName: string
  /** Display id of the captured frame's honest `frame.display`. */
  lastDisplayId?: number
  /** Display id selected from explicit target/cursor/primary. */
  lastTargetDisplayId?: number
  /** How the capture source was matched to its display. */
  lastMatch: 'display-id' | 'index' | 'none'
  /** True when the captured display differed from the selected target. */
  lastFallback: boolean
  /** Count of captures that used a non-target display (honestly labeled). */
  fallbacks: number
  /** Count of capture attempts skipped because no source matched a display. */
  mismatches: number
  /** Last skip or fallback diagnostic. */
  lastIssue?: CaptureIssue
  lastThumbnailWidth: number
  lastThumbnailHeight: number
}

interface PickedSource {
  source: CaptureSource
  display: DisplaySnapshot
  matchedBy: 'display-id' | 'index'
  fallback: boolean
  thumbnailRequest: { width: number; height: number }
}

export interface CaptureOptions {
  fps?: number
  maxEdge?: number
  jpegQuality?: number
  excludedSourceNames?: string[]
  /** Send only the front window (everything else blacked out). */
  frontOnly?: boolean
  /** Front window bounds in global DIP, when the platform knows them. */
  frontWindow?: () => PixelRect | null
  /** Look at the display the front window is on, not the one the mouse was left on (Opensky). */
  followFrontWindow?: boolean
  /** Reads the front window anew, so that a just-opened app on another display is looked at and not the old one. */
  refreshFrontWindow?: () => Promise<unknown>
  /** Background mode: the locked window; when set, only it is captured. */
  targetWindow?: () => { windowId: number; bounds: PixelRect } | null
  /** A stream of the screen, open from `start` to `stop`: a look at it takes 5 ms where a capture takes 100 (macOS). */
  eyes?: Pick<Eyes, 'open' | 'ready' | 'close' | 'look' | 'wait' | 'dispose'>
  /** Freedive's windows that are to be seen like any other app's; its pointer and its panel are not. */
  shownWindows?: () => number[]
  /** Injectable screen/desktopCapturer seam for tests and headless runners. */
  backend?: CaptureBackend
  now?: () => number
}

/**
 * Electron screen capture pipeline:
 * desktopCapturer polling -> change-hash gate -> downscale -> JPEG.
 * Frames live only in memory; nothing is written to disk or telemetry.
 */
export class CaptureController implements FrameSource {
  private timer: ReturnType<typeof setInterval> | undefined
  private lastFrame: ObservedFrame | null = null
  private pendingFrame: ObservedFrame | null = null
  // Perceptual gate + 2s heartbeat (Freefall ChangeGate): unchanged screens
  // emit on heartbeat instead of leaving the model on a stale view.
  private readonly gate = new FrameGate({
    perceptual: { threshold: 1.5, heartbeatMs: 2000 }
  })
  private fps: number
  private maxEdge: number
  private readonly jpegQuality: number
  private readonly excludedSourceNames: string[]
  private frontOnly: boolean
  private readonly frontWindow: () => PixelRect | null
  private readonly targetWindow: () => { windowId: number; bounds: PixelRect } | null
  private readonly followFrontWindow: boolean
  private readonly refreshFrontWindow: (() => Promise<unknown>) | undefined
  /** "click this": what is meant is where the mouse is, whatever window is in front. */
  private pointerFirst = false
  private readonly backend: CaptureBackend
  private readonly eyes: CaptureOptions['eyes']
  private readonly shownWindows: () => number[]
  /** The picture of the stream that was looked at last, or that was said to have moved: what comes after it is new. */
  private lookedAt: number | undefined
  private readonly streamed = new WeakMap<object, CaptureImage>()
  private readonly thumbs = new WeakMap<CaptureImage, { gate: GrayThumb; frame: GrayThumb }>()
  private readonly now: () => number
  private inFlight: Promise<ObservedFrame | null> | undefined
  private inFlightFromPoll = false
  private inFlightDiffOnly = false
  private invalidated = false
  /** In-memory decoded image, native-res original & 64×40 grayscale thumb per frame to avoid JPEG decode in diffFrames and preserve Retina zoom detail. */
  private readonly frameCache = new WeakMap<
    ObservedFrame,
    { image: CaptureImage; original?: CaptureImage; thumb64: GrayThumb; streamed?: boolean }
  >()
  private preferredDisplayId: number | undefined
  private lastCapturedDisplayId: number | undefined
  readonly stats: CaptureStats = {
    captures: 0,
    emitted: 0,
    lastCaptureMs: 0,
    lastBytes: 0,
    lastSourceName: '',
    lastMatch: 'none',
    lastFallback: false,
    fallbacks: 0,
    mismatches: 0,
    lastThumbnailWidth: 0,
    lastThumbnailHeight: 0
  }

  constructor(options: CaptureOptions = {}) {
    this.fps = Math.min(5, Math.max(0.5, options.fps ?? 2))
    this.maxEdge = Math.min(2560, Math.max(320, options.maxEdge ?? 1280))
    this.jpegQuality = Math.min(95, Math.max(40, options.jpegQuality ?? 72))
    this.excludedSourceNames = options.excludedSourceNames ?? []
    this.frontOnly = options.frontOnly ?? false
    this.frontWindow = options.frontWindow ?? (() => null)
    this.targetWindow = options.targetWindow ?? (() => null)
    this.followFrontWindow = options.followFrontWindow === true
    this.refreshFrontWindow = options.refreshFrontWindow
    this.backend = options.backend ?? electronBackend()
    this.eyes = options.eyes
    this.shownWindows = options.shownWindows ?? (() => [])
    this.now = options.now ?? (() => Date.now())
  }

  configure(options: { fps?: number; maxEdge?: number; frontOnly?: boolean }): void {
    const prevFps = this.fps
    if (options.frontOnly !== undefined) this.frontOnly = options.frontOnly
    if (options.fps !== undefined) {
      this.fps = Math.min(5, Math.max(0.5, options.fps))
    }
    if (options.maxEdge !== undefined) {
      this.maxEdge = Math.min(2560, Math.max(320, options.maxEdge))
    }
    if (this.timer !== undefined && this.fps !== prevFps) {
      this.stop()
      this.start()
    }
  }

  start(): void {
    if (this.timer !== undefined) return
    const interval = Math.round(1000 / this.fps)
    this.timer = setInterval(() => {
      void this.captureNow({ fromPoll: true }).catch(() => undefined)
    }, interval)
    ;(this.timer as { unref?: () => void }).unref?.()
    // Open by the time the first picture is needed.
    const target = this.eyes && !this.targetWindow() ? this.currentTargetDisplay() : undefined
    if (target) this.watch(target)
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
    void this.eyes?.close()
  }

  dispose(): void {
    this.stop()
    this.eyes?.dispose()
  }

  private eyesTarget(display: DisplaySnapshot): EyesTarget {
    return { display: display.id, ...thumbnailSizeForDisplay(display, { maxWidth: this.maxEdge, maxHeight: this.maxEdge }), without: [process.pid], but: this.shownWindows() }
  }

  /** True when the stream shows this display. Else it is opened, for the next look: this one is not held up. */
  private watch(display: DisplaySnapshot): boolean {
    if (!this.eyes || this.timer === undefined) return false
    const target = this.eyesTarget(display)
    if (this.eyes.ready(target)) return true
    this.lookedAt = undefined
    void this.eyes.open(target)
    return false
  }

  /** Waits for something to move, or to stand still, on the stream; null when there is none (`FrameSource.motion`). */
  async motion(ms: number, still?: number): Promise<boolean | null> {
    const display = this.eyes && !this.targetWindow() ? this.currentTargetDisplay() : undefined
    if (!display || !this.watch(display)) return null
    // Whether it stands still is asked of the window in front: the video in the other one plays on.
    const front = still === undefined ? null : this.frontWindow()
    const area = front && windowRectInFrame(front, display.bounds, this.eyesTarget(display))
    const waited = await this.eyes!.wait({
      ...(this.lookedAt === undefined ? {} : { since: this.lookedAt }),
      ms: Math.round(ms),
      ...(still === undefined ? {} : { still: Math.round(still), ...(area ? { area: [area.x, area.y, area.width, area.height] } : {}) })
    })
    if (!waited) return null
    if (still !== undefined) return waited.done
    if (waited.moved) this.lookedAt = waited.seq
    return waited.moved
  }

  /** Force the next snapshot to bypass the change gate (used after actions). */
  invalidate(): void {
    this.invalidated = true
    this.gate.reset()
  }

  /** Prefer a display for subsequent captures; undefined follows the front window, then the cursor. */
  setTargetDisplayId(displayId: number | undefined): void {
    this.preferredDisplayId = displayId
  }

  /** The request points with the mouse ("이거", "here"): look where it is until told otherwise. */
  followPointer(on: boolean): void {
    this.pointerFirst = on
  }

  /** The display the next frame comes from; undefined in background mode, whose frame is one window. */
  currentDisplay(): DisplaySnapshot | undefined {
    return this.targetWindow() ? undefined : this.currentTargetDisplay()
  }

  /** Display that the next capture will target (explicit target, front window, cursor, primary). */
  currentTargetDisplay(): DisplaySnapshot | undefined {
    const displays = this.safeDisplays()
    if (!displays || displays.length === 0) return undefined
    const primary = this.primaryDisplay(displays)
    const snapshots = displays.map((display) => toDisplaySnapshot(display, primary.id))
    return selectTargetDisplay(snapshots, {
      preferredId: this.preferredDisplayId,
      point: this.workPoint(displays.length),
      primaryId: primary.id
    })
  }

  /** The middle of the front window, or the cursor when there is none or the request points with it. */
  private workPoint(displays: number): { x: number; y: number } | undefined {
    const front = this.followFrontWindow && !this.pointerFirst && displays > 1 ? this.frontWindow() : null
    return front ? { x: front.x + front.width / 2, y: front.y + front.height / 2 } : this.cursorPoint()
  }

  private safeDisplays(): CaptureDisplay[] | undefined {
    try {
      const displays = this.backend.getDisplays()
      return Array.isArray(displays) ? displays : undefined
    } catch {
      return undefined
    }
  }

  private primaryDisplay(displays: CaptureDisplay[]): CaptureDisplay {
    try {
      const primary = this.backend.getPrimaryDisplay()
      if (primary) return primary
    } catch {
      // fall through to the first display reported by the backend
    }
    return displays[0]!
  }

  private cursorPoint(): { x: number; y: number } | undefined {
    try {
      const point = this.backend.getCursorPoint()
      if (Number.isFinite(point?.x) && Number.isFinite(point?.y)) return point
    } catch {
      // cursor is unavailable on some headless/CI setups; use primary
    }
    return undefined
  }

  private recordIssue(reason: CaptureIssue): void {
    this.stats.mismatches += 1
    this.stats.lastIssue = reason
    this.stats.lastMatch = 'none'
    this.stats.lastFallback = false
  }

  private captureNow(options: { fromPoll?: boolean; fresh?: boolean; diffOnly?: boolean } = {}): Promise<ObservedFrame | null> {
    if (this.inFlight) {
      // Never let a fresh post-action snapshot join a stale pre-action background poll.
      if (options.fresh && this.inFlightFromPoll) {
        const previous = this.inFlight
        return previous
          .catch(() => null)
          .then(() => this.captureNow({ fresh: false, diffOnly: options.diffOnly }))
      }
      if (!options.diffOnly && this.inFlightDiffOnly) {
        return this.inFlight.then((frame) => (frame ? this.encodeFrame(frame) : null))
      }
      return this.inFlight
    }
    // desktopCapturer can hang (macOS permission or ScreenCaptureKit stalls). Every capture shares
    // this promise, so one hang would stall every later turn: give up after a few seconds instead.
    let timer: ReturnType<typeof setTimeout> | undefined
    const stalled = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Screen capture timed out')), CAPTURE_TIMEOUT_MS)
    })
    this.inFlightFromPoll = options.fromPoll === true
    this.inFlightDiffOnly = options.diffOnly === true
    const run = Promise.race([this.captureOnce(this.inFlightFromPoll, this.inFlightDiffOnly), stalled]).finally(() => {
      clearTimeout(timer)
      if (this.inFlight === run) {
        this.inFlight = undefined
        this.inFlightFromPoll = false
        this.inFlightDiffOnly = false
      }
    })
    this.inFlight = run
    return run
  }

  private async screenSource(snapshots: DisplaySnapshot[], target: DisplaySnapshot, primaryId: number): Promise<PickedSource | null> {
    // Request thumbnails already bounded by maxEdge so Retina/4K displays skip 9x oversize bitmaps.
    const thumbnailRequest = thumbnailSizeForDisplay(target, {
      maxWidth: this.maxEdge,
      maxHeight: this.maxEdge
    })
    const rawSources = await this.backend.getSources({
      types: ['screen'],
      thumbnailSize: thumbnailRequest,
      fetchWindowIcons: false
    })
    const ownNames = new Set(this.excludedSourceNames.map((name) => name.toLowerCase()))
    const filtered = rawSources.filter((source) => !ownNames.has(source.name.toLowerCase()))
    const sources = filtered.length > 0 ? filtered : rawSources
    const resolution = resolveCaptureSource(snapshots, sources, {
      targetId: target.id,
      primaryId: primaryId
    })
    if (!resolution.match) {
      this.recordIssue(resolution.reason === 'no-sources' ? 'no-sources' : 'source-unresolved')
      return null
    }
    return { ...resolution.match, thumbnailRequest }
  }

  /** What the stream shows; null while there is none, and the screen is captured. */
  private async streamSource(display: DisplaySnapshot, fromPoll: boolean): Promise<(PickedSource & { streamed: true }) | null> {
    const look = this.watch(display) ? await this.eyes!.look() : null
    if (!look) return null
    if (!fromPoll) this.lookedAt = look.seq
    let image = this.streamed.get(look)
    if (!image) this.streamed.set(look, (image = nativeImage.createFromBitmap(look.bytes, { width: look.width, height: look.height })))
    return { source: { name: 'stream', thumbnail: image }, display, matchedBy: 'display-id', fallback: false, thumbnailRequest: { width: look.width, height: look.height }, streamed: true }
  }

  /** Background mode: only the locked window, framed by its own bounds so clicks land in it. */
  private async windowSource(snapshots: DisplaySnapshot[]): Promise<PickedSource | null> {
    const locked = this.targetWindow()!
    const { x, y, width, height } = locked.bounds
    const host =
      snapshots.find((d) => x + width / 2 >= d.bounds.x && x + width / 2 < d.bounds.x + d.bounds.width && y + height / 2 >= d.bounds.y && y + height / 2 < d.bounds.y + d.bounds.height) ??
      snapshots[0]!
    const thumbnailRequest = targetSize(
      Math.max(1, Math.round(width * host.scaleFactor)),
      Math.max(1, Math.round(height * host.scaleFactor)),
      this.maxEdge
    )
    const windows = await this.backend.getSources({ types: ['window'], thumbnailSize: thumbnailRequest, fetchWindowIcons: false })
    const source = windows.find((w) => w.id?.startsWith(`window:${locked.windowId}:`))
    if (!source) {
      // Fail closed: a closed or minimized target sends nothing rather than the wrong screen.
      this.recordIssue('no-front-window')
      return null
    }
    return { source, display: { ...host, bounds: { ...locked.bounds } }, matchedBy: 'display-id', fallback: false, thumbnailRequest }
  }

  private async captureOnce(fromPoll = false, diffOnly = false): Promise<ObservedFrame | null> {
    const started = this.now()
    const displays = this.safeDisplays()
    if (!displays || displays.length === 0) {
      this.recordIssue('no-displays')
      return null
    }
    if (this.followFrontWindow && this.refreshFrontWindow && !fromPoll && displays.length > 1) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const late = new Promise<void>((resolve) => (timer = setTimeout(resolve, FRONT_WINDOW_WAIT_MS)))
      await Promise.race([this.refreshFrontWindow().catch(() => undefined), late])
      clearTimeout(timer)
    }
    const primary = this.primaryDisplay(displays)
    const snapshots = displays.map((display) => toDisplaySnapshot(display, primary.id))
    const target = selectTargetDisplay(snapshots, {
      preferredId: this.preferredDisplayId,
      point: this.workPoint(displays.length),
      primaryId: primary.id
    })
    if (!target) {
      this.recordIssue('no-displays')
      return null
    }
    this.stats.lastTargetDisplayId = target.id
    const picked = this.targetWindow()
      ? await this.windowSource(snapshots)
      : ((await this.streamSource(target, fromPoll)) ?? (await this.screenSource(snapshots, target, primary.id)))
    if (!picked) return null
    const streamed = 'streamed' in picked ? { streamed: true } : {}
    const { source, display, matchedBy, fallback, thumbnailRequest } = picked
    if (!source.thumbnail || source.thumbnail.isEmpty()) {
      this.recordIssue('empty-thumbnail')
      return null
    }

    const switched =
      this.lastCapturedDisplayId !== undefined && this.lastCapturedDisplayId !== display.id
    if (switched) {
      // A different monitor is a different view: emit its first frame even if
      // its pixels happen to match the previous display's thumbnail.
      this.gate.reset()
    }
    this.lastCapturedDisplayId = display.id

    const original = source.thumbnail
    const imageSize = original.getSize()
    const sized = targetSize(imageSize.width, imageSize.height, this.maxEdge)
    let image = original
    if (sized.width !== imageSize.width || sized.height !== imageSize.height) {
      image = original.resize({ width: sized.width, height: sized.height, quality: 'good' })
    }
    if (this.frontOnly && !this.targetWindow()) {
      // Fail closed: no known front window on this display means no frame.
      const front = this.frontWindow()
      const keep = front && windowRectInFrame(front, display.bounds, sized)
      if (!keep) {
        this.recordIssue('no-front-window')
        return null
      }
      const bitmap = maskOutside(image.toBitmap(), sized.width, keep)
      image = nativeImage.createFromBitmap(bitmap, { width: sized.width, height: sized.height })
    }
    // Compute lightweight 96×60 and 64×40 thumbnails from the downscaled image instead of
    // copying & SHA-1 hashing a 33 MB Retina bitmap (perceptual gate only compares thumbnails).
    let small = this.thumbs.get(image)
    if (!small) this.thumbs.set(image, (small = { gate: grayThumbnail(image, PERCEPTUAL_THUMB_WIDTH, PERCEPTUAL_THUMB_HEIGHT), frame: grayThumbnail(image, FRAME_THUMB_WIDTH, FRAME_THUMB_HEIGHT) }))
    const { gate: thumb, frame: thumb64 } = small
    const hash = hashFrame(thumb.data)
    const now = this.now()
    const shouldEmit = this.gate.consider(hash, now, thumb) || this.lastFrame === null
    this.stats.captures += 1
    this.stats.lastSourceName = source.name
    this.stats.lastDisplayId = display.id
    this.stats.lastMatch = matchedBy
    this.stats.lastFallback = fallback
    this.stats.lastThumbnailWidth = thumbnailRequest.width
    this.stats.lastThumbnailHeight = thumbnailRequest.height
    if (fallback) {
      this.stats.fallbacks += 1
      this.stats.lastIssue = 'target-unmatched'
    } else {
      this.stats.lastIssue = undefined
    }

    // Background poll fast path: when the screen is unchanged and we already hold an emitted
    // frame, skip main-thread JPEG compression + base64 encoding completely (~90% lower idle CPU).
    if (fromPoll && !shouldEmit && this.lastFrame !== null) {
      const refreshed: ObservedFrame = { ...this.lastFrame, capturedAt: now }
      const cachedLast = this.frameCache.get(this.lastFrame)
      if (cachedLast) this.frameCache.set(refreshed, cachedLast)
      this.lastFrame = refreshed
      this.pendingFrame = refreshed
      this.invalidated = false
      this.stats.lastCaptureMs = this.now() - started
      return refreshed
    }

    // Diff-only fast path (stale-target, post-check retries, intermediate settle probes):
    // skip main-thread JPEG compression + base64 encoding completely until a frame is actually sent.
    if (diffOnly && !fromPoll) {
      this.stats.lastCaptureMs = this.now() - started
      const frame: ObservedFrame = {
        mimeType: 'image/jpeg',
        dataBase64: '',
        width: sized.width,
        height: sized.height,
        display,
        capturedAt: now
      }
      this.frameCache.set(frame, {
        image,
        ...(!this.frontOnly ? { original } : {}),
        thumb64,
        ...streamed
      })
      this.invalidated = false
      return frame
    }

    const jpeg = image.toJPEG(this.jpegQuality)
    this.stats.lastCaptureMs = this.now() - started
    this.stats.lastBytes = jpeg.byteLength

    const frame: ObservedFrame = {
      mimeType: 'image/jpeg',
      dataBase64: jpeg.toString('base64'),
      width: sized.width,
      height: sized.height,
      display,
      capturedAt: now
    }
    this.frameCache.set(frame, {
      image,
      ...(!this.frontOnly ? { original } : {}),
      thumb64,
      ...streamed
    })
    this.invalidated = false
    this.pendingFrame = frame
    if (shouldEmit) {
      this.lastFrame = frame
      this.stats.emitted += 1
    } else if (this.lastFrame !== null) {
      // The screen was re-captured on demand and found unchanged (within the perceptual
      // threshold): refresh freshness without replacing the emitted bytes.
      const refreshed: ObservedFrame = { ...this.lastFrame, capturedAt: now }
      const cachedLast = this.frameCache.get(this.lastFrame)
      if (cachedLast) this.frameCache.set(refreshed, cachedLast)
      this.lastFrame = refreshed
    }
    // On-demand callers (planning, stale-target, post-check) get the fresh
    // capture even when the streaming gate would drop it as near-identical.
    return frame
  }

  /** Lazily JPEG-encodes a `diffOnly` frame when it is promoted to a planner or tool-result payload. */
  encodeFrame(frame: ObservedFrame): ObservedFrame {
    if (frame.dataBase64) return frame
    const cached = this.frameCache.get(frame)
    if (!cached) return frame
    const jpeg = cached.image.toJPEG(this.jpegQuality)
    this.stats.lastBytes = jpeg.byteLength
    const encoded: ObservedFrame = {
      ...frame,
      dataBase64: jpeg.toString('base64')
    }
    this.frameCache.set(encoded, cached)
    this.pendingFrame = encoded
    this.lastFrame = encoded
    return encoded
  }

  async snapshot(options?: { fresh?: boolean; reuseWithinMs?: number; diffOnly?: boolean }): Promise<ObservedFrame | null> {
    if (
      !options?.fresh &&
      !this.invalidated &&
      options?.reuseWithinMs &&
      options.reuseWithinMs > 0 &&
      this.pendingFrame
    ) {
      const age = this.now() - this.pendingFrame.capturedAt
      const target = this.currentTargetDisplay()
      if (age >= 0 && age <= options.reuseWithinMs && (!target || target.id === this.pendingFrame.display.id)) {
        return this.pendingFrame
      }
    }
    try {
      return await this.captureNow({ fresh: options?.fresh, diffOnly: options?.diffOnly })
    } catch {
      return this.pendingFrame ?? this.lastFrame
    }
  }

  /**
   * Compare two observed frames in grayscale without writing anything to
   * disk. Uses cached in-memory thumbnails/images when available to skip
   * redundant JPEG decode on the main thread. With a normalized point, returns
   * both the local 17×17 target patch diff AND whole-frame diff metadata.
   */
  /** Did the pane under the wheel scroll that way? Pixels stay in memory for this one check (Opensky). */
  async scrollMotion(before: ObservedFrame, after: ObservedFrame, at: ScrollAt): Promise<ScrollMotion> {
    if (before.display.id !== after.display.id) return 'unknown'
    try {
      return scrollMotion(this.bitmapOf(before), this.bitmapOf(after), at)
    } catch {
      return 'unknown'
    }
  }

  /** Typed letters, a counter, a tick: changes the thumbnail comparison averages away. In memory only. */
  async detailChange(before: ObservedFrame, after: ObservedFrame, includeTop = false, within?: DetailArea): Promise<boolean | null> {
    if (before.display.id !== after.display.id) return null
    const [one, two] = [this.frameCache.get(before), this.frameCache.get(after)]
    // The same picture of the stream; and one of the stream is a shade or two off one that was captured, all over.
    if (one && two && one.image === two.image) return false
    if (one && two && one.streamed !== two.streamed) return null
    try {
      const a = this.bitmapOf(before)
      const b = this.bitmapOf(after)
      return a && b ? detailChanged(a, b, includeTop, within) : null
    } catch {
      return null
    }
  }

  private bitmapOf(frame: ObservedFrame): MotionBitmap | null {
    const image =
      this.frameCache.get(frame)?.image ??
      (frame.dataBase64 ? nativeImage.createFromBuffer(Buffer.from(frame.dataBase64, 'base64')) : null)
    if (!image || image.isEmpty()) return null
    return { ...image.getSize(), bytes: image.toBitmap() }
  }

  async diffFrames(
    before: ObservedFrame,
    after: ObservedFrame,
    point?: { x: number; y: number }
  ): Promise<FrameDiffResult | null> {
    // Frames from different displays are not comparable; return "unknown"
    // instead of a bogus changed/unchanged verdict.
    if (before.display.id !== after.display.id) return null
    try {
      const cachedA = this.frameCache.get(before)
      const cachedB = this.frameCache.get(after)
      const wholeDiff =
        cachedA && cachedB ? diffGrayThumbs(cachedA.thumb64, cachedB.thumb64) : undefined

      if (!point && wholeDiff) {
        if (before.width !== after.width || before.height !== after.height) {
          return { score: 255, changedRatio: 1 }
        }
        return wholeDiff
      }

      const canCropCached =
        point &&
        cachedA &&
        cachedB &&
        typeof cachedA.image.crop === 'function' &&
        typeof cachedB.image.crop === 'function'
      const a = canCropCached
        ? cachedA.image
        : nativeImage.createFromBuffer(Buffer.from(before.dataBase64, 'base64'))
      const b = canCropCached
        ? cachedB.image
        : nativeImage.createFromBuffer(Buffer.from(after.dataBase64, 'base64'))
      if (a.isEmpty() || b.isEmpty()) return null
      const sizeA = a.getSize()
      const sizeB = b.getSize()
      if (sizeA.width <= 0 || sizeA.height <= 0 || sizeB.width <= 0 || sizeB.height <= 0) return null
      if (sizeA.width !== sizeB.width || sizeA.height !== sizeB.height) {
        return { score: 255, changedRatio: 1, frameScore: 255, frameChangedRatio: 1 }
      }
      if (point) {
        const cropWidth = Math.min(PATCH_SIZE, sizeA.width)
        const cropHeight = Math.min(PATCH_SIZE, sizeA.height)
        const centerX = (clamp(point.x, 0, 1000) / 1000) * sizeA.width
        const centerY = (clamp(point.y, 0, 1000) / 1000) * sizeA.height
        const x = clamp(Math.round(centerX - cropWidth / 2), 0, sizeA.width - cropWidth)
        const y = clamp(Math.round(centerY - cropHeight / 2), 0, sizeA.height - cropHeight)
        const rect = { x, y, width: cropWidth, height: cropHeight }
        const cropA = a.crop!(rect)
        const cropB = b.crop!(rect)
        if (cropA.isEmpty() || cropB.isEmpty()) return null
        // Compare the raw 17×17 patch at native frame resolution (no resize).
        const patchA = bitmapToGray(cropA.toBitmap(), cropWidth, cropHeight)
        const patchB = bitmapToGray(cropB.toBitmap(), cropWidth, cropHeight)
        const patchDiff = diffGrayThumbs(patchA, patchB)
        const full =
          wholeDiff ??
          diffGrayThumbs(
            grayThumbnail(a, FRAME_THUMB_WIDTH, FRAME_THUMB_HEIGHT),
            grayThumbnail(b, FRAME_THUMB_WIDTH, FRAME_THUMB_HEIGHT)
          )
        return {
          ...patchDiff,
          frameScore: full.score,
          frameChangedRatio: full.changedRatio,
          ...(full.changedBox ? { changedBox: full.changedBox } : {})
        }
      }
      const thumbA = grayThumbnail(a, FRAME_THUMB_WIDTH, FRAME_THUMB_HEIGHT)
      const thumbB = grayThumbnail(b, FRAME_THUMB_WIDTH, FRAME_THUMB_HEIGHT)
      return diffGrayThumbs(thumbA, thumbB)
    } catch {
      return null
    }
  }

  /**
   * Crop a normalized [0, 1000] region from a frame for the `inspect` zoom action
   * (Freefall `inspect`). Scales the cropped region cleanly up to 960px longest edge
   * so small text/icons become crisp for the next planning turn.
   */
  async cropRegion(
    frame: ObservedFrame,
    rect: { x: number; y: number; width: number; height: number }
  ): Promise<ObservedFrame | null> {
    try {
      const cached = this.frameCache.get(frame)
      // Prefer the native-resolution pre-downscale bitmap when cached so `inspect` zoom
      // preserves crisp Retina text instead of upscaling a 1280px thumbnail.
      const sourceImage =
        cached?.original && typeof cached.original.crop === 'function'
          ? cached.original
          : cached && typeof cached.image.crop === 'function'
            ? cached.image
            : frame.dataBase64
              ? nativeImage.createFromBuffer(Buffer.from(frame.dataBase64, 'base64'))
              : null
      if (!sourceImage || sourceImage.isEmpty() || typeof sourceImage.crop !== 'function') return null
      const size = sourceImage.getSize()
      if (size.width <= 0 || size.height <= 0) return null
      const x = clamp(Math.round((rect.x / 1000) * size.width), 0, Math.max(0, size.width - 1))
      const y = clamp(Math.round((rect.y / 1000) * size.height), 0, Math.max(0, size.height - 1))
      const width = clamp(Math.round((rect.width / 1000) * size.width), 16, size.width - x)
      const height = clamp(Math.round((rect.height / 1000) * size.height), 16, size.height - y)
      const cropped = sourceImage.crop({ x, y, width, height })
      if (cropped.isEmpty()) return null
      const cropSize = cropped.getSize()
      const longest = Math.max(cropSize.width, cropSize.height)
      let output = cropped
      if (longest > 0 && longest < 960) {
        // One line of a mail is 330×64 even at full resolution: "21개" in it was read as "2개" and as "12개" (gpt-6-luna, 2026-12-23).
        const scale = Math.min(4, 960 / longest)
        const upW = Math.round(cropSize.width * scale)
        const upH = Math.round(cropSize.height * scale)
        if (upW > cropSize.width || upH > cropSize.height) {
          output = cropped.resize({ width: upW, height: upH, quality: 'better' })
        }
      }
      // Half a window at full resolution is more than any of the models looks at.
      if (longest > 1568) output = cropped.resize({ width: Math.round((cropSize.width * 1568) / longest), height: Math.round((cropSize.height * 1568) / longest), quality: 'better' })
      const jpeg = output.toJPEG(Math.min(90, Math.max(this.jpegQuality, 82)))
      const outSize = output.getSize()
      return {
        mimeType: 'image/jpeg',
        dataBase64: jpeg.toString('base64'),
        width: outSize.width,
        height: outSize.height,
        display: frame.display,
        capturedAt: this.now()
      }
    } catch {
      return null
    }
  }

  /** Latest frame without triggering a new capture. */
  peek(): ObservedFrame | null {
    return this.lastFrame ?? this.pendingFrame
  }

  /**
   * Crop the last observed frame around a coordinate action for the approval
   * card (TASK-27 P1-3): normalized 0..1000 -> frame pixels,
   * as wide as the card and at most twice as fine. Returns null when no frame/target exists.
   */
  async cropPreview(action: Action): Promise<ApprovalRequest['targetCrop'] | null> {
    const point = actionPoint(action)
    const frame = this.peek()
    if (!point || !frame) return null
    try {
      // From the capture at full resolution where there is one: on a Retina screen the small copy made the button unreadable.
      const original = this.frameCache.get(frame)?.original as NativeImage | undefined
      const image = typeof original?.crop === 'function' ? original : nativeImage.createFromBuffer(Buffer.from(frame.dataBase64, 'base64'))
      const size = image.getSize()
      if (image.isEmpty() || size.width <= 0 || size.height <= 0) return null
      const k = size.width / Math.max(1, frame.width)
      const cropWidth = Math.min(size.width, Math.round(PREVIEW.width * k))
      const cropHeight = Math.min(size.height, Math.round(PREVIEW.height * k))
      const centerX = (point.x / 1000) * size.width
      const centerY = (point.y / 1000) * size.height
      const x = Math.max(0, Math.min(size.width - cropWidth, Math.round(centerX - cropWidth / 2)))
      const y = Math.max(0, Math.min(size.height - cropHeight, Math.round(centerY - cropHeight / 2)))
      const cropped = image.crop({ x, y, width: cropWidth, height: cropHeight })
      if (cropped.isEmpty()) return null
      const scale = Math.min(1, (PREVIEW.width * 2) / cropWidth)
      const width = Math.max(1, Math.round(cropWidth * scale))
      const height = Math.max(1, Math.round(cropHeight * scale))
      const resized = scale === 1 ? cropped : cropped.resize({ width, height, quality: 'good' })
      const dataUrl = resized.toDataURL()
      if (!dataUrl.startsWith('data:image/')) return null
      return { dataUrl, width, height, at: { x: (centerX - x) / cropWidth, y: (centerY - y) / cropHeight } }
    } catch {
      return null
    }
  }
}

function actionPoint(action: Action): { x: number; y: number } | null {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'triple-click':
    case 'right-click':
    case 'move':
      return { x: action.x, y: action.y }
    case 'drag':
      return { x: action.from.x, y: action.from.y }
    case 'scroll':
      return action.x !== undefined && action.y !== undefined ? { x: action.x, y: action.y } : null
    default:
      return null
  }
}
