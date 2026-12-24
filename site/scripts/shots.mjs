/**
 * Photographs the app for the page and the READMEs: five languages, two themes, five screens, into public/app/.
 * Start the studio first (`pnpm dev:studio` in the repository), then `pnpm shots` here, or `pnpm shots models` for one screen.
 */
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import sharp from 'sharp'

const site = join(import.meta.dirname, '..')
// Playwright is the desktop app's own.
const { chromium } = createRequire(join(site, '..', 'package.json'))('@playwright/test')
const STUDIO = process.env.STUDIO_URL ?? 'http://127.0.0.1:4173/studio.html'

// The studio's own memory (STUDIO_STORAGE_KEY in src/renderer/src/bridge/studio.ts): a plan that is set up, and real runs.
const STORAGE = 'freedive.studio.v1'
const CONNECTED = JSON.stringify({ v: 1, settingsV2: { onboardingComplete: true, mode: 'drive', providerId: 'plan-step', apiKeyStored: { 'plan-step': true } } })

const SCREENS = [
  { id: 'session', scenario: 'long', connected: true },
  { id: 'activity', scenario: 'activity', connected: true, open: ['nav-activity'], first: true },
  { id: 'models', scenario: 'connected', open: ['nav-providers'] },
  { id: 'recommended', scenario: 'connected', open: ['nav-recommended'] },
  { id: 'settings', scenario: 'connected', open: ['nav-settings', 'settings-nav-safety'] }
].filter(({ id }) => process.argv.length < 3 || process.argv.includes(id))

const browser = await chromium.launch()
for (const locale of ['en', 'ko', 'ja', 'zh', 'hi']) {
  await mkdir(join(site, 'public/app', locale), { recursive: true })
  for (const theme of ['light', 'dark']) {
    for (const { id, scenario, open = [], first, connected } of SCREENS) {
      const page = await browser.newPage({ viewport: { width: 1080, height: 680 }, deviceScaleFactor: 2, colorScheme: theme, reducedMotion: 'reduce' })
      if (connected) await page.addInitScript(([key, state]) => localStorage.setItem(key, state), [STORAGE, CONNECTED])
      await page.goto(`${STUDIO}?scenario=${scenario}&locale=${locale}&theme=${theme}`)
      // What only the studio has: its switches and its badge.
      await page.addStyleTag({ content: '[data-testid="studio-tools"], .studio-mock-badge { visibility: hidden !important }' })
      for (const step of open) await page.getByTestId(step).click()
      if (first) await page.getByTestId('run-row').first().getByRole('button').first().click()
      await page.mouse.move(1079, 679)
      await page.waitForTimeout(900)
      const file = join(site, 'public/app', locale, `${id}-${theme}.webp`)
      await sharp(await page.screenshot()).webp({ quality: 82, effort: 6 }).toFile(file)
      await page.close()
    }
  }
  console.log(locale)
}
await browser.close()
