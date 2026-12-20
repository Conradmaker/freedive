import type { BudgetLevel, BudgetStats } from '@shared/events'

export interface BudgetLimits {
  maxSessionMs: number
  warnAtPercent: number
  maxFrames?: number
  maxRequests?: number
  maxTokens?: number
}

export interface BudgetStatus {
  level: BudgetLevel
  reason?: string
  stats: BudgetStats
}

/**
 * Tracks session time, frames, model requests, and token usage against configured limits.
 * Time is the primary budget; frame, request, and token caps protect against runaway loops.
 */
export class SessionBudget {
  private frames = 0
  private requests = 0
  private inputTokens = 0
  private outputTokens = 0

  constructor(
    private readonly limits: BudgetLimits,
    private readonly startedAt: number,
    private readonly now: () => number = Date.now
  ) {}

  recordFrame(): void {
    this.frames += 1
  }

  recordRequest(): void {
    this.requests += 1
  }

  recordTokens(usage?: { inputTokens?: number; outputTokens?: number }): void {
    if (!usage) return
    if (typeof usage.inputTokens === 'number' && usage.inputTokens > 0) {
      this.inputTokens += usage.inputTokens
    }
    if (typeof usage.outputTokens === 'number' && usage.outputTokens > 0) {
      this.outputTokens += usage.outputTokens
    }
  }

  stats(): BudgetStats {
    return {
      elapsedMs: Math.max(0, this.now() - this.startedAt),
      frames: this.frames,
      requests: this.requests,
      ...(this.inputTokens > 0 ? { inputTokens: this.inputTokens } : {}),
      ...(this.outputTokens > 0 ? { outputTokens: this.outputTokens } : {})
    }
  }

  evaluate(): BudgetStatus {
    const stats = this.stats()
    const limit = this.limits.maxSessionMs
    if (limit > 0 && stats.elapsedMs >= limit) {
      return {
        level: 'exceeded',
        reason: `Session time budget reached (${Math.round(limit / 60000)} min)`,
        stats
      }
    }
    if (this.limits.maxFrames !== undefined && stats.frames >= this.limits.maxFrames) {
      return { level: 'exceeded', reason: 'Frame budget reached', stats }
    }
    if (this.limits.maxRequests !== undefined && stats.requests >= this.limits.maxRequests) {
      return { level: 'exceeded', reason: 'Request budget reached', stats }
    }
    const totalTokens = this.inputTokens + this.outputTokens
    if (this.limits.maxTokens !== undefined && totalTokens >= this.limits.maxTokens) {
      return { level: 'exceeded', reason: 'Token budget reached', stats }
    }
    const warnRatio = Math.min(1, Math.max(0, this.limits.warnAtPercent / 100))
    if (limit > 0 && stats.elapsedMs >= limit * warnRatio) {
      return {
        level: 'warn',
        reason: `Session has used ${Math.round((stats.elapsedMs / limit) * 100)}% of its time budget`,
        stats
      }
    }
    return { level: 'ok', stats }
  }
}
