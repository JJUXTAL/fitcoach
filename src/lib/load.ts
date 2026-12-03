import type { Activity, ChecklistRun, Settings } from '../db'
import { isoDay, startOfWeek } from './format'

/* ---------- Kategorien ---------- */

export type Category = 'rad' | 'laufen' | 'kraft' | 'sonstiges'

export const CATEGORIES: { key: Category; label: string; color: string }[] = [
  { key: 'rad', label: 'Rad', color: 'var(--s1)' },
  { key: 'laufen', label: 'Laufen', color: 'var(--s2)' },
  { key: 'kraft', label: 'Kraft', color: 'var(--s3)' },
  { key: 'sonstiges', label: 'Sonstiges', color: 'var(--s4)' },
]

const RIDE = ['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide', 'EBikeRide', 'EMountainBikeRide', 'Velomobile', 'Handcycle']
const RUN = ['Run', 'TrailRun', 'VirtualRun']
const STRENGTH = ['WeightTraining', 'Workout', 'Crossfit', 'Yoga', 'Pilates', 'HighIntensityIntervalTraining']

export function category(type: string): Category {
  if (RIDE.includes(type)) return 'rad'
  if (RUN.includes(type)) return 'laufen'
  if (STRENGTH.includes(type)) return 'kraft'
  return 'sonstiges'
}

/* ---------- Einheiten vereinheitlichen ---------- */

export interface Session {
  key: string
  date: number
  category: Category
  type: string
  name: string
  seconds: number
  distanceM?: number
  elevationM?: number
  avgHr?: number
  avgPower?: number
  normPower?: number
  source: 'strava' | 'checkliste' | 'manuell'
  tss: number
  tssMethod: 'Leistung' | 'Puls' | 'Schätzung'
}

const DEFAULT_TSS_PER_HOUR: Record<Category, number> = { rad: 50, laufen: 60, kraft: 40, sonstiges: 30 }

/** Trainingsbelastung (TSS) – Leistung, sonst Puls, sonst Schätzung über die Dauer */
export function trainingLoad(
  a: { category: Category; seconds: number; avgPower?: number; normPower?: number; avgHr?: number },
  s: Pick<Settings, 'ftp' | 'maxHr' | 'lthr'>,
): { tss: number; method: Session['tssMethod'] } {
  const hours = a.seconds / 3600
  const np = a.normPower ?? a.avgPower
  if (a.category === 'rad' && np && s.ftp) {
    const IF = Math.min(np / s.ftp, 1.3)
    return { tss: Math.round(hours * IF * IF * 100), method: 'Leistung' }
  }
  const lthr = s.lthr ?? (s.maxHr ? s.maxHr * 0.89 : null)
  if (a.avgHr && lthr) {
    const IF = Math.min(a.avgHr / lthr, 1.2)
    return { tss: Math.round(hours * IF * IF * 100), method: 'Puls' }
  }
  return { tss: Math.round(hours * DEFAULT_TSS_PER_HOUR[a.category]), method: 'Schätzung' }
}

export function toSessions(acts: Activity[], runs: ChecklistRun[], s: Settings): Session[] {
  const out: Session[] = []
  for (const a of acts) {
    const cat = category(a.type)
    const base = { category: cat, seconds: a.movingTimeS, avgPower: a.avgPower, normPower: a.normPower, avgHr: a.avgHr }
    const l = trainingLoad(base, s)
    out.push({
      key: a.id,
      date: a.startDate,
      type: a.type,
      name: a.name,
      distanceM: a.distanceM,
      elevationM: a.elevationM,
      source: a.source === 'strava' ? 'strava' : 'manuell',
      ...base,
      tss: l.tss,
      tssMethod: l.method,
    })
  }
  for (const r of runs) {
    if (r.endedAt == null) continue
    const seconds = (r.endedAt - r.startedAt) / 1000
    const l = trainingLoad({ category: 'kraft', seconds }, s)
    out.push({
      key: `run:${r.id}`,
      date: r.startedAt,
      category: 'kraft',
      type: 'Checkliste',
      name: `${r.checklistName} (${r.checkedItemIds.length}/${r.items?.length ?? '?'})`,
      seconds,
      source: 'checkliste',
      tss: l.tss,
      tssMethod: 'Schätzung',
    })
  }
  return out.sort((a, b) => b.date - a.date)
}

/* ---------- Fitness / Ermüdung / Form ---------- */

export interface LoadPoint {
  day: string // yyyy-mm-dd
  t: number
  tss: number
  ctl: number // Fitness (42 Tage)
  atl: number // Ermüdung (7 Tage)
  tsb: number // Form = Fitness − Ermüdung (Vortag)
}

export function loadSeries(sessions: Session[], days = 90): LoadPoint[] {
  if (sessions.length === 0) return []
  const daily = new Map<string, number>()
  for (const s of sessions) daily.set(isoDay(new Date(s.date)), (daily.get(isoDay(new Date(s.date))) ?? 0) + s.tss)
  const first = new Date(Math.min(...sessions.map((s) => s.date)))
  const start = new Date(first.getFullYear(), first.getMonth(), first.getDate())
  const today = new Date()
  let ctl = 0
  let atl = 0
  const out: LoadPoint[] = []
  for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    const day = isoDay(d)
    const tss = daily.get(day) ?? 0
    const tsb = ctl - atl
    ctl += (tss - ctl) / 42
    atl += (tss - atl) / 7
    out.push({ day, t: d.getTime(), tss, ctl, atl, tsb })
  }
  return out.slice(-days)
}

export function formLabel(tsb: number): { label: string; tone: 'good' | 'neutral' | 'warn' | 'bad' } {
  if (tsb > 15) return { label: 'sehr frisch – Fitness sinkt', tone: 'neutral' }
  if (tsb > 5) return { label: 'frisch – bereit für Wettkampf', tone: 'good' }
  if (tsb >= -10) return { label: 'ausgeglichen', tone: 'good' }
  if (tsb >= -30) return { label: 'produktives Training', tone: 'neutral' }
  return { label: 'hohe Belastung – Erholung einplanen', tone: 'bad' }
}

/* ---------- Wochenumfang ---------- */

export interface WeekBucket {
  week: string // Montag yyyy-mm-dd
  t: number
  rad: number
  laufen: number
  kraft: number
  sonstiges: number
  total: number
  tss: number
}

export function weeklyVolume(sessions: Session[], weeks = 12): WeekBucket[] {
  const start = startOfWeek()
  start.setDate(start.getDate() - 7 * (weeks - 1))
  const buckets: WeekBucket[] = []
  for (let i = 0; i < weeks; i++) {
    const d = new Date(start)
    d.setDate(d.getDate() + 7 * i)
    buckets.push({ week: isoDay(d), t: d.getTime(), rad: 0, laufen: 0, kraft: 0, sonstiges: 0, total: 0, tss: 0 })
  }
  for (const s of sessions) {
    if (s.date < start.getTime()) continue
    const idx = Math.floor((startOfWeek(new Date(s.date)).getTime() - start.getTime()) / (7 * 86400000) + 0.01)
    const b = buckets[idx]
    if (!b) continue
    const h = s.seconds / 3600
    b[s.category] += h
    b.total += h
    b.tss += s.tss
  }
  return buckets
}
