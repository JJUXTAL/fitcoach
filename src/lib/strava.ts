import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { api, onSession, syncNow } from './sync'

export interface StravaState {
  connected: boolean
  athlete?: string | null
  lastSync?: string | null
  lastImported?: number
  error?: string | null
  busy?: boolean
}

/** Strava läuft über den eigenen Server; ob die Zugangsdaten dort gesetzt sind, meldet der Status-Aufruf. */
export const stravaConfigured = () => true

const KV_KEY = 'strava'
const AUTO_INTERVAL = 15 * 60_000 // automatischer Import höchstens alle 15 Minuten
const LAST_AUTO = 'fitcoach-strava-last-auto'


export function useStrava(): StravaState {
  const v = useLiveQuery(() => db.kv.get(KV_KEY), [])
  const stored = v?.value as Partial<StravaState> | undefined
  return { ...stored, connected: stored?.connected ?? false }
}

async function setState(patch: Partial<StravaState>) {
  const cur = ((await db.kv.get(KV_KEY))?.value as StravaState) ?? { connected: false }
  await db.kv.put({ key: KV_KEY, value: { ...cur, ...patch } })
}

export async function call<T>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  return api<T>('/api/fn', { action, ...extra })
}

/** Startet die Anmeldung bei Strava. Die Rückleitung landet beim eigenen Server (/api/strava/callback). */
export async function connectStrava() {
  const { url } = await call<{ url: string }>('strava-start')
  window.location.href = url
}

export async function refreshStravaStatus() {
  const s = await call<StravaState>('status')
  await setState({ connected: s.connected, athlete: s.athlete ?? null, lastSync: s.lastSync ?? null })
  return s
}

export async function importStrava(full = false) {
  await setState({ busy: true, error: null })
  try {
    const r = await call<StravaState & { imported: number; rateLimited?: boolean }>('sync', { full })
    await setState({
      connected: r.connected,
      athlete: r.athlete ?? null,
      lastSync: r.lastSync ?? null,
      lastImported: r.imported,
      busy: false,
      error: r.rateLimited ? 'Strava-Limit erreicht – der Rest wird später importiert' : null,
    })
    localStorage.setItem(LAST_AUTO, String(Date.now()))
    await syncNow() // importierte Aktivitäten sofort holen
    return r
  } catch (e) {
    await setState({ busy: false, error: (e as Error).message })
    throw e
  }
}

export async function disconnectStrava() {
  await call('disconnect')
  await setState({ connected: false, athlete: null, lastSync: null, error: null })
}

/** Automatischer Import beim Öffnen der App (gedrosselt). */
export async function autoImportStrava() {
  if (!signedIn) return
  const last = Number(localStorage.getItem(LAST_AUTO)) || 0
  if (Date.now() - last < AUTO_INTERVAL) return
  localStorage.setItem(LAST_AUTO, String(Date.now()))
  try {
    const s = await refreshStravaStatus()
    if (s.connected) await importStrava()
  } catch (e) {
    console.warn('Strava-Import fehlgeschlagen', e)
  }
}

let started = false
let signedIn = false
export function startStravaAutoImport() {
  if (started) return
  started = true
  onSession((session) => {
    signedIn = !!session
    if (session) setTimeout(autoImportStrava, 1500)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') autoImportStrava()
  })
  setInterval(autoImportStrava, AUTO_INTERVAL)
}
