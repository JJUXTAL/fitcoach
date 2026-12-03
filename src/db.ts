import Dexie, { type EntityTable } from 'dexie'

/* ---------- Typen ---------- */

export type Sport = 'rennrad' | 'gravel' | 'mtb' | 'rolle' | 'laufen' | 'studio' | 'matte'
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6 // 0 = Montag

export interface Settings {
  // Profil
  name: string
  birthDate: string // yyyy-mm-dd
  sex: 'm' | 'w' | 'd'
  heightCm: number | null
  // Leistungswerte
  ftp: number | null
  maxHr: number | null
  restHr: number | null
  lthr: number | null
  runThresholdPace: string // mm:ss pro km
  // Training
  weeklyHours: number
  trainingDays: boolean[] // Index 0 = Montag
  sports: Record<Sport, boolean>
  // Trainer
  planAdjustMode: 'vorschlag' | 'automatisch' | 'aus'
  aiEnabled: boolean
  // Kalender
  calendarExport: boolean
  // Anzeige
  theme: 'auto' | 'hell' | 'dunkel'
  accent: string
  // Bildschirm
  keepAwake: 'immer' | 'checkliste' | 'aus'
  // Checklisten
  confirmFinish: boolean
}

export const defaultSettings: Settings = {
  name: '',
  birthDate: '',
  sex: 'm',
  heightCm: null,
  ftp: 290,
  maxHr: 190,
  restHr: null,
  lthr: null,
  runThresholdPace: '',
  weeklyHours: 10,
  trainingDays: [true, true, true, true, true, true, true],
  sports: { rennrad: true, gravel: true, mtb: true, rolle: true, laufen: true, studio: true, matte: true },
  planAdjustMode: 'vorschlag',
  aiEnabled: false,
  calendarExport: true,
  theme: 'auto',
  accent: '#f5365c',
  keepAwake: 'immer',
  confirmFinish: true,
}

export interface WeightEntry {
  id: string
  date: string // yyyy-mm-dd
  weightKg: number
  bodyFatPct?: number | null
  musclePct?: number | null
  waterPct?: number | null
  source?: 'manuell' | 'csv'
  note?: string
}

export interface Checklist {
  id: string
  name: string
  description?: string
  order: number
  createdAt: number
}

export interface ChecklistItem {
  id: string
  checklistId: string
  order: number
  title: string
  info?: string // z. B. "3 × 12, 40 kg"
}

export interface ChecklistRun {
  id: string
  checklistId: string
  checklistName: string
  startedAt: number
  endedAt: number | null // null = läuft gerade
  checkedItemIds: string[]
  // Momentaufnahme beim Abschluss, damit die Historie stimmt, auch wenn die Liste später geändert wird
  items?: { title: string; info?: string; checked: boolean }[]
}

export interface Goal {
  id: string
  title: string
  focus: 'rad' | 'laufen' | 'fitness' | 'allgemein'
  eventDate?: string // optional: Wettkampf/Termin
  priority: 'A' | 'B' | 'C'
  notes?: string
  active: boolean
  createdAt: number
}

/** Trainingseinheit (wird ab Phase 3 aus Strava importiert) */
export interface Activity {
  id: string // z. B. "strava:123456"
  source: 'strava' | 'manuell'
  type: string // Strava sport_type, z. B. Ride, Run, VirtualRide, WeightTraining
  name: string
  startDate: number
  movingTimeS: number
  elapsedTimeS?: number
  distanceM?: number
  elevationM?: number
  avgHr?: number
  maxHr?: number
  avgPower?: number
  normPower?: number
  kilojoules?: number
  calories?: number
  sufferScore?: number
  trainer?: boolean
  stravaId?: number
}

/** Tageswerte aus Intervals.icu (Garmin): HRV, Ruhepuls, Schlaf … */
export interface Wellness {
  id: string // yyyy-mm-dd
  date: string
  restingHR?: number
  hrv?: number // RMSSD ms
  hrvSDNN?: number
  sleepSecs?: number
  sleepScore?: number
  sleepQuality?: number
  avgSleepingHR?: number
  weight?: number
  bodyFat?: number
  vo2max?: number
  systolic?: number
  diastolic?: number
  steps?: number
  readiness?: number
  spO2?: number
  respiration?: number
  stress?: number
  source: 'intervals'
}

export interface KV {
  key: string
  value: unknown
}

/* ---------- Datenbank ---------- */

export const db = new Dexie('fitcoach-v2') as Dexie & {
  kv: EntityTable<KV, 'key'>
  weights: EntityTable<WeightEntry, 'id'>
  checklists: EntityTable<Checklist, 'id'>
  checklistItems: EntityTable<ChecklistItem, 'id'>
  runs: EntityTable<ChecklistRun, 'id'>
  goals: EntityTable<Goal, 'id'>
  activities: EntityTable<Activity, 'id'>
  wellness: EntityTable<Wellness, 'id'>
}

db.version(1).stores({
  kv: 'key',
  weights: 'id, date',
  checklists: 'id, order',
  checklistItems: 'id, checklistId, order',
  runs: 'id, checklistId, startedAt',
  goals: 'id, eventDate',
  activities: 'id, startDate, type',
})
db.version(2).stores({ wellness: 'id, date' })

/** Synchronisierte Tabellen und ihr Primärschlüssel */
export const TABLES = ['kv', 'weights', 'checklists', 'checklistItems', 'runs', 'goals', 'activities', 'wellness'] as const
export type TableName = (typeof TABLES)[number]
export const primaryKey = (t: TableName) => (t === 'kv' ? 'key' : 'id')

export const newId = () => crypto.randomUUID()
