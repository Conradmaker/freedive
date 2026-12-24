/**
 * The page in a real browser: no errors, nothing wider than the screen, no serious axe findings, in five languages, two
 * themes and five widths; then what a visitor does. Start the built site first (`pnpm build && pnpm start`), then `pnpm check`.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(join(import.meta.dirname, '../../package.json'))
const { chromium } = require('@playwright/test')
const AxeBuilder = require('@axe-core/playwright').default
const SITE = process.env.SITE_ORIGIN ?? 'http://localhost:4180'
const LOCALES = ['en', 'ko', 'ja', 'zh', 'hi']
const url = (locale, hash = '') => `${SITE}/${locale === 'en' ? '' : locale}${hash}`

const browser = await chromium.launch()
let failed = 0
async function check(name, run) {
  try {
    await run()
    console.log(`ok   ${name}`)
  } catch (error) {
    failed++
    console.log(`FAIL ${name}\n     ${String(error.message).slice(0, 1500).replaceAll('\n', '\n     ')}`)
  }
}

async function open(options, path) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 }, ...options })
  const page = await context.newPage()
  const errors = []
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => response.status() >= 400 && errors.push(`${response.status()} ${response.url()}`))
  await page.goto(path)
  return { context, page, errors }
}

/** Down the whole page, so that everything that waits to be reached has been. */
async function walk(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.6) {
      scrollTo({ top: y, behavior: 'instant' })
      await new Promise((done) => setTimeout(done, 50))
    }
  })
  await page.waitForTimeout(1300)
}

for (const locale of LOCALES) {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await check(`${locale} ${width}px fits, without errors`, async () => {
      const { context, page, errors } = await open({ viewport: { width, height: 860 } }, url(locale))
      await walk(page)
      const wide = await page.evaluate(() => {
        const room = document.documentElement.clientWidth
        const inside = (el) => {
          for (let up = el.parentElement; up; up = up.parentElement) if (up.matches('.stage, .marquee-lane, .gallery-row, .art, .term pre, .step-pic, .seg, .hero-water, .dive-water, .foot-surface, .foot-name, .isle, [inert]')) return true
          return el.matches('.gallery-row, .foot-name, [inert]')
        }
        return [...document.querySelectorAll('body *')].filter((el) => !inside(el) && el.getClientRects().length && (el.getBoundingClientRect().right > room + 1 || el.getBoundingClientRect().left < -1)).map((el) => `${el.tagName}.${el.getAttribute('class')} ${Math.round(el.getBoundingClientRect().right)}`)
      })
      assert.deepEqual(wide.slice(0, 5), [])
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
      assert.deepEqual(errors, [])
      await context.close()
    })
  }
  for (const colorScheme of ['light', 'dark']) {
    await check(`${locale} ${colorScheme} has no serious axe findings`, async () => {
      const { context, page } = await open({ colorScheme, reducedMotion: 'reduce' }, url(locale))
      await walk(page)
      const { violations } = await new AxeBuilder({ page }).analyze()
      const serious = violations.filter((one) => ['serious', 'critical'].includes(one.impact))
      assert.deepEqual(serious.map((one) => `${one.id}: ${one.nodes.slice(0, 6).map((node) => `${node.target} ${node.any[0]?.message ?? ''}`).join(' | ')}`), [])
      await context.close()
    })
  }
}

await check('the browser’s language picks the page, a picked one is remembered', async () => {
  const { context, page } = await open({ locale: 'ko-KR' }, url('en'))
  assert.equal(new URL(page.url()).pathname, '/ko')
  assert.equal(await page.locator('html').getAttribute('lang'), 'ko')
  await page.locator('.nav [aria-expanded]').first().click()
  await page.locator('.nav-pop').getByText('English').click()
  await page.waitForURL(`${SITE}/`)
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  await page.goto(url('en'))
  assert.equal(new URL(page.url()).pathname, '/')
  await context.close()
})

await check('a language is drawn in one font next to Inter', async () => {
  const mixed = []
  for (const locale of LOCALES) {
    const { context, page } = await open({}, url(locale))
    await page.waitForTimeout(500)
    const cdp = await context.newCDPSession(page)
    await cdp.send('DOM.enable')
    await cdp.send('CSS.enable')
    const { root } = await cdp.send('DOM.getDocument')
    for (const selector of ['.lead', '.nav-links']) {
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
      const own = fonts.map((font) => font.familyName).filter((name) => !name.startsWith('Inter'))
      if (own.length > 1) mixed.push(`${locale} ${selector}: ${own.join(', ')}`)
    }
    await context.close()
  }
  assert.deepEqual(mixed, [])
})

await check('another language opens at the section being read', async () => {
  const { context, page } = await open({}, url('en', '#brains'))
  await page.waitForTimeout(1200)
  await page.locator('.nav [aria-expanded]').first().click()
  await page.locator('.nav-pop').getByText('日本語').click()
  await page.waitForURL(url('ja', '#brains'))
  await page.waitForTimeout(1200)
  const top = await page.locator('#brains').evaluate((el) => el.getBoundingClientRect().top)
  assert.ok(Math.abs(top) < 120, `#brains is ${top}px away`)
  await context.close()
})

for (const id of ['how', 'features', 'brains', 'safety', 'faq', 'start']) {
  await check(`the header leads to #${id}`, async () => {
    const { context, page } = await open({}, url('en'))
    await page.locator(`.nav-bar a[href="#${id}"]`).first().click()
    await page.waitForTimeout(1800)
    const top = await page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top)
    assert.ok(Math.abs(top) < 90, `${top}px away`)
    await context.close()
  })
}

await check('the theme button switches, and the choice stays', async () => {
  const { context, page } = await open({}, url('en'))
  await page.locator('.nav button[aria-label^="Switch"]').first().click()
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await page.reload()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  await context.close()
})

await check('the demo asks before it sends, and takes no for an answer', async () => {
  const { context, page } = await open({}, url('en'))
  await page.locator('.scene-tab').nth(1).click()
  await page.locator('.ask-no').waitFor({ timeout: 12_000 })
  await page.waitForTimeout(700)
  // Seen whole, not only there: the panel has grown around the card.
  const inside = await page.evaluate(() => {
    const panel = document.querySelector('.stage-island .isle').getBoundingClientRect()
    return [...document.querySelectorAll('.ask button')].every((b) => b.getBoundingClientRect().bottom <= panel.bottom)
  })
  assert.ok(inside, 'both answers are inside the panel')
  await page.locator('.ask-no').click()
  await page.getByText('Not sent. The draft is still there.').first().waitFor()
  await context.close()
})

await check('Esc twice stops the demo', async () => {
  const { context, page } = await open({}, url('en'))
  await page.locator('.scene-tab').first().click()
  await page.waitForTimeout(600)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.getByText('Stopped. Nothing keeps running.').first().waitFor()
  await context.close()
})

await check('the pad lets go in the same moment, goes on, and stops', async () => {
  const { context, page } = await open({}, url('en', '#safety'))
  const field = page.locator('.pad-field')
  await field.scrollIntoViewIfNeeded()
  await page.waitForTimeout(1500)
  const box = await field.boundingBox()
  await page.mouse.move(box.x + 80, box.y + 200)
  await page.mouse.move(box.x + 90, box.y + 210)
  await page.locator('.pad[data-state="yours"]').waitFor({ timeout: 400 })
  const at = () => page.locator('.pad-pointer').evaluate((el) => `${el.style.left} ${el.style.top}`)
  const held = await at()
  await page.waitForTimeout(500)
  assert.equal(await at(), held, 'the pointer kept moving')
  await page.locator('.pad[data-state="working"]').waitFor({ timeout: 3000 })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.locator('.pad[data-state="stopped"]').waitFor({ timeout: 1000 })
  await context.close()
})

await check('the pad speaks of the mouse or of touch, never both', async () => {
  for (const [options, shown] of [[{}, 'pad-mouse'], [{ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }, 'pad-touch']]) {
    const { context, page } = await open(options, url('en', '#safety'))
    assert.deepEqual(await page.locator('.pad-foot p > span').evaluateAll((all) => all.filter((one) => getComputedStyle(one).display !== 'none').map((one) => one.className)), [shown])
    await context.close()
  }
})

await check('the commands are copied', async () => {
  const { context, page } = await open({ permissions: ['clipboard-read', 'clipboard-write'] }, url('en', '#start'))
  await page.locator('.term-bar button').click()
  await page.getByText('Copied').waitFor()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'git clone https://github.com/Conradmaker/freedive.git\ncd freedive\npnpm install\npnpm dev')
  await context.close()
})

await check('with less motion everything is there and nothing runs', async () => {
  const { context, page } = await open({ reducedMotion: 'reduce' }, url('en'))
  await walk(page)
  const running = await page.evaluate(() => document.getAnimations().filter((one) => one.playState === 'running').map((one) => one.animationName ?? one.transitionProperty))
  assert.deepEqual(running, [])
  assert.equal(await page.locator('.gallery[data-pinned]').count(), 0)
  await context.close()
})

await check('without scripts the page can be read', async () => {
  const { context, page } = await open({ javaScriptEnabled: false }, url('en'))
  assert.equal(await page.locator('.reveal').first().evaluate((el) => getComputedStyle(el).opacity), '1')
  await context.close()
})

await check('an unknown address says so', async () => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const response = await page.goto(`${SITE}/nowhere`)
  assert.equal(response.status(), 404)
  await page.getByText('Nothing down here.').waitFor()
  await context.close()
})

await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
