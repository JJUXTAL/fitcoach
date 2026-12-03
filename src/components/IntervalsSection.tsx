import { useEffect, useState } from 'react'
import { Bike, HeartPulse, RefreshCw, History, Send } from 'lucide-react'
import { pushPlanToIntervals, useZwiftPush } from '../lib/intervalsPlan'
import { updateSettings, useSettings } from '../lib/settings'
import { refreshIntervalsStatus, syncIntervalsNow, useIntervals } from '../lib/intervals'
import { useSyncStatus } from '../lib/sync'
import { fmtDate, fmtTime } from '../lib/format'
import { SectionTitle, Toggle } from './ui'

export default function IntervalsSection() {
  const sync = useSyncStatus()
  const st = useIntervals()
  const s = useSettings()
  const zw = useZwiftPush()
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
        ? 'noch nicht eingerichtet (API-Schlüssel in Supabase fehlt)'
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

      {sync.session && (
        <div>
          <div className="divide-y divide-line overflow-hidden rounded-2xl bg-card">
            <div className="flex min-h-[52px] items-center gap-3 px-4 py-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-accent/12 text-accent">
                <Bike size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div>Rad-Einheiten an Zwift senden</div>
                <div className="text-xs text-ink3">
                  {zw.busy
                    ? 'wird gesendet …'
                    : zw.at
                      ? `zuletzt ${fmtDate(Date.parse(zw.at))}, ${fmtTime(Date.parse(zw.at))} · ${zw.sent ?? 0} Workouts${zw.removed ? ` · ${zw.removed} entfernt` : ''}`
                      : 'über den Intervals.icu-Kalender'}
                </div>
              </div>
              <Toggle checked={s.intervalsZwift} onChange={(v) => updateSettings({ intervalsZwift: v })} label="Rad-Einheiten an Zwift senden" />
            </div>
            <button type="button" className={btn} disabled={busy || zw.busy} onClick={() => run(() => pushPlanToIntervals(s, true))}>
              <Send size={18} /> Jetzt senden (nächste 14 Tage)
            </button>
          </div>
          <p className="px-4 pt-1.5 text-xs text-ink3">
            {zw.error ? (
              <span className="text-red-500">{zw.error}</span>
            ) : (
              'Die Rad-Einheiten des Plans landen als Indoor-Workouts im Intervals.icu-Kalender. Intervals.icu überträgt die nächsten 7 Tage an Zwift (einmalig in Intervals.icu unter Settings → Zwift verbinden). In Zwift: Workouts → Custom Workouts. FTP in Zwift auf deine FTP setzen.'
            )}
          </p>
        </div>
      )}
    </>
  )
}
