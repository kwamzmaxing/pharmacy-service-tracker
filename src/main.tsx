import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './app/ErrorBoundary'
import { Snow } from './app/Festive'
import { watchErrors } from './lib/errors'
import { isNative } from './lib/native'

// The iPhone app: no zooming (pinch or double-tap) and app-like touch behaviour (see index.css, html.native)
if (isNative()) {
  document.documentElement.classList.add('native')
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover')
}

watchErrors()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
      <Snow />
    </ErrorBoundary>
  </StrictMode>,
)
