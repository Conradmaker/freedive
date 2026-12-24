import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { isStudioBridge } from './bridge'
import { I18nProvider } from './i18n'
import './i18n/locales'
import { currentRoute } from './router'
import { OverlayHud } from './screens/OverlayHud'
import { QuickPanel } from './screens/QuickPanel'
import { useAppStore } from './store/app-store'
import '@fontsource-variable/inter/wght.css'
import './styles/app.css'
import './styles/setup.css'
import './styles/page.css'
import './styles/models.css'
import './styles/recommended.css'
import './styles/activity.css'
import './styles/doctor.css'
import './styles/icons.css'

function Root(): React.JSX.Element {
  const { route } = currentRoute()
  // The saved language, from each window's copy of the settings: it arrives with the first state and
  // again whenever it changes, so the panel and overlay switch language with the main window.
  const savedLocale = useAppStore((state) => state.settings?.locale)

  useEffect(() => {
    document.body.classList.toggle('is-overlay', route === 'overlay')
    document.body.classList.toggle('is-panel', route === 'panel')
    return () => {
      document.body.classList.remove('is-overlay')
      document.body.classList.remove('is-panel')
    }
  }, [route])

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
