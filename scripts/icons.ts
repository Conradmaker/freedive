/*
 * Generates Freedive's app icon and tray template without any image tooling.
 * Pure Node + the PNG encoder used by the CLI synthetic fixture.
 *
 *   node scripts/icons.ts
 *
 * Outputs:
 *   build/icon.png                1024×1024 app icon (electron-builder converts to icns/ico)
 *   resources/icon.png            512×512 window icon (Linux/Windows dev + packaged)
 *   resources/trayTemplate.png    16×16 macOS menu bar template image
 *   resources/trayTemplate@2x.png 32×32 retina variant
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { deflateSync } from 'node:zlib'

type Rgb = readonly [number, number, number]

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

function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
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
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(scanlines, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

const AZURE: Rgb = [1, 144, 254]
const CYAN: Rgb = [20, 179, 240]
const DEEP: Rgb = [7, 18, 38]
const NIGHT: Rgb = [13, 34, 71]

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp01(t)
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}

/** Signed distance to a rounded square centred at (0,0) with half-size h and radius r. */
function sdRoundedSquare(x: number, y: number, h: number, r: number): number {
  const qx = Math.abs(x) - h + r
  const qy = Math.abs(y) - h + r
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0))
  const inside = Math.min(Math.max(qx, qy), 0)
  return outside + inside - r
}

/** Antialiased coverage from a signed distance (negative inside). */
function coverage(distance: number, pixel: number): number {
  return clamp01(0.5 - distance / pixel)
}

function renderAppIcon(size: number): Uint8Array {
  const rgba = new Uint8Array(size * size * 4)
  const pixel = 3 / size // three source pixels of feathering at 1024
  const half = 0.5
  const corner = 0.225
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      // Normalised coordinates in [-0.5, 0.5], y pointing down.
      const x = (px + 0.5) / size - 0.5
      const y = (py + 0.5) / size - 0.5
      const mask = coverage(sdRoundedSquare(x, y, half - 0.02, corner), pixel)
      if (mask <= 0) continue

      // Background: night sky gradient with a soft azure glow from below the orb.
      const bg = mix(NIGHT, DEEP, clamp01(y + 0.5))
      const glowDistance = Math.hypot(x, y - 0.04)
      const glow = Math.pow(clamp01(1 - glowDistance / 0.46), 2.2) * 0.5
      let color: Rgb = mix(bg, AZURE, glow * 0.55)

      // Orb: outer ring (azure→cyan sweep), inner disc with a bright rim and dark core.
      const r = Math.hypot(x, y)
      const angle = Math.atan2(y, x)
      const sweep = (angle + Math.PI) / (Math.PI * 2)
      const ringColor = mix(AZURE, CYAN, 0.5 + 0.5 * Math.sin(sweep * Math.PI * 2 + 0.6))

      const ringRadius = 0.268
      const ringHalf = 0.036
      const ringDistance = Math.abs(r - ringRadius) - ringHalf
      const ringMask = coverage(ringDistance, pixel)
      const ringGlow = Math.pow(clamp01(1 - Math.abs(r - ringRadius) / 0.14), 2) * 0.32
      color = mix(color, ringColor, ringGlow)
      color = mix(color, ringColor, ringMask)

      // Inner sphere: shaded body, lighter at the top-left like the VoiceOrb.
      const bodyRadius = 0.155
      const bodyMask = coverage(r - bodyRadius, pixel)
      if (bodyMask > 0) {
        const light = clamp01(0.5 - (x * 0.72 + y * 0.9) / 0.42)
        const body = mix([12, 48, 96], [86, 205, 255], Math.pow(light, 1.25))
        color = mix(color, body, bodyMask)
        const specDistance = Math.hypot(x + 0.048, y + 0.058)
        const spec = Math.pow(clamp01(1 - specDistance / 0.062), 2) * 0.85
        color = mix(color, [255, 255, 255], spec * bodyMask)
      }

      // Highlight arc on the ring (top-left) to give it depth.
      const arcDistance = Math.hypot(x + 0.07, y + 0.07)
      const arc = Math.pow(clamp01(1 - arcDistance / 0.36), 1.6) * 0.18
      color = mix(color, [255, 255, 255], arc)

      const index = (py * size + px) * 4
      rgba[index] = Math.round(clamp01(color[0] / 255) * 255)
      rgba[index + 1] = Math.round(clamp01(color[1] / 255) * 255)
      rgba[index + 2] = Math.round(clamp01(color[2] / 255) * 255)
      rgba[index + 3] = Math.round(mask * 255)
    }
  }
  return rgba
}

function renderTrayTemplate(size: number): Uint8Array {
  // Template images use only the alpha channel; black pixels let macOS tint them.
  const rgba = new Uint8Array(size * size * 4)
  const scale = size / 16
  const pixel = (1.2 * scale) / size
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const x = (px + 0.5) / size - 0.5
      const y = (py + 0.5) / size - 0.5
      const r = Math.hypot(x, y)
      const ring = coverage(Math.abs(r - 0.3) - 0.055, pixel)
      const dot = coverage(r - 0.115, pixel)
      const alpha = Math.max(ring, dot)
      if (alpha <= 0) continue
      const index = (py * size + px) * 4
      rgba[index] = 0
      rgba[index + 1] = 0
      rgba[index + 2] = 0
      rgba[index + 3] = Math.round(alpha * 255)
    }
  }
  return rgba
}

function downsample(rgba: Uint8Array, size: number, target: number): Uint8Array {
  if (target === size) return rgba
  const out = new Uint8Array(target * target * 4)
  const factor = size / target
  for (let y = 0; y < target; y += 1) {
    for (let x = 0; x < target; x += 1) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let weight = 0
      for (let sy = 0; sy < factor; sy += 1) {
        for (let sx = 0; sx < factor; sx += 1) {
          const index = ((Math.floor(y * factor) + sy) * size + Math.floor(x * factor) + sx) * 4
          const alpha = rgba[index + 3] ?? 0
          r += (rgba[index] ?? 0) * alpha
          g += (rgba[index + 1] ?? 0) * alpha
          b += (rgba[index + 2] ?? 0) * alpha
          a += alpha
          weight += 1
        }
      }
      const index = (y * target + x) * 4
      const alpha = weight > 0 ? a / weight : 0
      const denom = a > 0 ? a : 1
      out[index] = Math.round(r / denom)
      out[index + 1] = Math.round(g / denom)
      out[index + 2] = Math.round(b / denom)
      out[index + 3] = Math.round(alpha)
    }
  }
  return out
}

function writePng(path: string, size: number, rgba: Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true })
  const png = encodePng(size, size, rgba)
  writeFileSync(path, png)
  process.stdout.write(`${path} (${size}×${size}, ${png.length} bytes)\n`)
}

const root = join(import.meta.dirname, '..')
const icon1024 = renderAppIcon(1024)
writePng(join(root, 'build', 'icon.png'), 1024, icon1024)
writePng(join(root, 'resources', 'icon.png'), 512, downsample(icon1024, 1024, 512))
writePng(join(root, 'resources', 'trayTemplate.png'), 16, renderTrayTemplate(16))
writePng(join(root, 'resources', 'trayTemplate@2x.png'), 32, renderTrayTemplate(32))
