import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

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

test('onboarding, demo turn with approvals, overlay HUD and stop', async () => {
  // First run shows onboarding until acknowledged.
  await expect(page.locator('.boot')).toHaveCount(0, { timeout: 15000 })
  const start = page.getByTestId('onboarding-start')
  if (await start.isVisible().catch(() => false)) {
    await start.click()
  }
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do on your screen.' })).toBeVisible()

  // 1. Send the email: type approval then key approval, all in Dry run.
  await page.getByRole('button', { name: /Send the email/ }).click()
  const approval = page.getByRole('alertdialog')
  await expect(approval).toBeVisible()
  await expect(page.locator('[data-testid="action-card"]')).toHaveCount(2)
  await expect(approval).toContainText('Risky')
  await page.screenshot({ path: resolve(SHOTS, 'electron/approval.png'), scale: 'css' })

  await approval.getByRole('button', { name: 'Allow once' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('Press')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Allow once' }).click()
  await expect(page.locator('[data-testid="action-card"][data-status="done"]')).toHaveCount(3, {
    timeout: 10000
  })
  await expect(page.locator('.tl-summary')).toContainText('Drafting a short reply and submitting it.')
  await expect(page.getByTestId('activity-feed')).toBeVisible()
  await page.screenshot({ path: resolve(SHOTS, 'electron/done.png'), scale: 'css' })

  // 2. Destructive action: pinned to once, approval visible in the overlay route.
  const composer = page.getByLabel('Message Freedive')
  await composer.fill('Delete the selected text')
  await composer.press('Enter')
  await expect(page.getByRole('alertdialog')).toContainText('Destructive')
  await expect(page.getByRole('alertdialog').getByRole('button', { name: 'Always allow' })).toHaveCount(0)
  await expect(page.getByRole('alertdialog').getByRole('button', { name: 'Allow for session' })).toHaveCount(0)

  await page.evaluate(() => {
    ;(globalThis as unknown as { location: { hash: string } }).location.hash = '#overlay'
  })
  await expect(page.locator('.hud-root')).toBeVisible()
  await expect(page.locator('.hud-approval-slot [role="alertdialog"]')).toContainText('Destructive')
  await page.screenshot({ path: resolve(SHOTS, 'electron/hud-approval.png'), scale: 'css' })
  await page.locator('.hud-quick-btn.allow').click()
  await expect(page.locator('.hud-approval-slot')).toHaveCount(0)
  await page.evaluate(() => {
    ;(globalThis as unknown as { location: { hash: string } }).location.hash = ''
  })
  await expect(page.locator('.app-shell')).toBeVisible()
  await expect(page.locator('[data-testid="action-card"][data-status="done"]')).toHaveCount(4, {
    timeout: 10000
  })

  // 3. Stop cancels a pending session and reports it in the timeline.
  const composer2 = page.getByLabel('Message Freedive')
  await composer2.fill('Send the email')
  await composer2.press('Enter')
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.getByTestId('stop-button').click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.locator('.tl-summary').last()).toContainText('Stopped (user)')

  expect(pageErrors).toEqual([])
})
