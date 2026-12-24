/** What a page says, for a page read without being shown (`page-read.ts`). */
export interface PageText {
  title: string
  text: string
  /** What can be pressed there, by name, so that it can be asked for before the page is opened. */
  buttons?: string[]
  /** It asks to sign in, and Freedive reads as a stranger. */
  locked?: boolean
}

/**
 * Runs in a frame of the page: its main part as text, without menus, footers and side columns. The page is thrown away
 * afterwards, so what is in the way is hidden for good.
 */
export const MAIN_TEXT = `(() => {
  const body = document.body
  if (!body) return { title: document.title, text: '' }
  const said = (el) => (el.innerText ?? '').replace(/\\t+/g, ' | ').replace(/[^\\S\\n]+/g, ' ').replace(/ ?\\n ?/g, '\\n').replace(/\\n{2,}/g, '\\n').trim()
  for (const el of document.querySelectorAll('s, del, strike')) if (/\\d/.test(el.textContent) && el.textContent.length <= 80) el.textContent = '[struck out: ' + el.textContent.trim() + ']'
  const locked = [...document.querySelectorAll('input[type=password]')].some((el) => el.checkVisibility?.() ?? true)
  for (const el of document.querySelectorAll('nav, footer, aside, [role=navigation], [role=contentinfo], [role=complementary], [role=dialog], [aria-modal=true]')) if (!el.closest('article') && !el.querySelector('main, article, h1')) el.style.setProperty('display', 'none', 'important')
  const whole = said(body)
  const main = [...document.querySelectorAll('main, [role=main], article')].map(said).sort((a, b) => b.length - a.length)[0] ?? ''
  const text = main.length >= 200 || main.length >= whole.length * 0.3 ? main : whole
  const buttons = [...new Set([...document.querySelectorAll('button, [role=button], input[type=submit]')].filter((el) => !el.disabled && (el.checkVisibility?.() ?? true)).map((el) => (el.getAttribute('aria-label') || el.innerText || el.value || '').replace(/\\s+/g, ' ').trim()).filter((name) => name.length > 1 && name.length <= 60))].slice(0, 40)
  return { title: document.title, text: text.slice(0, 40000), ...(buttons.length > 0 ? { buttons } : {}), ...(locked && text.length < 800 ? { locked: true } : {}) }
})()`
