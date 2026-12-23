/**
 * Typed (or spoken) commands for Freedive's separate browser window (Opensky `browser-commands.js`, MIT, see
 * THIRD_PARTY_NOTICES.md):
 *
 *   open browser https://example.org/      browser click Find
 *   browser type Search = ferry tickets     browser select Sort = Most recent
 *   browser in May > click Edit             close browser
 *
 * Every text that starts like one is kept here, even a malformed one: a typo or a missing window must never send
 * a page address or what is typed into a field to a model. "open browser" alone still opens the user's browser app.
 */

export type BrowserStep =
  | { action: 'click'; name: string; scope?: string }
  | { action: 'type' | 'select'; name: string; text: string; scope?: string }

export type BrowserCommand = { action: 'open'; url: string } | { action: 'close' } | { action: 'invalid' } | BrowserStep

/** The https address a browser window may open, normalised; null for any other scheme, a user name or odd text. */
export function browserURL(raw: unknown): string | null {
  if (
    typeof raw !== 'string' ||
    raw.length > 4096 ||
    /[\s\\\p{Cc}\p{Cf}]/u.test(raw) ||
    !/^https:\/\/[^/?#]+/i.test(raw) ||
    /^https:\/\/[^/?#]*@/i.test(raw)
  ) {
    return null
  }
  try {
    const url = new URL(raw)
    if (url.protocol === 'https:' && url.hostname && !url.username && !url.password) return url.href
  } catch {
    // Not an address.
  }
  return null
}

export function sameOrigin(raw: string, origin: string): boolean {
  const url = browserURL(raw)
  return Boolean(url) && new URL(url!).origin === origin
}

/** A control or group name as said, or '' when it is not one (too long, control characters, looks like a secret). */
export function cleanName(name: unknown): string {
  return typeof name === 'string' &&
    name.length <= 96 &&
    !/[\p{Cc}\p{Cf}]/u.test(name) &&
    !/\b(?:sk-|gh[pousr]_|xox[baprs]-|bearer\b|otp\b)/iu.test(name) &&
    !/(?:@|:\/\/|www\.|\b(?:password|passcode|secret|token|api[ _-]?key|verification code)\b|[\w-]{26}|(?:\d[ -]?){6})/iu.test(name)
    ? name.trim().replace(/\s+/gu, ' ')
    : ''
}

const PREFIX = /^(?:(?:(?:hey|ok(?:ay)?)[,\s]+)?freedive[,\s]+|please[,\s]+|(?:can|could|would|will)\s+you\s+)+/i

/** The browser command in `input`, `{ action: 'invalid' }` for a malformed one, undefined when it is not one. */
export function browserCommand(input: string): BrowserCommand | undefined {
  const raw = input.trimStart().replace(PREFIX, '')
  const value = raw.trimEnd()
  // The older launcher: "open browser", "open browser app", "open browser, please".
  if (/^open\s+browser(?:\s+app)?(?:,?\s+please)?[.!?]*$/i.test(value)) return undefined
  if (!/^(?:(?:open|close)\s+)?browser\b/i.test(value)) return undefined
  const invalid: BrowserCommand = { action: 'invalid' }
  if (/^close\s+browser[.!]?$/i.test(value)) return { action: 'close' }
  const open = /^open\s+browser\s+(.+)$/iu.exec(value)
  if (open) {
    const url = browserURL(open[1]!.replace(/[.!]$/, ''))
    return url ? { action: 'open', url } : invalid
  }
  // Only an explicit "in X >" scopes the search: "Sign in" and typed text with ">" keep their meaning.
  const scoped = /^browser\s+in\s+([^>]+)>\s*(.+)$/isu.exec(raw)
  const scope = scoped ? cleanName(scoped[1]) : undefined
  if (scoped && !scope) return invalid
  const command = scoped ? scoped[2]! : raw.replace(/^browser\s+/i, '')
  const context = scope ? { scope } : {}
  const click = /^click\s+(.+)$/iu.exec(command.trimEnd())
  if (click) {
    const name = cleanName(click[1]!.replace(/[.!]$/, ''))
    return name ? { action: 'click', name, ...context } : invalid
  }
  const field = /^(type|select)\s+([^=]+)=(?: )?([\s\S]+)$/iu.exec(command)
  if (field) {
    const name = cleanName(field[2])
    const action = field[1]!.toLowerCase() as 'type' | 'select'
    const text = action === 'select' ? cleanName(field[3]) : field[3]!
    if (name && text.trim() && text.length <= 5000 && !/[\0\r]/.test(text)) return { action, name, text, ...context }
  }
  return invalid
}

const MESSAGES: Record<string, string> = {
  missing: 'Open a site first: type “open browser” and its https:// address.',
  open: 'A browser window is already open. Type “close browser” first.',
  ambiguous: 'Keep one matching control in view and check its name.',
  changed: 'The page changed. Check the control and try again.',
  unconfirmed: 'Freedive could not confirm the change. Check the page before going on.',
  refused: 'Check the browser command: one site, one visible control by its name.',
  load: 'Could not open this page. Check the site’s final https:// address.',
  cancelled: 'Cancelled.',
  unavailable: 'The browser window is not available here.'
}

/** A fixed message for an error code: nothing from the page or the command is echoed. */
export function browserMessage(code: unknown): string {
  return typeof code === 'string' && Object.hasOwn(MESSAGES, code) ? MESSAGES[code]! : MESSAGES['refused']!
}
