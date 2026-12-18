import { describe, expect, it } from 'vitest'
import { en } from '../../src/renderer/src/i18n/locales/en'
import { hi } from '../../src/renderer/src/i18n/locales/hi'
import { ja } from '../../src/renderer/src/i18n/locales/ja'
import { ko } from '../../src/renderer/src/i18n/locales/ko'
import { zh } from '../../src/renderer/src/i18n/locales/zh'
import { translate, setLocaleMessages } from '../../src/renderer/src/i18n'

function keysOf(obj: unknown, prefix = ''): string[] {
  if (typeof obj !== 'object' || obj === null) return [prefix]
  return Object.entries(obj).flatMap(([key, value]) => keysOf(value, prefix ? `${prefix}.${key}` : key))
}

function placeholders(template: string): string[] {
  return [...new Set([...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort()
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
      'Hold Ctrl+Space to talk'
    )
    expect(translate('en', 'errors', 'providerUnreachable', { provider: 'OpenAI' })).toBe(
      'Could not reach OpenAI.'
    )
  })

  it('plural rules pick the right category', () => {
    expect(translate('en', 'common', 'minutesAgo', { count: 1 })).toBe('1 minute ago')
    expect(translate('en', 'common', 'minutesAgo', { count: 5 })).toBe('5 minutes ago')
    expect(translate('en', 'session', 'stepsDone', { count: 1 })).toBe('1 step')
  })

  it('a plural form the locale lacks falls back to its own other form, not to English', () => {
    // Hindi has no `_one` here; English does. Before, count 1 printed "1 display" inside Hindi.
    setLocaleMessages('hi', { doctor: { displayCount_other: '{count} डिस्प्ले', displayCount: '{count} डिस्प्ले' } })
    expect(translate('hi', 'doctor', 'displayCount', { count: 1 })).toBe('1 डिस्प्ले')
  })

  it('unknown locales fall back to English', () => {
    setLocaleMessages('ko', { common: { save: '저장' } })
    expect(translate('ko', 'common', 'save')).toBe('저장')
    expect(translate('ko', 'common', 'cancel')).toBe('Cancel')
  })

  it('locale dictionaries never introduce placeholder mismatches', () => {
    // Every localized template uses the same {params} as en (keys themselves are checked by the type system).
    for (const [locale, dict] of Object.entries({ ko, ja, zh, hi })) {
      const mismatched = keysOf(dict).filter((dotted) => {
        const base = templateAt(en, dotted)
        const local = templateAt(dict, dotted)
        return base !== undefined && local !== undefined && placeholders(base).join() !== placeholders(local).join()
      })
      expect(mismatched, locale).toEqual([])
    }
  })
})
