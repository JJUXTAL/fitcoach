import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'

export const EQUIPMENT = [
  { key: 'langhantel', label: 'Langhantel / Rack' },
  { key: 'kurzhanteln', label: 'Kurzhanteln' },
  { key: 'kettlebell', label: 'Kettlebells' },
  { key: 'kabelzug', label: 'Kabelzug' },
  { key: 'beinpresse', label: 'Beinpresse' },
  { key: 'beinmaschinen', label: 'Beinbeuger / -strecker' },
  { key: 'smith', label: 'Smith Machine' },
  { key: 'trx', label: 'TRX / Schlingentrainer' },
  { key: 'box', label: 'Box / Step' },
  { key: 'medizinball', label: 'Medizinball' },
  { key: 'balance', label: 'Balance-Pad / Bosu' },
  { key: 'rudergeraet', label: 'Rudergerät' },
  { key: 'klimmzug', label: 'Klimmzugstange' },
  { key: 'laufband', label: 'Laufband' },
  { key: 'matte', label: 'Matte' },
] as const
export type Equipment = (typeof EQUIPMENT)[number]['key']

/** Fester Termin, z. B. Zwift-Training Mittwoch 19:00 */
export interface FixedSlot {
  id: string
  weekday: number // 0 = Montag
  time: string
  minutes: number
  title: string
  role: 'intensiv' | 'lang' | 'grundlage' | 'frei'
}

export interface AthleteProfile {
  experience: 'einsteiger' | 'fortgeschritten' | 'erfahren'
  limitations: string
  equipment: Equipment[]
  dayMinutes: number[] // verfügbare Minuten Mo–So (0 = Ruhetag)
  fixed: FixedSlot[]
  gymDays: number[] // bevorzugte Studio-Tage
  weekdayTime: string
  weekendTime: string
  winterMonths: number[] // 1–12
  winterSplit: { rad: number; laufen: number; kraft: number }
  summerSplit: { rad: number; laufen: number; kraft: number }
  gymPerWeekWinter: number
  gymPerWeekSummer: number
  treadmillMin: number
  indoorPreference: 'zwift' | 'gemischt' | 'draussen'
  goalWeightKg: number | null
  focus: string // Schwerpunkte in Stichworten
  freeText: string
  blockStart: string | null // Montag der ersten Woche des aktuellen 4-Wochen-Blocks
}

export const defaultAthlete: AthleteProfile = {
  experience: 'einsteiger',
  limitations: '',
  equipment: EQUIPMENT.map((e) => e.key),
  dayMinutes: [0, 90, 60, 90, 75, 180, 150],
  fixed: [
    { id: 'mi-zwift', weekday: 2, time: '19:00', minutes: 60, title: 'Zwift-Training', role: 'intensiv' },
    { id: 'so-zwift', weekday: 6, time: '06:00', minutes: 150, title: 'Zwift lang', role: 'lang' },
  ],
  gymDays: [1, 3, 5],
  weekdayTime: '18:00',
  weekendTime: '09:00',
  winterMonths: [11, 12, 1, 2, 3],
  winterSplit: { rad: 55, laufen: 10, kraft: 35 },
  summerSplit: { rad: 70, laufen: 15, kraft: 15 },
  gymPerWeekWinter: 3,
  gymPerWeekSummer: 1,
  treadmillMin: 10,
  indoorPreference: 'zwift',
  goalWeightKg: null,
  focus: 'Grundlagenausdauer, lange Touren in den Bergen, Gewicht',
  freeText: '',
  blockStart: null,
}

const KEY = 'athlete'

export function useAthlete(): AthleteProfile | undefined {
  const v = useLiveQuery(async () => (await db.kv.get(KEY)) ?? null, [])
  if (v === undefined) return undefined // lädt noch
  return { ...defaultAthlete, ...((v?.value as Partial<AthleteProfile>) ?? {}) }
}

export async function getAthlete(): Promise<AthleteProfile> {
  return { ...defaultAthlete, ...(((await db.kv.get(KEY))?.value as Partial<AthleteProfile>) ?? {}) }
}

export async function updateAthlete(patch: Partial<AthleteProfile>) {
  const cur = await getAthlete()
  await db.kv.put({ key: KEY, value: { ...cur, ...patch } })
}

export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
export const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
