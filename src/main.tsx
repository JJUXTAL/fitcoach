import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { migrateLegacy } from './lib/migrate'
import { startSync } from './lib/sync'
import { startStravaAutoImport } from './lib/strava'

migrateLegacy().finally(() => {
  startSync()
  startStravaAutoImport()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <HashRouter>
        <App />
      </HashRouter>
    </StrictMode>,
  )
})
