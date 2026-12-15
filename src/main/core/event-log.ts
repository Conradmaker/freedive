import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'

const SECRET_PATTERNS: RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{8,}/g,
  /sk-[A-Za-z0-9_-]{12,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /gh[pousr]_[A-Za-z0-9]{20,}/g,
  /Bearer\s+[A-Za-z0-9._-]{8,}/gi
]

/** Mask credential-like strings in any string value. */
export function maskSecrets(text: string): string {
  let output = text
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, '[redacted]')
  }
  return output
}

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
    return {
      ...event,
      request: {
        ...event.request,
        action: redactActionForLog(event.request.action),
        preview: event.request.preview.map(maskSecrets)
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

export class EventLog {
  private ensured = false

  constructor(readonly filePath: string) {}

  private ensureDir(): void {
    if (this.ensured) return
    mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 })
    this.ensured = true
  }

  append(event: EngineEvent): void {
    try {
      this.ensureDir()
      const line = `${JSON.stringify({ v: 1, ...sanitizeEventForLog(event), recordedAt: Date.now() })}\n`
      appendFileSync(this.filePath, line, { encoding: 'utf8', mode: 0o600 })
    } catch {
      // Logging must never break the engine.
    }
  }

  readAll(): ParsedJsonl {
    if (!existsSync(this.filePath)) return { records: [], corruptLines: [] }
    return parseJsonl(readFileSync(this.filePath, 'utf8'))
  }
}
