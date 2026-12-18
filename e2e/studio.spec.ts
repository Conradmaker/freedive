import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'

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

/**
 * TASK-17 (R2): axe accessibility smoke. Runs the real axe-core engine
 * against the live studio DOM/styles and gates on ZERO serious/critical
 * violations. Violations are never suppressed here — they fail the test
 * with a per-rule/node report for the owning screen agent.
 */
async function expectNoSeriousAxeViolations(page: Page, screenLabel: string): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze()
  const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  const report = blocking
    .map(
      (v) =>
        `[${v.impact}] ${v.id}: ${v.nodes.length} node(s) — ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(' '))
          .join('; ')}`
    )
    .join('\n')
  expect(
    blocking,
    `axe serious/critical violations on ${screenLabel}:\n${report || '(none)'}`
  ).toEqual([])
}

test('hero, approval flow (Y key) and done state stay error-free (light, 1440x900)', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do on your screen.' })).toBeVisible()
  await expect(page.getByTestId('nav-session')).toHaveAttribute('aria-current', 'page')
  await page.waitForTimeout(900)
  await expectNoSeriousAxeViolations(page, 'session hero (light)')
  await page.screenshot({ path: resolve(SHOTS, 'session-hero-light-1440.png') })

  await page.getByRole('button', { name: /Send the email/ }).click()
  await expect(page.getByTestId('timeline-user')).toContainText('Send the email')
  const approval = page.getByRole('alertdialog')
  await expect(approval).toBeVisible()
  await expect(approval).toContainText('Approval needed')
  await expect(approval).toContainText('Risky')
  await expect(approval.getByRole('button', { name: /^Allow/ })).toBeVisible()
  await expect(page.locator('[data-testid="action-card"]')).toHaveCount(3)
  await page.waitForTimeout(400)
  await expectNoSeriousAxeViolations(page, 'session approval card')
  await page.screenshot({ path: resolve(SHOTS, 'session-approval-light-1440.png') })

  // Keyboard approval: Y = allow once (promise R7). The card auto-focuses,
  // and each pending action asks separately (typing, then the key combo).
  await page.waitForTimeout(600) // approve keys arm 500 ms after the card appears
  await page.keyboard.press('y')
  await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 10_000 })
  await page.getByRole('alertdialog').getByRole('button', { name: /^Allow/ }).click()
  await expect(page.locator('[data-testid="action-card"][data-status="done"]')).toHaveCount(3, { timeout: 10_000 })
  await expect(page.getByTestId('completion-summary')).toBeVisible()
  // D2.7: Inspector defaults to Overview; Activity is a real tab inside
  // the docked panel (or the 360px drawer at 960-1199).
  const activityTab = page.getByRole('tab', { name: /Activity|활동|活动|履歴|गतिविधि/ })
  if (await activityTab.isVisible().catch(() => false)) {
    await activityTab.click()
  }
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

test('short window (1024x680): the approval card scrolls fully into view', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 680 })
  await page.goto('/studio.html?scenario=approval')
  const allow = page.getByRole('alertdialog').getByRole('button', { name: /Allow/ })
  await expect(allow).toBeVisible()
  await page.waitForTimeout(800)
  // The card grows after it arrives (enter animation, preview); the list must follow it down.
  const body = await page.locator('.session-body').boundingBox()
  const button = await allow.boundingBox()
  expect(button!.y + button!.height).toBeLessThanOrEqual(body!.y + body!.height)
})

test('providers ready scenario: explicit activation and field saves do not switch provider', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=ready')
  await page.getByTestId('nav-providers').click()
  await expect(page.getByRole('heading', { name: 'Providers' })).toBeVisible()
  await expect(page.getByText('Studio mock')).toBeVisible()

  await page.getByTestId('provider-cli-codex').locator('.provider-select').click()
  const useButton = page.getByTestId('connect-use-cli-codex')
  await expect(useButton).toHaveText(/Use Codex CLI/)
  // Saving a field updates the entry only; the active provider stays Demo.
  const customModel = page.getByTestId('custom-model-input')
  await customModel.fill('my-codex-model')
  await customModel.blur()
  await expect(page.locator('.toast').last()).toContainText(/Model saved/i)
  await expect(page.getByTestId('provider-demo').locator('.provider-check')).toBeVisible()
  await expect(page.getByTestId('provider-cli-codex').locator('.provider-check')).toHaveCount(0)

  await useButton.click()
  await expect(page.locator('.toast').last()).toContainText(/Codex CLI is now the active provider/)
  await expect(page.getByTestId('provider-cli-codex').locator('.provider-check')).toBeVisible()
  await expect(page.getByTestId('provider-cli-codex').locator('.provider-check')).toHaveAttribute('aria-label', 'Active')

  // Ready-only ModelPicker: CLI default + real catalog, no fake metric bars.
  await page.getByTestId('nav-session').click()
  await page.getByTestId('model-picker').getByRole('button').first().click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  await expect(menu).toContainText('CLI default')
  await expect(menu.getByRole('menuitemradio', { name: /CLI default/ })).toBeFocused()
  await expect(menu.locator('.model-picker-bars, .model-picker-bars-wrap')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('provider-missing scenario shows install command, docs and diagnostics', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=provider-missing')
  await page.getByTestId('nav-providers').click()
  await page.getByTestId('provider-cli-claude').locator('.provider-select').click()
  await expect(page.getByTestId('connect-command-cli-claude')).toContainText('npm install -g @anthropic-ai/claude-code')
  await expect(page.getByRole('link', { name: /Official documentation/ })).toBeVisible()
  await expect(page.getByTestId('provider-diagnostics-cli-claude')).toBeVisible()
  await expect(page.getByTestId('provider-diagnostics-cli-claude')).toContainText('Login-shell PATH additions')
  await expect(page.getByTestId('provider-copy-report-cli-claude')).toBeVisible()
  await expectNoSeriousAxeViolations(page, 'providers missing CLI')
  expect(errors).toEqual([])
})

test('provider-gui-path suggestion activates the one-click login-shell path', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=provider-gui-path')
  await page.getByTestId('nav-providers').click()
  await page.getByTestId('provider-cli-claude').locator('.provider-select').click()
  await expect(page.getByText('Found in your login shell')).toBeVisible()
  await expect(page.getByTestId('connect-use-path-cli-claude')).toBeVisible()
  await page.getByTestId('connect-use-path-cli-claude').click()
  await expect(page.getByTestId('connect-use-cli-claude')).toBeVisible()
  await expect(page.getByTestId('connect-use-cli-claude')).toHaveText(/Use Claude Code/)
  expect(errors).toEqual([])
})

test('provider-auth-unknown requires confirmation before activating an unverified CLI', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=provider-auth-unknown')
  await page.getByTestId('nav-providers').click()
  await page.getByTestId('provider-cli-antigravity').locator('.provider-select').click()
  const useAnyway = page.getByTestId('connect-use-cli-antigravity')
  await expect(useAnyway).toHaveText(/Use anyway/)
  await useAnyway.click()
  const dialog = page.getByRole('alertdialog', { name: 'Use an unverified provider?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Use anyway' }).click()
  await expect(page.locator('.toast').last()).toContainText(/Antigravity CLI is now the active provider/)
  expect(errors).toEqual([])
})

test('provider-byok scenarios: key rejected and keyless no-key-required', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=provider-byok-401')
  await page.getByTestId('nav-providers').click()
  await expect(page.locator('.provider-detail')).toContainText('Key rejected')
  await expect(page.locator('.provider-detail')).toContainText('HTTP 401')

  await page.goto('/studio.html?scenario=provider-byok-keyless')
  await page.getByTestId('nav-providers').click()
  await expect(page.locator('.provider-detail')).toContainText('No key required')
  await expect(page.locator('.provider-detail')).toContainText('Compatible endpoint responded')
  await expectNoSeriousAxeViolations(page, 'providers keyless compatible')
  expect(errors).toEqual([])
})

test('onboarding: Connect goes to Providers, the chosen CLI shows on return', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=ready')
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-nav-advanced').click()
  await page.getByRole('button', { name: 'Show onboarding again' }).click()
  await expect(page.getByRole('heading', { name: 'Set up Freedive' })).toBeVisible()
  await expect(page.getByTestId('onboarding-provider-summary')).toContainText('Demo for now')

  await page.getByTestId('onboarding-choose-provider').click()
  await expect(page.getByRole('heading', { name: 'Providers' })).toBeVisible()
  await page.getByTestId('provider-cli-codex').locator('.provider-select').click()
  await page.getByTestId('connect-use-cli-codex').click()
  await expect(page.locator('.toast').last()).toContainText(/Codex CLI is now the active provider/)

  await page.getByTestId('nav-session').click()
  await expect(page.getByTestId('onboarding-provider-summary')).toContainText('Codex CLI')
  await page.getByTestId('onboarding-start').click()
  await expect(page.getByRole('heading', { name: 'Set up Freedive' })).toHaveCount(0)
  await expect(page.getByTestId('readiness-bar')).toContainText('Codex CLI')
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
  await expectNoSeriousAxeViolations(page, 'providers detail')
  await page.screenshot({ path: resolve(SHOTS, 'providers-light-1440.png') })
  expect(errors).toEqual([])
})

async function chooseLocale(page: Page, label: string): Promise<void> {
  // affectUI Select is a custom combobox (button + listbox in the top layer), not a native <select>.
  await page.getByTestId('settings-locale').getByRole('combobox').click()
  await page.getByRole('option', { name: label }).click()
}

test('settings voice toggle, theme and locale persist; doctor reports summary', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  // D-VAL-4 (late wizard mount over Settings) was fixed at the root in
  // TASK-17 (hydration-aware single-source gate + agreed studio seeds);
  // the TASK-9 dismissal guard was removed and the full suite is run
  // repeatedly to confirm Settings is never covered.
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do on your screen.' })).toBeVisible()
  await page.getByTestId('nav-settings').click()
  await expect(page.getByRole('heading', { name: 'General' })).toBeVisible()
  await expect(page.getByTestId('nav-session')).toHaveCount(0)

  await page.getByTestId('settings-nav-voice').click()
  const autoListen = page.getByRole('switch', { name: /Keep listening/ })
  await expect(autoListen).toBeVisible()
  await expect(autoListen).toBeEnabled()
  const before = await autoListen.getAttribute('aria-checked')
  await autoListen.click()
  await expect(autoListen).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true')
  await autoListen.click()

  await page.getByTestId('settings-nav-general').click()
  await page.getByRole('radio', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.waitForTimeout(250)
  await expectNoSeriousAxeViolations(page, 'settings general (dark)')
  await page.screenshot({ path: resolve(SHOTS, 'settings-dark-1440.png') })
  await page.getByRole('radio', { name: 'Light' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  // Locale switch applies immediately (ko) without restart.
  await page.getByTestId('settings-nav-language').click()
  await chooseLocale(page, '한국어')
  await page.waitForTimeout(600)
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko')

  await chooseLocale(page, 'English')
  await page.waitForTimeout(600)
  await page.getByTestId('settings-back').click()
  await page.getByTestId('nav-doctor').click()
  await expect(page.getByRole('heading', { name: 'Doctor' })).toBeVisible()
  await expect(page.getByTestId('doctor-summary')).toBeVisible()
  await page.getByTestId('doctor-run').click()
  await page.waitForTimeout(600)
  await expectNoSeriousAxeViolations(page, 'doctor')
  await page.screenshot({ path: resolve(SHOTS, 'doctor-light-1440.png') })
  expect(errors).toEqual([])
})

test('onboarding completes into the session', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-nav-advanced').click()
  await page.getByRole('button', { name: 'Show onboarding again' }).click()
  await expect(page.getByRole('heading', { name: 'Set up Freedive' })).toBeVisible()
  await page.waitForTimeout(500)
  await expectNoSeriousAxeViolations(page, 'onboarding')
  await page.screenshot({ path: resolve(SHOTS, 'onboarding-light-1440.png') })
  await page.getByTestId('onboarding-start').click()
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do on your screen.' })).toBeVisible()
  expect(errors).toEqual([])
})

test('error scenario shows recoverable error card with recovery actions', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=error')
  await expect(page.getByTestId('error-card')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('error-card')).toContainText(/Retry/i)
  await expectNoSeriousAxeViolations(page, 'session error card')
  await page.screenshot({ path: resolve(SHOTS, 'session-error-light-1440.png') })
  expect(errors).toEqual([])
})

test('overlay preview: panel on top carries the approval, overlay draws annotations', async ({ page }) => {
  const errors = trackErrors(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/studio.html#overlay')
  await expect(page.locator('.hud-root')).toBeVisible()
  const panel = page.locator('.studio-panel-slot .sp')
  await expect(panel).toBeVisible()
  await expect(panel.locator('[role="alertdialog"]')).toContainText('Approval needed', { timeout: 8000 })
  await expect(page.locator('.hud-annotation-circle')).toHaveCount(1)
  await expect(page.locator('.hud-annotation-label')).toContainText('Confirm')
  // Approval actions stay on one row inside the ~456px panel.
  const actions = panel.locator('.approval-actions')
  const rowBox = await actions.boundingBox()
  expect(rowBox).not.toBeNull()
  // One row: the 34px buttons plus the hairline and padding above them.
  expect(rowBox!.height).toBeLessThan(60)
  for (const name of [/^Allow/, /Deny/]) {
    await expect(actions.getByRole('button', { name })).toBeVisible()
  }
  await expect(actions.getByRole('checkbox', { name: /Allow for session/ })).toBeVisible()
  await page.waitForTimeout(500)
  await expectNoSeriousAxeViolations(page, 'overlay preview approval')
  // The README hero: the panel and what it points at, at 16:10, without the empty desktop around them.
  const box = (await panel.boundingBox())!
  const width = box.width + 280
  await page.screenshot({ path: resolve(SHOTS, 'hud-approval-studio.png'), clip: { x: box.x - 140, y: 0, width, height: width / 1.6 } })

  // Keyboard Y approves; the panel returns to its running state.
  await panel.hover()
  await page.waitForTimeout(600) // approve keys arm 500 ms after the card appears
  await page.keyboard.press('y')
  await expect(panel.locator('[role="alertdialog"]')).toHaveCount(0, { timeout: 10_000 })
  await expect(panel).toBeVisible()
  expect(errors).toEqual([])
})

// Shots the docs cite as evidence (other locales, dark, narrow, mid-run). They were once taken by hand
// and fell behind the design; taking them here keeps them current. Locale and theme persist between
// loads, so every URL names both.
const DOC_SHOTS: Array<[name: string, url: string, width: number, height: number, open?: string]> = [
  ['session-partial-light-1440', '?scenario=partial&locale=en&theme=light', 1440, 900],
  ['session-complete-light-1440', '?scenario=complete&locale=en&theme=light', 1440, 900],
  ['session-hero-dark-1440', '?locale=en&theme=dark', 1440, 900],
  ['session-hero-light-960', '?locale=en&theme=light', 960, 760],
  ['providers-detail-dark-1440', '?screen=providers&locale=en&theme=dark', 1440, 900],
  ['providers-ko-light', '?screen=providers&locale=ko&theme=light', 1440, 900],
  ['settings-language-ko-light', '?screen=settings&locale=ko&theme=light', 1440, 900, 'settings-nav-language'],
  ['settings-language-hi-light', '?screen=settings&locale=hi&theme=light', 1440, 900, 'settings-nav-language']
]

test('doc evidence shots render without errors', async ({ page }) => {
  const errors = trackErrors(page)
  for (const [name, query, width, height, open] of DOC_SHOTS) {
    await page.setViewportSize({ width, height })
    await page.goto(`/studio.html${query}`)
    if (open) await page.getByTestId(open).click()
    await page.waitForTimeout(2500) // scripted scenarios finish in about 2 s
    await page.screenshot({ path: resolve(SHOTS, `${name}.png`) })
  }
  expect(errors).toEqual([])
})

test('axe smoke: quick panel and session hero (dark)', async ({ page }) => {
  const errors = trackErrors(page)
  // Quick panel surface (panel.html entry).
  await page.setViewportSize({ width: 480, height: 120 })
  await page.goto('/panel.html')
  await page.waitForTimeout(1200)
  await expectNoSeriousAxeViolations(page, 'quick panel')
  await page.screenshot({ path: resolve(SHOTS, 'quickpanel-light.png') })
  await page.setViewportSize({ width: 1440, height: 900 })

  // Session hero in dark theme (contrast parity check).
  await page.goto('/studio.html?theme=dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do on your screen.' })).toBeVisible()
  await page.waitForTimeout(900)
  await expectNoSeriousAxeViolations(page, 'session hero (dark)')
  expect(errors).toEqual([])
})
