import type { Wellness } from '../db'
import { isoDay } from './format'

/*
 * Erholungs-Einschätzung aus HRV, Ruhepuls und Schlaf.
 * Vergleich mit dem persönlichen Normalbereich (60 Tage), angelehnt an gängige HRV-Methoden.
 * Bewusst einfach und transparent – eine Orientierung, keine medizinische Bewertung.
 */

export interface Baseline {
  mean: number
  sd: number
  n: number
}

function baseline(values: number[]): Baseline | null {
  if (values.length < 7) return null
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) || 1
  return { mean, sd, n: values.length }
}

export interface Recovery {
  date: string
  score: number // 0–100
  label: string
  tone: 'good' | 'neutral' | 'bad'
  hrv?: number
  hrv7?: number
  hrvBase?: Baseline | null
  hrvStatus?: 'niedrig' | 'normal' | 'hoch'
  rhr?: number
  rhrBase?: Baseline | null
  sleepH?: number
  sleepScore?: number
  reasons: string[]
}

export function computeRecovery(wellness: Wellness[]): Recovery | null {
  if (wellness.length === 0) return null
  const sorted = [...wellness].sort((a, b) => a.date.localeCompare(b.date))
  const today = isoDay()
  const latest = [...sorted].reverse().find((w) => w.date <= today && (w.hrv || w.restingHR || w.sleepSecs))
  if (!latest) return null
  const cutoff = isoDay(new Date(Date.now() - 60 * 86400000))
  const prior = sorted.filter((w) => w.date >= cutoff && w.date < latest.date)

  const hrvBase = baseline(prior.map((w) => w.hrv).filter((v): v is number => !!v))
  const rhrBase = baseline(prior.map((w) => w.restingHR).filter((v): v is number => !!v))
  const last7 = sorted.filter((w) => w.date <= latest.date).slice(-7)
  const hrv7vals = last7.map((w) => w.hrv).filter((v): v is number => !!v)
  const hrv7 = hrv7vals.length ? hrv7vals.reduce((a, b) => a + b, 0) / hrv7vals.length : undefined

  let score = 70
  const reasons: string[] = []
  let hrvStatus: Recovery['hrvStatus']
  if (latest.hrv && hrvBase) {
    const z = (latest.hrv - hrvBase.mean) / hrvBase.sd
    score += Math.max(-20, Math.min(15, z * 10))
    hrvStatus = z < -1 ? 'niedrig' : z > 1 ? 'hoch' : 'normal'
    if (hrvStatus === 'niedrig') reasons.push('HRV unter deinem Normalbereich')
    if (hrvStatus === 'hoch') reasons.push('HRV über deinem Normalbereich')
  }
  if (latest.restingHR && rhrBase) {
    const diff = latest.restingHR - rhrBase.mean
    score -= Math.max(-6, Math.min(15, diff * 2.5))
    if (diff >= 5) reasons.push(`Ruhepuls ${Math.round(diff)} Schläge über normal`)
  }
  const sleepH = latest.sleepSecs ? latest.sleepSecs / 3600 : undefined
  if (sleepH != null) {
    score += Math.max(-20, Math.min(10, (sleepH - 7) * 8))
    if (sleepH < 6) reasons.push(`nur ${sleepH.toFixed(1).replace('.', ',')} h Schlaf`)
  }
  score = Math.round(Math.max(0, Math.min(100, score)))
  const tone = score >= 70 ? 'good' : score >= 50 ? 'neutral' : 'bad'
  const label = score >= 70 ? 'gut erholt' : score >= 50 ? 'normal' : 'eingeschränkt – eher locker trainieren'
  if (reasons.length === 0) reasons.push(hrvBase || rhrBase ? 'Werte im Normalbereich' : 'noch zu wenige Tage für deinen Normalbereich (mind. 7)')

  return {
    date: latest.date,
    score,
    label,
    tone,
    hrv: latest.hrv,
    hrv7,
    hrvBase,
    hrvStatus,
    rhr: latest.restingHR,
    rhrBase,
    sleepH,
    sleepScore: latest.sleepScore,
    reasons,
  }
}
