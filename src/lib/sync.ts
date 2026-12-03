import { createClient, type RealtimeChannel, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import { db, primaryKey, TABLES, type TableName } from '../db'
import { SUPABASE_KEY, SUPABASE_URL, syncConfigured } from '../config'

/*
 * Local-first-Synchronisation
 * ---------------------------
 * - Alle Daten liegen lokal in IndexedDB (Dexie); die App funktioniert auch offline.
 * - Eine Dexie-Middleware merkt sich jede lokale Änderung (Tabelle + Schlüssel) in einer „Outbox“.
 * - push(): schickt die aktuellen Datensätze der Outbox als Upsert an Supabase (Tabelle `records`).
 *   Gelöschte Datensätze werden als „deleted“ markiert (Tombstone), damit andere Geräte sie ebenfalls löschen.
 * - pull(): holt alle Datensätze, die seit dem letzten Abgleich geändert wurden, und übernimmt sie lokal.
 *   Datensätze mit noch nicht hochgeladenen lokalen Änderungen werden dabei übersprungen.
 * - Konflikte: die zuletzt gespeicherte Änderung gewinnt (pro Datensatz).
 * - Realtime: Änderungen anderer Geräte lösen sofort einen pull() aus.
 */

type Key = string // `${table}|${id}`
const OUTBOX_KEY = 'fitcoach-outbox'
const cursorKey = (uid: string) => `fitcoach-sync-cursor-${uid}`
const initKey = (uid: string) => `fitcoach-sync-init-${uid}`

/* ---------------- Status ---------------- */

export interface SyncStatus {
  configured: boolean
  session: Session | null
  state: 'aus' | 'bereit' | 'läuft' | 'offline' | 'fehler'
  lastSync: number | null
  pending: number
  error: string | null
}

let status: SyncStatus = {
  configured: syncConfigured(),
  session: null,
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

/* ---------------- Supabase ---------------- */

export const supabase: SupabaseClient | null = syncConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'fitcoach-auth' },
    })
  : null

interface RemoteRecord {
  user_id?: string
  tbl: TableName
  id: string
  data: unknown
  deleted: boolean
  updated_at?: string
}

let channel: RealtimeChannel | null = null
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

async function push(uid: string) {
  if (!supabase || outbox.size === 0) return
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
    ids.forEach((id, i) => records.push({ user_id: uid, tbl: t, id, data: rows[i] ?? null, deleted: rows[i] == null }))
  }
  for (let i = 0; i < records.length; i += 500) {
    const { error } = await supabase.from('records').upsert(records.slice(i, i + 500), { onConflict: 'user_id,tbl,id' })
    if (error) throw new Error(error.message)
  }
  // Nur Einträge entfernen, die seit dem Snapshot nicht erneut geändert wurden
  for (const [k, v] of snapshot) if (outbox.get(k) === v) outbox.delete(k)
  saveOutbox()
}

async function pull(uid: string): Promise<Set<Key>> {
  const seen = new Set<Key>()
  if (!supabase) return seen
  const cursor = localStorage.getItem(cursorKey(uid))
  // 2 Minuten Überlappung, damit keine gleichzeitig geschriebenen Datensätze verloren gehen
  let since = cursor ? new Date(Date.parse(cursor) - 120_000).toISOString() : '1970-01-01T00:00:00Z'
  let maxSeen = cursor ?? since
  for (;;) {
    const { data, error } = await supabase
      .from('records')
      .select('tbl,id,data,deleted,updated_at')
      .gt('updated_at', since)
      .order('updated_at', { ascending: true })
      .limit(1000)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as RemoteRecord[]
    if (rows.length === 0) break
    await applyRemote(rows)
    rows.forEach((r) => seen.add(`${r.tbl}|${r.id}`))
    since = rows[rows.length - 1].updated_at!
    if (since > maxSeen) maxSeen = since
    if (rows.length < 1000) break
  }
  localStorage.setItem(cursorKey(uid), maxSeen)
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
  await push(uid)
  localStorage.setItem(initKey(uid), '1')
}

export function syncNow(): Promise<void> {
  if (running) return running.then(() => syncNow())
  const uid = status.session?.user.id
  if (!supabase || !uid) return Promise.resolve()
  if (!navigator.onLine) {
    setStatus({ state: 'offline' })
    return Promise.resolve()
  }
  running = (async () => {
    setStatus({ state: 'läuft', error: null })
    try {
      if (!localStorage.getItem(initKey(uid))) await initialSync(uid)
      else {
        await push(uid)
        await pull(uid)
      }
      const now = Date.now()
      localStorage.setItem('fitcoach-last-sync', String(now))
      setStatus({ state: 'bereit', lastSync: now })
    } catch (e) {
      setStatus({ state: navigator.onLine ? 'fehler' : 'offline', error: (e as Error).message })
    } finally {
      running = null
    }
  })()
  return running
}

function connectRealtime(uid: string) {
  if (!supabase) return
  channel?.unsubscribe()
  channel = supabase
    .channel(`records-${uid}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${uid}` }, () => schedulePull())
    .subscribe()
}

let started = false
/** Einmal beim App-Start aufrufen. */
export function startSync() {
  if (started || !supabase) return
  started = true
  supabase.auth.onAuthStateChange((event, session) => {
    const prev = status.session?.user.id
    setStatus({ session, state: session ? status.state === 'aus' ? 'bereit' : status.state : 'aus' })
    if (session && (prev !== session.user.id || event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
      connectRealtime(session.user.id)
      syncNow()
    }
    if (!session) {
      channel?.unsubscribe()
      channel = null
    }
  })
  const kick = () => document.visibilityState === 'visible' && syncNow()
  document.addEventListener('visibilitychange', kick)
  window.addEventListener('online', kick)
  window.addEventListener('offline', () => setStatus({ state: 'offline' }))
  setInterval(kick, 60_000)
}

export async function signIn(email: string, password: string) {
  if (!supabase) throw new Error('Synchronisation ist nicht eingerichtet')
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-Mail oder Passwort falsch' : error.message)
}

export async function signOut() {
  if (!supabase) return
  await syncNow().catch(() => {})
  const uid = status.session?.user.id
  await supabase.auth.signOut()
  if (uid) {
    localStorage.removeItem(cursorKey(uid))
    localStorage.removeItem(initKey(uid))
  }
}
