// What the benches in a hidden Chromium share: frames compared as the app compares them, keys by their names, and what the helper would read.
import { createRequire } from 'node:module'
import type { Page } from '@playwright/test'
import type { DisplaySnapshot } from '@shared/bridge'
import { bitmapToGray, detailChanged, diffGrayThumbs, type GrayThumb } from '../../src/main/core/frame-compare'
import type { FrameSource, ObservedFrame } from '../../src/main/core/orchestrator'
import { scrollMotion, type MotionBitmap } from '../../src/main/core/scroll-motion'

type SharpImage = {
  resize(w: number, h: number): SharpImage
  ensureAlpha(): SharpImage
  raw(): SharpImage
  extract(r: { left: number; top: number; width: number; height: number }): SharpImage
  jpeg(o: { quality: number }): SharpImage
  toBuffer(): Promise<Buffer>
}
// sharp comes with @huggingface/transformers; the app itself decodes frames with Electron's nativeImage.
const sharp = (): ((input: Buffer) => SharpImage) => {
  const here = createRequire(import.meta.url)
  return createRequire(here.resolve('@huggingface/transformers'))('sharp') as (input: Buffer) => SharpImage
}

const KEYS: Record<string, string> = { cmd: 'Meta', ctrl: 'Control', alt: 'Alt', option: 'Alt', shift: 'Shift', enter: 'Enter', return: 'Enter', tab: 'Tab', esc: 'Escape', escape: 'Escape', space: 'Space', backspace: 'Backspace', delete: 'Backspace', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', pageup: 'PageUp', pagedown: 'PageDown', home: 'Home', end: 'End' }
export const pressKeys = (keys: readonly string[]): string => keys.map((key) => KEYS[key.toLowerCase()] ?? (key.length === 1 ? key.toLowerCase() : key)).join('+')

/** The field with the cursor, as the helper reports it. */
export const FOCUSED = `(() => { const e = document.activeElement; const t = e && e.tagName; if (t !== 'INPUT' && t !== 'TEXTAREA') return null;
  return { role: t === 'TEXTAREA' ? 'TextArea' : e.type === 'search' ? 'SearchField' : 'TextField', label: e.getAttribute('aria-label') || e.placeholder || '', editable: !e.readOnly, secure: e.type === 'password' }; })()`
export type Focused = { role: string; label?: string; editable: boolean; secure: boolean } | null

/** The helper's "texts": the short texts in view, never what a field holds. */
export const SHORT_TEXTS = `(() => { const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), out = []; while (walk.nextNode() && out.length < 400) { const text = walk.currentNode.textContent.trim(), at = walk.currentNode.parentElement?.getBoundingClientRect(); if (text && text.length <= 200 && at && at.bottom > 0 && at.top < innerHeight && !/^(?:SCRIPT|STYLE|OPTION)$/.test(walk.currentNode.parentElement.tagName)) out.push(text) } return out })()`

export function pageFrames(page: () => Page, display: DisplaySnapshot, W: number, H: number, onShot: (jpeg: Buffer, at: number) => void = () => undefined): FrameSource {
  const image = sharp()
  const thumbs = new WeakMap<ObservedFrame, GrayThumb>()
  const bitmaps = new WeakMap<ObservedFrame, MotionBitmap>()
  const patch = (frame: ObservedFrame, point: { x: number; y: number }): GrayThumb => {
    const { bytes } = bitmaps.get(frame)!
    const size = 17
    const left = Math.max(0, Math.min(W - size, Math.round((point.x / 1000) * W - size / 2)))
    const top = Math.max(0, Math.min(H - size, Math.round((point.y / 1000) * H - size / 2)))
    const out = Buffer.alloc(size * size * 4)
    for (let y = 0; y < size; y++) Buffer.from(bytes.buffer, bytes.byteOffset + ((top + y) * W + left) * 4, size * 4).copy(out, y * size * 4)
    return bitmapToGray(out, size, size)
  }
  return {
    snapshot: async () => {
      const at = Date.now()
      // Between two pages Playwright can wait its whole 30 s for a picture: the app's own capture never does.
      const shoot = (timeout: number): Promise<Buffer> => page().screenshot({ type: 'jpeg', quality: 72, scale: 'css', timeout })
      const jpeg = await shoot(1500).catch(() => shoot(3000))
      onShot(jpeg, at)
      const frame: ObservedFrame = { mimeType: 'image/jpeg', dataBase64: jpeg.toString('base64'), width: W, height: H, display, capturedAt: at }
      thumbs.set(frame, bitmapToGray(await image(jpeg).resize(64, 40).ensureAlpha().raw().toBuffer(), 64, 40))
      bitmaps.set(frame, { width: W, height: H, bytes: await image(jpeg).ensureAlpha().raw().toBuffer() })
      return frame
    },
    diffFrames: async (before, after, point) => {
      const full = diffGrayThumbs(thumbs.get(before)!, thumbs.get(after)!)
      if (!point) return full
      return { ...diffGrayThumbs(patch(before, point), patch(after, point)), frameScore: full.score, frameChangedRatio: full.changedRatio, ...(full.changedBox ? { changedBox: full.changedBox } : {}) }
    },
    detailChange: async (before, after, includeTop, within) => detailChanged(bitmaps.get(before)!, bitmaps.get(after)!, includeTop, within),
    scrollMotion: async (before, after, at) => scrollMotion(bitmaps.get(before) ?? null, bitmaps.get(after) ?? null, at),
    cropRegion: async (frame, rect) => {
      const left = Math.max(0, Math.min(W - 16, Math.round((rect.x / 1000) * W)))
      const top = Math.max(0, Math.min(H - 16, Math.round((rect.y / 1000) * H)))
      const width = Math.max(16, Math.min(W - left, Math.round((rect.width / 1000) * W)))
      const height = Math.max(16, Math.min(H - top, Math.round((rect.height / 1000) * H)))
      // Enlarged as `CaptureController.cropRegion` does it.
      const longest = Math.max(width, height)
      const up = longest > 1568 ? 1568 / longest : Math.max(1, Math.min(4, 960 / longest))
      const size = { width: Math.round(width * up), height: Math.round(height * up) }
      const jpeg = await image(Buffer.from(frame.dataBase64, 'base64')).extract({ left, top, width, height }).resize(size.width, size.height).jpeg({ quality: 82 }).toBuffer()
      return { ...frame, dataBase64: jpeg.toString('base64'), ...size }
    }
  }
}
