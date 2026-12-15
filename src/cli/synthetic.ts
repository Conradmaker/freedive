import { deflateSync } from 'node:zlib'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(typeAndData), 0)
  return Buffer.concat([length, typeAndData, crc])
}

/** Encode raw RGBA pixels (4 bytes per pixel, top-left origin) as a PNG. */
export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  if (rgba.length !== width * height * 4) {
    throw new Error(`Expected ${width * height * 4} RGBA bytes, got ${rgba.length}`)
  }
  const stride = width * 4
  const scanlines = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1)
    scanlines[rowStart] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(scanlines, rowStart + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(scanlines, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

type Rgb = readonly [number, number, number]

class Canvas {
  readonly pixels: Uint8Array
  constructor(
    readonly width: number,
    readonly height: number,
    background: Rgb
  ) {
    this.pixels = new Uint8Array(width * height * 4)
    this.fillRect(0, 0, width, height, background)
  }

  fillRect(x: number, y: number, w: number, h: number, color: Rgb, alpha = 1): void {
    const x0 = Math.max(0, Math.floor(x))
    const y0 = Math.max(0, Math.floor(y))
    const x1 = Math.min(this.width, Math.ceil(x + w))
    const y1 = Math.min(this.height, Math.ceil(y + h))
    for (let py = y0; py < y1; py += 1) {
      for (let px = x0; px < x1; px += 1) {
        const offset = (py * this.width + px) * 4
        if (alpha >= 1) {
          this.pixels[offset] = color[0]
          this.pixels[offset + 1] = color[1]
          this.pixels[offset + 2] = color[2]
          this.pixels[offset + 3] = 255
        } else {
          for (let c = 0; c < 3; c += 1) {
            const current = this.pixels[offset + c]!
            this.pixels[offset + c] = Math.round(current * (1 - alpha) + color[c]! * alpha)
          }
          this.pixels[offset + 3] = 255
        }
      }
    }
  }

  fillCircle(cx: number, cy: number, radius: number, color: Rgb, alpha = 1): void {
    const r2 = radius * radius
    const x0 = Math.max(0, Math.floor(cx - radius))
    const x1 = Math.min(this.width, Math.ceil(cx + radius))
    const y0 = Math.max(0, Math.floor(cy - radius))
    const y1 = Math.min(this.height, Math.ceil(cy + radius))
    for (let py = y0; py < y1; py += 1) {
      for (let px = x0; px < x1; px += 1) {
        const dx = px + 0.5 - cx
        const dy = py + 0.5 - cy
        if (dx * dx + dy * dy <= r2) this.fillRect(px, py, 1, 1, color, alpha)
      }
    }
  }

  blendRect(x: number, y: number, w: number, h: number, color: Rgb, alpha: number): void {
    this.fillRect(x, y, w, h, color, alpha)
  }
}

/**
 * Draws a synthetic UI screenshot: window chrome, sidebar, content card and a
 * primary button. Used by the provider smoke test, benchmarks and studio mode
 * so nothing has to be captured from a real desktop.
 */
export function syntheticUiRgba(width: number, height: number): Uint8Array {
  const canvas = new Canvas(width, height, [237, 241, 246])
  const unit = Math.min(width, height) / 400

  // Window chrome
  const barHeight = Math.round(height * 0.12)
  canvas.fillRect(0, 0, width, barHeight, [30, 41, 59])
  const dotRadius = Math.max(3, 5 * unit)
  const dotY = barHeight / 2
  canvas.fillCircle(26 * unit, dotY, dotRadius, [240, 68, 56])
  canvas.fillCircle(48 * unit, dotY, dotRadius, [232, 176, 0])
  canvas.fillCircle(70 * unit, dotY, dotRadius, [95, 200, 138])
  canvas.blendRect(110 * unit, barHeight / 2 - 5 * unit, 160 * unit, 10 * unit, [255, 255, 255], 0.35)
  canvas.blendRect(width - 130 * unit, barHeight / 2 - 4 * unit, 90 * unit, 8 * unit, [255, 255, 255], 0.18)

  // Card
  const cardX = Math.round(width * 0.08)
  const cardY = barHeight + Math.round(height * 0.06)
  const cardW = Math.round(width * 0.84)
  const cardH = Math.round(height - cardY - height * 0.06)
  canvas.fillRect(cardX, cardY, cardW, cardH, [255, 255, 255])
  canvas.blendRect(cardX, cardY, cardW, Math.max(1, 1 * unit), [15, 23, 42], 0.12)
  canvas.blendRect(cardX, cardY + cardH - 1, cardW, Math.max(1, 1 * unit), [15, 23, 42], 0.12)

  // Sidebar
  const sidebarW = Math.round(cardW * 0.28)
  canvas.fillRect(cardX, cardY + 1, sidebarW, cardH - 2, [247, 249, 252])
  for (let i = 0; i < 6; i += 1) {
    const active = i === 1
    const y = cardY + 26 * unit + i * 34 * unit
    if (active) {
      canvas.fillRect(cardX + 12 * unit, y - 8 * unit, sidebarW - 24 * unit, 26 * unit, [230, 240, 253])
    }
    canvas.blendRect(
      cardX + 24 * unit,
      y,
      (active ? 0.5 : 0.62) * (sidebarW - 64 * unit),
      9 * unit,
      active ? [1, 144, 254] : [148, 163, 184],
      active ? 0.9 : 0.55
    )
  }

  // Main content
  const contentX = cardX + sidebarW + 28 * unit
  const contentW = cardW - sidebarW - 56 * unit
  canvas.blendRect(contentX, cardY + 30 * unit, contentW * 0.45, 16 * unit, [30, 41, 59], 0.85)
  canvas.blendRect(contentX, cardY + 62 * unit, contentW * 0.78, 9 * unit, [100, 116, 139], 0.45)
  canvas.blendRect(contentX, cardY + 84 * unit, contentW * 0.68, 9 * unit, [100, 116, 139], 0.35)
  canvas.blendRect(contentX, cardY + 106 * unit, contentW * 0.72, 9 * unit, [100, 116, 139], 0.3)

  const innerX = contentX + 12 * unit
  const innerY = cardY + 140 * unit
  const innerW = contentW - 24 * unit
  const innerH = cardH - 240 * unit
  if (innerH > 20 * unit) {
    canvas.fillRect(innerX, innerY, innerW, innerH, [241, 245, 249])
    for (let i = 0; i < 4; i += 1) {
      canvas.blendRect(
        innerX + 16 * unit,
        innerY + 18 * unit + i * 24 * unit,
        innerW * (0.78 - i * 0.1),
        8 * unit,
        [100, 116, 139],
        0.35
      )
    }
  }

  // Buttons anchored bottom-right
  const buttonH = 42 * unit
  const buttonY = cardY + cardH - buttonH - 26 * unit
  const primaryW = 132 * unit
  const primaryX = cardX + cardW - primaryW - 28 * unit
  const secondaryW = 110 * unit
  const secondaryX = primaryX - secondaryW - 16 * unit
  canvas.fillRect(secondaryX, buttonY, secondaryW, buttonH, [226, 232, 240])
  canvas.blendRect(secondaryX + 26 * unit, buttonY + buttonH / 2 - 4 * unit, secondaryW - 52 * unit, 8 * unit, [71, 85, 105], 0.7)
  canvas.fillRect(primaryX, buttonY, primaryW, buttonH, [1, 144, 254])
  canvas.blendRect(primaryX + 34 * unit, buttonY + buttonH / 2 - 5 * unit, primaryW - 68 * unit, 10 * unit, [255, 255, 255], 0.95)

  return canvas.pixels
}

export function syntheticUiPng(width = 640, height = 400): Buffer {
  return encodePng(width, height, syntheticUiRgba(width, height))
}

export function syntheticUiPngBase64(width = 640, height = 400): string {
  return syntheticUiPng(width, height).toString('base64')
}
