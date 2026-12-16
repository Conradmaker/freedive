import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

// Renderer globals referenced inside page.evaluate callbacks (serialized
// into the target page; this file typechecks under the node project).
type DomRectLike = { left: number; top: number; right: number; bottom: number; width: number; height: number }
type DomElementLike = {
  getBoundingClientRect(): DomRectLike
  getAttribute(name: string): string | null
  textContent: string | null
  scrollWidth: number
  clientWidth: number
}
declare const window: {
  freedive: { invoke: (channel: string, ...args: unknown[]) => Promise<unknown> }
  innerHeight: number
  innerWidth: number
}
declare const document: {
  querySelector(selector: string): DomElementLike | null
  querySelectorAll(selector: string): ArrayLike<DomElementLike>
  elementFromPoint(x: number, y: number): DomElementLike | null
  documentElement: unknown
}
declare function getComputedStyle(el: unknown): { getPropertyValue(name: string): string }
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * v0.2 Electron E2E (TASK-9 refresh). Offline only (FREEDIVE_E2E=1 mock
 * bridge): first-run onboarding wizard (Skip → Ready → finish), demo turn
 * approvals via keyboard + buttons, HUD unified approval card, stop
 * cancellation, and a ko locale switch via Settings.
 */
const SHOTS = resolve(process.env['FREEDIVE_SCREENSHOTS_DIR'] ?? 'docs/screenshots')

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
  // TASK-18: opt into the real overlay BrowserWindow for regression checks.
  env['FREEDIVE_E2E_OVERLAY'] = '1'
  env['FREEDIVE_HOME'] = home
  // Chromium on Windows ignores the POSIX locale variables.
  env['LANG'] = 'en_US.UTF-8'
  env['LC_ALL'] = 'en_US.UTF-8'
  const executablePath = process.env['FREEDIVE_EXECUTABLE']
  const args = ['--lang=en-US', `--user-data-dir=${join(home, 'user-data')}`]
  if (!executablePath) args.unshift('.')
  app = await electron.launch({ executablePath, args, cwd: resolve(process.cwd()), env })
  if (executablePath) {
    expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true)
  }
  const first = await app.firstWindow()
  // TASK-18: with the real overlay window enabled, firstWindow() may land
  // on either BrowserWindow. The main spec below drives the MAIN window,
  // so resolve it explicitly by URL (non-#overlay) and keep the overlay
  // page for the regression test.
  page = first
  if (first.url().includes('overlay')) {
    // Resolve the main page among existing windows (waitForEvent only
    // fires for *new* windows, and the main window already exists).
    const deadline = Date.now() + 15_000
    let main: Page | undefined
    while (Date.now() < deadline && !main) {
      main = app.windows().find((w) => !w.url().includes('overlay'))
      if (!main) await first.waitForTimeout(250)
    }
    if (main) page = main
  }
  pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`)
  })
  await page.waitForLoadState('domcontentloaded')
})

async function skipOnboarding(): Promise<void> {
  await page.getByTestId('onboarding-skip').click()
  await page.getByTestId('onboarding-start').click()
  await expect(page.locator('.hero-title')).toBeVisible()
}

test('onboarding wizard, demo approvals, HUD card, stop, ko switch', async () => {
  // First run: the wizard replaces the shell until dismissed.
  await expect(page.locator('.onboarding-title')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.onboarding-step-of')).toBeVisible()
  // Skip jumps to the final Ready step; finish enters the session.
  // D-VAL-6 (v1/v2 onboarding desync) is fixed by TASK-13:
  // dismissOnboarding now writes the canonical v2 flag, so finishing
  // closes the wizard without a reload.
  await skipOnboarding()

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
  // Narrow windows (<=1100px, e.g. CI runners) switch the Inspector to
  // tab mode and hide the Activity card behind the Activity tab; select
  // it when the tab bar is shown so this assertion is width-independent.
  const activityTab = page.locator('.session-inspector-tab').filter({ hasText: /Activity|활동|活动|アクティビティ|गतिविधि/ })
  if (await activityTab.isVisible().catch(() => false)) {
    await activityTab.click()
  }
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
  // affectUI Select is a custom combobox, not a native <select>.
  await page.getByTestId('settings-locale').getByRole('combobox').click()
  await page.getByRole('option', { name: '한국어' }).click()
  await page.waitForTimeout(800)
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko')
  await page.screenshot({ path: resolve(SHOTS, 'electron/settings-ko.png'), scale: 'css' })

  expect(pageErrors).toEqual([])
})
test('TASK-18 real overlay window: idle hidden, approval visible but not focusable, hit-test focus, workArea inset, done hidden', async () => {
  test.setTimeout(120_000)

  // (1) Idle at boot: overlay window exists but is hidden + unfocusable,
  // and firstWindow() returned the main window (created/shown first).
  await expectOverlay((st) => st.exists && st.visible === false && st.focusable === false, 'idle overlay hidden+unfocusable')
  const mainUrl = page.url()
  const ov = await overlayPage()
  expect(mainUrl).not.toContain('#overlay')

  // NOTE: do NOT dismiss the first-run wizard here — the onboarding spec
  // below owns that flow and expects a fresh wizard at its start. The
  // approval flow is driven without the wizard UI: the demo session is
  // sent through the bridge store path below.

  // Reach an approval request on the MAIN window. The composer is
  // covered by the first-run wizard (owned by the spec below), so drive
  // the same demo turn through the bridge; the overlay renderer receives
  // the identical broadcast events on its own store instance.
  await page.evaluate(async () => {
    // The preload bridge spreads args (invoke(channel, input)), matching the
    // renderer stores — NOT invoke(channel, [input]).
    await window.freedive.invoke('session.start', {})
    await window.freedive.invoke('session.sendText', { text: 'Send the email' })
  })
  // The approval card lives on the overlay HUD (and the main window);
  // assert where this regression test actually looks.
  await expect(ov.getByRole('alertdialog')).toBeVisible({ timeout: 10_000 })

  // (2) Approval pending: overlay visible above workArea, but NOT focusable
  // until the pointer actually enters a HUD hit area.
  await expectOverlay((st) => st.visible === true && st.focusable === false, 'approval overlay visible but unfocusable')
  await expect(ov.locator('.hud-approval-slot')).toBeVisible({ timeout: 10_000 })
  await expect(ov.locator('.hud-capsule')).toBeVisible()

  // (4) Physical display bounds (TASK-24): macOS may show the frameless
  // overlay below the menu bar without shrinking it, so the window's bottom
  // edge can sit past the display. Compare DOM rects (window-local) mapped
  // through the real window bounds against the display's physical bounds —
  // viewport-relative checks alone let the clipped HUD pass.
  const geo = await overlayState()
  const placement = await ov.evaluate(() => {
    const rectOf = (el: DomElementLike | null): { left: number; top: number; right: number; bottom: number } | null => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    }
    const buttons = Array.from(document.querySelectorAll('.hud-approval-slot .approval-actions button')).map((el) =>
      rectOf(el)
    )
    const style = getComputedStyle(document.documentElement)
    return {
      capsule: rectOf(document.querySelector('.hud-capsule')),
      orb: rectOf(document.querySelector('.hud-orb')),
      slot: rectOf(document.querySelector('.hud-approval-slot')),
      card: rectOf(document.querySelector('.hud-approval-slot [role="alertdialog"]')),
      buttons,
      insetRaw: style.getPropertyValue('--hud-workarea-bottom').trim(),
      bottomOverflowRaw: style.getPropertyValue('--hud-bottom-overflow').trim(),
      viewport: { w: window.innerWidth, h: window.innerHeight }
    }
  })
  expect(placement).not.toBeNull()
  const winBounds = geo.windowBounds
  const display = geo.displayBounds
  const work = geo.workArea
  expect(winBounds).not.toBeNull()
  expect(display).not.toBeNull()
  expect(work).not.toBeNull()
  const insetPx = Number.parseFloat(placement!.insetRaw || '0')
  expect(Math.abs(insetPx - geo.boundsInset)).toBeLessThanOrEqual(1)
  const windowBottom = winBounds!.y + winBounds!.height
  const windowOverflow = Math.max(0, windowBottom - (display!.y + display!.height))
  expect(Math.abs(Number.parseFloat(placement!.bottomOverflowRaw || '0') - windowOverflow)).toBeLessThanOrEqual(1)
  // Each rect mapped to physical screen coordinates must sit inside the
  // display; the capsule/orb/slot must also stay above the Dock strip.
  const toPhysical = (r: { left: number; top: number; right: number; bottom: number }): {
    left: number
    top: number
    right: number
    bottom: number
  } => ({
    left: winBounds!.x + r.left,
    top: winBounds!.y + r.top,
    right: winBounds!.x + r.right,
    bottom: winBounds!.y + r.bottom
  })
  const withinDisplay = (r: { left: number; top: number; right: number; bottom: number }): boolean =>
    r.left >= display!.x - 0.5 &&
    r.top >= display!.y - 0.5 &&
    r.right <= display!.x + display!.width + 0.5 &&
    r.bottom <= display!.y + display!.height + 0.5
  const capsule = placement!.capsule
  const orb = placement!.orb
  const slot = placement!.slot
  const card = placement!.card
  expect(capsule).not.toBeNull()
  expect(orb).not.toBeNull()
  expect(slot).not.toBeNull()
  expect(card).not.toBeNull()
  const buttonRects = placement!.buttons.filter(
    (b): b is NonNullable<typeof b> => b !== null
  )
  for (const r of [capsule!, orb!, slot!, card!, ...buttonRects]) {
    expect(withinDisplay(toPhysical(r))).toBe(true)
  }
  expect(buttonRects.length).toBeGreaterThanOrEqual(2)
  expect(toPhysical(capsule!).bottom).toBeLessThanOrEqual(work!.y + work!.height + 0.5)
  expect(toPhysical(capsule!).bottom).toBeLessThanOrEqual(display!.y + display!.height + 0.5)
  expect(toPhysical(orb!).bottom).toBeLessThanOrEqual(display!.y + display!.height + 0.5)
  expect(toPhysical(slot!).bottom).toBeLessThanOrEqual(work!.y + work!.height + 0.5)
  // Viewport-relative relation still holds: the capsule sits 22px + inset
  // above the window's bottom edge.
  expect(Math.abs(placement!.viewport.h - capsule!.bottom - (22 + insetPx))).toBeLessThanOrEqual(4)

  // (3) Pointer hit-test drives focusability: inside capsule => focusable,
  // outside => not. (Transitions only, so poll with slack.)
  const capBox = await ov.locator('.hud-capsule').boundingBox()
  expect(capBox).not.toBeNull()
  await ov.mouse.move(capBox!.x + capBox!.width / 2, capBox!.y + capBox!.height / 2)
  await expectOverlay((st) => st.focusable === true, 'focusable after pointer enters capsule')
  await ov.mouse.move(10, 10)
  await expectOverlay((st) => st.focusable === false, 'unfocusable after pointer leaves capsule')

  // Resolve the first approval by CLICKING the HUD card's Allow once
  // button (TASK-18: unified controls — the compact card must expose
  // real clickable buttons; a mouse user has no keyboard path since
  // hover alone never focuses the overlay). No bringToFront: Playwright
  // click itself proves the button is hit-testable in the real window.
  // The button label is locale-dependent (host UI may be ko), so match
  // any Allow-once wording; the azure .allow class is locale-proof.
  const allowOnce = ov.locator('.hud-approval-slot button.hud-quick-btn.allow')
  await expect(allowOnce).toBeVisible({ timeout: 10_000 })
  await allowOnce.click()
  await expect(ov.locator('.hud-approval-slot')).toBeVisible({ timeout: 10_000 })
  // Second approval via the keyboard path (Y on the focused card window):
  // covered here as its own assertion alongside the click path above.
  await ov.bringToFront()
  await ov.keyboard.press('y')
  // The turn completed on the overlay renderer (session.done received,
  // approval card gone). The main window may still sit behind the
  // first-run wizard (owned by the onboarding spec above), so timeline
  // action-cards are not asserted here.
  await expect(ov.getByRole('alertdialog')).toHaveCount(0, { timeout: 15_000 })

  // (5) Back to idle/done: overlay window hides again.
  await expectOverlay((st) => st.visible === false, 'overlay hidden after session done', 15_000)
})

test('TASK-19 narrow window: session header never covers the Inspector tab column', async () => {
  test.setTimeout(60_000)
  // CI runners clamp the BrowserWindow below 1100px; shrink the main window
  // explicitly so the narrow layout (wrapped header + Inspector tabs) is
  // exercised on every machine. Regression: the non-wrapping header used to
  // overflow .session-main and intercept clicks on .session-inspector-tab.
  const mainWindow = await app.browserWindow(page)
  await mainWindow.evaluate((win) => {
    win.setSize(1000, 700)
  })
  await page.waitForTimeout(400)
  await page.getByTestId('nav-session').click()
  await expect(page.locator('.session-header, .onboarding-title').first()).toBeVisible()
  if (await page.locator('.onboarding-title').isVisible()) await skipOnboarding()
  await expect(page.locator('.session-header')).toBeVisible()
  // The tab bar is only displayed at <= 1100px, so its visibility proves we
  // are actually looking at the narrow layout.
  await expect(page.locator('.session-inspector-tabs')).toBeVisible()
  const [headerBox, mainBox, tabsBox] = await Promise.all([
    page.locator('.session-header').boundingBox(),
    page.locator('.session-main').boundingBox(),
    page.locator('.session-inspector-tabs').boundingBox()
  ])
  expect(headerBox && mainBox && tabsBox).toBeTruthy()
  // Header stays inside the main column; the tabs start in the second column.
  expect(headerBox!.x + headerBox!.width).toBeLessThanOrEqual(mainBox!.x + mainBox!.width + 1)
  expect(tabsBox!.x).toBeGreaterThanOrEqual(mainBox!.x + mainBox!.width - 1)
  // The Activity tab (second tab; locale-independent index) is clickable —
  // Playwright fails the click if another element intercepts pointer events.
  await page.locator('.session-inspector-tab').nth(1).click()
  await expect(page.getByTestId('activity-feed')).toBeVisible()
})

test('TASK-27 A5 ko 1240x820: composer stays inside viewport, header full, approval copy localized', async () => {
  test.setTimeout(60_000)
  const mainWindow = await app.browserWindow(page)
  await mainWindow.evaluate((win) => {
    win.setSize(1240, 820)
  })
  await page.waitForTimeout(400)
  await page.getByTestId('nav-session').click()
  await expect(page.locator('.session-header')).toBeVisible()
  // Locale was switched to ko above; start a clean session.
  await page.getByRole('button', { name: '새로', exact: true }).click()
  await expect(page.locator('.hero-title')).toBeVisible()
  const composer = page.getByTestId('composer-input')
  await composer.fill('Send the email')
  await composer.press('Enter')
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  await expect(dialog.locator('.approval-reason')).toContainText(/입력하면/)
  await expect(dialog.locator('.approval-preview')).toContainText(/입력/)
  await page.keyboard.press('y')
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  await expect(dialog.locator('.approval-reason')).toContainText(/전송|Enter/)
  await page.keyboard.press('y')
  await expect(page.getByTestId('completion-summary').last()).toBeVisible({ timeout: 10_000 })

  const layout = await page.evaluate(() => {
    const input = document.querySelector('[data-testid="composer-input"]')
    const title = document.querySelector('.session-header .screen-title')
    const inputRect = input?.getBoundingClientRect() ?? null
    let hitTestId: string | null = null
    if (inputRect) {
      const hit = document.elementFromPoint(inputRect.left + inputRect.width / 2, inputRect.top + inputRect.height / 2)
      hitTestId = hit?.getAttribute('data-testid') ?? null
    }
    return {
      innerHeight: window.innerHeight,
      composerBottom: inputRect?.bottom ?? null,
      hitTestId,
      titleText: title?.textContent ?? null,
      titleFullyVisible: title ? title.scrollWidth <= title.clientWidth + 1 : false
    }
  })
  expect(layout.composerBottom).not.toBeNull()
  expect(layout.composerBottom!).toBeLessThanOrEqual(layout.innerHeight)
  expect(layout.hitTestId).toBe('composer-input')
  expect(layout.titleText).toBe('세션')
  expect(layout.titleFullyVisible).toBe(true)
  expect(pageErrors).toEqual([])
})

test('MCP proposals preserve the current draft and require an explicit insert', async () => {
  test.setTimeout(90_000)
  await expect(page.locator('.app-shell, .onboarding-title').first()).toBeVisible()
  if (await page.locator('.onboarding-title').isVisible()) await skipOnboarding()
  await page.getByTestId('nav-session').click()
  const composer = page.locator('.composer-input').first()
  const prior = await page.evaluate(async () => {
    const started = await window.freedive.invoke('session.start', {}) as { sessionId: string }
    await window.freedive.invoke('session.stop', { reason: 'user' })
    return started.sessionId
  })
  await composer.fill('My draft')
  const userData = await app.evaluate(({ app }) => app.getPath('userData'))
  const entry = join(await app.evaluate(({ app }) => app.getAppPath()), 'out/main/mcp.js')
  const client = new Client({ name: 'freedive-e2e', version: '1' })
  const transport = new StdioClientTransport({
    command: await app.evaluate(() => process.execPath),
    args: [entry, `--user-data-dir=${userData}`],
    env: { ELECTRON_RUN_AS_NODE: '1', FREEDIVE_HOME: userData, FREEDIVE_FORCE_DRY_RUN: '1' }
  })
  const propose = (command: string | string[]) => client.callTool({ name: 'freedive_propose', arguments: { command } })
  const card = page.getByTestId('mcp-proposal')
  const insert = page.getByTestId('mcp-insert')
  try {
    await client.connect(transport)
    expect((await propose('open Calculator')).isError).toBe(true)
    await expect(card).toHaveCount(0)
    expect((await propose('scroll down 2')).structuredContent).toMatchObject({ executed: false })
    await expect(card.locator('code')).toHaveText('scroll down 2')
    await expect(composer).toHaveValue('My draft')
    await expect(insert).toBeDisabled()
    await propose('wait 200 ms')
    await expect(card.locator('code')).toHaveText('scroll down 2')
    await page.getByTestId('mcp-dismiss').click()
    await expect(card).toHaveCount(0)
    await expect(composer).toHaveValue('My draft')
    await composer.fill('')
    await propose('wait 100 ms')
    await expect(card.locator('code')).toHaveText('wait 100 ms')
    await expect(composer).toHaveValue('')
    await page.screenshot({ path: resolve(SHOTS, 'electron/mcp.png'), scale: 'css' })
    await insert.click()
    await expect(card).toHaveCount(0)
    await expect(composer).toHaveValue('wait 100 ms')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    const completed = page.locator('[data-testid="action-card"][data-status="done"]')
    const before = await completed.count()
    await page.getByTestId('send-button').click()
    await expect(composer).toHaveValue('')
    await expect(completed).toHaveCount(before + 1)
    const state = await page.evaluate(() => window.freedive.invoke('app.getState')) as { sessionId: string; phase: string }
    expect(state.sessionId).toBeTruthy()
    expect(state.sessionId).not.toBe(prior)
    expect(state.phase).toBe('done')
    const steps = ['scroll down 2', 'wait 50 ms', 'scroll up 1']
    await composer.fill('Keep this draft')
    expect((await propose([...steps, 'type unavailable'])).isError).toBe(true)
    await expect(card).toHaveCount(0)
    expect((await propose(steps)).structuredContent).toMatchObject({ count: steps.length, executed: false })
    await expect(card.locator('li')).toHaveText(steps)
    await expect(completed).toHaveCount(before + 1)
    await page.getByTestId('mcp-run').click()
    await expect(card).toHaveCount(0)
    await expect(completed).toHaveCount(before + 1 + steps.length)
    await expect(composer).toHaveValue('Keep this draft')

    const skipped = page.locator('[data-testid="action-card"][data-status="skipped"]')
    const skippedBefore = await skipped.count()
    const request = 'type review https://example.org'
    expect((await propose(request)).structuredContent).toMatchObject({ executed: false })
    await expect(card.locator('code')).toHaveText(request)
    await expect(insert).toBeDisabled()
    await expect(composer).toHaveValue('Keep this draft')
    await composer.fill('')
    await insert.click()
    await expect(composer).toHaveValue(request)
    await page.getByTestId('send-button').click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog.locator('.approval-preview')).toContainText('example.org')
    await expect(dialog.locator('button')).toHaveCount(2)
    await expect(dialog).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(dialog.locator('button.deny')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    await expect(skipped).toHaveCount(skippedBefore + 1)
    await expect(completed).toHaveCount(before + 1 + steps.length)
    await expect(composer).toHaveValue('')
    expect(pageErrors).toEqual([])
  } finally {
    await client.close()
  }
})

test.afterAll(async () => {
  if (!app) return
  // Windows can take over 45s to exit after the inspector disconnects.
  if (process.platform === 'win32') test.setTimeout(120_000)
  const child = app.process()
  await app.close()
  expect(child.exitCode).toBe(0)
})

async function overlayState(): Promise<{
  exists: boolean
  visible: boolean | null
  focusable: boolean | null
  boundsInset: number
  windowBounds: { x: number; y: number; width: number; height: number } | null
  displayBounds: { x: number; y: number; width: number; height: number } | null
  workArea: { x: number; y: number; width: number; height: number } | null
  windowCount: number
}> {
  return app.evaluate(({ BrowserWindow, screen }) => {
    // Identify the overlay by its #overlay route URL. Do NOT match on
    // exact fullscreen bounds: on macOS, showing the fullscreen overlay
    // window shifts it down by the menu-bar height (bounds y=39,
    // verified in TASK-18 debugging), so an exact-bounds match misses it
    // exactly when it matters (approval visible).
    const wins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed())
    const display = screen.getPrimaryDisplay()
    const isOverlay = (w: (typeof wins)[number]): boolean => w.webContents.getURL().includes('#overlay')
    const win = wins.find(isOverlay) ?? null
    const winBounds = win ? win.getBounds() : null
    const windowBottom = winBounds
      ? winBounds.y + winBounds.height
      : display.bounds.y + display.bounds.height
    const inset = Math.max(0, windowBottom - (display.workArea.y + display.workArea.height))
    return {
      exists: win !== null,
      visible: win ? win.isVisible() : null,
      focusable: win ? win.isFocusable() : null,
      boundsInset: inset,
      windowBounds: winBounds,
      displayBounds: display.bounds,
      workArea: display.workArea,
      windowCount: wins.length
    }
  })
}

async function expectOverlay(
  pred: (st: Awaited<ReturnType<typeof overlayState>>) => boolean,
  label: string,
  timeoutMs = 15_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let last: Awaited<ReturnType<typeof overlayState>> | null = null
  while (Date.now() < deadline) {
    last = await overlayState()
    if (pred(last)) return
    await page.waitForTimeout(250)
  }
  throw new Error(`overlay check failed: ${label}; last=${JSON.stringify(last)}`)
}

async function overlayPage(): Promise<Page> {
  // Playwright tracks BrowserWindows as pages; find the one whose URL
  // carries #overlay (fall back to waiting for the window event).
  const existing = app.windows().find((w) => w.url().includes('#overlay') || w.url().includes('overlay'))
  if (existing) return existing
  const win = await app.waitForEvent('window', { timeout: 10_000 }).catch(() => null)
  if (win && (win.url().includes('overlay') || (await win.locator('.hud-root').count().catch(() => 0)) > -1)) return win
  const again = app.windows().find((w) => w.url().includes('overlay'))
  if (again) return again
  throw new Error(`overlay page not found; windows=${app.windows().map((w) => w.url()).join(' | ')}`)
}

