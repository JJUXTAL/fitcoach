import { useEffect, useState } from 'react'
import { Activity as ActivityIcon, Link2, RefreshCw, History, Unlink } from 'lucide-react'
import { connectStrava, disconnectStrava, importStrava, refreshStravaStatus, stravaConfigured, useStrava } from '../lib/strava'
import { useSyncStatus } from '../lib/sync'
import { fmtDate, fmtTime } from '../lib/format'
import { Button, SectionTitle } from './ui'

export default function StravaSection() {
  const sync = useSyncStatus()
  const st = useStrava()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Beim Öffnen der Einstellungen Status aktualisieren (z. B. nach Rückkehr von Strava)
  useEffect(() => {
    if (stravaConfigured() && sync.session) refreshStravaStatus().catch(() => {})
  }, [sync.session])

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const btn = 'flex min-h-[52px] w-full items-center gap-3 px-4 text-left active:bg-card2 disabled:opacity-40'

  return (
    <>
      <SectionTitle>Strava</SectionTitle>
      <div>
        <div className="divide-y divide-line overflow-hidden rounded-2xl bg-card">
          <div className="flex min-h-[52px] items-center gap-3 px-4 py-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#fc4c02]/12 text-[#fc4c02]">
              <ActivityIcon size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate">{st.connected ? st.athlete || 'Strava' : 'Strava'}</div>
              <div className="text-xs text-ink3">
                {!stravaConfigured()
                  ? 'Strava-App noch nicht eingerichtet'
                  : !sync.session
                    ? 'zuerst oben bei „Synchronisation“ anmelden'
                    : st.connected
                      ? st.busy
                        ? 'Import läuft …'
                        : st.lastSync
                          ? `verbunden · Import ${fmtDate(Date.parse(st.lastSync))}, ${fmtTime(Date.parse(st.lastSync))}${st.lastImported ? ` · ${st.lastImported} Aktivitäten` : ''}`
                          : 'verbunden'
                      : 'nicht verbunden'}
              </div>
            </div>
            {stravaConfigured() && sync.session && !st.connected && (
              <Button size="sm" disabled={busy} onClick={() => run(connectStrava)} className="bg-[#fc4c02]">
                <Link2 size={15} /> Verbinden
              </Button>
            )}
          </div>
          {st.connected && sync.session && (
            <>
              <button type="button" className={`${btn} text-accent`} disabled={busy || st.busy} onClick={() => run(() => importStrava())}>
                <RefreshCw size={18} className={st.busy ? 'animate-spin' : ''} /> Neue Aktivitäten importieren
              </button>
              <button
                type="button"
                className={`${btn} text-accent`}
                disabled={busy || st.busy}
                onClick={() => run(() => importStrava(true))}
              >
                <History size={18} /> Gesamte Historie importieren
              </button>
              <button
                type="button"
                className={`${btn} text-red-500`}
                disabled={busy}
                onClick={() => {
                  if (confirm('Strava-Verbindung trennen? Bereits importierte Aktivitäten bleiben erhalten.')) run(disconnectStrava)
                }}
              >
                <Unlink size={18} /> Verbindung trennen
              </button>
            </>
          )}
        </div>
        <p className="px-4 pt-1.5 text-xs text-ink3">
          {error || st.error
            ? <span className="text-red-500">{error || st.error}</span>
            : 'Neue Aktivitäten werden beim Öffnen der App automatisch importiert (höchstens alle 15 Minuten).'}
        </p>
      </div>
    </>
  )
}
