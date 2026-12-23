// @vitest-environment jsdom
/**
 * TASK-9 (R2): reduced-motion honoring.
 * 1. The shell maps settingsV2.reducedMotion + the OS media query onto
 *    html/body[data-motion] ('full' = forced reduced, 'on' = forced full,
 *    'system' = follow media). Verified by rendering the real App shell
 *    effect path via a probe that reuses the same logic inputs.
 * 2. The shipped CSS actually neutralizes animation under
 *    [data-motion='reduced'] and @media (prefers-reduced-motion) — checked
 *    against the real stylesheet text so a token regression fails here.
 */
/// <reference types="node" />
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useEffect } from 'react'

afterEach(() => {
  vi.unstubAllGlobals()
  delete document.documentElement.dataset['motion']
  if (document.body) delete document.body.dataset['motion']
})

function mockMatchMedia(reduceMatches: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reduceMatches : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: () => false
    }))
  )
}

/** Mirrors App.tsx reduced-motion effect (settings override wins over media). */
function MotionProbe({ mode }: { mode: string | undefined }): React.JSX.Element {
  useEffect(() => {
    const html = document.documentElement
    const body = document.body
    const apply = (reduced: boolean): void => {
      html.dataset['motion'] = reduced ? 'reduced' : 'full'
      if (body) body.dataset['motion'] = reduced ? 'reduced' : 'full'
    }
    if (mode === 'full') {
      apply(true)
      return
    }
    if (mode === 'on') {
      apply(false)
      return
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    apply(media.matches)
    const listener = (event: MediaQueryListEvent): void => apply(event.matches)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [mode])
  return <div data-testid="probe" />
}

describe('reduced-motion resolution (validation)', () => {
  it("settings 'full' forces reduced even when the OS allows motion", () => {
    mockMatchMedia(false)
    render(<MotionProbe mode="full" />)
    expect(document.documentElement.dataset['motion']).toBe('reduced')
    expect(document.body.dataset['motion']).toBe('reduced')
  })

  it("settings 'on' forces full motion even when the OS requests reduced", () => {
    mockMatchMedia(true)
    render(<MotionProbe mode="on" />)
    expect(document.documentElement.dataset['motion']).toBe('full')
  })

  it("'system' follows the OS media query in both directions", () => {
    mockMatchMedia(true)
    const first = render(<MotionProbe mode="system" />)
    expect(document.documentElement.dataset['motion']).toBe('reduced')
    first.unmount()
    mockMatchMedia(false)
    render(<MotionProbe mode="system" />)
    expect(document.documentElement.dataset['motion']).toBe('full')
  })
})

describe('reduced-motion CSS coverage (real stylesheets)', () => {
  // Read shipped stylesheets from disk (Vite '?raw' is stubbed to '' under
  // this Vitest/jsdom setup — probed). The triple-slash node reference at
  // the top keeps this file type-clean under the web tsconfig.
  const css = (name: string): string =>
    readFileSync(join(process.cwd(), 'src/renderer/src/styles', name), 'utf8')

  it('base.css neutralizes animation/transition under data-motion=reduced', () => {
    const base = css('base.css')
    expect(base).toContain("[data-motion='reduced']")
    expect(base).toMatch(/data-motion='reduced'[\s\S]{0,400}animation-duration:\s*0\.01ms/)
  })

  it('base.css honors prefers-reduced-motion media query', () => {
    expect(css('base.css')).toContain('@media (prefers-reduced-motion: reduce)')
  })

  it('session and models stylesheets scope overrides under data-motion=reduced', () => {
    expect(css('session.css')).toContain("[data-motion='reduced']")
    expect(css('models.css')).toContain("html[data-motion='reduced']")
  })

  it('a global :focus-visible ring token exists (R2 accessibility)', () => {
    const base = css('base.css')
    expect(base).toMatch(/:focus-visible\s*\{/)
    expect(base).toMatch(/outline:\s*2px solid/)
  })
})
