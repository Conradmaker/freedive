import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { I18nProvider } from './i18n'
import { currentRoute } from './router'
import { OverlayHud } from './screens/OverlayHud'
import { QuickPanel } from './screens/QuickPanel'
import './styles/app.css'

function Root(): React.JSX.Element {
  const { route } = currentRoute()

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
      <OverlayHud />
    ) : route === 'panel' ? (
      <QuickPanel />
    ) : (
      <App />
    )

  return <I18nProvider>{content}</I18nProvider>
}

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')

createRoot(container).render(
  <StrictMode>
    <Root />
  </StrictMode>
)
