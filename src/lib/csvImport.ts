import { db, newId, type WeightEntry } from '../db'
import { isoDay } from './format'

/*
 * Import von Waagen-Daten aus CSV (z. B. Export von VitaDock Online).
 * Der Parser ist tolerant: Trennzeichen (; , Tab), deutsche/englische Spaltennamen,
 * Dezimalkomma, verschiedene Datumsformate, Datum und Uhrzeit in einer oder zwei Spalten.
 */

export interface ParsedMeasurement {
  date: string // yyyy-mm-dd
  time: number // ms seit Mitternacht (für "erste Messung des Tages")
  weightKg: number
  bodyFatPct?: number
  musclePct?: number
  waterPct?: number
}

export interface CsvPreview {
  rows: ParsedMeasurement[] // eine Messung pro Tag
  totalLines: number
  skipped: number
  columns: { date: string; weight: string; fat?: string; muscle?: string; water?: string }
  from: string
  to: string
}

function splitLine(line: string, sep: string): string[] {
  const out: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"'
        i++
      } else q = !q
    } else if (c === sep && !q) {
      out.push(cur.trim())
      cur = ''
    } else cur += c
  }
  out.push(cur.trim())
  return out
}

function num(v: string | undefined): number | undefined {
  if (!v) return undefined
  const m = v.replace(/\s/g, '').match(/-?\d+(?:[.,]\d+)?/)
  if (!m) return undefined
  const n = parseFloat(m[0].replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

/** Datum (+ optional Uhrzeit) → [yyyy-mm-dd, ms seit Mitternacht] */
function parseDate(v: string): [string, number] | null {
  const s = v.trim()
  let y: number, m: number, d: number
  let rest = ''
  let r: RegExpMatchArray | null
  if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$/))) {
    ;[y, m, d] = [+r[1], +r[2], +r[3]]
    rest = r[4]
  } else if ((r = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(.*)$/))) {
    ;[d, m, y] = [+r[1], +r[2], +r[3]]
    rest = r[4]
  } else if ((r = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(.*)$/))) {
    // US-Format mm/dd, außer der erste Wert ist > 12
    const a = +r[1]
    const b = +r[2]
    ;[m, d] = a > 12 ? [b, a] : [a, b]
    y = +r[3]
    rest = r[4]
  } else return null
  if (y < 100) y += 2000
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  return [`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, parseTime(rest)]
}

function parseTime(v: string): number {
  const r = v.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i)
  if (!r) return 0
  let h = +r[1]
  if (r[4]?.toLowerCase() === 'pm' && h < 12) h += 12
  if (r[4]?.toLowerCase() === 'am' && h === 12) h = 0
  return ((h * 60 + +r[2]) * 60 + +(r[3] ?? 0)) * 1000
}

export function parseScaleCsv(text: string): CsvPreview {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) throw new Error('Die Datei enthält keine Messwerte.')

  // Kopfzeile: erste Zeile mit einer Gewichts-Spalte
  const headerIdx = lines.findIndex((l) => /gewicht|weight/i.test(l))
  if (headerIdx < 0) throw new Error('Keine Spalte „Gewicht“/„Weight“ gefunden.')
  const headerLine = lines[headerIdx]
  const sep = [';', '\t', ','].map((c) => [c, headerLine.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const header = splitLine(headerLine, sep).map((h) => h.replace(/^"|"$/g, ''))
  const find = (re: RegExp, not?: RegExp) => header.findIndex((h) => re.test(h) && !(not && not.test(h)))

  const iWeight = find(/gewicht|weight/i, /ziel|target|goal|muskel|muscle|knochen|bone/i)
  let iDate = find(/datum|date|zeitpunkt|messzeit|timestamp/i)
  if (iDate < 0) iDate = find(/time|zeit/i)
  const iTime = find(/^(uhrzeit|zeit|time)$/i)
  const iFat = find(/fett|fat/i, /visz|visc/i)
  const iMuscle = find(/muskel|muscle/i)
  const iWater = find(/wasser|water/i)
  if (iDate < 0) throw new Error('Keine Spalte „Datum“/„Date“ gefunden.')

  const byDay = new Map<string, ParsedMeasurement>()
  let skipped = 0
  const data = lines.slice(headerIdx + 1)
  for (const line of data) {
    const c = splitLine(line, sep).map((x) => x.replace(/^"|"$/g, ''))
    const dt = parseDate(c[iDate] ?? '')
    let w = num(c[iWeight])
    if (!dt || w == null) {
      skipped++
      continue
    }
    if (/lb/i.test(c[iWeight] ?? '') || /lb/i.test(header[iWeight])) w = w * 0.45359237
    if (w < 20 || w > 400) {
      skipped++
      continue
    }
    const time = iTime >= 0 ? parseTime(c[iTime] ?? '') : dt[1]
    const m: ParsedMeasurement = {
      date: dt[0],
      time,
      weightKg: Math.round(w * 10) / 10,
      bodyFatPct: iFat >= 0 ? num(c[iFat]) : undefined,
      musclePct: iMuscle >= 0 ? num(c[iMuscle]) : undefined,
      waterPct: iWater >= 0 ? num(c[iWater]) : undefined,
    }
    // Pro Tag die erste Messung (morgens) verwenden
    const prev = byDay.get(m.date)
    if (!prev || m.time < prev.time) byDay.set(m.date, m)
  }
  const rows = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date))
  if (rows.length === 0) throw new Error('Keine gültigen Messwerte erkannt.')
  return {
    rows,
    totalLines: data.length,
    skipped,
    columns: {
      date: header[iDate],
      weight: header[iWeight],
      fat: iFat >= 0 ? header[iFat] : undefined,
      muscle: iMuscle >= 0 ? header[iMuscle] : undefined,
      water: iWater >= 0 ? header[iWater] : undefined,
    },
    from: rows[0].date,
    to: rows[rows.length - 1].date,
  }
}

/** Übernimmt die Messungen: pro Tag ein Eintrag, vorhandene Einträge des Tages werden aktualisiert. */
export async function importMeasurements(rows: ParsedMeasurement[]): Promise<{ added: number; updated: number }> {
  let added = 0
  let updated = 0
  await db.transaction('rw', db.weights, async () => {
    const existing = await db.weights.toArray()
    const byDate = new Map(existing.map((e) => [e.date, e]))
    const puts: WeightEntry[] = []
    for (const r of rows) {
      if (r.date > isoDay()) continue
      const e = byDate.get(r.date)
      const entry: WeightEntry = {
        id: e?.id ?? newId(),
        date: r.date,
        weightKg: r.weightKg,
        bodyFatPct: r.bodyFatPct ?? e?.bodyFatPct ?? null,
        musclePct: r.musclePct ?? e?.musclePct ?? null,
        waterPct: r.waterPct ?? e?.waterPct ?? null,
        source: 'csv',
        note: e?.note,
      }
      if (e) updated++
      else added++
      puts.push(entry)
    }
    await db.weights.bulkPut(puts)
  })
  return { added, updated }
}
