import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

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

test('hero, approval flow and done state stay error-free (light, 1440x900)', async ({ page }) => {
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
  await expect(approval.getByRole('button', { name: 'Allow once' })).toBeVisible()
  await expect(page.locator('[data-testid="action-card"]')).toHaveCount(3)
  await expect(page.locator('[data-testid="action-card"][data-status="awaiting-approval"]')).toHaveCount(1)
  await page.waitForTimeout(400)
  await page.screenshot({ path: resolve(SHOTS, 'session-approval-light-1440.png') })

  await approval.getByRole('button', { name: 'Allow for session' }).click()
  // Key labels are platform-dependent: ⌘↵ on macOS, Ctrl+Enter elsewhere.
  await expect(page.getByRole('alertdialog')).toContainText(/Press (⌘↵|Ctrl\+Enter)/)
  await page.getByRole('alertdialog').getByRole('button', { name: 'Allow once' }).click()

  await expect(page.locator('.tl-summary')).toContainText('Reply drafted and sent.')
  await expect(page.locator('[data-testid="action-card"][data-status="done"]')).toHaveCount(3)
  await expect(page.getByTestId('activity-feed')).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({ path: resolve(SHOTS, 'session-done-light-1440.png') })

  expect(errors).toEqual([])
})

test('dark theme and compact window (1120x760)', async ({ page }) => {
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

  await page.getByRole('alertdialog').getByRole('button', { name: 'Deny' }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.locator('.tl-summary')).toContainText('Stopped after approval was denied.')
  await expect(page.locator('[data-testid="action-card"][data-status="skipped"]')).toHaveCount(2)
  await expect(page.locator('[data-testid="action-card"][data-status="done"]')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('providers screen: cards, checks, write-only API key', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  await page.getByTestId('nav-providers').click()
  await expect(page.getByRole('heading', { name: 'Providers' })).toBeVisible()
  await expect(page.locator('.provider-card')).toHaveCount(9)

  await page.getByTestId('provider-cli-claude').getByRole('button', { name: /Claude CLI/ }).click()
  await expect(page.locator('.provider-detail')).toContainText('Claude CLI (Claude subscription)')
  await expect(page.locator('.provider-cli-note')).toContainText('official CLI')
  await page.getByTestId('provider-cli-claude').getByRole('button', { name: 'Check' }).click()
  await expect(page.getByTestId('provider-cli-claude')).toContainText('Ready')
  await page.screenshot({ path: resolve(SHOTS, 'providers-light-1440.png') })

  await page.getByTestId('provider-openai').locator('.provider-select').click()
  const keyInput = page.getByTestId('api-key-input')
  await expect(keyInput).toHaveAttribute('type', 'password')
  await keyInput.fill('sk-test-not-a-real-key')
  await page.getByRole('button', { name: 'Save key' }).click()
  await expect(page.locator('.toast')).toContainText('API key saved to encrypted storage')
  await expect(keyInput).toHaveValue('')
  await expect(page.locator('.provider-detail')).toContainText('A key is stored in encrypted storage')
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page.locator('.provider-detail')).toContainText('Stored with Electron safeStorage')
  expect(errors).toEqual([])
})

test('settings persist toggles and theme; doctor reports checks', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  await page.getByTestId('nav-settings').click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()

  const autoListen = page.getByRole('switch', { name: 'Continuous listening (opt-in)' })
  await expect(autoListen).toHaveAttribute('aria-checked', 'false')
  await autoListen.click()
  await expect(autoListen).toHaveAttribute('aria-checked', 'true')
  await autoListen.click()
  await expect(autoListen).toHaveAttribute('aria-checked', 'false')

  await page.getByRole('radio', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.waitForTimeout(250)
  await page.screenshot({ path: resolve(SHOTS, 'settings-dark-1440.png') })
  await page.getByRole('radio', { name: 'Light' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  await page.getByTestId('nav-doctor').click()
  await expect(page.getByRole('heading', { name: 'Doctor' })).toBeVisible()
  await expect(page.locator('.doctor-summary')).toContainText('No blocking errors')
  await expect(page.locator('.doctor-list')).toHaveCount(3)
  await page.getByTestId('doctor-run').click()
  await expect(page.locator('.doctor-summary')).toContainText('No blocking errors')
  await page.screenshot({ path: resolve(SHOTS, 'doctor-light-1440.png') })
  expect(errors).toEqual([])
})

test('onboarding checklist completes into the session', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  await page.getByTestId('nav-settings').click()
  await page.getByRole('button', { name: 'Show onboarding again' }).click()
  await expect(
    page.getByRole('heading', { name: 'A computer-use copilot you can actually audit.' })
  ).toBeVisible()
  await expect(page.getByText('Passwords are off limits.')).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({ path: resolve(SHOTS, 'onboarding-light-1440.png') })
  await page.getByTestId('onboarding-start').click()
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do on your screen.' })).toBeVisible()
  expect(errors).toEqual([])
})

test('overlay HUD shows annotations and an approval card', async ({ page }) => {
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

  await page.locator('.hud-quick-btn.allow').click()
  await expect(page.locator('.hud-approval-slot')).toHaveCount(0)
  await expect(page.locator('.hud-capsule')).toBeVisible()
  expect(errors).toEqual([])
})
