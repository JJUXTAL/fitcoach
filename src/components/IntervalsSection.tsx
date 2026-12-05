import { useEffect, useState } from 'react'
import { Bike, HeartPulse, RefreshCw, History } from 'lucide-react'
import { refreshIntervalsStatus, syncIntervalsNow, useIntervals } from '../lib/intervals'
import { useSyncStatus } from '../lib/sync'
import { fmtDate, fmtTime } from '../lib/format'
import { SectionTitle } from './ui'

export default function IntervalsSection() {
  const sync = useSyncStatus()
  const st = useIntervals()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (sync.session) refreshIntervalsStatus().catch((e) => setError((e as Error).message))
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
  const btn = 'flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-accent active:bg-card2 disabled:opacity-40'
  const status = !sync.session
    ? 'zuerst oben bei „Synchronisation“ anmelden'
    : st.busy
      ? 'Import läuft …'
      : st.configured === false
        ? 'noch nicht eingerichtet (API-Schlüssel fehlt auf dem Server)'
        : st.connected
          ? `verbunden${st.lastSync ? ` · Import ${fmtDate(Date.parse(st.lastSync))}, ${fmtTime(Date.parse(st.lastSync))}` : ''}${st.lastImported != null ? ` · ${st.lastImported} Tage` : ''}`
          : st.error ?? 'Status wird geprüft …'

  return (
    <>
      <SectionTitle>Intervals.icu (Garmin-Werte & Zwift)</SectionTitle>
      <div>
        <div className="divide-y divide-line overflow-hidden rounded-2xl bg-card">
          <div className="flex min-h-[52px] items-center gap-3 px-4 py-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-accent/12 text-accent">
              <HeartPulse size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate">{st.athlete || 'Intervals.icu'}</div>
              <div className="text-xs text-ink3">{status}</div>
            </div>
          </div>
          {sync.session && (
            <>
              <button type="button" className={btn} disabled={busy || st.busy} onClick={() => run(() => syncIntervalsNow(14))}>
                <RefreshCw size={18} className={busy || st.busy ? 'animate-spin' : ''} /> Jetzt synchronisieren (14 Tage)
              </button>
              <button type="button" className={btn} disabled={busy || st.busy} onClick={() => run(() => syncIntervalsNow(365))}>
                <History size={18} /> Letztes Jahr importieren
              </button>
            </>
          )}
        </div>
        <p className="px-4 pt-1.5 text-xs text-ink3">
          {error || st.error ? (
            <span className="text-red-500">{error || st.error}</span>
          ) : (
            'HRV, Ruhepuls, Schlaf u. a. kommen von Garmin über Intervals.icu und werden beim Öffnen der App automatisch geholt.'
          )}
        </p>
      </div>

      <div className="flex gap-3 px-4 text-xs text-ink3">
        <Bike size={16} className="mt-0.5 shrink-0 text-accent" />
        <p>
          Zwift: Rad-Einheiten schickst du einzeln aus dem Trainingsplan (Einheit öffnen → „An Zwift senden“). Einmalig in Intervals.icu unter Settings → Zwift verbinden und in Zwift die FTP auf deine FTP setzen.
        </p>
      </div>
    </>
  )
}
