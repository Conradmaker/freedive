import type { EgressSummary } from '@shared/events'
import { extractDomains } from './safety-policy'

/** The offline Demo brain runs inside Freedive: nothing it sees leaves the device. */
const OFFLINE = 'demo'

/**
 * Tracks what left this device during a session so the UI can show an
 * "egress ledger": frame counts, audio seconds, text turns and domains per
 * provider. Content itself is never stored.
 */
export class EgressTracker {
  private frames = new Map<string, number>()
  private audioSeconds = new Map<string, number>()
  private textTurns = new Map<string, number>()
  private domains = new Set<string>()
  private tokens = 0
  private inputTokens = 0
  private outputTokens = 0
  private cachedInputTokens = 0
  private startedAt: number

  constructor(startedAt: number) {
    this.startedAt = startedAt
  }

  recordFrame(providerId: string): void {
    if (providerId === OFFLINE) return
    this.frames.set(providerId, (this.frames.get(providerId) ?? 0) + 1)
  }

  recordAudio(providerId: string, seconds: number): void {
    if (seconds <= 0 || providerId === OFFLINE) return
    this.audioSeconds.set(providerId, (this.audioSeconds.get(providerId) ?? 0) + seconds)
  }

  recordText(providerId: string, text: string): void {
    if (providerId === OFFLINE) return
    this.textTurns.set(providerId, (this.textTurns.get(providerId) ?? 0) + 1)
    for (const domain of extractDomains(text)) this.domains.add(domain)
  }

  recordTokens(usage?: { inputTokens?: number; outputTokens?: number; cachedInputTokens?: number }): void {
    const input = usage?.inputTokens ?? 0
    const output = usage?.outputTokens ?? 0
    const cached = usage?.cachedInputTokens ?? 0
    this.inputTokens += input
    this.outputTokens += output
    this.cachedInputTokens += cached
    this.tokens += input + output
  }

  summary(sessionId: string): EgressSummary {
    const sum = (values: Map<string, number>): number =>
      [...values.values()].reduce((acc, value) => acc + value, 0)
    return {
      sessionId,
      framesByProvider: Object.fromEntries(this.frames),
      audioSecondsByProvider: Object.fromEntries(this.audioSeconds),
      textTurnsByProvider: Object.fromEntries(this.textTurns),
      domains: [...this.domains].sort(),
      totalFrames: sum(this.frames),
      totalAudioSeconds: Math.round(sum(this.audioSeconds) * 1000) / 1000,
      totalTextTurns: sum(this.textTurns),
      totalTokens: this.tokens,
      ...(this.inputTokens > 0 ? { totalInputTokens: this.inputTokens } : {}),
      ...(this.outputTokens > 0 ? { totalOutputTokens: this.outputTokens } : {}),
      ...(this.cachedInputTokens > 0 ? { cachedInputTokens: this.cachedInputTokens } : {}),
      startedAt: this.startedAt
    }
  }
}
