import { execFile } from 'node:child_process'

export interface ClipboardPasteDeps {
  /** Null when it cannot be put back as it was: a picture, a file or formatted text is on it. */
  readClipboard(): Promise<string | null>
  /** Keeps all of what is on it and gives back how to put it back; null when some of it would be lost. */
  keepClipboard?(): Promise<(() => Promise<boolean>) | null>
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

/** A drawing is only ever pasted: typed into a design app, its letters are shortcuts. */
export const isDrawing = (text: string): boolean => /^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text)

/**
 * Rows, columns, paragraphs and drawings go in whole: typed, a line break sends the first line of a chat message, and a table
 * goes in key by key (36 cells: 40 s, TASK-85).
 */
export const goesInWhole = (text: string): boolean => !hasControlChar(text) && (isDrawing(text) || /[^\s][\t\r\n]+[^\s]/.test(text))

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
 * 1. Saves the current clipboard. What cannot be put back (a picture, a file, formatted text) is left alone: false, type it.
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
  const putBack = saved !== null ? () => deps.writeClipboard(saved) : await deps.keepClipboard?.().catch(() => null)
  if (!putBack) return false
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
    const current = await deps.readClipboard().catch(() => null)
    if (current === text) await putBack().catch(() => undefined)
  }
}

/** Without a language pbcopy drops Korean without a word (measured 2026-12-23). */
const UTF8_ENV = { ...process.env, LC_CTYPE: 'UTF-8' }

function runClipboardRead(cmd: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 600, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024, env: UTF8_ENV }, (err, stdout) => {
      resolve(err ? null : stdout)
    })
  })
}

function runClipboardWrite(cmd: string, args: string[], text: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = execFile(cmd, args, { timeout: 600, env: UTF8_ENV }, (err) => {
      resolve(!err)
    })
    child.stdin?.end(text, 'utf8')
  })
}

interface ElectronClipboard {
  readText(): string
  writeText(text: string): void
  availableFormats(): string[]
  readHTML?(): string
  readRTF?(): string
  readImage?(): { isEmpty(): boolean }
  write?(data: { text?: string; html?: string; rtf?: string; image?: unknown }): void
}

const KEEPS = new Set(['text/plain', 'text/html', 'text/rtf', 'image/png'])
/** Formatted text and a picture can be put back whole; a copied file, or an app's own format, cannot. */
export function keepAll(clipboard: ElectronClipboard): (() => Promise<boolean>) | null {
  const formats = clipboard.availableFormats()
  if (!clipboard.write || !formats.every((format) => KEEPS.has(format))) return null
  const image = formats.includes('image/png') ? clipboard.readImage?.() : undefined
  const data = {
    ...(formats.includes('text/plain') ? { text: clipboard.readText() } : {}),
    ...(formats.includes('text/html') && clipboard.readHTML ? { html: clipboard.readHTML() } : {}),
    ...(formats.includes('text/rtf') && clipboard.readRTF ? { rtf: clipboard.readRTF() } : {}),
    ...(image && !image.isEmpty() ? { image } : {})
  }
  return async () => {
    clipboard.write!(data)
    return true
  }
}

/** The clipboard's plain text; null when there is more on it than that, which writing it back would lose. */
export function plainTextOf(clipboard: ElectronClipboard): string | null {
  return clipboard.availableFormats().every((format) => format === 'text/plain') ? clipboard.readText() : null
}

function readElectronClipboard(): ElectronClipboard | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { clipboard?: ElectronClipboard }
    return electron?.clipboard ?? null
  } catch {
    return null
  }
}

/**
 * Cross-platform clipboard adapter: prefers Electron's in-process `clipboard`
 * (~0.5ms on macOS, Windows, and Linux), with OS CLI fallbacks outside Electron.
 */
export function createClipboardDeps(
  platform: NodeJS.Platform,
  pressPaste: () => Promise<void>,
  delayFn: (ms: number, signal?: AbortSignal) => Promise<void>
): ClipboardPasteDeps {
  return {
    readClipboard: async () => {
      const cb = readElectronClipboard()
      if (cb) return plainTextOf(cb)
      // It says nothing for a picture and for an empty clipboard alike.
      if (platform === 'darwin') return (await runClipboardRead('/usr/bin/pbpaste', [])) || null
      if (platform === 'win32') {
        return runClipboardRead('powershell.exe', ['-NoProfile', '-Command', 'Get-Clipboard -Raw'])
      }
      return (
        (await runClipboardRead('xclip', ['-selection', 'clipboard', '-o'])) ??
        (await runClipboardRead('xsel', ['--clipboard', '--output'])) ??
        (await runClipboardRead('wl-paste', ['--no-newline']))
      )
    },
    keepClipboard: async () => {
      const cb = readElectronClipboard()
      return cb ? keepAll(cb) : null
    },
    writeClipboard: async (text) => {
      const cb = readElectronClipboard()
      if (cb) {
        cb.writeText(text)
        return true
      }
      if (platform === 'darwin') return runClipboardWrite('/usr/bin/pbcopy', [], text)
      if (platform === 'win32') {
        return runClipboardWrite(
          'powershell.exe',
          ['-NoProfile', '-Command', '$input | Set-Clipboard'],
          text
        )
      }
      return (
        (await runClipboardWrite('xclip', ['-selection', 'clipboard', '-i'], text)) ||
        (await runClipboardWrite('xsel', ['--clipboard', '--input'], text)) ||
        (await runClipboardWrite('wl-copy', [], text))
      )
    },
    pressPaste,
    delay: delayFn
  }
}

/**
 * macOS clipboard adapter: uses Electron's `clipboard` when running inside Electron
 * (~0.5ms in-process), falling back to `/usr/bin/pbpaste` and `/usr/bin/pbcopy`.
 */
export function createMacOsClipboardDeps(
  pressPaste: () => Promise<void>,
  delayFn: (ms: number, signal?: AbortSignal) => Promise<void>
): ClipboardPasteDeps {
  return createClipboardDeps('darwin', pressPaste, delayFn)
}
