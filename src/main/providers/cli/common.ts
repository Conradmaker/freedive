import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { maskSecrets } from '../../core/event-log'

/** Run fn inside a 0700 temporary directory that is always removed afterwards. */
export async function withTempDir<T>(
  prefix: string,
  fn: (dir: string) => Promise<T>
): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  try {
    return await fn(dir)
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      // best effort cleanup
    }
  }
}

/** Write a private (0600) file inside the given directory. */
export function writePrivateFile(dir: string, name: string, content: string | Buffer): string {
  const path = join(dir, name)
  writeFileSync(path, content, { mode: 0o600 })
  return path
}

/** Trim and mask CLI stderr before it can reach an error message or a log. */
export function sanitizeCliError(output: string, maxLength = 400): string {
  const flattened = output.replace(/\s+/g, ' ').trim()
  return maskSecrets(flattened.length > maxLength ? `${flattened.slice(0, maxLength)}…` : flattened)
}

/** Collect every string field that may hold the final response from a CLI JSON payload. */
export function collectResponseTexts(value: unknown, depth = 0, out: string[] = []): string[] {
  if (depth > 5 || value === null || value === undefined) return out
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('```')) {
      out.push(trimmed)
    }
    return out
  }
  if (Array.isArray(value)) {
    for (const item of value) collectResponseTexts(item, depth + 1, out)
    return out
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    const preferred = ['structured_output', 'structuredOutput', 'result', 'response', 'text', 'message', 'content', 'output', 'final']
    for (const key of preferred) {
      if (key in record) collectResponseTexts(record[key], depth + 1, out)
    }
  }
  return out
}

/** Find a parsed object that already looks like an action plan. */
export function findPlanObject(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined || typeof value !== 'object') return undefined
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findPlanObject(item, depth + 1)
      if (found !== undefined) return found
    }
    return undefined
  }
  const record = value as Record<string, unknown>
  if (Array.isArray(record['actions'])) return record
  for (const key of ['structured_output', 'structuredOutput', 'result', 'response', 'message', 'content', 'output', 'item']) {
    if (key in record) {
      const found = findPlanObject(record[key], depth + 1)
      if (found !== undefined) return found
    }
  }
  return undefined
}

/** Parse stdout that may be plain JSON, JSONL or prose; returns parsed values in order. */
/**
 * Token usage from the CLI's final event (codex `turn.completed`, claude `result`):
 * the last top-level `usage` with numeric `input_tokens`/`output_tokens`.
 */
export function cliUsage(stdout: string): { inputTokens: number; outputTokens: number } | undefined {
  let found: { inputTokens: number; outputTokens: number } | undefined
  for (const event of parseJsonLines(stdout)) {
    const usage = (event as { usage?: { input_tokens?: unknown; output_tokens?: unknown } } | null)?.usage
    if (typeof usage?.input_tokens === 'number' && typeof usage.output_tokens === 'number') {
      found = { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens }
    }
  }
  return found
}

/** Read stdout as it arrives: `onValue` gets each complete JSON line that mentions `marker`. */
export function jsonLineReader(marker: string, onValue: (value: unknown) => void): (chunk: string) => void {
  let pending = ''
  return (chunk) => {
    const lines = (pending + chunk).split('\n')
    pending = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.includes(marker)) continue
      try {
        onValue(JSON.parse(line))
      } catch {
        // not a complete JSON line
      }
    }
  }
}

export function parseJsonLines(stdout: string): unknown[] {
  const trimmed = stdout.trim()
  if (!trimmed) return []
  try {
    const whole = JSON.parse(trimmed) as unknown
    return Array.isArray(whole) ? whole : [whole]
  } catch {
    // try JSONL
  }
  const values: unknown[] = []
  for (const line of trimmed.split('\n')) {
    const candidate = line.trim()
    if (!candidate.startsWith('{') && !candidate.startsWith('[')) continue
    try {
      values.push(JSON.parse(candidate))
    } catch {
      // skip non-JSON log lines
    }
  }
  return values
}

/** Windows keeps the folder of a process that is still ending: that must not cost its answer, so it is tried again a little later. */
export function dropTempDir(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    setTimeout(() => {
      try {
        rmSync(dir, { recursive: true, force: true })
      } catch {
        // The system clears its temporary folder itself.
      }
    }, 3000).unref()
  }
}
