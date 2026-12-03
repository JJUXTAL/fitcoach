import { useLiveQuery } from 'dexie-react-hooks'
import { db, type PlannedSession, type Settings } from '../db'
import { call } from './strava'
import { isoDay } from './format'
import { addDays } from './planner'
import { stepLines, toZwo } from './workouts'

/** Rad-Einheiten des Plans → Intervals.icu-Kalender → Zwift (Intervals überträgt 7 Tage im Voraus) */

export interface ZwiftPushState {
  hash?: string
  at?: string
  sent?: number
  removed?: number
  busy?: boolean
  error?: string | null
}

const KEY = 'intervals-plan'
const DAYS = 14

export function useZwiftPush(): ZwiftPushState {
  const v = useLiveQuery(() => db.kv.get(KEY), [])
  return (v?.value as ZwiftPushState) ?? {}
}

async function setState(patch: Partial<ZwiftPushState>) {
  const cur = ((await db.kv.get(KEY))?.value as ZwiftPushState) ?? {}
  await db.kv.put({ key: KEY, value: { ...cur, ...patch } })
}

function workout(x: PlannedSession, ftp: number) {
  const desc = [x.description, ...stepLines(x.steps ?? [], ftp)].join('\n')
  return {
    id: x.id,
    date: x.date,
    time: x.time ?? '18:00',
    name: x.title,
    description: desc,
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

let running: Promise<unknown> | null = null

/** Plan senden. Ohne `force` nur, wenn sich seit dem letzten Senden etwas geändert hat. */
export async function pushPlanToIntervals(s: Settings, force = false) {
  if (running) return running
  running = (async () => {
    const from = isoDay()
    const to = addDays(from, DAYS)
    const sessions = await db.plannedSessions.where('date').between(from, to, true, true).toArray()
    const workouts = sessions
      .filter((x) => x.category === 'rad' && x.status !== 'ausgelassen' && (x.steps?.length ?? 0) > 0)
      .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
      .map((x) => workout(x, s.ftp ?? 250))
    const hash = hashOf({ workouts, from })
    const cur = ((await db.kv.get(KEY))?.value as ZwiftPushState) ?? {}
    if (!force && cur.hash === hash && !cur.error) return cur
    await setState({ busy: true, error: null })
    try {
      const r = await call<{ configured: boolean; sent?: number; removed?: number; at?: string }>('intervals-plan', { workouts, from, to })
      if (!r.configured) throw new Error('Intervals.icu ist nicht eingerichtet: Secret INTERVALS_API_KEY in Supabase fehlt.')
      await setState({ busy: false, hash, at: r.at ?? new Date().toISOString(), sent: r.sent ?? 0, removed: r.removed ?? 0 })
      return r
    } catch (e) {
      const msg = (e as Error).message
      await setState({ busy: false, error: /Unbekannte Aktion/.test(msg) ? 'Die Supabase-Funktion ist veraltet – bitte bright-responder neu deployen.' : msg })
      throw e
    }
  })().finally(() => {
    running = null
  })
  return running
}
