const dateFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
const shortDateFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' })
const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' })
const weekdayFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short' })

export const fmtDate = (d: number | string | Date) => dateFmt.format(toDate(d))
export const fmtShortDate = (d: number | string | Date) => shortDateFmt.format(toDate(d))
export const fmtTime = (d: number | Date) => timeFmt.format(toDate(d))
export const fmtWeekday = (d: number | string | Date) => weekdayFmt.format(toDate(d))

export function toDate(d: number | string | Date): Date {
  if (d instanceof Date) return d
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y, m, day] = d.split('-').map(Number)
    return new Date(y, m - 1, day)
  }
  return new Date(d)
}

/** yyyy-mm-dd in lokaler Zeit */
export function isoDay(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function fmtNum(n: number | null | undefined, digits = 1): string {
  if (n == null || Number.isNaN(n)) return '–'
  return n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** Dauer in ms oder s → "1:05 h" bzw. "12:34 min" */
export function fmtDuration(ms: number): string {
  const totalS = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(totalS / 3600)
  const m = Math.floor((totalS % 3600) / 60)
  const s = totalS % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')} h`
  return `${m}:${String(s).padStart(2, '0')} min`
}

export function fmtHours(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.round((seconds % 3600) / 60)
  return `${h}:${String(m).padStart(2, '0')} h`
}

/** Montag der Woche, 00:00 */
export function startOfWeek(d: Date = new Date()): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const wd = (r.getDay() + 6) % 7
  r.setDate(r.getDate() - wd)
  return r
}

export function daysBetween(a: Date, b: Date): number {
  const ms = toDate(isoDay(b)).getTime() - toDate(isoDay(a)).getTime()
  return Math.round(ms / 86400000)
}

export function age(birthDate: string): number | null {
  if (!birthDate) return null
  const b = toDate(birthDate)
  const now = new Date()
  let a = now.getFullYear() - b.getFullYear()
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) a--
  return a
}
