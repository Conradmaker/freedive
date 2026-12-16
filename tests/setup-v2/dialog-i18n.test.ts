import { describe, expect, it } from 'vitest'
import {
  DIALOG_STRINGS,
  dialogStrings,
  formatDialogString,
  resolveDialogLocale
} from '../../src/shared/i18n/dialogs'

describe('resolveDialogLocale', () => {
  it('prefers a concrete saved locale over the OS locale', () => {
    expect(resolveDialogLocale({ saved: 'ko', osLocale: 'en-US' })).toBe('ko')
    expect(resolveDialogLocale({ saved: 'hi', osLocale: 'ja-JP' })).toBe('hi')
    expect(resolveDialogLocale({ saved: 'zh', osLocale: 'ko-KR' })).toBe('zh')
  })

  it("defers 'auto', missing, and unknown saved values to the OS locale", () => {
    expect(resolveDialogLocale({ saved: 'auto', osLocale: 'ko-KR' })).toBe('ko')
    expect(resolveDialogLocale({ saved: undefined, osLocale: 'zh_CN' })).toBe('zh')
    expect(resolveDialogLocale({ saved: 'xx', osLocale: 'ja-JP' })).toBe('ja')
  })

  it('falls back to en when neither saved nor OS locale matches', () => {
    expect(resolveDialogLocale({})).toBe('en')
    expect(resolveDialogLocale({ saved: 'auto', osLocale: 'fr-FR' })).toBe('en')
    expect(resolveDialogLocale({ saved: null, osLocale: null })).toBe('en')
  })
})

describe('dialog strings', () => {
  const locales = ['en', 'ko', 'zh', 'ja', 'hi'] as const

  it('provides every field in all five locales with the required placeholders', () => {
    for (const locale of locales) {
      const strings = dialogStrings(locale)
      expect(strings).toBe(DIALOG_STRINGS[locale])
      for (const value of Object.values(strings)) {
        expect(typeof value).toBe('string')
        expect(value.trim().length).toBeGreaterThan(0)
      }
      expect(strings.sttConsentMessage).toContain('{model}')
      expect(strings.sttConsentRecoverDetail).toContain('{cacheDir}')
      expect(strings.chooseProviderCliTitle).toContain('{provider}')
    }
  })

  it('translates dialog labels instead of reusing English in other locales', () => {
    for (const locale of ['ko', 'zh', 'ja', 'hi'] as const) {
      expect(DIALOG_STRINGS[locale].sttConsentTitle).not.toBe(
        DIALOG_STRINGS.en.sttConsentTitle
      )
      expect(DIALOG_STRINGS[locale].sttConsentMessage).not.toBe(
        DIALOG_STRINGS.en.sttConsentMessage
      )
      expect(DIALOG_STRINGS[locale].sttConsentCancel).not.toBe(
        DIALOG_STRINGS.en.sttConsentCancel
      )
      expect(DIALOG_STRINGS[locale].sttConsentDownload).not.toBe(
        DIALOG_STRINGS.en.sttConsentDownload
      )
      expect(DIALOG_STRINGS[locale].chooseCliTitle).not.toBe(DIALOG_STRINGS.en.chooseCliTitle)
    }
  })

  it('interpolates model, cache path, and provider parameters literally', () => {
    expect(
      formatDialogString(DIALOG_STRINGS.en.sttConsentMessage, {
        model: 'Xenova/whisper-small'
      })
    ).toBe('Download the Xenova/whisper-small speech model?')
    expect(
      formatDialogString(DIALOG_STRINGS.ko.sttConsentRecoverDetail, {
        cacheDir: '/tmp/cache/$&/{cache}'
      })
    ).toContain('/tmp/cache/$&/{cache}')
    expect(
      formatDialogString(DIALOG_STRINGS.ja.chooseProviderCliTitle, { provider: 'codex' })
    ).toContain('codex')
    expect(
      formatDialogString(DIALOG_STRINGS.hi.sttConsentMessage, { model: 'whisper-base' })
    ).toContain('whisper-base')
  })

  it('preserves unknown placeholders', () => {
    expect(formatDialogString('A {known} and {unknown}', { known: 'value' })).toBe(
      'A value and {unknown}'
    )
  })
})
