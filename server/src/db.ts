// Datenbank: PostgreSQL. Alle App-Daten liegen in einer Tabelle `records` (wie bisher bei Supabase),
// dazu die Strava-Verbindung. Das Schema wird beim Start angelegt bzw. ergänzt.

import postgres from 'postgres'
import { EventEmitter } from 'node:events'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL fehlt (z. B. postgres://fitcoach:passwort@postgres:5432/fitcoach)')

export const sql = postgres(url, { max: 5, onnotice: () => {} })

export async function migrate() {
  await sql`create sequence if not exists records_seq`
  await sql`
    create table if not exists records (
      tbl        text        not null,
      id         text        not null,
      data       jsonb,
      deleted    boolean     not null default false,
      seq        bigint      not null default nextval('records_seq'),
      updated_at timestamptz not null default now(),
      primary key (tbl, id)
    )`
  await sql`create index if not exists records_seq_idx on records (seq)`
  await sql`
    create table if not exists strava_connection (
      one              boolean primary key default true check (one),
      athlete_id       bigint,
      athlete_name     text,
      access_token     text   not null,
      refresh_token    text   not null,
      expires_at       bigint not null,
      scope            text,
      last_activity_at bigint not null default 0,
      last_sync        timestamptz
    )`
  await sql`
    create table if not exists strava_oauth_states (
      state      text primary key,
      created_at timestamptz not null default now()
    )`
}

export interface RecordRow {
  tbl: string
  id: string
  data: unknown
  deleted: boolean
}

/** Meldet Änderungen an die offenen Echtzeit-Verbindungen (iPhone, iPad). */
export const changes = new EventEmitter()
changes.setMaxListeners(50)

// Schreibvorgänge nacheinander: so ist die Reihenfolge der Änderungsnummern (seq) gleich der Reihenfolge,
// in der sie sichtbar werden – kein Gerät verpasst eine Änderung.
let chain: Promise<unknown> = Promise.resolve()
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.catch(() => undefined)
  return run
}

export function upsertRecords(rows: RecordRow[]): Promise<number> {
  // gleicher Schlüssel mehrfach in einem Aufruf → letzter gewinnt
  const map = new Map<string, RecordRow>()
  for (const r of rows) map.set(`${r.tbl}|${r.id}`, r)
  const list = [...map.values()].map((r) => ({ tbl: r.tbl, id: r.id, data: r.data ?? null, deleted: !!r.deleted }))
  if (!list.length) return Promise.resolve(0)
  return serial(async () => {
    for (let i = 0; i < list.length; i += 500) {
      const part = list.slice(i, i + 500)
      await sql`
        insert into records (tbl, id, data, deleted, seq, updated_at)
        select x.tbl, x.id, x.data, x.deleted, nextval('records_seq'), now()
        from jsonb_to_recordset(${sql.json(part as never)}) as x(tbl text, id text, data jsonb, deleted boolean)
        on conflict (tbl, id) do update
          set data = excluded.data, deleted = excluded.deleted, seq = excluded.seq, updated_at = excluded.updated_at`
    }
    changes.emit('change')
    return list.length
  })
}

export async function recordsSince(since: number, limit = 1000) {
  const rows = await sql<{ tbl: string; id: string; data: unknown; deleted: boolean; seq: string }[]>`
    select tbl, id, data, deleted, seq::text as seq from records where seq > ${since} order by seq limit ${limit}`
  return rows.map((r) => ({ ...r, seq: Number(r.seq) }))
}

/** Einzelwert aus der Tabelle kv (z. B. settings, calendar) */
export async function kvValue<T = unknown>(key: string): Promise<T | undefined> {
  const [row] = await sql<{ data: { value?: T } | null }[]>`select data from records where tbl = 'kv' and id = ${key} and not deleted`
  return row?.data?.value
}
