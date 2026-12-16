import { desktopCapturer, nativeImage, screen } from 'electron'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { FrameSource, ObservedFrame } from '../core/orchestrator'
import { FrameGate, hashFrame, targetSize } from './frame-pipeline'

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
  private readonly gate = new FrameGate()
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
    if (this.gate.consider(hash, now) || this.lastFrame?.display.id !== display.id) {
      this.lastFrame = frame
      this.stats.emitted += 1
    }
    return this.lastFrame
  }

  async snapshot(): Promise<ObservedFrame | null> {
    try {
      return await this.captureNow()
    } catch {
      return this.discardFrame()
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
