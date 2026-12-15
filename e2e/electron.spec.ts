import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * v0.2 Electron E2E (TASK-9 refresh). Offline only (FREEDIVE_E2E=1 mock
 * bridge): first-run onboarding wizard (Skip → Ready → finish), demo turn
 * approvals via keyboard + buttons, HUD unified approval card, stop
 * cancellation, and a ko locale switch via Settings.
 */
const SHOTS = resolve(process.cwd(), 'docs/screenshots')

let app: ElectronApplication
let page: Page
let pageErrors: string[] = []

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true })
  mkdirSync(join(SHOTS, 'electron'), { recursive: true })
  const home = mkdtempSync(join(tmpdir(), 'freedive-e2e-'))
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RENDERER_URL') env[key] = value
  }
  env['FREEDIVE_E2E'] = '1'
  env['FREEDIVE_HOME'] = home
  // Pin the OS locale to English so the Electron boot is deterministic
  // (the host machine's ko_KR otherwise auto-selects Korean UI — which is
  // correct product behavior, verified separately in the ko-switch step).
  env['LANG'] = 'en_US.UTF-8'
  env['LC_ALL'] = 'en_US.UTF-8'
  app = await electron.launch({ args: ['.'], cwd: resolve(process.cwd()), env })
  page = await app.firstWindow()
  pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`)
  })
  await page.waitForLoadState('domcontentloaded')
})

test.afterAll(async () => {
  await app?.close()
})

test('onboarding wizard, demo approvals, HUD card, stop, ko switch', async () => {
  // First run: the 4-step wizard replaces the shell until dismissed.
  await expect(page.locator('.onboarding-title')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.onboarding-step-of')).toBeVisible()
  // Skip jumps to the final Ready step; finish enters the session.
  await page.getByRole('button', { name: /Skip|건너뛰/ }).first().click()
  await page.getByTestId('onboarding-start').click()
  await expect(page.locator('.hero-title')).toBeVisible()

  // 1. Send the email via the composer with English text (the demo engine
  //    matches English verbs regardless of UI locale): two approvals
  //    (typing, then key combo), all Dry run.
  const composer0 = page.locator('.composer-input').first()
  await composer0.fill('Send the email')
  await composer0.press('Enter')
  const approval = page.getByRole('alertdialog')
  await expect(approval).toBeVisible()
  await expect(page.locator('[data-testid="action-card"]')).toHaveCount(2)
  await expect(approval.locator('.badge, [class*=risk]')).toBeVisible()
  await page.screenshot({ path: resolve(SHOTS, 'electron/approval.png'), scale: 'css' })

  // Keyboard Y allows the first action; the second asks separately.
  await page.keyboard.press('y')
  await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 10_000 })
  await page.keyboard.press('y')
  await expect(page.locator('[data-testid="action-card"][data-status="done"]')).toHaveCount(3, { timeout: 10_000 })
  await expect(page.getByTestId('completion-summary')).toBeVisible()
  await expect(page.getByTestId('activity-feed')).toBeVisible()
  await page.screenshot({ path: resolve(SHOTS, 'electron/done.png'), scale: 'css' })

  // 2. Destructive action: pinned to once (no session/always), visible in HUD.
  const composer = page.locator('.composer-input').first()
  await composer.fill('Delete the selected text')
  await composer.press('Enter')
  await expect(page.getByRole('alertdialog').locator('.badge, [class*=risk]')).toBeVisible()
  await expect(page.getByRole('alertdialog').getByRole('button', { name: /Always allow/ })).toHaveCount(0)
  await expect(page.getByRole('alertdialog').getByRole('button', { name: /Allow for session/ })).toHaveCount(0)

  // HUD approval surface is covered by the studio HUD test (the packaged
  // overlay is a separate BrowserWindow; setting location.hash in the main
  // window does not re-route it because the route is parsed once at boot).
  // Here we resolve the same pending request via keyboard Y.
  await page.keyboard.press('y')
  await expect(page.getByRole('alertdialog')).toHaveCount(0, { timeout: 10_000 })
  await expect(page.locator('.app-shell')).toBeVisible()
  await expect(page.locator('[data-testid="action-card"][data-status="done"]')).toHaveCount(4, { timeout: 10_000 })

  // 3. Stop cancels a pending approval and reports it in the timeline.
  const composer2 = page.locator('.composer-input').first()
  await composer2.fill('Send the email')
  await composer2.press('Enter')
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.getByTestId('stop-button').click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByTestId('completion-summary').last()).toBeVisible()

  // 4. Locale switch to Korean applies immediately (html lang + UI strings).
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-nav-language').click()
  await page.getByTestId('settings-locale').selectOption('ko')
  await page.waitForTimeout(800)
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko')
  await page.screenshot({ path: resolve(SHOTS, 'electron/settings-ko.png'), scale: 'css' })

  expect(pageErrors).toEqual([])
})
