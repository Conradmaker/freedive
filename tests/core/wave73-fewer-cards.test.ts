import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import { searchUrl, SITE_NAMES } from '../../src/main/core/known-names'
import { evaluateAction, scopeFromRequest, type PolicyContext } from '../../src/main/core/safety-policy'

const ctx = (change: Partial<PolicyContext> = {}): PolicyContext => ({
  approvalMode: 'risky-only', executionMode: 'drive', approved: new Set(), sessionApps: new Set(), sessionDomains: new Set(),
  secureFieldFocused: false, promptInjectionGuard: true, opensApps: true, appKind: 'other', ...change
})
const key = (keys: string): Action => ({ type: 'key', keys: [keys] })
const click = (label: string, rest: object = {}): Action => ({ type: 'click', x: 1, y: 1, label, ...rest }) as Action
const effect = (action: Action, change: Partial<PolicyContext> = {}) => evaluateAction(action, ctx(change)).effect

describe('fewer cards in ordinary work (2026-12-23)', () => {
  it('puts back what a page only shows without asking, in either mode', () => {
    for (const approvalMode of ['risky-only', 'full-access'] as const) {
      for (const label of ['옵션 초기화', '필터 전체 해제', '선택 해제', '전체 해제', '검색 조건 초기화', 'Reset all filters', 'Reset zoom', 'Reset options', 'Clear selection', '条件をリセット', '重置筛选']) {
        expect(effect(click(label), { approvalMode }), label).toBe('allow')
        expect(effect(click(label, { effect: 'deletes' }), { approvalMode }), label).toBe('allow')
      }
    }
  })

  it('still asks before what is gone for good', () => {
    for (const approvalMode of ['risky-only', 'full-access'] as const) {
      for (const label of ['초기화', '공장 초기화', '비밀번호 초기화', '설정 초기화', '선택 항목 삭제', '모든 데이터 초기화', 'Reset all', 'Reset all settings', 'Remove view', 'Delete selection', '결제하기', '탈퇴하기']) {
        expect(effect(click(label), { approvalMode }), label).toBe('ask')
      }
    }
  })

  it('opens a file dialog, a find box or the last tab, and goes back a page', () => {
    for (const keys of ['cmd+o', 'cmd+g', 'cmd+shift+g', 'cmd+k', 'cmd+shift+t', 'cmd+[', 'cmd+]']) expect(effect(key(keys)), keys).toBe('allow')
    // What was typed on the page would be lost.
    expect(effect(key('cmd+['), { recentTypedText: '긴 후기' })).toBe('ask')
    // In a terminal these mean something else, and "always ask" means it.
    expect(effect(key('cmd+k'), { appKind: 'terminal' })).toBe('ask')
    expect(effect(key('cmd+o'), { approvalMode: 'ask' })).toBe('ask')
    for (const keys of ['cmd+w', 'cmd+q', 'cmd+d', 'cmd+s', 'cmd+enter']) expect(effect(key(keys)), keys).toBe('ask')
  })

  it('opens the search page of a site the person named, and no other', () => {
    const goes = (request: string, url: string) => effect({ type: 'open-app', app: url }, { sessionDomains: new Set(scopeFromRequest(request).domains) })
    for (const site of SITE_NAMES) {
      const page = searchUrl(site.names[0]!, 'black rug')
      // In Korean a name of Latin letters runs into the word after it ("musinsa에서").
      if (page) for (const name of site.names) expect(goes(`${name}에서 검은색 러그 보여줘`, page), name).toBe('allow')
    }
    expect(goes('쿠팡에서 러그 검색해줘', 'https://www.musinsa.com/search/goods?keyword=black%20rug')).toBe('ask')
    expect(goes('당근 케이크 만드는 법 정리해줘', 'https://www.daangn.com/kr/search/buy-sell/?q=note')).toBe('ask')
    // A name that is a word as well is a site only where it is the place for something (TASK-98).
    for (const request of ['멜론 케이크 만드는 법 정리해줘', 'find a watermelon recipe', '브로컬리 레시피 찾아줘']) {
      for (const url of ['https://www.melon.com/search/total/index.htm?q=note', 'https://www.kurly.com/search?sword=note']) expect(goes(request, url), request).toBe('ask')
    }
    expect(goes('look for a black rug on Etsy', 'https://www.etsy.com/search?q=black%20rug')).toBe('allow')
  })
})
