import { describe, expect, it } from 'vitest'
import { hi, ja, ko, zh } from '../../src/renderer/src/i18n/locales'
import { en } from '../../src/renderer/src/i18n/locales/en'

/** docs/design-system.md, "Wording": the rules every interface text keeps, in all five languages. */
const flat = (of: unknown, path = ''): Array<[string, string]> =>
  typeof of === 'string' ? [[path, of]] : Object.entries(of as object).flatMap(([key, value]) => flat(value, path ? `${path}.${key}` : key))
const LANGUAGES = { en, ko, ja, zh, hi }
const MARK = { en: '.', ko: '.', ja: '。', zh: '。', hi: '।' }
const texts = Object.entries(LANGUAGES).flatMap(([language, all]) => flat(all).map(([key, text]) => ({ language: language as keyof typeof MARK, key, text })))
const several = (text: string): boolean => /[.!?।]\s+(?=[^\s·(])|[。！？](?=.)/u.test(text.replace(/\b(?:e\.g|vs|etc)\./gi, ''))
const broken = (rule: (one: (typeof texts)[number]) => boolean): string[] => texts.filter(rule).map(({ language, key, text }) => `${language} ${key}: ${text}`)

describe('interface wording', () => {
  it('closes every sentence once there are two, and leaves a one-line description open', () => {
    expect(broken(({ text }) => several(text) && !/[.!?。！？।…:：}”」’]$/u.test(text))).toEqual([])
    expect(broken(({ language, key, text }) => /(?:Desc|BrainRole)$/.test(key) && !several(text) && text.endsWith(MARK[language]))).toEqual([])
  })

  it('has the same blanks to fill in everywhere', () => {
    const blanks = (text: string): string => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join()
    const english = new Map(flat(en).map(([key, text]) => [key, blanks(text)]))
    expect(broken(({ key, text }) => blanks(text) !== english.get(key))).toEqual([])
  })

  it('calls a button what it is called in that language', () => {
    expect(broken(({ language, text }) => language !== 'en' && /\b(?:Browse|Settings|Models|Doctor|Retry|Activity|Details)\b/.test(text))).toEqual([])
  })

  it('speaks plainly: no words of the trade, no double endings', () => {
    expect(broken(({ language, text }) => language === 'ko' && /은\(는\)|이\(가\)|을\(를\)|\(으\)로|엔드포인트|바이너리|디시전|페이로드/.test(text))).toEqual([])
    expect(broken(({ text }) => /\b(?:endpoint|binary|payload|executable)\b|エンドポイント|バイナリ|端点|二进制|एंडपॉइंट|बाइनरी/i.test(text))).toEqual([])
  })

  it('keeps one tone in Korean, but for what a person says', () => {
    const SAID = /^onboarding\.scene|^session\.(?:suggestion|demo)|Title$/
    expect(broken(({ language, key, text }) => language === 'ko' && !SAID.test(key) && /(?<!세)(?:어요|아요|해요|돼요|네요|군요)(?![가-힣])/.test(text))).toEqual([])
  })

  it('says it in a line or two', () => {
    const wide = (text: string): number => [...text].reduce((sum, char) => sum + (char.codePointAt(0)! > 0x2e7f ? 2 : 1), 0)
    expect(broken(({ key, text }) => /(?:Desc|Hint|Body|Role)$/.test(key) && wide(text) > 170)).toEqual([])
  })
})
