import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The last answers of a model that count, and how many it takes before a middle one says anything. */
const REMEMBERED = 9
const ENOUGH = 3

/**
 * How long each model took to answer on this computer, so the model list can say it ("usually 1.2 s").
 * Kept over restarts in `model-speeds.json`: provider and model names with times, nothing else.
 */
export class ModelSpeeds {
  private readonly path: string
  private readonly times = new Map<string, number[]>()

  constructor(private readonly dir: string) {
    this.path = join(dir, 'model-speeds.json')
    try {
      const saved = JSON.parse(readFileSync(this.path, 'utf8')) as Record<string, unknown>
      for (const [key, list] of Object.entries(saved)) {
        if (!Array.isArray(list)) continue
        const good = list.filter((ms): ms is number => typeof ms === 'number' && Number.isFinite(ms) && ms > 0)
        if (good.length > 0) this.times.set(key, good.slice(-REMEMBERED))
      }
    } catch {
      // No file yet, or one that cannot be read: start over.
    }
  }

  /** `model` empty: the provider chose its own default. */
  answered(providerId: string, model: string | undefined, ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return
    const key = `${providerId}/${model ?? ''}`
    this.times.set(key, [...(this.times.get(key) ?? []), Math.round(ms)].slice(-REMEMBERED))
    try {
      mkdirSync(this.dir, { recursive: true })
      writeFileSync(`${this.path}.tmp`, JSON.stringify(Object.fromEntries(this.times)), { mode: 0o600 })
      renameSync(`${this.path}.tmp`, this.path)
    } catch {
      // The times are a hint: a full or read-only disk must not disturb a run.
    }
  }

  /** The middle answer time (ms) per `provider/model`, for those with enough answers. */
  medians(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [key, list] of this.times) {
      if (list.length >= ENOUGH) out[key] = [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!
    }
    return out
  }
}
