import { describe, expect, it } from 'vitest'
import {
  resolveTrayLocale,
  trayMenuItems,
  trayStrings,
  TRAY_STRINGS
} from '../../src/shared/i18n/tray'

describe('resolveTrayLocale', () => {
  it('saved concrete locale wins over OS locale', () => {
    expect(resolveTrayLocale({ saved: 'ko', osLocale: 'en-US' })).toBe('ko')
    expect(resolveTrayLocale({ saved: 'hi', osLocale: 'ja-JP' })).toBe('hi')
  })

  it("'auto' and unknown saved values defer to the OS locale", () => {
    expect(resolveTrayLocale({ saved: 'auto', osLocale: 'ko-KR' })).toBe('ko')
    expect(resolveTrayLocale({ saved: undefined, osLocale: 'zh_CN' })).toBe('zh')
    expect(resolveTrayLocale({ saved: 'xx', osLocale: 'ja' })).toBe('ja')
  })

  it('falls back to en when nothing matches', () => {
    expect(resolveTrayLocale({})).toBe('en')
    expect(resolveTrayLocale({ saved: 'auto', osLocale: 'fr-FR' })).toBe('en')
    expect(resolveTrayLocale({ saved: null, osLocale: null })).toBe('en')
  })
})

describe('tray strings', () => {
  it('provides all five locales with distinct menu labels', () => {
    for (const locale of ['en', 'ko', 'zh', 'ja', 'hi'] as const) {
      const strings = trayStrings(locale)
      expect(strings).toBe(TRAY_STRINGS[locale])
      expect(strings.openApp.length).toBeGreaterThan(0)
      expect(strings.startListening.length).toBeGreaterThan(0)
      expect(strings.stopSession.length).toBeGreaterThan(0)
      expect(strings.quit.length).toBeGreaterThan(0)
    }
    expect(TRAY_STRINGS.ko.openApp).not.toBe(TRAY_STRINGS.en.openApp)
    expect(TRAY_STRINGS.ja.quit).not.toBe(TRAY_STRINGS.en.quit)
  })
})

describe('trayMenuItems (Opensky HOME-1)', () => {
  it('puts Stop first while Freedive is busy, and offers nothing that starts', () => {
    expect(trayMenuItems(true)[0]).toBe('stop')
    expect(trayMenuItems(true)).not.toContain('listen')
  })

  it('shows no Stop when there is nothing to stop', () => {
    expect(trayMenuItems(false)).not.toContain('stop')
    expect(trayMenuItems(false)[0]).toBe('open')
  })
})
