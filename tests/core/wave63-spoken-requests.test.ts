import { describe, expect, it } from 'vitest'
import { isBrowserApp, rememberBrowser } from '../../src/main/core/browsers'
import { parseLocalCommand, type LocalCommandContext } from '../../src/main/core/local-commands'

// TASK-63: requests of a real session (2026-12-23) that each cost a model call of one to eight seconds.

const inNotes: LocalCommandContext = { platform: 'darwin', frontApp: 'Notes', defaultBrowser: 'ego lite', hasApp: (name) => name === 'Claude' }
const inBrowser: LocalCommandContext = { ...inNotes, frontApp: 'ego lite' }
const opens = (said: string, context = inNotes): string | undefined => {
  const action = parseLocalCommand(said, context)?.actions[0]
  return action?.type === 'open-app' ? action.app : undefined
}
const keys = (said: string, context = inNotes): string | undefined => {
  const action = parseLocalCommand(said, context)?.actions[0]
  return action?.type === 'key' ? action.keys.join('+') : undefined
}

describe('which apps are browsers', () => {
  it('knows them by their whole name, and the default one whatever it is called', () => {
    for (const name of ['ego lite', 'Google Chrome', 'Safari', 'Dia', 'Comet', 'ChatGPT Atlas', '네이버 웨일', 'Zen Browser']) expect(isBrowserApp(name), name).toBe(true)
    for (const name of ['Archive Utility', 'Notes', 'Diagrams', 'Arcade', '', undefined, null]) expect(isBrowserApp(name), String(name)).toBe(false)
    expect(isBrowserApp('Nimbus Web')).toBe(false)
    rememberBrowser('Nimbus Web.app')
    expect(isBrowserApp('nimbus web')).toBe(true)
    rememberBrowser(undefined)
    expect(isBrowserApp('')).toBe(false)
  })

  it('takes page keys there', () => {
    expect(keys('새로고침 해줘', inBrowser)).toBe('cmd+r')
    expect(keys('이전 페이지로 가줘', inBrowser)).toBe('cmd+[')
    expect(keys('탭 닫아줘', inBrowser)).toBe('cmd+w')
    // In Notes those keys do something else.
    expect(keys('새로고침 해줘')).toBeUndefined()
    expect(keys('탭 닫아줘')).toBeUndefined()
  })
})

describe('requests that need no model', () => {
  it('opens the browser, whichever it is', () => {
    for (const said of ['브라우저 열어줘', '브라우저 좀 열어줄래?', '브라우저 켜줘', 'Open browser', 'open the web browser']) expect(opens(said), said).toBe('ego lite')
    // Not known which: every Mac has Safari.
    expect(parseLocalCommand('브라우저 열어줘', { ...inNotes, platform: 'darwin', defaultBrowser: null })?.actions).toEqual([{ type: 'open-app', app: 'Safari' }])
  })

  it('goes to a site known by its name, and leaves a tab of the page to the model', () => {
    for (const said of ['YouTube로 가줘', '유튜브 들어가줘', '유튜브 가자', '유튜브로 이동해줘']) expect(opens(said), said).toBe('https://www.youtube.com')
    for (const said of ['홈으로 이동해줘', '지도로 이동해줘', '메일로 가줘', '두 번째 탭으로 가줘']) expect(opens(said), said).toBeUndefined()
  })

  it('opens what is tried ("켜줘 봐")', () => {
    for (const said of ['메모장 좀 켜줘 봐', '메모 열어 봐', '메모 열어 봐줘']) expect(opens(said), said).toBe('Notes')
  })

  it('opens the app of a service where it is installed, and its page otherwise', () => {
    expect(opens('클로드 열어줘')).toBe('Claude')
    expect(opens('open Claude')).toBe('Claude')
    expect(opens('클로드 사이트 열어줘')).toBe('https://claude.ai')
    expect(opens('go to Claude')).toBe('https://claude.ai')
    expect(opens('클로드 열어줘', { ...inNotes, hasApp: () => false })).toBe('https://claude.ai')
  })

  it('closes or quits the app in front by its name, and no other', () => {
    for (const said of ['메모 닫아줘', '메모장 창 닫아줘', '이 창 닫아줘', 'close Notes', 'close this window']) expect(keys(said), said).toBe('cmd+w')
    for (const said of ['메모 종료해줘', '메모 앱 꺼줘', 'quit Notes']) expect(keys(said), said).toBe('cmd+q')
    for (const said of ['카톡 닫아줘', '소리 꺼줘', '팝업 닫아줘', '알림 꺼줘', '닫아줘', 'quit Chrome', 'close the deal']) expect(parseLocalCommand(said, inNotes), said).toBeNull()
    // A browser's window may hold many tabs: the model looks at what is meant. Quitting by name is plain.
    expect(parseLocalCommand('이 창 닫아줘', inBrowser)).toBeNull()
    expect(keys('ego lite 종료해줘', inBrowser)).toBe('cmd+q')
  })
})
