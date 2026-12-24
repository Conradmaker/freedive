import { expect, test, type Page } from '@playwright/test'

/**
 * Every screen in every language at the desktop sizes the window can have (the smallest is 1000×660), one page load per
 * screen: nothing is cut, nothing leaves the window, and no two controls lie on each other.
 */
const SIZES = [[1000, 660], [1120, 700], [1239, 800], [1240, 800], [1440, 900], [1728, 1117], [2560, 1440]] as const
const LANGUAGES = ['en', 'ko', 'ja', 'zh', 'hi'] as const
const SETTINGS = ['general', 'speed', 'voice', 'safety', 'privacy', 'shortcuts', 'advanced'] as const

const SCREENS: Array<{ name: string; query: string; open?: string; settle?: number }> = [
  { name: 'start', query: '' },
  { name: 'approval', query: 'scenario=approval', settle: 1800 },
  { name: 'long request', query: 'scenario=long', settle: 1500 },
  { name: 'done', query: 'scenario=complete', settle: 2500 },
  { name: 'question', query: 'scenario=done-asked', settle: 1500 },
  { name: 'error', query: 'scenario=error', settle: 1500 },
  { name: 'activity', query: 'scenario=activity&screen=activity' },
  { name: 'models', query: 'scenario=connected&screen=providers' },
  { name: 'recommended', query: 'scenario=connected&screen=recommended' },
  { name: 'recommended, nothing connected', query: 'screen=recommended' },
  { name: 'doctor', query: 'screen=doctor', settle: 1200 },
  ...SETTINGS.map((id) => ({ name: `settings ${id}`, query: 'scenario=connected&screen=settings', open: `settings-nav-${id}` }))
]

/** Runs in the page: what is wrong with it as it stands, in words. */
const FAULTS = `(() => {
  const found = []
  const say = (el) => \`\${el.tagName.toLowerCase()}.\${String(el.getAttribute('class') ?? '').split(/\\s+/)[0]} "\${(el.textContent ?? '').trim().slice(0, 40)}"\`
  const root = document.documentElement
  if (root.scrollWidth > innerWidth) found.push(\`the page is \${root.scrollWidth - innerWidth}px wider than the window\`)
  // Read out, not seen: clipped to one pixel by what it is in.
  const onlyHeard = (el) => { for (let up = el.parentElement; up; up = up.parentElement) if (up.offsetWidth <= 1 && getComputedStyle(up).overflowX === 'hidden') return true; return false }
  const shown = (el) => {
    const box = el.getBoundingClientRect()
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('[aria-hidden="true"], .sr-only, [inert]') && !onlyHeard(el)
  }
  for (const el of document.querySelectorAll('body *')) {
    if (!shown(el)) continue
    const style = getComputedStyle(el)
    const box = el.getBoundingClientRect()
    if (box.right > innerWidth + 1 || box.left < -1) found.push(\`outside the window: \${say(el)}\`)
    const words = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '')
    if (!words || el.matches('textarea, input, select, option')) continue
    // An ellipsis is a choice (the name of a long task, in the sidebar too); words cut with nothing to show for it are not.
    if (style.overflowX !== 'visible' && style.textOverflow !== 'ellipsis' && style.overflowX !== 'auto' && style.overflowX !== 'scroll' && el.scrollWidth > el.clientWidth + 1) found.push(\`cut: \${say(el)}\`)
    if (el.closest('button, [role="tab"], [role="radio"]') && style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && !el.closest('[data-may-shorten], .ui-model, [class*="model"], [class*="crumb"], [class*="run-row"], [class*="act-"], .sidebar')) found.push(\`a control's words are cut: \${say(el)}\`)
  }
  const controls = [...document.querySelectorAll('button, a[href], input, select, textarea, [role="switch"], [role="tab"]')].filter(shown)
  const boxes = controls.map((el) => el.getBoundingClientRect())
  controls.forEach((one, i) => {
    for (let k = i + 1; k < controls.length; k += 1) {
      const [a, b, two] = [boxes[i], boxes[k], controls[k]]
      const over = Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
      if (over > 3 && !one.contains(two) && !two.contains(one) && one.closest('label') !== (two.closest('label') ?? undefined) && one.parentElement !== two.parentElement && getComputedStyle(two).position !== 'absolute' && getComputedStyle(one).position !== 'absolute' && !one.closest('[role="dialog"], [class*="sticky"], header, footer') && !two.closest('[role="dialog"], header, footer')) found.push(\`on each other: \${say(one)} and \${say(two)}\`)
    }
  })
  return [...new Set(found)].slice(0, 8)
})()`

const faults = (page: Page): Promise<string[]> => page.evaluate(FAULTS)

for (const language of LANGUAGES) {
  test(`every screen stands at every desktop size (${language})`, async ({ page }) => {
    test.setTimeout(180_000)
    const wrong: string[] = []
    for (const screen of SCREENS) {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`/studio.html?${screen.query}&locale=${language}&theme=light`)
      if (screen.open) await page.getByTestId(screen.open).click()
      await page.waitForTimeout(screen.settle ?? 700)
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(260)
        for (const fault of await faults(page)) wrong.push(`${screen.name} ${width}×${height}: ${fault}`)
      }
    }
    expect(wrong.join('\n')).toBe('')
  })
}
