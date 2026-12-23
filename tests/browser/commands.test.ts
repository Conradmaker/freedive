import { describe, expect, it } from 'vitest'
import { browserCommand, browserMessage, browserURL, cleanName, sameOrigin } from '../../src/main/browser/commands'
import { LOCATE_SOURCE } from '../../src/main/browser/locate'

// Opensky test/browser-commands.test.js and test/browser.test.js (MIT), with Freedive's own prefix.
describe('browser window commands (Opensky)', () => {
  it('keeps the older app launcher and unrelated requests', () => {
    for (const phrase of [
      'open browser',
      'Freedive, open browser!',
      'Open browser app',
      'open browser, please',
      'open my browser',
      'find Browser in the menu',
      'type browser type Search = hi'
    ]) {
      expect(browserCommand(phrase), phrase).toBeUndefined()
    }
    expect(browserCommand('Freedive, please open browser https://EXAMPLE.org/News?q=City')).toEqual({
      action: 'open',
      url: 'https://example.org/News?q=City'
    })
    expect(browserCommand('Browser click   Find  flights')).toEqual({ action: 'click', name: 'Find flights' })
    // What is typed keeps its spaces and "=".
    expect(browserCommand('browser type Search = A = B  ')).toEqual({ action: 'type', name: 'Search', text: 'A = B  ' })
    expect(browserCommand('close browser')).toEqual({ action: 'close' })
    // Spoken: the recognizer's full stop is not part of the name.
    expect(browserCommand('Browser click Next.')).toEqual({ action: 'click', name: 'Next' })
  })

  it('keeps malformed browser requests here without echoing what they hold', () => {
    for (const input of [
      'open browser file:///test',
      'open browser http://example.org',
      'please open browser https://invalid@invalid.example',
      'browser click',
      'browser in Travel click Edit',
      'browser in Password > click Edit',
      'browser in  > click First',
      'browser in Travel > close browser',
      'browser in Travel > open browser https://example.org/',
      'browser in Travel > select Flight = ',
      'browser select Password = sample',
      'browser select Sort',
      'browser select Sort = a\nb',
      'browser select Sort = secret',
      `browser select Sort = ${'a '.repeat(52)}`,
      'browser type',
      'browser type Password = private',
      'close browser now',
      'browser type Search =   ',
      'browser type PIN = a\u0000b',
      `browser type Search = ${'abc'.repeat(1700)}`
    ]) {
      expect(browserCommand(input), JSON.stringify(input.slice(0, 40))).toEqual({ action: 'invalid' })
    }
    for (const code of ['toString', 'private', '__proto__', null]) expect(browserMessage(code)).toBe(browserMessage('refused'))
  })

  it('scopes only with an explicit "in X >"', () => {
    expect(browserCommand('browser click Sign in now')).toEqual({ action: 'click', name: 'Sign in now' })
    expect(browserCommand('Freedive, browser in May > click Edit')).toEqual({ action: 'click', name: 'Edit', scope: 'May' })
    expect(browserCommand('browser in Travel plans > type Notes = a > b = c  ')).toEqual({
      action: 'type',
      name: 'Notes',
      text: 'a > b = c  ',
      scope: 'Travel plans'
    })
    expect(browserCommand('Browser SELECT Sort = Most recent')).toEqual({ action: 'select', name: 'Sort', text: 'Most recent' })
  })

  it('opens only plain https addresses and keeps to one site', () => {
    expect(browserURL('https://example.org')).toBe('https://example.org/')
    for (const bad of ['http://example.org', 'https://user:pw@example.org', 'https://exa mple.org', 'javascript:alert(1)', 'https://', 42, `https://example.org/${'a'.repeat(4100)}`]) {
      expect(browserURL(bad), String(bad).slice(0, 30)).toBeNull()
    }
    expect(sameOrigin('https://example.org/next?q=1', 'https://example.org')).toBe(true)
    expect(sameOrigin('https://other.example/', 'https://example.org')).toBe(false)
    expect(sameOrigin('https://example.org:8443/', 'https://example.org')).toBe(false)
    expect(cleanName('  Find   flights ')).toBe('Find flights')
    for (const secret of ['my password', 'sk-abc', 'a@b.c', '123 456', 'x'.repeat(97)]) expect(cleanName(secret)).toBe('')
  })

  it('sends the control finder as self-contained source', () => {
    // It runs in the page: no helper, import or Node name from outside its own body.
    expect(LOCATE_SOURCE).toMatch(/^function locate\(/)
    expect(LOCATE_SOURCE).not.toMatch(/__name|__vite|require\(|import\(|process\./)
    expect(() => new Function(`return (${LOCATE_SOURCE})`)()).not.toThrow()
  })
})
