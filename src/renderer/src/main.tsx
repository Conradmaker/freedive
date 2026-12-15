import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { OverlayHud } from './screens/OverlayHud'
import './styles/app.css'

function Root(): React.JSX.Element {
  const [hash, setHash] = useState(() => (typeof location !== 'undefined' ? location.hash : ''))

  useEffect(() => {
    const onChange = (): void => setHash(location.hash)
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  const overlay = hash === '#overlay'

  useEffect(() => {
    document.body.classList.toggle('is-overlay', overlay)
    return () => {
      document.body.classList.remove('is-overlay')
    }
  }, [overlay])

  return overlay ? <OverlayHud /> : <App />
}

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')

createRoot(container).render(
  <StrictMode>
    <Root />
  </StrictMode>
)
