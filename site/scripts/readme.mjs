/**
 * The moving picture at the top of each README: the page's own demo, one per language, into docs/readme/.
 * Start the site first (`pnpm dev`), then `pnpm readme` (or `pnpm readme ko`).
 */
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import sharp from 'sharp'

const site = join(import.meta.dirname, '..')
const { chromium } = createRequire(join(site, '..', 'package.json'))('@playwright/test')
const SITE = process.env.SITE_ORIGIN ?? 'http://localhost:4180'
const out = join(site, '..', 'docs/readme')
/** The stage at 1.3 of its size: sharp in a README on a dense screen. */
const SIZE = { width: 1456, height: 972 }
/** Frames nearer than this are dropped, in ms. */
const STEP = 80
/** Played a little faster than the page: nobody waits for a picture. */
const PACE = 0.78

const CROP = `
  nextjs-portal, header, .nav-bar, .hero .wrap:not(:has(.stage-wrap)), .stage ~ * { display: none !important }
  .hero { padding: 0 !important; min-height: 0 !important }
  .hero .wrap:has(.stage-wrap) { margin: 0 !important; padding: 86px 40px 0 !important; max-width: none !important; zoom: 1.3; animation: none !important }
  /* A still sky: the water would change every frame. */
  main, .hero { background: none !important }
  .hero > :not(:has(.stage-wrap)) { display: none !important }
  html, body { background: linear-gradient(#9fd2ff, #cbe6ff) fixed !important }
`

const locales = process.argv[2] ? [process.argv[2]] : ['en', 'ko', 'ja', 'zh', 'hi']
await mkdir(out, { recursive: true })
const browser = await chromium.launch()

async function record(locale) {
  const context = await browser.newContext({ viewport: SIZE, colorScheme: 'light', locale })
  await context.addCookies([{ name: 'freedive-lang', value: locale, url: SITE }])
  const page = await context.newPage()
  await page.goto(`${SITE}/${locale === 'en' ? '' : locale}`)
  await page.addStyleTag({ content: CROP })
  await page.waitForTimeout(800)
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))

  // "Try it" is for the page, where the buttons work.
  await page.evaluate(() => {
    new MutationObserver(() => {
      const why = document.querySelector('.ask p span')?.firstChild
      if (why?.data.includes(' · ')) why.data = why.data.split(' · ')[0]
    }).observe(document.querySelector('.stage-island'), { childList: true, subtree: true })
  })

  const shots = []
  const cdp = await context.newCDPSession(page)
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    // The last one can arrive while the page closes.
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    const at = metadata.timestamp * 1000
    if (!shots.length || at - shots.at(-1).at >= STEP) shots.push({ at, png: Buffer.from(data, 'base64') })
  })
  // The first two requests: one sentence for two apps, then the question before sending.
  await page.locator('.scene-tab').first().evaluate((tab) => tab.click())
  await cdp.send('Page.startScreencast', { format: 'png' })
  await page.waitForFunction(() => document.querySelector('.stage').dataset.tab === '1', undefined, { timeout: 30_000 })
  await page.waitForFunction(() => document.querySelector('.stage').dataset.tab === '2', undefined, { timeout: 30_000 })
  await cdp.send('Page.stopScreencast')
  await context.close()
  return shots
}

for (const locale of locales) {
  const shots = (await record(locale)).slice(0, -2)
  const { width, height } = await sharp(shots[0].png).metadata()
  const corners = Buffer.from(`<svg width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="40"/></svg>`)
  const frames = await Promise.all(shots.map(({ png }) => sharp(png).composite([{ input: corners, blend: 'dest-in' }]).png().toBuffer()))
  const delay = shots.map(({ at }, i) => Math.round(((shots[i + 1]?.at ?? at + 1200) - at) * PACE))
  const info = await sharp(frames, { join: { animated: true } })
    // Below 90 the encoder takes nearly equal pixels for equal, and old frames shine through.
    .webp({ quality: 94, effort: 3, loop: 0, delay })
    .toFile(join(out, `${locale}.webp`))
  console.log(locale, `${frames.length} frames`, `${width}x${height}`, `${(delay.reduce((a, b) => a + b, 0) / 1000).toFixed(1)} s`, `${(info.size / 1024 / 1024).toFixed(2)} MB`)
}
await browser.close()
