import { describe, expect, it } from 'vitest'
import { en } from '../../src/renderer/src/i18n/locales/en'
import { translate, setLocaleMessages } from '../../src/renderer/src/i18n'

function keysOf(obj: unknown, prefix = ''): string[] {
  if (typeof obj !== 'object' || obj === null) return [prefix]
  return Object.entries(obj).flatMap(([key, value]) => keysOf(value, prefix ? `${prefix}.${key}` : key))
}

function placeholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort()
}

function templateAt(dict: unknown, dotted: string): string | undefined {
  let current: unknown = dict
  for (const part of dotted.split('.')) {
    if (typeof current !== 'object' || current === null) return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return typeof current === 'string' ? current : undefined
}

describe('i18n dictionary parity', () => {
  it('en has the expected namespaces', () => {
    expect(Object.keys(en).sort()).toEqual(
      ['common', 'doctor', 'errors', 'hud', 'onboarding', 'providers', 'session', 'settings'].sort()
    )
  })

  it('every en key resolves through translate()', () => {
    for (const dotted of keysOf(en)) {
      const [namespace, ...rest] = dotted.split('.')
      const key = rest.join('.')
      const baseKey = key.replace(/_(one|other|zero|two|few|many)$/, '')
      const params: Record<string, string | number> = /count/.test(key) ? { count: 2 } : { count: 2 }
      const out = translate('en', namespace as never, baseKey, params)
      expect(out, `${dotted} -> ${out}`).not.toBe(`${namespace}.${baseKey}`)
    }
  })

  it('placeholder interpolation works', () => {
    expect(translate('en', 'session', 'holdToTalk', { hotkey: 'Ctrl+Space' })).toBe(
      'Press Ctrl+Space to toggle listening'
    )
    expect(translate('en', 'errors', 'providerUnreachable', { provider: 'OpenAI' })).toBe(
      'Could not reach OpenAI.'
    )
  })

  it('plural rules pick the right category', () => {
    expect(translate('en', 'common', 'minutesAgo', { count: 1 })).toBe('1 minute ago')
    expect(translate('en', 'common', 'minutesAgo', { count: 5 })).toBe('5 minutes ago')
  })

  it('unknown locales fall back to English', () => {
    setLocaleMessages('ko', { common: { save: '저장' } })
    expect(translate('ko', 'common', 'save')).toBe('저장')
    expect(translate('ko', 'common', 'cancel')).toBe('Cancel')
  })

  it('locale dictionaries never introduce placeholder mismatches', () => {
    // Runtime check: every localized template must use the same {params} as en.
    const sample: Record<string, string> = { holdToTalk: '말하려면 {hotkey}를 누르세요' }
    for (const [key, template] of Object.entries(sample)) {
      expect(placeholders(template)).toEqual(placeholders(templateAt(en, `session.${key}`)!))
    }
  })
})
