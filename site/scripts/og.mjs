/**
 * The picture a shared link shows, one per language: the page's own first screen, cropped to 1200 × 630, into public/og/.
 * Also the touch icon, from the app's icon. Start the site first (`pnpm dev`), then `pnpm og`.
 */
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import sharp from 'sharp'

const site = join(import.meta.dirname, '..')
const { chromium } = createRequire(join(site, '..', 'package.json'))('@playwright/test')
const SITE = process.env.SITE_ORIGIN ?? 'http://localhost:4180'

const CROP = `
  nextjs-portal, .nav-links, .nav-bar > div, .hero-badge, .hero .lead ~ *, .stage ~ * { display: none !important }
  .nav-bar { max-width: none !important; padding-inline: 34px !important; margin-top: 14px }
  .nav-bar a { zoom: 1.5 }
  .hero > .wrap:first-of-type { padding-top: 84px !important }
  .hero h1 { margin-top: 0 !important; font-size: 88px !important }
  .hero h1:lang(hi) { font-size: 78px !important }
  .hero .lead { margin-top: 20px !important; font-size: 23px !important; max-width: 760px !important }
  .hero .stage-wrap { zoom: 1.12 }
  .hero .wrap:has(.stage-wrap) { margin-top: 92px !important }
`

await mkdir(join(site, 'public/og'), { recursive: true })
const browser = await chromium.launch()
for (const locale of ['en', 'ko', 'ja', 'zh', 'hi']) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, colorScheme: 'light', locale })
  await context.addCookies([{ name: 'freedive-lang', value: locale, url: SITE }])
  const page = await context.newPage()
  await page.goto(`${SITE}/${locale === 'en' ? '' : locale}`)
  await page.addStyleTag({ content: CROP })
  await page.keyboard.press('Control+Space')
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  // The request, said to its last word.
  const ask = await page.locator('.scene-ask').first().textContent()
  await page.waitForFunction((text) => document.querySelector('.stage .isle-line:not(.is-gone) .isle-text')?.textContent === text, ask)
  await page.waitForTimeout(420)
  await sharp(await page.screenshot()).png({ palette: true, quality: 92 }).toFile(join(site, 'public/og', `${locale}.png`))
  await context.close()
  console.log(locale)
}
await browser.close()
await sharp(join(site, 'src/app/icon.svg'), { density: 288 }).resize(180, 180).flatten({ background: '#0a0d12' }).png().toFile(join(site, 'src/app/apple-icon.png'))
