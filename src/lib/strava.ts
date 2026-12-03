import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { STRAVA_CLIENT_ID, STRAVA_FUNCTION, SUPABASE_URL } from '../config'
import { supabase, syncNow } from './sync'

export interface StravaState {
  connected: boolean
  athlete?: string | null
  lastSync?: string | null
  lastImported?: number
  error?: string | null
  busy?: boolean
}

const KV_KEY = 'strava'
const AUTO_INTERVAL = 15 * 60_000 // automatischer Import höchstens alle 15 Minuten
const LAST_AUTO = 'fitcoach-strava-last-auto'

export const stravaConfigured = () => !!STRAVA_CLIENT_ID && !!supabase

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
  if (!supabase) throw new Error('Synchronisation ist nicht eingerichtet')
  const { data, error } = await supabase.functions.invoke(STRAVA_FUNCTION, { body: { action, ...extra } })
  if (error) {
    // Fehlermeldung der Funktion auslesen, falls vorhanden
    let msg = error.message
    try {
      const body = await (error as { context?: Response }).context?.json()
      if (body?.error) msg = body.error
    } catch {
      /* ignorieren */
    }
    throw new Error(msg)
  }
  return data as T
}

/** Startet die Anmeldung bei Strava. Die Rückleitung landet bei der Supabase-Funktion. */
export async function connectStrava() {
  if (!supabase) throw new Error('Bitte zuerst unter „Synchronisation“ anmelden')
  const state = crypto.randomUUID()
  const { error } = await supabase.from('strava_oauth_states').insert({ state })
  if (error) throw new Error(error.message)
  const redirect = `${SUPABASE_URL}/functions/v1/${STRAVA_FUNCTION}/callback`
  const url =
    'https://www.strava.com/oauth/authorize?' +
    new URLSearchParams({
      client_id: STRAVA_CLIENT_ID,
      response_type: 'code',
      redirect_uri: redirect,
      approval_prompt: 'auto',
      scope: 'read,activity:read_all',
      state,
    })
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
  if (!stravaConfigured()) return
  const { data } = await supabase!.auth.getSession()
  if (!data.session) return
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
export function startStravaAutoImport() {
  if (started || !stravaConfigured()) return
  started = true
  supabase!.auth.onAuthStateChange((_e, session) => {
    if (session) setTimeout(autoImportStrava, 1500)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') autoImportStrava()
  })
  setInterval(autoImportStrava, AUTO_INTERVAL)
}
