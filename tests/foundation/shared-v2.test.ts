import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS_V2 } from '../../src/shared/settings-v2'
import { deriveProviderHealth, UNKNOWN_LAYERS, type ProviderLayers } from '../../src/shared/provider-status'
import {
  isLocalePreference,
  matchSupportedLocale,
  resolveEffectiveLocale
} from '../../src/shared/locale'

describe('locale resolution (ux-gap §5.5-2)', () => {
  it('saved preference wins over OS and browser', () => {
    expect(resolveEffectiveLocale({ saved: 'ko', osLocale: 'en-US', browserLanguages: ['en'] })).toBe('ko')
  })

  it('auto falls through to the OS locale', () => {
    expect(resolveEffectiveLocale({ saved: 'auto', osLocale: 'ja-JP', browserLanguages: ['ko'] })).toBe('ja')
  })

  it('browser languages are tried in order', () => {
    expect(resolveEffectiveLocale({ browserLanguages: ['fr-FR', 'hi-IN', 'en'] })).toBe('hi')
  })

  it('defaults to en', () => {
    expect(resolveEffectiveLocale({})).toBe('en')
    expect(resolveEffectiveLocale({ saved: 'auto', browserLanguages: ['de'] })).toBe('en')
  })

  it('recognizes preferences and tags', () => {
    expect(isLocalePreference('auto')).toBe(true)
    expect(isLocalePreference('zh')).toBe(true)
    expect(isLocalePreference('xx')).toBe(false)
    expect(matchSupportedLocale('ko-KR')).toBe('ko')
    expect(matchSupportedLocale('pt-BR')).toBeUndefined()
  })
})

describe('provider 3-layer status (ux-gap §5.2-2)', () => {
  const layers = (patch: Partial<ProviderLayers>): ProviderLayers => ({ ...UNKNOWN_LAYERS, ...patch })

  it('maps evidence to health', () => {
    expect(deriveProviderHealth(layers({ configured: false }))).toBe('not-configured')
    expect(deriveProviderHealth(layers({ configured: true, connected: false }))).toBe('unreachable')
    expect(deriveProviderHealth(layers({ configured: true, connected: true, authenticated: false }))).toBe(
      'unauthenticated'
    )
    expect(deriveProviderHealth(layers({ configured: true, connected: true, authenticated: true }))).toBe('ready')
    expect(deriveProviderHealth(UNKNOWN_LAYERS)).toBe('unknown')
    expect(deriveProviderHealth(UNKNOWN_LAYERS, true)).toBe('error')
  })
})

describe('SettingsViewV2 defaults', () => {
  it('has the v0.2 fields follow-up agents build on', () => {
    expect(DEFAULT_SETTINGS_V2.version).toBe(2)
    expect(DEFAULT_SETTINGS_V2.locale).toBe('auto')
    expect(DEFAULT_SETTINGS_V2.providers.demo).toBeDefined()
    expect(DEFAULT_SETTINGS_V2.stt.language).toBe('auto')
    expect(DEFAULT_SETTINGS_V2.tts.language).toBe('auto')
    expect(DEFAULT_SETTINGS_V2.streamingIntent.enabled).toBe(false)
    expect(DEFAULT_SETTINGS_V2.reducedMotion).toBe('system')
  })
})
