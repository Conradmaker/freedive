import { describe, expect, it } from 'vitest'
import { encodePng, syntheticUiPng, syntheticUiPngBase64, syntheticUiRgba } from '../../src/cli/synthetic'

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

describe('synthetic PNG fixture', () => {
  it('encodes a valid PNG header with the requested dimensions', () => {
    const png = syntheticUiPng(320, 200)
    expect(png.subarray(0, 8).equals(SIGNATURE)).toBe(true)
    expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR')
    expect(png.readUInt32BE(16)).toBe(320)
    expect(png.readUInt32BE(20)).toBe(200)
    expect(png.includes(Buffer.from('IDAT'))).toBe(true)
    expect(png.subarray(png.length - 8, png.length - 4).toString('ascii')).toBe('IEND')
  })

  it('produces opaque, deterministic RGBA pixels', () => {
    const first = syntheticUiRgba(160, 100)
    const second = syntheticUiRgba(160, 100)
    expect(first.length).toBe(160 * 100 * 4)
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true)
    for (let index = 3; index < first.length; index += 4) {
      expect(first[index]).toBe(255)
    }
    const unique = new Set<number>()
    for (let index = 0; index < first.length; index += 4) unique.add(first[index]!)
    expect(unique.size).toBeGreaterThan(4)
  })

  it('base64 helper matches the encoded buffer', () => {
    expect(syntheticUiPngBase64(96, 64)).toBe(syntheticUiPng(96, 64).toString('base64'))
  })

  it('rejects a mismatched pixel buffer', () => {
    expect(() => encodePng(2, 2, new Uint8Array(4))).toThrow(/RGBA bytes/)
  })
})
