// Secret-scrubbing extension adapted from Freefall (MIT) — see THIRD_PARTY_NOTICES.md.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import { ENV_KEY_NAMES } from './env-keys'

/** Masking stops at 64 KiB so multi-megabyte blobs cannot stall the event loop. */
export const MASK_SECRETS_MAX_BYTES = 64 * 1024

const SECRET_PATTERNS: RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{8,}/g,
  /sk-or-[A-Za-z0-9_-]{8,}/g,
  /(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g,
  /sk-[A-Za-z0-9_-]{8,}/g,
  /vck_[A-Za-z0-9_-]{16,}/g,
  /AIza[0-9A-Za-z_-]{30,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /gh[pousr]_[A-Za-z0-9]{20,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]{0,4096}?-----END [A-Z ]*PRIVATE KEY-----/g
]

const ENV_SECRET_NAME = /_(API_KEY|KEY|TOKEN|SECRET)$/i
const PROXY_ENV_NAMES = ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'https_proxy', 'http_proxy', 'all_proxy']

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function collectEnvSecrets(env: NodeJS.ProcessEnv): string[] {
  const values = new Set<string>()
  const add = (value: string | undefined): void => {
    if (!value) return
    const trimmed = value.trim()
    // Exact values matter; shorter strings risk redacting ordinary words.
    if (trimmed.length >= 8 && !/^\[redacted\]$/i.test(trimmed)) values.add(trimmed)
  }
  for (const names of Object.values(ENV_KEY_NAMES)) {
    for (const name of names) add(env[name])
  }
  for (const [name, value] of Object.entries(env)) {
    if (ENV_SECRET_NAME.test(name)) add(value)
  }
  // Proxy credentials: mask both the password and the full user:pass pair.
  for (const name of PROXY_ENV_NAMES) {
    const raw = env[name]
    if (!raw) continue
    try {
      const url = new URL(raw)
      if (url.password) values.add(url.password)
      if (url.username && url.password) values.add(`${url.username}:${url.password}`)
    } catch {
      // ignore malformed proxy URLs
    }
  }
  // Longest first so a full secret is not partially masked by a shorter one.
  return [...values].sort((a, b) => b.length - a.length)
}

/** Mask credential-like strings in any string value (TASK-26 §6.1 P1-6). */
export function maskSecrets(text: string, env: NodeJS.ProcessEnv = process.env): string {
  let output = text.length > MASK_SECRETS_MAX_BYTES ? text.slice(0, MASK_SECRETS_MAX_BYTES) : text
  for (const secret of collectEnvSecrets(env)) {
    output = output.replace(new RegExp(escapeRegExp(secret), 'g'), '[redacted]')
  }
  // URL userinfo (scheme://user:pass@host → scheme://[redacted]@host). Guarded
  // by a literal check: the scheme pattern is quadratic on long scheme-less text.
  if (output.includes('://')) {
    output = output.replace(/([a-z][a-z0-9+.-]{0,15}:\/\/)[^\s/@]+@/gi, '$1[redacted]@')
  }
  // Authorization headers and standalone Bearer/Basic tokens
  output = output.replace(
    /(authorization["']?\s*[:=]\s*["']?)(?:(?:bearer|basic|token)\s+)?[A-Za-z0-9._~+/=-]{8,}/gi,
    '$1[redacted]'
  )
  output = output.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redacted]')
  // Query-string credentials (?key=, &api_key=, &token=, &secret=)
  output = output.replace(
    /(^|[?&])(api_key|apikey|access_token|key|token|secret)=([^&#\s"']+)/gi,
    '$1$2=[redacted]'
  )
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, '[redacted]')
  }
  return output
}

/** The approval card's line that quotes typed text. */
export const JUST_TYPED = 'Just typed: '
export const JUST_TYPED_KEY = 'hud.previewJustTyped'

/**
 * The event log never stores frames, audio or keystrokes. Typed text is
 * reduced to its length and key combos are described generically.
 */
export function redactActionForLog(action: Action): Action {
  switch (action.type) {
    case 'type':
      return { type: 'type', text: `[redacted ${action.text.length} chars]` }
    case 'key':
      return { type: 'key', keys: [`[${action.keys.length} keys]`] }
    case 'annotate':
      return action
    default:
      return action
  }
}

function redactValue(value: unknown): unknown {
  if (typeof value === 'string') return maskSecrets(value)
  if (Array.isArray(value)) return value.map(redactValue)
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      output[key] = redactValue(entry)
    }
    return output
  }
  return value
}

/** Redact sensitive fields from an engine event before it is logged. */
export function sanitizeEventForLog(event: EngineEvent): EngineEvent {
  if (event.type === 'action') {
    return {
      ...event,
      action: redactActionForLog(event.action),
      detail: event.detail ? maskSecrets(event.detail) : undefined
    }
  }
  if (event.type === 'transcript') {
    return { ...event, text: maskSecrets(event.text) }
  }
  if (event.type === 'approval.request') {
    // The card shows a strip of the screen; no picture of the screen is ever stored.
    const { targetCrop: _picture, ...request } = event.request
    return {
      ...event,
      request: {
        ...request,
        action: redactActionForLog(event.request.action),
        // The Send card quotes what was typed; the log, like for every keystroke, does not.
        preview: event.request.preview.map((entry) => (entry.startsWith(JUST_TYPED) ? `${JUST_TYPED}[redacted]` : maskSecrets(entry))),
        ...(event.request.previewKeys
          ? {
              previewKeys: event.request.previewKeys.map((entry) =>
                entry.key === JUST_TYPED_KEY ? { key: entry.key, params: { text: '[redacted]' } } : entry
              )
            }
          : {})
      }
    }
  }
  if (event.type === 'error') {
    return { ...event, message: maskSecrets(event.message) }
  }
  if (event.type === 'transcript.partial') {
    // Partial transcripts are provisional UI state; the log keeps only the
    // length so a discarded partial never becomes a stored utterance.
    return { ...event, text: `[partial ${event.text.length} chars]` }
  }
  if (event.type === 'progress') {
    // The model's words about the user's own task: shown while it runs, never stored.
    return { ...event, left: event.left ? `[left ${event.left.length} chars]` : '' }
  }
  if (event.type === 'session.queue') {
    // The words stand in their transcript already.
    const length = (text: string): string => `[${text.length} chars]`
    return { ...event, waiting: event.waiting.map(length), ...(event.begins === undefined ? {} : { begins: length(event.begins) }) }
  }
  if (event.type === 'session.steer') {
    return { ...event, text: `[steer ${event.text.length} chars]` }
  }
  if (event.type === 'decision.detail') {
    // Already content-free by construction; mask defensively in case a
    // future backend puts free text into target.
    return {
      ...event,
      target: event.target ? maskSecrets(event.target) : null,
      backend: maskSecrets(event.backend)
    }
  }
  return redactValue(event) as EngineEvent
}

export interface ParsedJsonl {
  records: unknown[]
  corruptLines: number[]
}

/**
 * Tolerantly parse JSONL: a partial or corrupted line (for example from an
 * interrupted write) is skipped and reported, never thrown.
 */
export function parseJsonl(content: string): ParsedJsonl {
  const records: unknown[] = []
  const corruptLines: number[] = []
  const lines = content.split('\n')
  lines.forEach((line, index) => {
    if (line.trim().length === 0) return
    try {
      records.push(JSON.parse(line))
    } catch {
      corruptLines.push(index + 1)
    }
  })
  return { records, corruptLines }
}

/** Past this size the log moves to `<file>.1` (replacing the older one), so it stays under about twice this. */
export const EVENT_LOG_MAX_BYTES = 5 * 1024 * 1024

/** Until 2026-12-23 an approval's picture of the screen went into the log with it: take out what is left of those. */
function dropPictures(path: string): void {
  if (!existsSync(path)) return
  const text = readFileSync(path, 'utf8')
  if (text.includes('"targetCrop":{')) writeFileSync(path, text.replace(/,"targetCrop":\{[^{}]*\}/g, ''), { encoding: 'utf8', mode: 0o600 })
}

export class EventLog {
  private appends = 0

  constructor(
    readonly filePath: string,
    private readonly maxBytes = EVENT_LOG_MAX_BYTES
  ) {}

  /** Runs on the first append and every 100th after it: makes the folder and rolls a full log over. */
  private prepare(): void {
    mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 })
    if (existsSync(this.filePath) && statSync(this.filePath).size >= this.maxBytes) {
      renameSync(this.filePath, `${this.filePath}.1`)
    }
    if (this.appends === 1) for (const path of [this.filePath, `${this.filePath}.1`]) dropPictures(path)
  }

  append(event: EngineEvent): void {
    try {
      if (this.appends++ % 100 === 0) this.prepare()
      const line = `${JSON.stringify({ v: 1, ...sanitizeEventForLog(event), recordedAt: Date.now() })}\n`
      appendFileSync(this.filePath, line, { encoding: 'utf8', mode: 0o600 })
    } catch {
      // Logging must never break the engine.
    }
  }

  /** Settings › Privacy › Clear history. */
  clear(): void {
    rmSync(this.filePath, { force: true })
    rmSync(`${this.filePath}.1`, { force: true })
  }

  readAll(): ParsedJsonl {
    if (!existsSync(this.filePath)) return { records: [], corruptLines: [] }
    return parseJsonl(readFileSync(this.filePath, 'utf8'))
  }
}
