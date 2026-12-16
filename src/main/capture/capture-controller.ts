// Perceptual frame gate and target-patch comparison adapted from Freefall
// `capture/gate.py`, `server/dispatch.py` and Opensky `controls/guard.js` (MIT)
// — see THIRD_PARTY_NOTICES.md.
import { desktopCapturer, nativeImage, screen } from 'electron'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { FrameSource, ObservedFrame } from '../core/orchestrator'
import { bitmapToGray, diffGrayThumbs, type FrameDiffResult, type GrayThumb } from '../core/frame-compare'
import { FrameGate, hashFrame, targetSize } from './frame-pipeline'

const PERCEPTUAL_THUMB_WIDTH = 96
const PERCEPTUAL_THUMB_HEIGHT = 60
// Target patch size for stale-target / post-check comparison (Freefall stale()).
const PATCH_SIZE = 17
const FRAME_THUMB_WIDTH = 64
const FRAME_THUMB_HEIGHT = 40

function grayThumbnail(image: Electron.NativeImage, width: number, height: number): GrayThumb {
  const bitmap = image.resize({ width, height, quality: 'good' }).toBitmap()
  return bitmapToGray(bitmap, width, height)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export interface CaptureStats {
  captures: number
  emitted: number
  lastCaptureMs: number
  lastBytes: number
  lastSourceName: string
}

export interface CaptureOptions {
  fps?: number
  maxEdge?: number
  jpegQuality?: number
  excludedSourceNames?: string[]
}

function toDisplaySnapshot(display: Electron.Display, primaryId: number): DisplaySnapshot {
  return {
    id: display.id,
    name: display.label || undefined,
    bounds: {
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height
    },
    workArea: {
      x: display.workArea.x,
      y: display.workArea.y,
      width: display.workArea.width,
      height: display.workArea.height
    },
    scaleFactor: display.scaleFactor,
    primary: display.id === primaryId
  }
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
  readonly stats: CaptureStats = {
    captures: 0,
    emitted: 0,
    lastCaptureMs: 0,
    lastBytes: 0,
    lastSourceName: ''
  }

  constructor(options: CaptureOptions = {}) {
    this.fps = Math.min(5, Math.max(0.5, options.fps ?? 2))
    this.maxEdge = Math.min(2560, Math.max(320, options.maxEdge ?? 1280))
    this.jpegQuality = Math.min(95, Math.max(40, options.jpegQuality ?? 72))
    this.excludedSourceNames = options.excludedSourceNames ?? []
  }

  configure(options: { fps?: number; maxEdge?: number }): void {
    if (options.fps !== undefined) {
      this.fps = Math.min(5, Math.max(0.5, options.fps))
    }
    if (options.maxEdge !== undefined) {
      this.maxEdge = Math.min(2560, Math.max(320, options.maxEdge))
    }
  }

  start(): void {
    if (this.timer !== undefined) return
    const interval = Math.round(1000 / this.fps)
    this.timer = setInterval(() => {
      void this.snapshot()
    }, interval)
    ;(this.timer as { unref?: () => void }).unref?.()
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
  }

  /** Force the next snapshot to bypass the change gate (used after actions). */
  invalidate(): void {
    this.gate.reset()
  }

  primaryDisplay(): DisplaySnapshot {
    const primary = screen.getPrimaryDisplay()
    return toDisplaySnapshot(primary, primary.id)
  }

  private discardFrame(): null {
    this.lastFrame = null
    this.pendingFrame = null
    this.gate.reset()
    return null
  }

  private async captureNow(): Promise<ObservedFrame | null> {
    const started = Date.now()
    const primary = screen.getPrimaryDisplay()
    const scale = primary.scaleFactor > 0 ? primary.scaleFactor : 1
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: {
        width: Math.min(3840, Math.round(primary.bounds.width * scale)),
        height: Math.min(2160, Math.round(primary.bounds.height * scale))
      },
      fetchWindowIcons: false
    })
    const ownNames = this.excludedSourceNames.map((name) => name.toLowerCase())
    // Electron does not guarantee source order and can omit display_id.
    const source = sources.find((candidate) => candidate.display_id === String(primary.id)) ??
      (sources.length === 1 && !sources[0]?.display_id && screen.getAllDisplays().length === 1
        ? sources[0]
        : undefined)
    if (!source || ownNames.includes(source.name.toLowerCase()) || source.thumbnail.isEmpty()) {
      return this.discardFrame()
    }

    const original = source.thumbnail
    const raw = original.toBitmap()
    const hash = hashFrame(raw)
    const thumb = grayThumbnail(original, PERCEPTUAL_THUMB_WIDTH, PERCEPTUAL_THUMB_HEIGHT)
    const now = Date.now()
    const display = toDisplaySnapshot(primary, primary.id)

    const imageSize = original.getSize()
    const sized = targetSize(imageSize.width, imageSize.height, this.maxEdge)
    let image = original
    if (sized.width !== imageSize.width || sized.height !== imageSize.height) {
      image = original.resize({ width: sized.width, height: sized.height, quality: 'good' })
    }
    const jpeg = image.toJPEG(this.jpegQuality)
    this.stats.captures += 1
    this.stats.lastSourceName = source.name
    this.stats.lastCaptureMs = Date.now() - started
    this.stats.lastBytes = jpeg.byteLength

    const frame: ObservedFrame = {
      mimeType: 'image/jpeg',
      dataBase64: jpeg.toString('base64'),
      width: sized.width,
      height: sized.height,
      display,
      capturedAt: now
    }
    this.pendingFrame = frame
    if (this.lastFrame?.display.id !== display.id) this.gate.reset()
    if (this.gate.consider(hash, now, thumb) || this.lastFrame === null) {
      this.lastFrame = frame
      this.stats.emitted += 1
    } else {
      // The screen was re-captured and found unchanged (within the perceptual
      // threshold): refresh freshness without replacing the emitted bytes.
      this.lastFrame = { ...this.lastFrame, capturedAt: now }
    }
    // On-demand callers (planning, stale-target, post-check) get the fresh
    // capture even when the streaming gate would drop it as near-identical.
    return frame
  }

  async snapshot(): Promise<ObservedFrame | null> {
    try {
      return await this.captureNow()
    } catch {
      return this.discardFrame()
    }
  }

  /**
   * Compare two observed frames in grayscale without writing anything to
   * disk. With a normalized point, compares only a patch around the target
   * (post-check / stale-target); without one, compares the whole frame.
   * Returns null when either frame cannot be decoded.
   */
  async diffFrames(
    before: ObservedFrame,
    after: ObservedFrame,
    point?: { x: number; y: number }
  ): Promise<FrameDiffResult | null> {
    try {
      const a = nativeImage.createFromBuffer(Buffer.from(before.dataBase64, 'base64'))
      const b = nativeImage.createFromBuffer(Buffer.from(after.dataBase64, 'base64'))
      if (a.isEmpty() || b.isEmpty()) return null
      const sizeA = a.getSize()
      const sizeB = b.getSize()
      if (sizeA.width <= 0 || sizeA.height <= 0 || sizeB.width <= 0 || sizeB.height <= 0) return null
      if (sizeA.width !== sizeB.width || sizeA.height !== sizeB.height) {
        return { score: 255, changedRatio: 1 }
      }
      if (point) {
        const cropWidth = Math.min(PATCH_SIZE, sizeA.width)
        const cropHeight = Math.min(PATCH_SIZE, sizeA.height)
        const centerX = (clamp(point.x, 0, 1000) / 1000) * sizeA.width
        const centerY = (clamp(point.y, 0, 1000) / 1000) * sizeA.height
        const x = clamp(Math.round(centerX - cropWidth / 2), 0, sizeA.width - cropWidth)
        const y = clamp(Math.round(centerY - cropHeight / 2), 0, sizeA.height - cropHeight)
        const rect = { x, y, width: cropWidth, height: cropHeight }
        const cropA = a.crop(rect)
        const cropB = b.crop(rect)
        if (cropA.isEmpty() || cropB.isEmpty()) return null
        // Compare the raw 17×17 patch at native frame resolution (no resize).
        const patchA = bitmapToGray(cropA.toBitmap(), cropWidth, cropHeight)
        const patchB = bitmapToGray(cropB.toBitmap(), cropWidth, cropHeight)
        return diffGrayThumbs(patchA, patchB)
      }
      const thumbA = grayThumbnail(a, FRAME_THUMB_WIDTH, FRAME_THUMB_HEIGHT)
      const thumbB = grayThumbnail(b, FRAME_THUMB_WIDTH, FRAME_THUMB_HEIGHT)
      return diffGrayThumbs(thumbA, thumbB)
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
   * card (TASK-27 P1-3): normalized 0..1000 -> frame pixels, radius ~160px,
   * resized to at most 240×108. Returns null when no frame/target exists.
   */
  async cropPreview(action: Action): Promise<{ dataUrl: string; width: number; height: number } | null> {
    const point = actionPoint(action)
    const frame = this.peek()
    if (!point || !frame) return null
    try {
      const image = nativeImage.createFromBuffer(Buffer.from(frame.dataBase64, 'base64'))
      const size = image.getSize()
      if (image.isEmpty() || size.width <= 0 || size.height <= 0) return null
      const cropWidth = Math.min(size.width, Math.round(320 * (size.width / Math.max(1, frame.width))))
      const cropHeight = Math.min(size.height, Math.round(144 * (size.height / Math.max(1, frame.height))))
      const centerX = (point.x / 1000) * size.width
      const centerY = (point.y / 1000) * size.height
      const x = Math.max(0, Math.min(size.width - cropWidth, Math.round(centerX - cropWidth / 2)))
      const y = Math.max(0, Math.min(size.height - cropHeight, Math.round(centerY - cropHeight / 2)))
      const cropped = image.crop({ x, y, width: cropWidth, height: cropHeight })
      if (cropped.isEmpty()) return null
      const scale = Math.min(1, 240 / cropWidth, 108 / cropHeight)
      const width = Math.max(1, Math.round(cropWidth * scale))
      const height = Math.max(1, Math.round(cropHeight * scale))
      const resized =
        width === cropped.getSize().width && height === cropped.getSize().height
          ? cropped
          : cropped.resize({ width, height, quality: 'good' })
      const dataUrl = resized.toDataURL()
      if (!dataUrl.startsWith('data:image/')) return null
      return { dataUrl, width, height }
    } catch {
      return null
    }
  }
}

function actionPoint(action: Action): { x: number; y: number } | null {
  switch (action.type) {
    case 'click':
    case 'double-click':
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
