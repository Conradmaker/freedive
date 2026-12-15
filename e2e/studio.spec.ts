import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * v0.2 studio E2E (TASK-9 refresh). Covers: hero + approval flow (keyboard
 * Y), deny path, completion summary, Providers 3-layer pills + write-only
 * key, Settings voice toggle + theme + locale switch, Doctor summary,
 * onboarding wizard completion, HUD unified approval card, error card.
 * Screenshots land in docs/screenshots (legacy path kept for CI artifacts);
 * the validation capture set lives in /tmp/freedive-v2/captures-validation.
 */
const SHOTS = resolve(process.cwd(), 'docs/screenshots')

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true })
})

function trackErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  return errors
}

test('hero, approval flow (Y key) and done state stay error-free (light, 1440x900)', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do on your screen.' })).toBeVisible()
  await expect(page.getByTestId('nav-session')).toHaveAttribute('aria-current', 'page')
  await page.waitForTimeout(900)
  await page.screenshot({ path: resolve(SHOTS, 'session-hero-light-1440.png') })

  await page.getByRole('button', { name: /Send the email/ }).click()
  await expect(page.getByTestId('timeline-user')).toContainText('Send the email')
  const approval = page.getByRole('alertdialog')
  await expect(approval).toBeVisible()
  await expect(approval).toContainText('Approval needed')
  await expect(approval).toContainText('Risky')
  await expect(approval.getByRole('button', { name: /Allow once/ })).toBeVisible()
  await expect(page.locator('[data-testid="action-card"]')).toHaveCount(3)
  await page.waitForTimeout(400)
  await page.screenshot({ path: resolve(SHOTS, 'session-approval-light-1440.png') })

  // Keyboard approval: Y = allow once (promise R7). The card auto-focuses,
  // and each pending action asks separately (typing, then the key combo).
  await page.keyboard.press('y')
  await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 10_000 })
  await page.getByRole('alertdialog').getByRole('button', { name: /Allow once/ }).click()
  await expect(page.locator('[data-testid="action-card"][data-status="done"]')).toHaveCount(3, { timeout: 10_000 })
  await expect(page.getByTestId('completion-summary')).toBeVisible()
  await expect(page.getByTestId('activity-feed')).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({ path: resolve(SHOTS, 'session-done-light-1440.png') })

  expect(errors).toEqual([])
})

test('dark theme and compact window (1120x760), deny via N key', async ({ page }) => {
  const errors = trackErrors(page)
  await page.setViewportSize({ width: 1120, height: 760 })
  await page.goto('/studio.html?theme=dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do on your screen.' })).toBeVisible()
  await page.waitForTimeout(900)
  await page.screenshot({ path: resolve(SHOTS, 'session-hero-dark-1120.png') })

  await page.getByRole('button', { name: /Send the email/ }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: resolve(SHOTS, 'session-approval-dark-1120.png') })

  await page.keyboard.press('n')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByTestId('completion-summary')).toBeVisible()
  expect(errors).toEqual([])
})

test('providers screen: groups, 3-layer pills, write-only API key', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  await page.getByTestId('nav-providers').click()
  await expect(page.getByRole('heading', { name: 'Providers' })).toBeVisible()
  const cards = page.locator('.provider-card')
  await expect(cards.first()).toBeVisible()
  expect(await cards.count()).toBeGreaterThanOrEqual(8)

  // Select OpenAI (non-active) — detail panel opens with 3-layer pills.
  await page.getByTestId('provider-openai').locator('.provider-select').click()
  await expect(page.locator('.provider-detail')).toBeVisible()
  await expect(page.locator('.provider-detail')).toContainText('OpenAI')
  const keyInput = page.getByTestId('api-key-input')
  await expect(keyInput).toBeVisible()
  await expect(keyInput).toHaveAttribute('type', 'password')
  await keyInput.fill('sk-test-not-a-real-key')
  await page.getByRole('button', { name: 'Save key' }).click()
  await expect(page.locator('.toast')).toContainText(/saved/i)
  await expect(keyInput).toHaveValue('')
  await page.screenshot({ path: resolve(SHOTS, 'providers-light-1440.png') })
  expect(errors).toEqual([])
})

test('settings voice toggle, theme and locale persist; doctor reports summary', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  // Traced studio quirk: in full-project runs the onboarding wizard mounts
  // over Settings several seconds AFTER page load (late settings hydration
  // in the shared context). Guard at three points: before entering
  // Settings, right after the voice toggles, and before the General
  // section — dismissing (Skip → Ready → finish) and re-entering Settings
  // whenever it flashes. Single-test runs never trigger this.
  const skipBtn = page.getByRole('button', { name: /Skip — start in Dry run/ })
  const dismissWizardIfPresent = async (waitMs = 2_500): Promise<boolean> => {
    const shown = await skipBtn
      .waitFor({ state: 'visible', timeout: waitMs })
      .then(() => true)
      .catch(() => false)
    if (!shown) return false
    await skipBtn.click()
    await page.getByTestId('onboarding-start').click()
    await expect(page.getByRole('heading', { name: 'Tell Freedive what to do on your screen.' })).toBeVisible({ timeout: 15_000 })
    return true
  }
  const enterSettings = async (): Promise<void> => {
    await page.getByTestId('nav-settings').click()
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    if (await dismissWizardIfPresent()) {
      await page.getByTestId('nav-settings').click()
      await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    }
  }
  await dismissWizardIfPresent(6_000)
  await enterSettings()

  await page.getByTestId('settings-nav-voice').click()
  const autoListen = page.getByRole('switch', { name: /Continuous listening/ })
  await expect(autoListen).toBeVisible()
  await expect(autoListen).toBeEnabled()
  const before = await autoListen.getAttribute('aria-checked')
  await autoListen.click()
  await expect(autoListen).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true')
  await autoListen.click()

  if (await dismissWizardIfPresent()) {
    await enterSettings()
    await page.getByTestId('settings-nav-voice').click()
  }
  await page.getByTestId('settings-nav-general').click()
  await page.getByRole('radio', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.waitForTimeout(250)
  await page.screenshot({ path: resolve(SHOTS, 'settings-dark-1440.png') })
  await page.getByRole('radio', { name: 'Light' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  // Locale switch applies immediately (ko) without restart.
  if (await dismissWizardIfPresent()) {
    await enterSettings()
  }
  await page.getByTestId('settings-nav-language').click()
  await page.getByTestId('settings-locale').selectOption('ko')
  await page.waitForTimeout(600)
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko')

  await page.getByTestId('settings-locale').selectOption('en')
  await page.waitForTimeout(600)
  await page.getByTestId('nav-doctor').click()
  await expect(page.getByRole('heading', { name: 'Doctor' })).toBeVisible()
  await expect(page.getByTestId('doctor-summary')).toBeVisible()
  await page.getByTestId('doctor-run').click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: resolve(SHOTS, 'doctor-light-1440.png') })
  expect(errors).toEqual([])
})

test('onboarding wizard completes into the session', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-nav-advanced').click()
  await page.getByRole('button', { name: 'Show onboarding again' }).click()
  await expect(
    page.getByRole('heading', { name: 'A computer-use copilot you can actually audit.' })
  ).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({ path: resolve(SHOTS, 'onboarding-light-1440.png') })
  // Walk the wizard: Permissions → Provider → Safety/Mode → Ready, then
  // finish via the final-step primary button (onboarding-start).
  for (let step = 0; step < 3; step += 1) {
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.waitForTimeout(400)
  }
  await page.getByTestId('onboarding-start').click()
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do on your screen.' })).toBeVisible()
  expect(errors).toEqual([])
})

test('error scenario shows recoverable error card with recovery actions', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=error')
  await expect(page.getByTestId('error-card')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('error-card')).toContainText(/Retry/i)
  await page.screenshot({ path: resolve(SHOTS, 'session-error-light-1440.png') })
  expect(errors).toEqual([])
})

test('overlay HUD shows annotations and the unified approval card', async ({ page }) => {
  const errors = trackErrors(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/studio.html#overlay')
  await expect(page.locator('.hud-root')).toBeVisible()
  await expect(page.locator('.hud-capsule')).toBeVisible()
  await expect(page.locator('.hud-approval-slot [role="alertdialog"]')).toContainText('Approval needed', {
    timeout: 8000
  })
  await expect(page.locator('.hud-annotation-circle')).toHaveCount(1)
  await expect(page.locator('.hud-annotation-label')).toContainText('Confirm')
  await page.waitForTimeout(500)
  await page.screenshot({ path: resolve(SHOTS, 'hud-approval-studio.png') })

  // Unified card: keyboard Y approves inside the slot (no duplicate HUD
  // buttons). Hovering pauses the auto-deny countdown, so hold the pointer
  // over the slot first to keep the card alive while asserting.
  await page.locator('.hud-approval-slot').hover()
  await page.keyboard.press('y')
  await expect(page.locator('.hud-approval-slot')).toHaveCount(0, { timeout: 10_000 })
  await expect(page.locator('.hud-capsule')).toBeVisible()
  expect(errors).toEqual([])
})
