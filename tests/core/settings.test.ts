import { describe, expect, it } from 'vitest'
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

  it('exposes a view with the key state and action speed', () => {
    const view = toSettingsView(DEFAULT_SETTINGS, true)
    expect(view.hasApiKey).toBe(true)
    expect(view.actionSpeed).toBe('balanced')
  })

  it('defaults bargeInMode to auto, validates all modes and keeps saved STT consent', () => {
    expect(DEFAULT_SETTINGS.bargeInMode).toBe('auto')
    expect(normalizeSettings({}).settings.bargeInMode).toBe('auto')
    for (const mode of ['auto', 'always', 'off'] as const) {
      const { settings, warnings } = normalizeSettings({ bargeInMode: mode, sttConsent: true })
      expect(settings.bargeInMode).toBe(mode)
      expect(settings.sttConsent).toBe(true)
      expect(warnings).toEqual([])
      expect(toSettingsView(settings, false).bargeInMode).toBe(mode)
      expect(toSettingsView(settings, false).sttConsent).toBe(true)
    }
    const invalid = normalizeSettings({ bargeInMode: 'loud', sttConsent: 'yes' })
    expect(invalid.settings.bargeInMode).toBe('auto')
    expect(invalid.settings.sttConsent).toBeUndefined()
    expect(invalid.warnings.some((w) => w.includes('bargeInMode'))).toBe(true)
    expect(invalid.warnings.some((w) => w.includes('sttConsent'))).toBe(true)
    const updated = applySettingsUpdate(DEFAULT_SETTINGS, { bargeInMode: 'always' })
    expect(updated.settings.bargeInMode).toBe('always')
    expect(applySettingsUpdate(DEFAULT_SETTINGS, { bargeInMode: 'nope' }).settings.bargeInMode).toBe('auto')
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
    // The offline Demo runs inside Freedive, so nothing it sees counts as sent.
    egress.recordFrame('demo')
    egress.recordText('demo', 'https://demo.example')
    egress.recordAudio('openai-realtime', 1.25)
    egress.recordText('openai', 'please open https://Example.com/x')
    egress.recordTokens({ inputTokens: 900, outputTokens: 40 })
    egress.recordTokens(undefined)
    const summary = egress.summary('session-1')
    expect(summary.totalFrames).toBe(2)
    expect(summary.totalAudioSeconds).toBe(1.25)
    expect(summary.totalTextTurns).toBe(1)
    expect(summary.totalTokens).toBe(940)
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
