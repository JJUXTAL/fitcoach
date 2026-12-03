import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { migrateLegacy } from './lib/migrate'
import { startSync } from './lib/sync'
import { startStravaAutoImport } from './lib/strava'
import { startIntervalsAutoImport } from './lib/intervals'
import { registerSW } from 'virtual:pwa-register'

// Updates aktiv suchen: beim Start, beim Zurückkehren in die App und stündlich
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => reg.update().catch(() => {})
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
    setInterval(check, 60 * 60_000)
  },
})

migrateLegacy().finally(() => {
  startSync()
  startStravaAutoImport()
  startIntervalsAutoImport()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <HashRouter>
        <App />
      </HashRouter>
    </StrictMode>,
  )
})
