import { useEffect, useRef } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { useSettings } from './lib/settings'
import { useWakeLock } from './lib/wakelock'
import { useViewportFix } from './lib/viewport'
import TabBar from './components/TabBar'
import Dashboard from './pages/Dashboard'
import Data from './pages/Data'
import Trainer from './pages/Trainer'
import Checklists from './pages/Checklists'
import ChecklistRunPage from './pages/ChecklistRun'
import ChecklistEdit from './pages/ChecklistEdit'
import SettingsPage from './pages/Settings'
import StravaResult from './pages/StravaResult'

function useTheme(theme: 'auto' | 'hell' | 'dunkel', accent: string) {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dunkel' || (theme === 'auto' && mq.matches)
      document.documentElement.classList.toggle('dark', dark)
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#0a0c10' : '#f2f3f7'))
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accent)
  }, [accent])
}

export default function App() {
  const s = useSettings()
  useTheme(s.theme, s.accent)
  useViewportFix()
  const activeRuns = useLiveQuery(() => db.runs.filter((r) => r.endedAt === null).count(), [], 0)
  useWakeLock(s.keepAwake === 'immer' || (s.keepAwake === 'checkliste' && activeRuns > 0))

  // Nur der Inhaltsbereich scrollt – die Menüleiste sitzt fest darunter (iOS verschiebt sonst fixierte Leisten)
  const main = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    main.current?.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="app-shell flex flex-col">
      <main ref={main} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/daten" element={<Data />} />
        <Route path="/trainer" element={<Trainer />} />
        <Route path="/checklisten" element={<Checklists />} />
        <Route path="/checklisten/:id" element={<ChecklistRunPage />} />
        <Route path="/checklisten/:id/bearbeiten" element={<ChecklistEdit />} />
        <Route path="/einstellungen" element={<SettingsPage />} />
        <Route path="/strava-ergebnis" element={<StravaResult />} />
      </Routes>
      </main>
      <TabBar />
    </div>
  )
}
