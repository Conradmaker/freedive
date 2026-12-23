import { describe, expect, it } from 'vitest'
import { parseLaunchFirst, parseLocalCommand, type LocalCommandContext } from '../../src/main/core/local-commands'
import { browserMeant, chooseBrowser } from '../../src/main/core/open-browser'

const has = (...names: string[]) => (name: string): boolean => names.includes(name)
const mac = (patch: Partial<LocalCommandContext> = {}): LocalCommandContext => ({ platform: 'darwin', frontApp: 'Finder', defaultBrowser: 'Arc', hasApp: has('Google Chrome', 'Safari', 'Arc'), ...patch })
const opens = (text: string, context = mac()) => parseLocalCommand(text, context)?.actions

describe('"open the browser"', () => {
  it('is understood however it is said, at once and with no model', () => {
    for (const text of [
      '브라우저 열어줘', '브라우저 띄워줘', '브라우저 좀 켜줄래?', '음 브라우저 열어줘', '브라우져 열어줘', '웹 브라우저 하나 띄워 봐', '내가 쓰는 브라우저 열어줘', '기본 브라우저 열어줘',
      '아무 브라우저나 열어줘', '브라우저로 가줘', '인터넷 켜줘', '인터넷 창 하나 열어줘', 'open the browser', 'open a browser', 'launch browser please', 'okay, open my web browser', 'can you open the browser?',
      'ブラウザ開いて', 'ブラウザを開いてください', '打开浏览器', 'ब्राउज़र खोलो'
    ]) expect(opens(text), text).toEqual([{ type: 'open-app', app: 'Arc' }])
  })

  it('leaves what is no request for the browser alone', () => {
    for (const text of ['브라우저 닫아줘', '브라우저 탭 정리해줘', '브라우저 설정 열어줘', '인터넷 연결 확인해줘', '브라우저가 안 열려', '바로 가기 열어줘', '브라우저에서 유튜브 탭 찾아줘']) {
      expect(opens(text), text).toBeUndefined()
    }
  })

  it('wants a new window only where one was asked for', () => {
    expect(parseLocalCommand('새 브라우저 창 열어줘', mac())).toMatchObject({ newWindow: true })
    expect(parseLocalCommand('open a new browser window', mac())).toMatchObject({ newWindow: true })
    expect(parseLocalCommand('브라우저 열어줘', mac())).not.toHaveProperty('newWindow')
  })

  it('opens the page itself when the browser is only the way there', () => {
    const page = (app: string, browser: string) => [{ type: 'open-app', app, browser }]
    expect(opens('브라우저 열고 유튜브 들어가줘')).toEqual(page('https://www.youtube.com', 'Arc'))
    expect(opens('브라우저에서 네이버 열어줘')).toEqual(page('https://www.naver.com', 'Arc'))
    expect(opens('사파리 열고 유튜브 열어줘')).toEqual(page('https://www.youtube.com', 'Safari'))
    expect(opens('open youtube in my browser')).toEqual(page('https://www.youtube.com', 'Arc'))
    expect(opens('브라우저 열어서 날씨 검색해줘', mac({ defaultBrowser: 'ego lite' }))).toEqual(page(`https://www.google.com/search?q=${encodeURIComponent('날씨')}`, 'ego lite'))
    // More than one page: the browser comes up at once, and the model does the rest.
    expect(opens('브라우저 열고 메일 확인해줘')).toBeUndefined()
    expect(parseLaunchFirst('브라우저 열고 메일 확인해줘', mac())).toEqual({ app: 'Arc', rest: '메일 확인해줘' })
  })
})

describe('which browser', () => {
  it('is the default one, unless that only passes links on', () => {
    expect(chooseBrowser(mac())).toBe('Arc')
    expect(chooseBrowser(mac({ defaultBrowser: 'Velja' }))).toBe('Google Chrome')
    expect(chooseBrowser(mac({ defaultBrowser: 'Velja', frontApp: 'Safari' }))).toBe('Safari')
    expect(chooseBrowser(mac({ defaultBrowser: null, hasApp: has() }))).toBe('Safari')
    expect(chooseBrowser({ platform: 'linux' })).toBeUndefined()
  })

  it('is another one when asked for', () => {
    expect(opens('다른 브라우저 열어줘')).toEqual([{ type: 'open-app', app: 'Google Chrome' }])
    expect(opens('다른 브라우저 열어줘', mac({ frontApp: 'Google Chrome' }))).toEqual([{ type: 'open-app', app: 'Safari' }])
    // There is none: the model says so.
    expect(opens('다른 브라우저 열어줘', mac({ hasApp: has('Arc') }))).toBeUndefined()
  })

  it('is what a model means by "browser" as well', () => {
    expect(browserMeant('browser', mac())).toBe('Arc')
    expect(browserMeant('Default Browser', mac())).toBe('Arc')
    expect(browserMeant('기본 브라우저', mac())).toBe('Arc')
    expect(browserMeant('Tor Browser', mac())).toBe('Tor Browser')
  })
})
