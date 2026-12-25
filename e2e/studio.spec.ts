import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'

/**
 * v0.2 studio E2E (TASK-9 refresh). Covers: hero + approval flow (keyboard
 * Y), deny path, completion summary, Models + write-only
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
  // A toast half faded in is measured half transparent.
  await page.waitForFunction(`document.getAnimations().every((one) => one.playState !== 'running' || one.effect?.getComputedTiming().iterations === Infinity)`)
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
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do' })).toBeVisible()
  await expect(page.getByTestId('nav-session')).toHaveAttribute('aria-current', 'page')
  await page.waitForTimeout(900)
  await expectNoSeriousAxeViolations(page, 'session hero (light)')
  await page.screenshot({ path: resolve(SHOTS, 'session-hero-light-1440.png') })

  // The example over two apps goes into the box, to be changed or sent.
  await page.getByRole('button', { name: /Add the meeting in my latest email/ }).click()
  await expect(page.getByTestId('composer-input')).toHaveValue(/^Add the meeting/)
  await page.getByTestId('composer-input').fill('Send the email')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('timeline-user')).toContainText('Send the email')
  const approval = page.getByRole('alertdialog')
  await expect(approval).toBeVisible()
  await expect(approval).toContainText('Approval needed')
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
  // The second card is the sending itself, and its button says so.
  const send = page.getByRole('alertdialog').getByRole('button', { name: /^Send/ })
  await expect(send).toBeVisible()
  await page.waitForTimeout(600) // a click arms 500 ms after the card appears, like the keys
  await send.click()
  await expect(page.locator('[data-testid="action-card"][data-status="done"]')).toHaveCount(3, { timeout: 10_000 })
  await expect(page.getByTestId('done-card')).toBeVisible()
  // The details stay out of the way until asked for; the log is the last of their folding sections.
  await expect(page.getByTestId('details-steps')).not.toBeVisible()
  await page.locator('.session-inspector-toggle').click()
  await expect(page.getByTestId('details-steps').getByRole('listitem')).toHaveCount(3)
  await page.getByTestId('details-activity').getByRole('button', { name: 'Activity' }).click()
  await expect(page.getByTestId('activity-feed')).toBeInViewport()
  await page.waitForTimeout(500)
  await expectNoSeriousAxeViolations(page, 'session details')
  await page.screenshot({ path: resolve(SHOTS, 'session-done-light-1440.png') })

  expect(errors).toEqual([])
})

test('dark theme and compact window (1120x760), deny via N key', async ({ page }) => {
  const errors = trackErrors(page)
  await page.setViewportSize({ width: 1120, height: 760 })
  await page.goto('/studio.html?theme=dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do' })).toBeVisible()
  await page.waitForTimeout(900)
  await page.screenshot({ path: resolve(SHOTS, 'session-hero-dark-1120.png') })

  await page.getByTestId('composer-input').fill('Send the email')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: resolve(SHOTS, 'session-approval-dark-1120.png') })

  await page.keyboard.press('n')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByTestId('done-card')).toBeVisible()
  expect(errors).toEqual([])
})

test('the sidebar folds to icons, stays folded, and the first run keeps the whole window', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 })
  await page.goto('/studio.html?scenario=connected&locale=en')
  const width = async (selector: string): Promise<number> => (await page.locator(selector).first().boundingBox())!.width
  expect(await width('.sidebar')).toBe(200)
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  expect(await width('.sidebar')).toBe(80)
  await expect(page.getByRole('button', { name: 'Models', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible()
  expect(await width('.sidebar')).toBe(80)
  // Settings lists its pages there, in words.
  await page.getByTestId('nav-settings').click()
  expect(await width('.sidebar')).toBe(200)
  await page.getByTestId('settings-nav-advanced').click()
  await page.getByRole('button', { name: 'Set up again' }).click()
  await expect(page.locator('.app-shell--onboarding')).toBeVisible()
  expect(await width('.app-shell--onboarding > *')).toBeGreaterThan(900)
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

test('a long request shows what is still to do, and the header keeps its status when the task is long', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 })
  await page.goto('/studio.html?scenario=long')
  await expect(page.getByTestId('steps-left')).toHaveText('Still to do: fill in the amount and due date, save, archive the mail')
  const badge = page.getByTestId('session-status-badge')
  await expect(badge).toHaveText('Running')
  // Only the name of the task gives way.
  expect(await badge.locator('.ui-bdgc__label').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  // Folded into one line while it works; a click opens the steps.
  await page.goto('/panel.html?scenario=long')
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await page.getByTestId('panel-partial').click()
  await expect(page.getByTestId('panel-left')).toContainText('Still to do: fill in the amount')
})

test('providers ready scenario: explicit activation and field saves do not switch provider', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=ready')
  await page.getByTestId('nav-providers').click()
  await expect(page.getByRole('heading', { name: 'Models' })).toBeVisible()
  await expect(page.getByText('Studio mock')).toBeVisible()

  await page.getByTestId('provider-cli-codex').locator('.provider-select').click()
  const useButton = page.getByTestId('connect-use-cli-codex')
  await expect(useButton).toHaveText(/Use Codex/)
  // Saving a field updates the entry only; the active provider stays Demo.
  await page.getByTestId('custom-model-toggle').click()
  const customModel = page.getByTestId('custom-model-input')
  await customModel.fill('my-codex-model')
  await customModel.blur()
  await expect(page.locator('.toast').last()).toContainText(/Model saved/i)
  await expect(page.getByTestId('provider-demo').locator('.provider-check')).toBeVisible()
  await expect(page.getByTestId('provider-cli-codex').locator('.provider-check')).toHaveCount(0)

  await useButton.click()
  await expect(page.locator('.toast').last()).toContainText(/Codex/)
  await expect(page.getByTestId('provider-cli-codex').locator('.provider-check')).toHaveText('In use')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('provider-dialog')).toHaveCount(0)

  // The session's model list: the name typed in by hand is current, the CLI's own choice is there to go back to.
  await page.getByTestId('nav-session').click()
  await page.getByTestId('model-picker').click()
  const list = page.getByTestId('model-switcher')
  await expect(list.getByTestId('model-search')).toBeFocused()
  await expect(list.getByRole('option', { selected: true })).toContainText('my-codex-model')
  await expect(list.getByRole('option', { name: /^Default model/ }).first()).toBeVisible()
  expect(errors).toEqual([])
})

test('model switcher: search every connected provider from the session, switch the brain and the quick click', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=connected')
  const button = page.getByTestId('model-picker')
  await expect(button).toHaveAttribute('aria-label', 'Model: step-5 StepFun Step Plan')
  await button.click()
  const list = page.getByTestId('model-switcher')
  const search = list.getByTestId('model-search')
  await expect(search).toBeFocused()
  await expect(list.getByRole('group')).toHaveCount(6)
  await expect(list.getByRole('option', { selected: true })).toContainText('usually 1.2 s')
  await expectNoSeriousAxeViolations(page, 'model switcher')

  // Over every provider, with the keyboard: provider and model change together.
  await search.fill('gemma 31b')
  await expect(list.getByRole('option')).toHaveCount(1)
  await search.press('Enter')
  await expect(list).toHaveCount(0)
  await expect(button).toBeFocused()
  await expect(button).toHaveAttribute('aria-label', 'Model: gemma4:31b Ollama Cloud')
  await search.waitFor({ state: 'detached' })

  // By hand, on another provider.
  await button.click()
  await list.getByRole('group', { name: /Claude Code/ }).getByRole('option', { name: /^Opus 5\.6/ }).click()
  await expect(button).toHaveAttribute('aria-label', /^Model: Opus 5\.6 Claude Code/)

  // The quick click has its own list and leaves the brain alone.
  await button.click()
  await list.getByRole('radio', { name: 'Quick click' }).click()
  await expect(list.getByRole('option', { name: /^Automatic/ })).toHaveAttribute('aria-selected', 'true')
  await list.getByRole('option', { name: /^clef-2/ }).click()
  await button.click()
  await list.getByRole('radio', { name: 'Quick click' }).click()
  await expect(list.getByRole('option', { name: /^clef-2/ })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(button).toHaveAttribute('aria-label', /^Model: Opus 5\.6/)

  // The Models screen has the same button on the card in use.
  await page.getByTestId('nav-providers').click()
  await expect(page.getByTestId('provider-in-use').getByTestId('model-picker')).toHaveAttribute('aria-label', /^Model: Opus 5\.6/)
  expect(errors).toEqual([])
})

test('recommended combinations: one click sets the brain and the quick click, and what is missing leads to its connection', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=connected')
  const button = page.getByTestId('model-picker')
  await button.click()
  const list = page.getByTestId('model-switcher')
  await list.getByRole('radio', { name: 'Recommended' }).click()
  // Two sections: subscriptions that go together, then popular models.
  await expect(list.getByRole('group')).toHaveCount(2)
  const plans = list.locator('[data-group=plans]')
  await expect(plans.getByRole('option').first()).toContainText('Claude + Ollama Cloud')
  await expectNoSeriousAxeViolations(page, 'recommended combinations')
  await page.screenshot({ path: 'docs/screenshots/model-combos-light-1440.png' })
  await plans.getByRole('option').first().click()
  await expect(list).toHaveCount(0)
  await expect(button).toHaveAttribute('aria-label', /Claude/)
  // Open again: it is the one in use, and the quick click went with it.
  await button.click()
  await list.getByRole('radio', { name: 'Recommended' }).click()
  await expect(plans.getByRole('option', { selected: true })).toContainText('Claude + Ollama Cloud')
  await list.getByRole('radio', { name: 'Quick click' }).click()
  await expect(list.getByRole('option', { selected: true })).toContainText('clef')
  await list.getByRole('radio', { name: 'Recommended' }).click()
  // The whole comparison is one click away.
  await list.getByRole('button', { name: 'Compare them all' }).click()
  await expect(page.getByRole('heading', { name: 'Recommended', level: 1 })).toBeVisible()
  await page.getByTestId('nav-session').click()
  await button.click()
  await list.getByRole('radio', { name: 'Recommended' }).click()
  await plans.getByRole('option', { name: /OpenCode Go/ }).click()
  await expect(page.getByRole('heading', { name: 'Models' })).toBeVisible()
  expect(errors).toEqual([])
})

test('Models shows what fits best and leads to Recommended', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=connected&screen=providers')
  const card = page.getByTestId('recommended-card')
  await expect(card).toContainText('Best for what you have')
  await expect(card.getByRole('listitem')).toHaveCount(4)
  await expectNoSeriousAxeViolations(page, 'the way to the recommendations')
  // One click takes the advice; then the card says so instead of asking again.
  await card.getByRole('button', { name: 'Use: Claude Sonnet 5.6 + clef' }).click()
  await expect(card).toContainText('Recommended, and in use')
  await expect(page.getByTestId('provider-in-use').getByTestId('quick-picker')).toContainText('clef')
  await card.getByRole('button', { name: 'See all' }).click()
  await expect(page.getByRole('heading', { name: 'Recommended', level: 1 })).toBeVisible()
  await expect(page.getByTestId('nav-recommended')).toHaveAttribute('aria-current', 'page')
  expect(errors).toEqual([])
})

test('Models: a low-cost model takes the small jobs, the main one stays, and the memory settings show the same choice', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=connected&screen=providers')
  const inUse = page.getByTestId('provider-in-use')
  await expect(inUse.getByTestId('side-picker')).toHaveAttribute('aria-label', 'Background: Automatic')
  await inUse.getByTestId('side-picker').click()
  await expect(page.getByRole('option', { name: /^Automatic/ })).toContainText('deepseek-v4.1-flash')
  await expectNoSeriousAxeViolations(page, 'the models for the small jobs')
  await page.getByRole('option', { name: /^gpt-6-luna/ }).click()
  await expect(inUse.getByTestId('side-picker')).toHaveAttribute('aria-label', 'Background: gpt-6-luna')
  await expect(inUse.getByTestId('model-picker')).toContainText('step-5')
  await page.getByTestId('nav-settings').click()
  await expect(page.getByTestId('settings-memory').getByTestId('side-picker')).toContainText('gpt-6-luna')
  expect(errors).toEqual([])
})

test('Recommended: a plan opens beside the list, a model unfolds to its five errands, and both work without a decision model', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=connected&screen=recommended')
  const plans = page.getByTestId('recommended-plans')
  const pairs = page.getByTestId('recommended-pairs')
  const plan = page.getByTestId('plan-set')
  await expect(page.getByTestId('plan-set-claude-ollama')).toHaveAttribute('aria-selected', 'true')
  await expect(plan.getByRole('listitem')).toHaveCount(3)
  await expectNoSeriousAxeViolations(page, 'recommended plans and models')
  await page.screenshot({ path: 'docs/screenshots/recommended-light-1440.png' })

  // The keyboard walks the list, and what is beside it follows.
  await page.getByTestId('plan-set-claude-ollama').focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByTestId('plan-set-chatgpt-ollama')).toBeFocused()
  await expect(plan).toContainText('GPT-6.1 Terra')
  // A plan that is missing: what it needs, how to connect it, and nothing to use yet.
  await expect(page.getByTestId('plan-set-go')).toContainText('Not connected')
  await page.getByTestId('plan-set-claude-go').click()
  await expect(page.getByTestId('plan-set-claude-go')).toContainText('Needs OpenCode Go')
  await expect(plan.getByRole('button', { name: /^Use/ })).toHaveCount(0)
  await plan.getByRole('button', { name: 'Connect OpenCode Go' }).click()
  await expect(page.getByRole('dialog', { name: /OpenCode/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(plan.getByRole('button', { name: 'Connect OpenCode Go' })).toBeFocused()

  // All of them, the quickest first; anywhere on the row unfolds it.
  const rows = pairs.getByRole('row', { name: /Use|In use|Connect/ })
  await expect(rows).toHaveCount(15)
  await expect(rows.first()).toContainText('Gemma 4 31B')
  const terra = pairs.getByRole('row', { name: /GPT-6\.1 Terra/ })
  await terra.scrollIntoViewIfNeeded()
  const score = (await terra.getByRole('cell', { name: '74.2' }).boundingBox())!
  await page.mouse.click(score.x + score.width / 2, score.y + score.height / 2)
  await expect(pairs).toContainText('Sort nine files')
  await expect(pairs).toContainText('14.2 s')
  await expectNoSeriousAxeViolations(page, 'a recommended model unfolded')
  const use = terra.getByRole('button', { name: 'Use: GPT-6.1 Terra + clef' })
  await use.click()
  // It says so where it was pressed, and keeps the focus.
  await expect(terra.getByRole('button', { name: /^In use/ })).toBeFocused()
  await expect(page.getByTestId('readiness-bar')).toContainText('gpt-6.1-terra')

  await pairs.getByRole('radio', { name: 'Highest score' }).click()
  await expect(rows.first()).toContainText('Claude Opus 5.6')

  // The second best: no decision model.
  await page.getByRole('radio', { name: 'LLM only' }).click()
  await expect(pairs).not.toContainText('clef')
  await expect(page.getByTestId('plan-set-chatgpt')).toBeVisible()
  await expect(plans.getByRole('tab')).toHaveCount(4)

  // Not connected: the row leads to where it is connected, and stays under the dialog.
  await pairs.getByRole('button', { name: 'Connect: Hy4 Flash' }).click()
  await expect(page.getByRole('dialog', { name: /OpenCode/ })).toBeVisible()
  expect(errors).toEqual([])
})

test('model switcher in a small window stays inside it and in front', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 700 })
  await page.goto('/studio.html?scenario=connected&locale=ko')
  await page.getByTestId('model-picker').click()
  const list = page.getByTestId('model-switcher')
  await expect(list).toBeVisible()
  const box = (await list.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(960)
  expect(box.y + box.height).toBeLessThanOrEqual(700)
  await expect(list.getByRole('radiogroup')).toBeInViewport({ ratio: 1 })
  // Nothing of a name is cut off, however long.
  await list.getByTestId('model-search').fill('올라마')
  const cut = await list.locator('.model-row-name').evaluateAll((names) => names.filter((name) => name.scrollWidth > name.clientWidth + 1).length)
  expect(cut).toBe(0)
})

test('model switcher in the quick panel: opens in the card, picks, and Escape closes only the list', async ({ page }) => {
  const errors = trackErrors(page)
  await page.setViewportSize({ width: 480, height: 560 })
  await page.goto('/panel.html?scenario=connected')
  const brain = page.getByTestId('panel-brain')
  await expect(brain).toContainText('step-5')
  await expect(brain).toHaveAttribute('title', /StepFun Step Plan/)
  await brain.click()
  const list = page.getByTestId('panel-models')
  await expect(list.getByTestId('model-search')).toBeFocused()
  await expect(list.getByText('Connect another model', { exact: false })).toBeInViewport({ ratio: 1 })
  // The check below polls with eval, which this page's policy refuses: let the opening motion end first.
  await page.waitForTimeout(1200)
  await expectNoSeriousAxeViolations(page, 'quick panel model list')
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(brain).toBeVisible()

  await brain.click()
  await list.getByTestId('model-search').fill('minimax')
  await list.getByRole('option').first().click()
  await expect(list).toHaveCount(0)
  await expect(brain).toHaveAttribute('title', /MiniMax M Plan/)
  expect(errors).toEqual([])
})

test('a saved key that checks out shows its models at once, ready to use', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=connected&screen=providers')
  await page.getByTestId('provider-plan-kimi').locator('.provider-select').click()
  await expect(page.getByTestId('provider-models')).toHaveCount(0)
  await expect(page.getByTestId('api-key-input')).toBeFocused()
  await page.getByTestId('api-key-input').fill('test-key')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('provider-dialog').locator('.provider-detail-id')).toContainText(/Connected · \d+ models/)
  const models = page.getByTestId('provider-models').getByRole('option')
  await expect(models.first()).toBeInViewport()
  const use = page.getByTestId('connect-use-plan-kimi')
  await expect(use).toBeFocused()

  // Choosing a model here leaves the brain in use alone until it is asked for.
  const name = (await models.nth(1).locator('.model-row-name').textContent())!
  await models.nth(1).click()
  await expect(models.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('provider-in-use')).toContainText('step-5')
  await use.click()
  await expect(page.getByTestId('provider-in-use')).toContainText(name)
  expect(errors).toEqual([])
})

test('provider-missing scenario shows install command, docs and diagnostics', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=provider-missing')
  await page.getByTestId('nav-providers').click()
  await page.getByTestId('provider-cli-claude').locator('.provider-select').click()
  await expect(page.getByTestId('connect-command-cli-claude')).toContainText('npm install -g @anthropic-ai/claude-code')
  await expect(page.getByTestId('provider-dialog').getByRole('link')).toBeVisible()
  await page.getByTestId('provider-details-toggle-cli-claude').click()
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
  const dialog = page.getByRole('alertdialog', { name: 'Use it without checking?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Use anyway' }).click()
  await expect(page.locator('.toast').last()).toContainText(/Antigravity/)
  expect(errors).toEqual([])
})

test('provider-byok scenarios: key rejected and keyless no-key-required', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=provider-byok-401')
  await page.getByTestId('nav-providers').click()
  // Said above the list, with the way to put it right.
  await expect(page.getByTestId('provider-in-use-problem')).toBeVisible()
  await page.getByTestId('provider-in-use-problem').getByRole('button').click()
  await expect(page.getByTestId('provider-dialog')).toContainText('Key rejected')
  await expect(page.getByTestId('api-key-input')).toBeVisible()

  await page.goto('/studio.html?scenario=provider-byok-keyless')
  await page.getByTestId('nav-providers').click()
  await page.getByTestId('provider-openai-compatible').locator('.provider-select').click()
  await expect(page.getByTestId('provider-dialog')).toContainText('Connected · 3 models')
  await expect(page.getByTestId('provider-dialog')).toContainText('No key required')
  await expectNoSeriousAxeViolations(page, 'providers keyless compatible')
  expect(errors).toEqual([])
})

test('onboarding: Connect goes to Models, the chosen one shows on return', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?scenario=ready')
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-nav-advanced').click()
  await page.getByRole('button', { name: 'Set up again' }).click()
  await expect(page.getByRole('heading', { name: 'Set up Freedive' })).toBeVisible()
  await expect(page.getByTestId('onboarding-provider-summary')).toContainText('Using the demo')

  await page.getByTestId('onboarding-choose-provider').click()
  await expect(page.getByRole('heading', { name: 'Models' })).toBeVisible()
  await page.getByTestId('provider-cli-codex').locator('.provider-select').click()
  await page.getByTestId('connect-use-cli-codex').click()
  await expect(page.locator('.toast').last()).toContainText(/Codex/)
  await page.keyboard.press('Escape')

  await page.getByTestId('nav-session').click()
  await expect(page.getByTestId('onboarding-provider-summary')).toContainText('Codex')
  await page.getByTestId('onboarding-start').click()
  await expect(page.getByRole('heading', { name: 'Set up Freedive' })).toHaveCount(0)
  await expect(page.getByTestId('readiness-model')).not.toContainText('Demo')
  expect(errors).toEqual([])
})

test('models screen: groups, the dialog of one, write-only API key', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  await page.getByTestId('nav-providers').click()
  await expect(page.getByRole('heading', { name: 'Models' })).toBeVisible()
  const cards = page.locator('.provider-card')
  await expect(cards.first()).toBeVisible()
  expect(await cards.count()).toBeGreaterThanOrEqual(8)

  await page.screenshot({ path: resolve(SHOTS, 'providers-light-1440.png') })
  // OpenAI is not in use: its dialog opens over the list.
  await page.getByTestId('provider-openai').locator('.provider-select').click()
  await expect(page.locator('.provider-detail')).toBeVisible()
  await expect(page.locator('.provider-detail')).toContainText('OpenAI')
  const keyInput = page.getByTestId('api-key-input')
  await expect(keyInput).toBeVisible()
  await expect(keyInput).toHaveAttribute('type', 'password')
  await keyInput.fill('sk-test-not-a-real-key')
  await page.getByTestId('provider-dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.toast')).toContainText(/saved/i)
  // Never shown again: a saved key is one line.
  await expect(page.getByTestId('provider-dialog')).not.toContainText('sk-test-not-a-real-key')
  await expectNoSeriousAxeViolations(page, 'models dialog')
  await page.screenshot({ path: resolve(SHOTS, 'providers-dialog-light-1440.png') })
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
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do' })).toBeVisible()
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

test('the decision model selector shows what is connected and asks for what a service needs', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html?screen=settings&scenario=ready')
  await page.getByTestId('settings-nav-speed').click()
  const select = page.getByRole('combobox', { name: 'Quick click model' })
  await select.click()
  // Signed in to OpenCode: found without a key. No Cloudflare account yet.
  await expect(page.getByRole('option', { name: 'OpenCode Go · connected' })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Cloudflare (Clef)', exact: true })).toBeVisible()
  await page.getByRole('option', { name: 'Quickest connected' }).click()
  await expect(page.getByText('Now: OpenCode Go.')).toBeVisible()
  await select.click()
  await page.getByRole('option', { name: 'Cloudflare (Clef)', exact: true }).click()
  await page.getByLabel('Cloudflare account ID').fill('0123456789abcdef0123456789abcdef')
  await page.getByLabel('Cloudflare (Clef) key').fill('test-key')
  await page.getByLabel('Cloudflare (Clef) key').blur()
  await expect(page.getByLabel('Cloudflare (Clef) key')).toHaveValue('')
  await select.click()
  await expect(page.getByRole('option', { name: 'Cloudflare (Clef) · connected' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expectNoSeriousAxeViolations(page, 'decision model selector')
  expect(errors).toEqual([])
})

test('onboarding completes into the session', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/studio.html')
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-nav-advanced').click()
  await page.getByRole('button', { name: 'Set up again' }).click()
  await expect(page.getByRole('heading', { name: 'Set up Freedive' })).toBeVisible()
  await page.waitForTimeout(500)
  await expectNoSeriousAxeViolations(page, 'onboarding')
  await page.screenshot({ path: resolve(SHOTS, 'onboarding-light-1440.png') })
  await page.getByTestId('onboarding-start').click()
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do' })).toBeVisible()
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
  const panel = page.locator('.studio-panel-slot .fl')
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

test('activity: what was done by itself, what was allowed, the details, and asking again', async ({ page }) => {
  const errors = trackErrors(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/studio.html?scenario=activity&locale=en&theme=light')
  await page.getByTestId('nav-activity').click()
  const rows = page.getByTestId('run-row')
  await expect(rows).toHaveCount(6)
  await expect(page.getByRole('heading', { name: /^Today/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Yesterday/ })).toBeVisible()
  await page.getByTestId('runs-allowed').click()
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('You allowed')
  await page.getByTestId('runs-all').click()
  await page.getByTestId('runs-search').fill('ledger mail')
  await expect(rows).toHaveCount(2)
  await rows.first().getByRole('button').first().click()
  const details = page.getByTestId('run-details')
  await expect(details).toContainText('Type 34 characters')
  await expect(details).toContainText('No step had to ask you.')
  await page.waitForTimeout(300)
  await page.screenshot({ path: resolve(SHOTS, 'activity-light-1440.png') })
  await expectNoSeriousAxeViolations(page, 'activity')
  await page.getByTestId('run-forget').click()
  await expect(details).toHaveCount(0)
  await expect(rows).toHaveCount(1)
  // A failed one goes back into the box, and does not run by itself.
  await rows.first().getByRole('button', { name: /^Ask again/ }).click()
  await expect(page.locator('.composer textarea')).toHaveValue(/Harbor Packaging/)
  await expect(page.getByTestId('stop-button')).toHaveCount(0)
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
  ['settings-language-ko-light', '?screen=settings&locale=ko&theme=light', 1440, 900, 'settings-nav-general'],
  ['settings-language-hi-light', '?screen=settings&locale=hi&theme=light', 1440, 900, 'settings-nav-general']
]

test('a question is answered by its number or by a click, and the details say where the time went', async ({ page }) => {
  const errors = trackErrors(page)
  await page.setViewportSize({ width: 1120, height: 760 })
  await page.goto('/studio.html?scenario=done-asked&locale=en&theme=light')
  const card = page.getByTestId('decision-card')
  await expect(card.getByRole('button')).toHaveCount(3)
  await expect(page.locator('.session-header, header').first()).toContainText('Needs you')
  await expectNoSeriousAxeViolations(page, 'decision card')
  await page.screenshot({ path: resolve(SHOTS, 'session-question-light-1120.png') })
  await card.getByTestId('answer-other').click()
  await expect(page.getByTestId('composer-input')).toBeFocused()
  await card.getByRole('button', { name: 'Personal account' }).click()
  await expect(page.getByTestId('timeline-user').last()).toContainText('Personal account')
  await expect(card).toHaveCount(0)
  await page.goto('/studio.html?scenario=activity&locale=en&theme=light')
  await page.getByTestId('nav-activity').click()
  await page.getByTestId('run-row').first().getByRole('button').first().click()
  await expect(page.getByTestId('run-time')).toContainText('Looking and thinking')
  await expectNoSeriousAxeViolations(page, 'run time')
  await page.screenshot({ path: resolve(SHOTS, 'activity-time-light-1120.png') })
  expect(errors).toEqual([])
})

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
  await expect(page.getByRole('heading', { name: 'Tell Freedive what to do' })).toBeVisible()
  await page.waitForTimeout(900)
  await expectNoSeriousAxeViolations(page, 'session hero (dark)')
  expect(errors).toEqual([])
})
