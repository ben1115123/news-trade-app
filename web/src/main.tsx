import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource/barlow-semi-condensed/600.css'
import '@fontsource/barlow-semi-condensed/700.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import './index.css'
import App from './App.tsx'

// After an update, a page left open can ask for a file that no longer exists: load the new version once.
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('pulse_reloaded_at') ?? 0)
  if (Date.now() - last < 60_000) return
  sessionStorage.setItem('pulse_reloaded_at', String(Date.now()))
  e.preventDefault()
  window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Honour the phone's "reduce motion" setting everywhere */}
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
)
