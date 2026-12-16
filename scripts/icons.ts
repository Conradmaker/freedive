/*
 * Builds Freedive's app icons, tray templates, and tray-menu glyphs from the
 * vector masters in resources/brand/ (TASK-29).
 *
 *   pnpm icons
 *
 * Requires the Playwright Chromium already used by `pnpm e2e` for SVG
 * rasterization. iconutil (macOS) builds build/icon.icns; everywhere else the
 * ICNS step is skipped and the other icon formats are still written.
 *
 * Outputs:
 *   build/icon.png / build/icon.icns / build/icon.ico    electron-builder icons
 *   build/icons/16x16.png … 1024x1024.png                Linux icon set
 *   resources/icon.png                                   512px window icon
 *   resources/trayTemplate.png{, @2x.png}                16/32 macOS template image
 *   resources/trayIcon.png{, @2x.png}                    32/64 non-macOS tray tile
 *   resources/tray-menu/*Template.png{, @2x.png}         16/32 macOS tray menu icons
 */
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const root = join(import.meta.dirname, '..')
const brandDir = join(root, 'resources', 'brand')
const readMaster = (relativePath: string): string => readFileSync(join(brandDir, relativePath), 'utf8')

const masters = {
  symbol: readMaster('freedive-symbol.svg'),
  tray: readMaster('freedive-tray-template.svg'),
  appTile: readMaster('freedive-app-icon.svg'),
  appMac: readMaster('freedive-app-icon-macos.svg'),
  trayMenu: {
    open: readMaster('tray-menu/open.svg'),
    listen: readMaster('tray-menu/listen.svg'),
    stop: readMaster('tray-menu/stop.svg'),
    quit: readMaster('tray-menu/quit.svg')
  }
} as const

type TrayMenuName = keyof typeof masters.trayMenu

function writePng(path: string, png: Buffer): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, png)
  const size = png.readUInt32BE(16)
  process.stdout.write(`${path.replace(`${root}/`, '')} (${size}×${png.readUInt32BE(20)}, ${png.length} bytes)\n`)
}

function encodeIco(images: Array<{ size: number; png: Buffer }>): Buffer {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  const entries: Buffer[] = []
  let offset = 6 + images.length * 16
  for (const { size, png } of images) {
    const entry = Buffer.alloc(16)
    entry[0] = size >= 256 ? 0 : size
    entry[1] = size >= 256 ? 0 : size
    entry[2] = 0
    entry[3] = 0
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(png.length, 8)
    entry.writeUInt32LE(offset, 12)
    entries.push(entry)
    offset += png.length
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.png)])
}

async function main(): Promise<void> {
  const browser = await chromium.launch()
  const context = await browser.newContext({
    deviceScaleFactor: 1,
    viewport: { width: 1024, height: 1024 }
  })
  const page = await context.newPage()

  const cache = new Map<string, Buffer>()
  const render = async (svg: string, size: number, cacheKey?: string): Promise<Buffer> => {
    const key = cacheKey ? `${cacheKey}@${size}` : undefined
    if (key && cache.has(key)) return cache.get(key)!
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(
      `<!doctype html><html><head><style>` +
        `html,body{margin:0;padding:0;background:transparent}` +
        `svg{display:block;width:${size}px;height:${size}px}` +
        `</style></head><body>${svg}</body></html>`
    )
    const png = await page.locator('svg').first().screenshot({ omitBackground: true })
    const actualWidth = png.readUInt32BE(16)
    const actualHeight = png.readUInt32BE(20)
    if (actualWidth !== size || actualHeight !== size) {
      throw new Error(`Expected ${size}×${size} PNG, got ${actualWidth}×${actualHeight}`)
    }
    if (key) cache.set(key, png)
    return png
  }
  const renderTo = async (
    svg: string,
    size: number,
    path: string,
    cacheKey?: string
  ): Promise<void> => {
    writePng(path, await render(svg, size, cacheKey))
  }

  // App icon: 1024 macOS-grid master for macOS packaging and build/icon.png.
  await renderTo(masters.appMac, 1024, join(root, 'build', 'icon.png'), 'appMac')
  await renderTo(masters.appTile, 512, join(root, 'resources', 'icon.png'), 'appTile')

  // Linux icon set + Windows ICO from the 48-grid tile master.
  for (const size of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) {
    await renderTo(masters.appTile, size, join(root, 'build', 'icons', `${size}x${size}.png`), 'appTile')
  }
  const icoSizes = [16, 24, 32, 48, 64, 128, 256]
  const icoImages = await Promise.all(
    icoSizes.map(async (size) => ({ size, png: await render(masters.appTile, size, 'appTile') }))
  )
  const icoPath = join(root, 'build', 'icon.ico')
  writeFileSync(icoPath, encodeIco(icoImages))
  process.stdout.write(`build/icon.ico (${icoSizes.join('/')} px)\n`)

  // macOS .icns via iconutil (only available on macOS; artifact is committed).
  if (process.platform === 'darwin') {
    const tempRoot = mkdtempSync(join(tmpdir(), 'freedive-iconset-'))
    const iconset = join(tempRoot, 'AppIcon.iconset')
    mkdirSync(iconset)
    try {
      const iconsetFiles: Array<[string, number]> = [
        ['icon_16x16.png', 16],
        ['icon_16x16@2x.png', 32],
        ['icon_32x32.png', 32],
        ['icon_32x32@2x.png', 64],
        ['icon_128x128.png', 128],
        ['icon_128x128@2x.png', 256],
        ['icon_256x256.png', 256],
        ['icon_256x256@2x.png', 512],
        ['icon_512x512.png', 512],
        ['icon_512x512@2x.png', 1024]
      ]
      for (const [name, size] of iconsetFiles) {
        writeFileSync(join(iconset, name), await render(masters.appMac, size, 'appMac'))
      }
      const icnsPath = join(root, 'build', 'icon.icns')
      execFileSync('iconutil', ['-c', 'icns', iconset, '-o', icnsPath])
      process.stdout.write(`build/icon.icns (${readFileSync(icnsPath).length} bytes)\n`)
    } finally {
      rmSync(tempRoot, { recursive: true, force: true })
    }
  } else {
    process.stdout.write('build/icon.icns skipped (iconutil is macOS-only)\n')
  }

  // Tray templates: black + alpha only, no gradients.
  await renderTo(masters.tray, 16, join(root, 'resources', 'trayTemplate.png'), 'tray')
  await renderTo(masters.tray, 32, join(root, 'resources', 'trayTemplate@2x.png'), 'tray')
  await renderTo(masters.appTile, 32, join(root, 'resources', 'trayIcon.png'), 'appTile')
  await renderTo(masters.appTile, 64, join(root, 'resources', 'trayIcon@2x.png'), 'appTile')
  for (const name of Object.keys(masters.trayMenu) as TrayMenuName[]) {
    await renderTo(masters.trayMenu[name], 16, join(root, 'resources', 'tray-menu', `${name}Template.png`), `tray-menu-${name}`)
    await renderTo(masters.trayMenu[name], 32, join(root, 'resources', 'tray-menu', `${name}Template@2x.png`), `tray-menu-${name}`)
  }

  await browser.close()
}

await main()
