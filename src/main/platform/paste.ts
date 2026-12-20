import { execFile } from 'node:child_process'

export interface ClipboardPasteDeps {
  readClipboard(): Promise<string | null>
  writeClipboard(text: string): Promise<boolean>
  pressPaste(): Promise<void>
  delay(ms: number, signal?: AbortSignal): Promise<void>
}

export interface ClipboardPasteOptions {
  /** Minimum character length to prefer clipboard paste over per-chunk Unicode typing. */
  minLength?: number
  /** Allow multiline strings (default false: multiline paste stays explicit or chunked). */
  allowMultiline?: boolean
  /** How long to wait after Cmd+V before checking & restoring the original clipboard. */
  settleMs?: number
  signal?: AbortSignal
}

const DEFAULT_MIN_PASTE_LEN = 40
const DEFAULT_SETTLE_MS = 120

/** Reject ASCII control characters other than tab/newline/CR. */
function hasControlChar(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) return true
  }
  return false
}

/**
 * True when typing `text` is faster and cleaner via non-destructive clipboard paste
 * than chunked synthetic keyboard events (Opensky `app/paste.js`).
 */
export function shouldUseClipboardPaste(text: string, options: ClipboardPasteOptions = {}): boolean {
  const minLength = options.minLength ?? DEFAULT_MIN_PASTE_LEN
  if (text.length < minLength) return false
  if (hasControlChar(text)) return false
  if (!options.allowMultiline && /[\r\n]/.test(text)) return false
  return true
}

/**
 * Pastes `text` while preserving the user's clipboard:
 * 1. Saves current plain-text clipboard contents.
 * 2. Writes `text` and invokes paste (`Cmd+V` / `Ctrl+V`).
 * 3. Waits for the target app to consume the pasteboard.
 * 4. Restores the saved clipboard ONLY if the clipboard still equals `text`
 *    (so if the user copied something else concurrently, we never clobber it).
 */
export async function pastePreservingClipboard(
  text: string,
  deps: ClipboardPasteDeps,
  options: ClipboardPasteOptions = {}
): Promise<boolean> {
  const saved = await deps.readClipboard().catch(() => null)
  const wrote = await deps.writeClipboard(text).catch(() => false)
  if (!wrote) return false
  try {
    await deps.pressPaste()
    await deps.delay(options.settleMs ?? DEFAULT_SETTLE_MS, options.signal)
    return true
  } catch {
    return false
  } finally {
    // Only restore if nobody replaced the clipboard while we pasted.
    if (saved !== null) {
      const current = await deps.readClipboard().catch(() => null)
      if (current === text) {
        await deps.writeClipboard(saved).catch(() => undefined)
      }
    }
  }
}

function runPbPaste(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('/usr/bin/pbpaste', [], { timeout: 500, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
      resolve(err ? null : stdout)
    })
  })
}

function runPbCopy(text: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = execFile('/usr/bin/pbcopy', [], { timeout: 500 }, (err) => {
      resolve(!err)
    })
    child.stdin?.end(text, 'utf8')
  })
}

/**
 * macOS clipboard adapter: uses Electron's `clipboard` when running inside Electron
 * (~0.5ms in-process), falling back to `/usr/bin/pbpaste` and `/usr/bin/pbcopy`.
 */
export function createMacOsClipboardDeps(
  pressPaste: () => Promise<void>,
  delayFn: (ms: number, signal?: AbortSignal) => Promise<void>
): ClipboardPasteDeps {
  const electronClipboard = (): { readText(): string; writeText(t: string): void } | null => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const electron = require('electron') as { clipboard?: { readText(): string; writeText(t: string): void } }
      return electron?.clipboard ?? null
    } catch {
      return null
    }
  }

  return {
    readClipboard: async () => {
      const cb = electronClipboard()
      if (cb) return cb.readText()
      return runPbPaste()
    },
    writeClipboard: async (text) => {
      const cb = electronClipboard()
      if (cb) {
        cb.writeText(text)
        return true
      }
      return runPbCopy(text)
    },
    pressPaste,
    delay: delayFn
  }
}
