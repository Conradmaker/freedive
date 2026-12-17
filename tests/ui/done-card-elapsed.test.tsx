// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DoneCard } from '../../src/renderer/src/components/session/DoneCard'
import { I18nProvider } from '../../src/renderer/src/i18n'

const card = (elapsedMs: number) =>
  render(
    <I18nProvider initialLocale="en">
      <DoneCard text="Scrolled down." elapsedMs={elapsedMs} />
    </I18nProvider>
  )

afterEach(cleanup)

describe('done card run time', () => {
  it('hides a sub-second time and shows a real one', () => {
    card(400)
    expect(screen.queryByText('0:00')).toBeNull()
    cleanup()
    card(65_000)
    expect(screen.getByText('1:05')).toBeInTheDocument()
  })
})
