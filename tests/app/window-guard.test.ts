import { describe, expect, it, vi } from 'vitest'
import type { WebContents } from 'electron'
import { allowsPermission, guardWebContents, staysInApp, webLink } from '../../src/main/app/window-guard'

describe("Freedive's windows only show Freedive (Opensky DATA-5)", () => {
  it('sends web links to the browser and nothing else', () => {
    expect(webLink('https://platform.openai.com/api-keys')).toBe('https://platform.openai.com/api-keys')
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'x-apple.systempreferences:foo', 'not a url']) {
      expect(webLink(url), url).toBeNull()
    }
  })

  it('moves between its own pages only', () => {
    expect(staysInApp('file:///app/out/renderer/index.html', 'file:///app/out/renderer/panel.html')).toBe(true)
    expect(staysInApp('http://localhost:5173/index.html', 'http://localhost:5173/panel.html')).toBe(true)
    expect(staysInApp('file:///app/out/renderer/index.html', 'https://example.com/')).toBe(false)
    expect(staysInApp('http://localhost:5173/index.html', 'https://localhost.evil.com/')).toBe(false)
  })

  it('a docs link opens in the browser instead of a window with the bridge; leaving the app is stopped', () => {
    let openHandler: ((details: { url: string }) => { action: string }) | undefined
    let navigate: ((event: { preventDefault: () => void }, url: string) => void) | undefined
    const contents = {
      setWindowOpenHandler: (handler: typeof openHandler) => (openHandler = handler),
      on: (name: string, handler: typeof navigate) => {
        if (name === 'will-navigate') navigate = handler
      },
      getURL: () => 'file:///app/out/renderer/index.html'
    } as unknown as WebContents
    const opened: string[] = []
    guardWebContents(contents, async (url) => void opened.push(url))

    expect(openHandler?.({ url: 'https://docs.anthropic.com/' })).toEqual({ action: 'deny' })
    expect(openHandler?.({ url: 'file:///etc/hosts' })).toEqual({ action: 'deny' })
    const away = { preventDefault: vi.fn() }
    navigate?.(away, 'https://example.com/')
    expect(away.preventDefault).toHaveBeenCalled()
    const own = { preventDefault: vi.fn() }
    navigate?.(own, 'file:///app/out/renderer/panel.html')
    expect(own.preventDefault).not.toHaveBeenCalled()
    expect(opened).toEqual(['https://docs.anthropic.com/', 'https://example.com/'])
  })

  it('a page gets the microphone and the clipboard, nothing else', () => {
    expect(allowsPermission('media', ['audio'])).toBe(true)
    expect(allowsPermission('clipboard-sanitized-write')).toBe(true)
    expect(allowsPermission('media', ['audio', 'video'])).toBe(false)
    expect(allowsPermission('media', ['video'])).toBe(false)
    for (const permission of ['geolocation', 'notifications', 'clipboard-read', 'display-capture', 'midi', 'openExternal']) {
      expect(allowsPermission(permission), permission).toBe(false)
    }
  })
})
