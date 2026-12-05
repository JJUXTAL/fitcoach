import { useLiveQuery } from 'dexie-react-hooks'
import { db, type PlannedSession } from '../db'
import { call } from './strava'
import { stepLines, toZwo } from './workouts'

/** Einzelne Rad-Einheit → Intervals.icu-Kalender → Zwift (Intervals überträgt 7 Tage im Voraus) */

export interface ZwiftSent {
  at: string // gesendet
  date: string // Tag, an dem sie in Intervals.icu liegt
  hash: string // Inhalt beim Senden – erkennt spätere Änderungen
}

const KEY = 'zwift-sent'

export const canSendToZwift = (x: PlannedSession) => x.category === 'rad' && (x.steps?.length ?? 0) > 0

function workout(x: PlannedSession, ftp: number) {
  return {
    id: x.id,
    date: x.date,
    time: x.time ?? '18:00',
    name: x.title,
    description: [x.description, ...stepLines(x.steps ?? [], ftp)].join('\n'),
    minutes: x.minutes,
    zwo: toZwo(x.title, x.description, x.steps ?? []),
  }
}

function hashOf(v: unknown) {
  const t = JSON.stringify(v)
  let h = 5381
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0
  return String(h >>> 0)
}

export const sessionHash = (x: PlannedSession, ftp: number) => hashOf(workout(x, ftp))

async function sentMap(): Promise<Record<string, ZwiftSent>> {
  return ((await db.kv.get(KEY))?.value as Record<string, ZwiftSent>) ?? {}
}

export function useZwiftSent(id: string): ZwiftSent | null | undefined {
  return useLiveQuery(async () => (await sentMap())[id] ?? null, [id])
}

function friendly(e: unknown): Error {
  const msg = (e as Error).message
  return new Error(/Unbekannte Aktion/.test(msg) ? 'Der Server ist veraltet – bitte in Coolify neu deployen.' : msg)
}

const NOT_CONFIGURED = 'Intervals.icu ist nicht eingerichtet: INTERVALS_API_KEY fehlt in den Server-Einstellungen (Coolify).'

export async function sendSessionToZwift(x: PlannedSession, ftp: number) {
  const w = workout(x, ftp)
  const m = await sentMap()
  const prev = m[x.id]
  // auf einen anderen Tag verschoben: alten Eintrag zuerst entfernen
  if (prev && prev.date !== x.date) await call('intervals-remove', { id: x.id, date: prev.date }).catch(() => {})
  const r = await call<{ configured: boolean; at?: string }>('intervals-workout', { workout: w }).catch((e) => {
    throw friendly(e)
  })
  if (!r.configured) throw new Error(NOT_CONFIGURED)
  m[x.id] = { at: r.at ?? new Date().toISOString(), date: x.date, hash: hashOf(w) }
  await db.kv.put({ key: KEY, value: m })
}

export async function removeSessionFromZwift(x: PlannedSession) {
  const m = await sentMap()
  const date = m[x.id]?.date ?? x.date
  const r = await call<{ configured: boolean }>('intervals-remove', { id: x.id, date }).catch((e) => {
    throw friendly(e)
  })
  if (!r.configured) throw new Error(NOT_CONFIGURED)
  delete m[x.id]
  await db.kv.put({ key: KEY, value: m })
}
