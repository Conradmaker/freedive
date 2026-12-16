import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { getBridge, isStudioBridge } from './bridge'
import { I18nProvider } from './i18n'
import './i18n/locales'
import { currentRoute } from './router'
import { OverlayHud } from './screens/OverlayHud'
import { QuickPanel } from './screens/QuickPanel'
import '@fontsource-variable/inter/wght.css'
import './styles/app.css'
import './styles/setup.css'
import './styles/icons.css'

function Root(): React.JSX.Element {
  const { route } = currentRoute()
  const [savedLocale, setSavedLocale] = useState<string | null>(null)

  // Seed the saved UI locale from settings v2 so the first paint already
  // uses the user's choice (ux-gap §5.5-3). Falls back to auto-detection.
  useEffect(() => {
    document.body.classList.toggle('is-overlay', route === 'overlay')
    document.body.classList.toggle('is-panel', route === 'panel')
    return () => {
      document.body.classList.remove('is-overlay')
      document.body.classList.remove('is-panel')
    }
  }, [route])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const view = await getBridge().invoke('settings.getV2')
        if (!cancelled && view?.locale && view.locale !== 'auto') setSavedLocale(view.locale)
      } catch {
        // studio without v2 or main not ready: auto-detect covers it
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const content =
    route === 'overlay' ? (
      <>
        {/* Studio preview: the panel sits top-center over the simulated desktop. */}
        {isStudioBridge() && (
          <div className="studio-panel-slot">
            <QuickPanel />
          </div>
        )}
        <OverlayHud />
      </>
    ) : route === 'panel' ? (
      <QuickPanel />
    ) : (
      <App />
    )

  return <I18nProvider savedLocale={savedLocale}>{content}</I18nProvider>
}

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')

createRoot(container).render(
  <StrictMode>
    <Root />
  </StrictMode>
)
