import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const readText = (relativePath: string): string => readFileSync(resolve(root, relativePath), 'utf8')
const readPngSize = (relativePath: string): [number, number] => {
  const png = readFileSync(resolve(root, relativePath))
  expect(png.subarray(1, 4).toString('ascii')).toBe('PNG')
  return [png.readUInt32BE(16), png.readUInt32BE(20)]
}

const SYMBOL_PATHS = [
  'M5 24A19 19 0 0 1 8.508 13H18V14.78A11 11 0 0 0 24 35V43A19 19 0 0 1 5 24Z',
  'M43 24A19 19 0 0 1 39.492 35H30V33.22A11 11 0 0 0 24 13V5A19 19 0 0 1 43 24Z'
]
const TILE_PATHS = [
  'M8.958 24A15.042 15.042 0 0 1 11.736 15.292H19.25V16.701A8.708 8.708 0 0 0 24 32.708V39.042A15.042 15.042 0 0 1 8.958 24Z',
  'M39.042 24A15.042 15.042 0 0 1 36.264 32.708H28.75V31.299A8.708 8.708 0 0 0 24 15.292V8.958A15.042 15.042 0 0 1 39.042 24Z'
]

describe('brand masters (resources/brand)', () => {
  it('keeps the 48-grid symbol geometry clean and single-colour per variant', () => {
    for (const [file, fill] of [
      ['freedive-symbol.svg', '#0A0D12'],
      ['freedive-symbol-white.svg', '#FFFFFF'],
      ['freedive-symbol-template.svg', '#000000']
    ] as const) {
      const svg = readText(`resources/brand/${file}`)
      expect(svg).toContain('viewBox="0 0 48 48"')
      for (const path of SYMBOL_PATHS) expect(svg).toContain(path)
      expect(svg).toContain(`fill="${fill}"`)
      expect(svg).not.toContain('<filter')
      expect(svg).not.toContain('<linearGradient')
    }
    const gradient = readText('resources/brand/freedive-symbol-gradient.svg')
    expect(gradient).toContain('stop-opacity="0.8"')
    expect(gradient).toContain('stop-opacity="0.5"')
  })

  it('renders the template tray mark at 16 grid in black only', () => {
    const svg = readText('resources/brand/freedive-tray-template.svg')
    expect(svg).toContain('viewBox="0 0 16 16"')
    expect(svg).toContain('fill="#000000"')
    expect(svg).not.toMatch(/gradient|filter|stroke/i)
  })

  it('keeps the 48-grid app tile clean and the macOS grid at 824/1024', () => {
    const tile = readText('resources/brand/freedive-app-icon.svg')
    expect(tile).toContain('viewBox="0 0 48 48"')
    expect(tile).toContain('rx="12"')
    expect(tile).toContain('#0A0D12')
    for (const path of TILE_PATHS) expect(tile).toContain(path)
    expect(tile).not.toContain('<filter')
    expect(tile).toContain('stop-opacity="0.8"')
    expect(tile).toContain('stop-opacity="0.5"')

    const mac = readText('resources/brand/freedive-app-icon-macos.svg')
    expect(mac).toContain('viewBox="0 0 1024 1024"')
    expect(mac).toContain('width="824" height="824" rx="185.4"')
    for (const path of TILE_PATHS) expect(mac).toContain(path)
    expect(mac).toContain('feDropShadow')
  })

  it('matches the renderer component geometry to the SVG masters', () => {
    const component = readText('src/renderer/src/components/brand/BrandMark.tsx')
    for (const path of [...SYMBOL_PATHS, ...TILE_PATHS]) expect(component).toContain(path)
    expect(component).toContain('viewBox="0 0 48 48"')
    expect(component).toContain('aria-label="Freedive"')
  })

  it('ships black-only 16-grid tray menu glyphs', () => {
    for (const name of ['open', 'listen', 'stop', 'quit']) {
      const svg = readText(`resources/brand/tray-menu/${name}.svg`)
      expect(svg).toContain('viewBox="0 0 16 16"')
      expect(svg).toContain('#000000')
      expect(svg).not.toMatch(/gradient|filter/i)
    }
  })
})

describe('generated icon artifacts', () => {
  it('writes platform app icons at required sizes', () => {
    expect(readPngSize('build/icon.png')).toEqual([1024, 1024])
    expect(readPngSize('resources/icon.png')).toEqual([512, 512])
    expect(existsSync(resolve(root, 'build/icon.icns'))).toBe(true)
    const icns = readFileSync(resolve(root, 'build/icon.icns'))
    expect(icns.subarray(0, 4).toString('ascii')).toBe('icns')

    for (const size of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) {
      expect(readPngSize(`build/icons/${size}x${size}.png`)).toEqual([size, size])
    }

    const ico = readFileSync(resolve(root, 'build/icon.ico'))
    expect(ico.readUInt16LE(0)).toBe(0)
    expect(ico.readUInt16LE(2)).toBe(1)
    expect(ico.readUInt16LE(4)).toBe(7)
    expect(ico[6]).toBe(16)
    expect(ico[6 + 16 * 6]).toBe(0)
  })

  it('writes tray template, tray icon, and tray menu images at 1x/2x', () => {
    expect(readPngSize('resources/trayTemplate.png')).toEqual([16, 16])
    expect(readPngSize('resources/trayTemplate@2x.png')).toEqual([32, 32])
    expect(readPngSize('resources/trayIcon.png')).toEqual([32, 32])
    expect(readPngSize('resources/trayIcon@2x.png')).toEqual([64, 64])
    for (const name of ['open', 'listen', 'stop', 'quit']) {
      expect(readPngSize(`resources/tray-menu/${name}Template.png`)).toEqual([16, 16])
      expect(readPngSize(`resources/tray-menu/${name}Template@2x.png`)).toEqual([32, 32])
    }
  })

  it('wires builder icons and the tray/window assets', () => {
    const builder = readText('electron-builder.yml')
    expect(builder).toContain('icon: build/icon.icns')
    expect(builder).toContain('icon: build/icon.ico')
    expect(builder).toContain('icon: build/icons')
    const main = readText('src/main/app/electron-app.ts')
    expect(main).toContain("'trayIcon.png'")
    expect(main).toContain("'tray-menu'")
    expect(main).toContain('trayTemplate.png')
  })
})
