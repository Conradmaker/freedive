import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import { assessAction } from '../../src/main/core/risk'
import {
  applySettingsUpdate,
  DEFAULT_SETTINGS,
  normalizeSettings,
  toSettingsView
} from '../../src/main/core/settings'
import { TakeoverDetector } from '../../src/main/core/takeover'
import { EgressTracker } from '../../src/main/core/egress'
import { SessionBudget } from '../../src/main/core/budget'
import { maskSecrets, parseJsonl, redactActionForLog, sanitizeEventForLog } from '../../src/main/core/event-log'

describe('settings schema robustness', () => {
  it('falls back to defaults for invalid fields instead of crashing', () => {
    const { settings, warnings } = normalizeSettings({
      mode: 'warp-speed',
      captureFps: 100,
      approvalMode: 'full-access',
      excludedApps: 'not-an-array',
      unknownKey: true
    })
    expect(settings.mode).toBe(DEFAULT_SETTINGS.mode)
    expect(settings.captureFps).toBe(DEFAULT_SETTINGS.captureFps)
    expect(settings.approvalMode).toBe('full-access')
    expect(settings.excludedApps).toEqual(DEFAULT_SETTINGS.excludedApps)
    expect(warnings.some((w) => w.includes('mode'))).toBe(true)
    expect(warnings.some((w) => w.includes('unknownKey'))).toBe(true)
  })

  it('handles non-object input', () => {
    expect(normalizeSettings(null).settings).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings('broken').settings).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps previous values on invalid updates', () => {
    const { settings, warnings } = applySettingsUpdate(DEFAULT_SETTINGS, {
      actionSpeed: 'ludicrous',
      theme: 'dark'
    })
    expect(settings.actionSpeed).toBe('balanced')
    expect(settings.theme).toBe('dark')
    expect(warnings).toHaveLength(1)
  })

  it('disallows autoListen together with pushToTalk', () => {
    const { settings } = normalizeSettings({ pushToTalk: true, autoListen: true })
    expect(settings.autoListen).toBe(false)
    expect(settings.pushToTalk).toBe(true)
  })

  it('exposes a view without internal alwaysAllowed signatures', () => {
    const view = toSettingsView({ ...DEFAULT_SETTINGS, alwaysAllowed: ['type:5:hello'] }, true)
    expect(view.hasApiKey).toBe(true)
    expect(view.actionSpeed).toBe('balanced')
    expect('alwaysAllowed' in view).toBe(false)
  })
})

describe('takeover detector tolerance', () => {
  it('ignores analog-stick drift within tolerance', () => {
    const detector = new TakeoverDetector({ tolerancePx: 3 })
    detector.anchorAt({ x: 100, y: 100 })
    expect(detector.samplePointer({ x: 101, y: 101, at: 1 })).toBe(false)
    expect(detector.samplePointer({ x: 102.5, y: 100.5, at: 2 })).toBe(false)
    expect(detector.samplePointer({ x: 100, y: 102, at: 3 })).toBe(false)
  })

  it('triggers when the pointer moves beyond tolerance', () => {
    const detector = new TakeoverDetector({ tolerancePx: 3 })
    detector.anchorAt({ x: 100, y: 100 })
    expect(detector.samplePointer({ x: 110, y: 100, at: 1 })).toBe(true)
    expect(detector.isTriggered).toBe(true)
  })

  it('supports hysteresis via consecutive samples', () => {
    const detector = new TakeoverDetector({ tolerancePx: 2, samplesToTrigger: 3 })
    detector.anchorAt({ x: 0, y: 0 })
    expect(detector.samplePointer({ x: 10, y: 0, at: 1 })).toBe(false)
    expect(detector.samplePointer({ x: 0, y: 0, at: 2 })).toBe(false)
    expect(detector.samplePointer({ x: 10, y: 0, at: 3 })).toBe(false)
    expect(detector.samplePointer({ x: 10, y: 0, at: 4 })).toBe(false)
    expect(detector.samplePointer({ x: 10, y: 0, at: 5 })).toBe(true)
  })

  it('treats any key down as immediate takeover', () => {
    const detector = new TakeoverDetector()
    expect(detector.sampleKeys([])).toBe(false)
    expect(detector.sampleKeys(['a'])).toBe(true)
  })
})

describe('egress ledger', () => {
  it('aggregates counts per provider and domains without content', () => {
    const egress = new EgressTracker(1000)
    egress.recordFrame('openai')
    egress.recordFrame('openai')
    egress.recordAudio('openai-realtime', 1.25)
    egress.recordText('openai', 'please open https://Example.com/x')
    const summary = egress.summary('session-1')
    expect(summary.totalFrames).toBe(2)
    expect(summary.totalAudioSeconds).toBe(1.25)
    expect(summary.totalTextTurns).toBe(1)
    expect(summary.domains).toEqual(['example.com'])
    expect(summary.framesByProvider).toEqual({ openai: 2 })
    expect(JSON.stringify(summary)).not.toContain('please open')
  })
})

describe('session budget', () => {
  it('warns at the configured percentage and exceeds at the limit', () => {
    let now = 0
    const budget = new SessionBudget({ maxSessionMs: 1000, warnAtPercent: 80 }, 0, () => now)
    now = 500
    expect(budget.evaluate().level).toBe('ok')
    now = 850
    expect(budget.evaluate().level).toBe('warn')
    now = 1000
    expect(budget.evaluate().level).toBe('exceeded')
  })

  it('enforces frame caps', () => {
    const budget = new SessionBudget({ maxSessionMs: 100000, warnAtPercent: 80, maxFrames: 2 }, 0, () => 0)
    budget.recordFrame()
    expect(budget.evaluate().level).toBe('ok')
    budget.recordFrame()
    const status = budget.evaluate()
    expect(status.level).toBe('exceeded')
    expect(status.reason).toContain('Frame')
  })
})

describe('event log safety', () => {
  it.each<Action>([
    { type: 'type', text: 'sample-private-text' },
    { type: 'key', keys: ['ctrl', 'sample-private-key'] }
  ])('omits $type contents from logged approval previews without changing the UI', (action) => {
    const { risk, preview } = assessAction(action)
    const event: EngineEvent = {
      type: 'approval.request', at: 1,
      request: {
        id: 'a', sessionId: 's', action, risk, preview, reason: 'Confirm', scopes: ['once'],
        createdAt: 1, countdownMs: 100, expiresAt: 101
      }
    }
    expect(JSON.stringify(sanitizeEventForLog(event))).not.toContain('sample-private')
    expect(event.request.preview.join(' ').toLowerCase()).toContain('sample-private')
  })

  it('omits local command text from transcript logs', () => {
    const event = sanitizeEventForLog({
      type: 'transcript', sessionId: 's', role: 'user', text: 'type local example', final: true, localOnly: true, at: 3
    })
    expect(JSON.stringify(event)).not.toContain('local example')
  })

  it('masks credential-like strings', () => {
    expect(maskSecrets('key sk-abcdefghijklmnopqrstuvwxyz123')).toBe('key [redacted]')
    expect(maskSecrets('Authorization: Bearer abcdef12345')).toBe('Authorization: [redacted]')
    expect(maskSecrets('AIzaSyA1234567890abcdefghijklmnopqrstuv')).toBe('[redacted]')
  })

  it('redacts typed text and key combos before logging', () => {
    expect(redactActionForLog({ type: 'type', text: 'my password' })).toEqual({
      type: 'type',
      text: '[redacted 11 chars]'
    })
    expect(redactActionForLog({ type: 'key', keys: ['cmd', 'backspace'] })).toEqual({
      type: 'key',
      keys: ['[2 keys]']
    })
  })

  it('sanitizes transcripts and approval previews', () => {
    const event = sanitizeEventForLog({
      type: 'transcript',
      sessionId: 's',
      role: 'user',
      text: 'my key is sk-abcdefghijklmnopqrstuvwxyz123',
      final: true,
      at: 1
    })
    expect(event.type === 'transcript' && event.text).toBe('my key is [redacted]')
  })

  it('tolerates a partial JSONL line from an interrupted write', () => {
    const content = '{"a":1}\n{"b":2}\n{"broken":\n{"c":3}\n'
    const parsed = parseJsonl(content)
    expect(parsed.records).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }])
    expect(parsed.corruptLines).toEqual([3])
  })
})
