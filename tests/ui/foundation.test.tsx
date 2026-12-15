// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Badge as AuiBadge } from '../../src/renderer/src/affectui/Badge'
import { Button as AuiButton } from '../../src/renderer/src/affectui/Button'
import { Card as AuiCard } from '../../src/renderer/src/affectui/Card'
import { Skeleton } from '../../src/renderer/src/affectui/Skeleton'
import { Spinner as AuiSpinner } from '../../src/renderer/src/affectui/Spinner'
import { I18nProvider, useT } from '../../src/renderer/src/i18n'
import { parseLocation } from '../../src/renderer/src/router'

afterEach(() => {
  cleanup()
})

function TProbe(): React.JSX.Element {
  const t = useT()
  return <span>{t('common', 'save')}</span>
}

describe('vendored affectUI primitives', () => {
  it('Button renders label, variant and size hooks', () => {
    render(<AuiButton>Save changes</AuiButton>)
    const button = screen.getByRole('button', { name: 'Save changes' })
    expect(button).toBeInTheDocument()
    expect(button.className).toContain('ui-buttonc')
  })

  it('Badge and Card render their content', () => {
    render(
      <AuiCard>
        <AuiBadge tone="success">Ready</AuiBadge>
      </AuiCard>
    )
    expect(screen.getByText('Ready')).toBeInTheDocument()
  })

  it('Skeleton and Spinner render without crashing', () => {
    const { container } = render(
      <div>
        <Skeleton />
        <AuiSpinner label="Loading" />
      </div>
    )
    expect(container.querySelector('svg')?.querySelector('circle')).toBeTruthy()
  })
})

describe('i18n provider', () => {
  it('renders translations and sets <html lang>', () => {
    render(
      <I18nProvider initialLocale="en">
        <TProbe />
      </I18nProvider>
    )
    expect(screen.getByText('Save')).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
  })

  it('honors saved locale over browser languages', () => {
    render(
      <I18nProvider savedLocale="ko">
        <TProbe />
      </I18nProvider>
    )
    // ko dictionary has no 'save' yet -> English fallback, but lang flips.
    expect(document.documentElement.lang).toBe('ko')
    expect(screen.getByText('Save')).toBeInTheDocument()
  })
})

describe('router', () => {
  it('parses the quick-panel route', () => {
    expect(parseLocation('?panel=1', '').route).toBe('panel')
    expect(parseLocation('', '#panel').route).toBe('panel')
  })

  it('parses screen routes and query overrides', () => {
    expect(parseLocation('', '#doctor').route).toBe('doctor')
    expect(parseLocation('?screen=settings', '').route).toBe('settings')
    expect(parseLocation('', '').route).toBe('session')
    expect(parseLocation('', '#overlay').route).toBe('overlay')
  })
})
