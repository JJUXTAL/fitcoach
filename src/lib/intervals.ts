import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { call } from './strava'
import { supabase, syncNow } from './sync'

export interface IntervalsState {
  configured?: boolean
  connected?: boolean
  athlete?: string | null
  lastSync?: string | null
  lastImported?: number
  busy?: boolean
  error?: string | null
}

const KV_KEY = 'intervals'
const LAST_AUTO = 'fitcoach-intervals-last-auto'
const AUTO_INTERVAL = 30 * 60_000

export function useIntervals(): IntervalsState {
  const v = useLiveQuery(() => db.kv.get(KV_KEY), [])
  return (v?.value as IntervalsState) ?? {}
}

async function setState(patch: Partial<IntervalsState>) {
  const cur = ((await db.kv.get(KV_KEY))?.value as IntervalsState) ?? {}
  await db.kv.put({ key: KV_KEY, value: { ...cur, ...patch } })
}

export async function refreshIntervalsStatus() {
  const s = await call<IntervalsState>('intervals-status')
  await setState({ configured: s.configured, connected: s.connected, athlete: s.athlete ?? null, error: s.error ?? null })
  return s
}

/** Wellness-Werte der letzten `days` Tage importieren */
export async function importWellness(days = 14) {
  await setState({ busy: true, error: null })
  try {
    const r = await call<IntervalsState & { imported: number }>('intervals-sync', { days })
    await setState({ busy: false, lastSync: r.lastSync ?? new Date().toISOString(), lastImported: r.imported, configured: r.configured })
    localStorage.setItem(LAST_AUTO, String(Date.now()))
    await syncNow()
    return r
  } catch (e) {
    await setState({ busy: false, error: (e as Error).message })
    throw e
  }
}

async function autoImport() {
  if (!supabase) return
  const { data } = await supabase.auth.getSession()
  if (!data.session) return
  const st = ((await db.kv.get(KV_KEY))?.value as IntervalsState) ?? {}
  if (st.configured === false) return
  const last = Number(localStorage.getItem(LAST_AUTO)) || 0
  if (Date.now() - last < AUTO_INTERVAL) return
  localStorage.setItem(LAST_AUTO, String(Date.now()))
  try {
    const s = await refreshIntervalsStatus()
    if (s.connected) await importWellness(14)
  } catch (e) {
    console.warn('Intervals-Import fehlgeschlagen', e)
  }
}

let started = false
export function startIntervalsAutoImport() {
  if (started || !supabase) return
  started = true
  supabase.auth.onAuthStateChange((_e, session) => {
    if (session) setTimeout(autoImport, 2500)
  })
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && autoImport())
  setInterval(autoImport, AUTO_INTERVAL)
}

/** Manuelle Sync-Anforderung: Verbindung prüfen und die letzten `days` Tage importieren */
export async function syncIntervalsNow(days = 14) {
  await setState({ busy: true, error: null })
  let s: IntervalsState
  try {
    s = await refreshIntervalsStatus()
  } catch (e) {
    await setState({ busy: false, error: (e as Error).message })
    throw e
  }
  if (!s.configured) {
    const msg = 'Intervals.icu ist noch nicht eingerichtet: Secret INTERVALS_API_KEY in Supabase fehlt.'
    await setState({ busy: false, error: msg })
    throw new Error(msg)
  }
  if (!s.connected) {
    const msg = s.error ?? 'Intervals.icu nicht erreichbar – API-Schlüssel und Athlete-ID prüfen.'
    await setState({ busy: false, error: msg })
    throw new Error(msg)
  }
  return importWellness(days)
}
