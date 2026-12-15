import { desktopCapturer, screen } from 'electron'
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
      void this.captureNow().catch(() => undefined)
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
    const source =
      sources.find((candidate) => !ownNames.includes(candidate.name.toLowerCase())) ?? sources[0]
    if (!source || source.thumbnail.isEmpty()) return null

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
    if (this.gate.consider(hash, now) || this.lastFrame === null) {
      this.lastFrame = frame
      this.stats.emitted += 1
    }
    return this.lastFrame
  }

  async snapshot(): Promise<ObservedFrame | null> {
    try {
      return await this.captureNow()
    } catch {
      return this.lastFrame
    }
  }

  /** Latest frame without triggering a new capture. */
  peek(): ObservedFrame | null {
    return this.lastFrame ?? this.pendingFrame
  }
}
