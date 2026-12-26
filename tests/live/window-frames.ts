// The frames of a live test: pictures of the test's own window, by the app's own stream helper (`native/eyes.swift`), so never of the
// screen; compared the way the app does it (`capture-controller.ts`). In memory only. `lookMs`: how long one look takes. 100 is what
// a capture through Electron costs on this Mac (2026-12-26), 0 what the stream does.
import type { DisplaySnapshot } from '@shared/bridge'
import { Eyes, type Look } from '../../src/main/capture/eyes'
import { bitmapToGray, detailChanged, diffGrayThumbs, type DetailArea, type GrayThumb } from '../../src/main/core/frame-compare'
import type { FrameSource, ObservedFrame } from '../../src/main/core/orchestrator'
import type { RealWindow } from './real-chrome'

const [THUMB_W, THUMB_H, PATCH] = [64, 40, 17]
type Bitmap = { width: number; height: number; bytes: Buffer }

/** A smaller picture: each pixel the mean of those it stands for. */
function smaller({ width, height, bytes }: Bitmap, w: number, h: number): Buffer {
  const out = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y += 1) {
    const [top, bottom] = [Math.floor((y * height) / h), Math.max(Math.floor((y * height) / h) + 1, Math.floor(((y + 1) * height) / h))]
    for (let x = 0; x < w; x += 1) {
      const [left, right] = [Math.floor((x * width) / w), Math.max(Math.floor((x * width) / w) + 1, Math.floor(((x + 1) * width) / w))]
      let [b, g, r, n] = [0, 0, 0, 0]
      for (let py = top; py < bottom; py += 1) for (let at = (py * width + left) * 4, end = (py * width + right) * 4; at < end; at += 4) {
        b += bytes[at]!
        g += bytes[at + 1]!
        r += bytes[at + 2]!
        n += 1
      }
      out.set([b / n, g / n, r / n, 255], (y * w + x) * 4)
    }
  }
  return out
}

export async function windowFrames(window: RealWindow, display: DisplaySnapshot, helper: string, lookMs = 0): Promise<{ frames: FrameSource; eyes: Eyes; close: () => void }> {
  const eyes = new Eyes(helper)
  const { width, height } = window.content
  // The whole window, as large as it is: the page is cut out of it here.
  const outer = (await window.page.evaluate('({ w: outerWidth, h: outerHeight, x: screenX, y: screenY })')) as { w: number; h: number; x: number; y: number }
  if (!(await eyes.open({ pid: window.pid, width: outer.w, height: outer.h }))) throw new Error('the test window cannot be seen')
  const [left, top] = [window.content.x - outer.x, window.content.y - outer.y]
  const bitmaps = new WeakMap<ObservedFrame, Bitmap>()
  const thumbs = new WeakMap<ObservedFrame, GrayThumb>()
  const cut = new WeakMap<Look, Bitmap>()
  const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))
  const thumb = (frame: ObservedFrame): GrayThumb => {
    let one = thumbs.get(frame)
    if (!one) thumbs.set(frame, (one = bitmapToGray(smaller(bitmaps.get(frame)!, THUMB_W, THUMB_H), THUMB_W, THUMB_H)))
    return one
  }
  let last: { look: Look; seq: number; frame: ObservedFrame } | undefined
  /** What comes after this one is new, as in the app: the one looked at last, or the one that was said to have moved. */
  let lookedAt: number | undefined
  const frames: FrameSource = {
    snapshot: async () => {
      if (lookMs) await pause(lookMs * 0.6)
      const look = await eyes.look()
      if (!look) return null
      lookedAt = look.seq
      if (lookMs) await pause(lookMs * 0.4)
      if (last && last.seq === look.seq) {
        const frame = { ...last.frame, capturedAt: Date.now() }
        bitmaps.set(frame, bitmaps.get(last.frame)!)
        const small = thumbs.get(last.frame)
        if (small) thumbs.set(frame, small)
        return (last = { look, seq: look.seq, frame }).frame
      }
      let page = cut.get(look)
      if (!page) {
        page = { width, height, bytes: Buffer.alloc(width * height * 4) }
        for (let y = 0; y < height; y += 1) look.bytes.copy(page.bytes, y * width * 4, ((y + top) * look.width + left) * 4, ((y + top) * look.width + left + width) * 4)
        cut.set(look, page)
      }
      // The scripted brain looks at the list, not at this.
      const frame: ObservedFrame = { mimeType: 'image/jpeg', dataBase64: Buffer.from(`picture ${look.seq}`).toString('base64'), width, height, display, capturedAt: Date.now() }
      bitmaps.set(frame, page)
      last = { look, seq: look.seq, frame }
      return frame
    },
    invalidate: () => undefined,
    encodeFrame: (frame) => frame,
    ...(lookMs ? {} : {
      motion: async (ms: number, still?: number) => {
        const got = await eyes.wait({ ...(lookedAt === undefined ? {} : { since: lookedAt }), ms: Math.round(ms), ...(still === undefined ? {} : { still: Math.round(still) }) })
        if (got?.moved && still === undefined) lookedAt = got.seq
        return got ? (still === undefined ? got.moved : got.done) : null
      }
    }),
    diffFrames: async (before, after, point) => {
      if (!bitmaps.has(before) || !bitmaps.has(after)) return null
      const whole = diffGrayThumbs(thumb(before), thumb(after))
      if (!point) return whole
      const patch = (frame: ObservedFrame): GrayThumb => {
        const { bytes } = bitmaps.get(frame)!
        const x = Math.min(width - PATCH, Math.max(0, Math.round((point.x / 1000) * width - PATCH / 2)))
        const y = Math.min(height - PATCH, Math.max(0, Math.round((point.y / 1000) * height - PATCH / 2)))
        const part = Buffer.alloc(PATCH * PATCH * 4)
        for (let row = 0; row < PATCH; row += 1) bytes.copy(part, row * PATCH * 4, ((y + row) * width + x) * 4, ((y + row) * width + x + PATCH) * 4)
        return bitmapToGray(part, PATCH, PATCH)
      }
      return { ...diffGrayThumbs(patch(before), patch(after)), frameScore: whole.score, frameChangedRatio: whole.changedRatio, ...(whole.changedBox ? { changedBox: whole.changedBox } : {}) }
    },
    detailChange: async (before, after, includeTop = false, within?: DetailArea) => {
      const [a, b] = [bitmaps.get(before), bitmaps.get(after)]
      return a && b ? detailChanged(a, b, includeTop, within) : null
    }
  }
  return { frames, eyes, close: () => eyes.dispose() }
}
