import { useSyncExternalStore } from 'react'
import { db, primaryKey, TABLES, type TableName } from '../db'
import { API_URL } from '../config'

/*
 * Local-first-Synchronisation
 * ---------------------------
 * - Alle Daten liegen lokal in IndexedDB (Dexie); die App funktioniert auch offline.
 * - Eine Dexie-Middleware merkt sich jede lokale Änderung (Tabelle + Schlüssel) in einer „Outbox“.
 * - push(): schickt die aktuellen Datensätze der Outbox an den eigenen Server (POST /api/records).
 *   Gelöschte Datensätze werden als „deleted“ markiert (Tombstone), damit andere Geräte sie ebenfalls löschen.
 * - pull(): holt alle Datensätze mit einer Änderungsnummer (seq) größer als der zuletzt gesehenen und übernimmt sie lokal.
 *   Datensätze mit noch nicht hochgeladenen lokalen Änderungen werden dabei übersprungen.
 * - Konflikte: die zuletzt gespeicherte Änderung gewinnt (pro Datensatz).
 * - Echtzeit: der Server meldet Änderungen per Server-Sent Events (/api/events) → sofortiger pull().
 */

type Key = string // `${table}|${id}`
const OUTBOX_KEY = 'fitcoach-outbox'
const SESSION_KEY = 'fitcoach-session'
const cursorKey = (uid: string) => `fitcoach-sync-cursor-${uid}`
const initKey = (uid: string) => `fitcoach-sync-init-${uid}`

/* ---------------- Status ---------------- */

export interface Session {
  token: string
  user: { id: string; email: string }
}

export interface SyncStatus {
  configured: boolean
  session: Session | null
  state: 'aus' | 'bereit' | 'läuft' | 'offline' | 'fehler'
  lastSync: number | null
  pending: number
  error: string | null
}

function loadSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Session | null
    return s?.token && s.user?.id ? s : null
  } catch {
    return null
  }
}

let status: SyncStatus = {
  configured: true,
  session: loadSession(),
  state: 'aus',
  lastSync: Number(localStorage.getItem('fitcoach-last-sync')) || null,
  pending: 0,
  error: null,
}
const listeners = new Set<() => void>()
function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch }
  listeners.forEach((l) => l())
}
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )
}

/* ---------------- Outbox ---------------- */

// Schlüssel → Änderungszähler (damit eine Änderung während des Uploads nicht verloren geht)
const outbox = new Map<Key, number>(
  (JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]') as Key[]).map((k) => [k, 0]),
)
let seq = 1
function saveOutbox() {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify([...outbox.keys()]))
  setStatus({ pending: outbox.size })
}
function track(table: TableName, ids: unknown[]) {
  if (!ids.length) return
  for (const id of ids) outbox.set(`${table}|${String(id)}`, seq++)
  saveOutbox()
  schedulePush()
}

/** Transaktionen, die Änderungen vom Server übernehmen, werden nicht erneut hochgeladen. */
const remoteTransactions = new WeakSet<object>()

db.use({
  stack: 'dbcore',
  name: 'sync-tracker',
  create(down) {
    return {
      ...down,
      table(name) {
        const table = down.table(name)
        if (!(TABLES as readonly string[]).includes(name)) return table
        const pk = primaryKey(name as TableName)
        return {
          ...table,
          async mutate(req) {
            const res = await table.mutate(req)
            if (remoteTransactions.has(req.trans as object)) return res
            if (req.type === 'add' || req.type === 'put') {
              track(name as TableName, req.values.map((v) => (v as Record<string, unknown>)[pk]))
            } else if (req.type === 'delete') {
              track(name as TableName, req.keys)
            } else if (req.type === 'deleteRange') {
              console.warn('deleteRange wird nicht synchronisiert', name)
            }
            return res
          },
        }
      },
    }
  },
})

/* ---------------- Server ---------------- */

/** Adresse der Schnittstelle – leer = gleicher Server wie die App */
export const apiUrl = (path: string) => `${API_URL.replace(/\/$/, '')}${path}`

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Aufruf der eigenen Schnittstelle mit Anmelde-Token */
export async function api<T = unknown>(path: string, body?: unknown): Promise<T> {
  const token = status.session?.token
  const res = await fetch(apiUrl(path), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError(0, 'Server nicht erreichbar')
  })
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) {
    if (res.status === 401 && token && path !== '/api/login') setSession(null) // Token abgelaufen/ungültig
    throw new ApiError(res.status, data.error || `Fehler ${res.status}`)
  }
  return data as T
}

interface RemoteRecord {
  tbl: TableName
  id: string
  data: unknown
  deleted: boolean
  seq?: number
}

let events: EventSource | null = null
let pushTimer: ReturnType<typeof setTimeout> | undefined
let pullTimer: ReturnType<typeof setTimeout> | undefined
let running: Promise<void> | null = null

function schedulePush(delay = 800) {
  if (!status.session) return
  clearTimeout(pushTimer)
  pushTimer = setTimeout(() => syncNow(), delay)
}
function schedulePull(delay = 300) {
  clearTimeout(pullTimer)
  pullTimer = setTimeout(() => syncNow(), delay)
}

async function push() {
  if (outbox.size === 0) return
  const snapshot = new Map(outbox)
  const byTable = new Map<TableName, string[]>()
  for (const key of snapshot.keys()) {
    const i = key.indexOf('|')
    const t = key.slice(0, i) as TableName
    if (!(TABLES as readonly string[]).includes(t)) continue
    byTable.set(t, [...(byTable.get(t) ?? []), key.slice(i + 1)])
  }
  const records: RemoteRecord[] = []
  for (const [t, ids] of byTable) {
    const rows = await db.table(t).bulkGet(ids)
    ids.forEach((id, i) => records.push({ tbl: t, id, data: rows[i] ?? null, deleted: rows[i] == null }))
  }
  for (let i = 0; i < records.length; i += 500) await api('/api/records', { records: records.slice(i, i + 500) })
  // Nur Einträge entfernen, die seit dem Snapshot nicht erneut geändert wurden
  for (const [k, v] of snapshot) if (outbox.get(k) === v) outbox.delete(k)
  saveOutbox()
}

async function pull(uid: string): Promise<Set<Key>> {
  const seen = new Set<Key>()
  let since = Number(localStorage.getItem(cursorKey(uid))) || 0
  for (;;) {
    const { records: rows } = await api<{ records: RemoteRecord[] }>(`/api/records?since=${since}`)
    if (rows.length === 0) break
    await applyRemote(rows)
    rows.forEach((r) => seen.add(`${r.tbl}|${r.id}`))
    since = rows[rows.length - 1].seq!
    localStorage.setItem(cursorKey(uid), String(since))
    if (rows.length < 1000) break
  }
  return seen
}

async function applyRemote(rows: RemoteRecord[]) {
  await db.transaction('rw', db.tables, async (tx) => {
    remoteTransactions.add(tx.idbtrans)
    for (const r of rows) {
      if (!(TABLES as readonly string[]).includes(r.tbl)) continue
      if (outbox.has(`${r.tbl}|${r.id}`)) continue // lokale Änderung hat Vorrang und wird gleich hochgeladen
      const table = db.table(r.tbl)
      if (r.deleted || r.data == null) await table.delete(r.id)
      else await table.put(r.data)
    }
  })
}

/** Ersten Abgleich auf diesem Gerät: Server-Daten übernehmen, lokale Daten ergänzen. */
async function initialSync(uid: string) {
  const remoteKeys = await pull(uid)
  for (const t of TABLES) {
    const keys = (await db.table(t).toCollection().primaryKeys()) as string[]
    const missing = keys.filter((k) => !remoteKeys.has(`${t}|${k}`))
    if (missing.length) track(t, missing)
  }
  await push()
  localStorage.setItem(initKey(uid), '1')
}

export function syncNow(): Promise<void> {
  if (running) return running.then(() => syncNow())
  const uid = status.session?.user.id
  if (!uid) return Promise.resolve()
  if (!navigator.onLine) {
    setStatus({ state: 'offline' })
    return Promise.resolve()
  }
  running = (async () => {
    setStatus({ state: 'läuft', error: null })
    try {
      if (!localStorage.getItem(initKey(uid))) await initialSync(uid)
      else {
        await push()
        await pull(uid)
      }
      const now = Date.now()
      localStorage.setItem('fitcoach-last-sync', String(now))
      setStatus({ state: 'bereit', lastSync: now })
    } catch (e) {
      if (!status.session) setStatus({ state: 'aus', error: null })
      else setStatus({ state: navigator.onLine ? 'fehler' : 'offline', error: (e as Error).message })
    } finally {
      running = null
    }
  })()
  return running
}

function connectRealtime() {
  events?.close()
  events = null
  const token = status.session?.token
  if (!token || typeof EventSource === 'undefined') return
  events = new EventSource(apiUrl(`/api/events?token=${encodeURIComponent(token)}`))
  events.addEventListener('change', () => schedulePull())
  // nach einem Verbindungsabbruch verbindet sich EventSource selbst neu → verpasste Änderungen holen
  events.addEventListener('ready', () => schedulePull(0))
}

/* ---------------- Anmeldung ---------------- */

const sessionListeners = new Set<(s: Session | null) => void>()
/** Wird bei jeder An-/Abmeldung aufgerufen (und sofort mit dem aktuellen Stand). */
export function onSession(cb: (s: Session | null) => void): () => void {
  sessionListeners.add(cb)
  cb(status.session)
  return () => sessionListeners.delete(cb)
}

function setSession(session: Session | null) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  else localStorage.removeItem(SESSION_KEY)
  setStatus({ session, state: session ? (status.state === 'aus' ? 'bereit' : status.state) : 'aus' })
  if (started) {
    if (session) {
      connectRealtime()
      syncNow()
    } else {
      events?.close()
      events = null
    }
  }
  sessionListeners.forEach((l) => l(session))
}

let started = false
/** Einmal beim App-Start aufrufen. */
export function startSync() {
  if (started) return
  started = true
  if (status.session) {
    setStatus({ state: 'bereit' })
    connectRealtime()
    syncNow()
  }
  const kick = () => document.visibilityState === 'visible' && syncNow()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    // iOS beendet Verbindungen im Hintergrund – beim Zurückkehren neu aufbauen
    if (status.session && (!events || events.readyState === EventSource.CLOSED)) connectRealtime()
    syncNow()
  })
  window.addEventListener('online', kick)
  window.addEventListener('offline', () => setStatus({ state: 'offline' }))
  setInterval(kick, 60_000)
}

export async function signIn(email: string, password: string) {
  const res = await api<Session>('/api/login', { email, password })
  setSession({ token: res.token, user: res.user })
}

export async function signOut() {
  await syncNow().catch(() => {})
  const uid = status.session?.user.id
  setSession(null)
  if (uid) {
    localStorage.removeItem(cursorKey(uid))
    localStorage.removeItem(initKey(uid))
  }
}
