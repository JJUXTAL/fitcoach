import { db, newId, type PlannedSession, type Proposal, type Settings } from '../db'
import { getAthlete, updateAthlete, WEEKDAYS_LONG, type AthleteProfile, type FixedSlot } from './athlete'
import { isoDay, startOfWeek } from './format'
import { category, loadSeries, toSessions } from './load'
import { computeRecovery } from './recovery'
import { hrZones } from './zones'
import { resolveExercise } from './exercises'
import { BIKE_INFO, bikeSteps, GYM_INFO, gymExercises, gymTss, outdoorText, runText, stepsTss, type BikeWorkout, type GymVariant } from './workouts'

const DAY = 864e5

/** Plan-Änderungen nacheinander ausführen (verhindert doppelte Einheiten) */
let queue: Promise<unknown> = Promise.resolve()
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn)
  queue = run.catch(() => undefined)
  return run
}
const addDays = (iso: string, n: number) => isoDay(new Date(Date.parse(iso + 'T12:00:00') + n * DAY))
const weekdayOf = (iso: string) => (new Date(iso + 'T12:00:00').getDay() + 6) % 7
export const mondayOf = (d: Date = new Date()) => isoDay(startOfWeek(d))

/** Woche im 4-Wochen-Block (1–3 Belastung, 4 Entlastung) */
export function blockWeek(monday: string, blockStart: string | null): number {
  if (!blockStart) return 1
  const weeks = Math.round((Date.parse(monday) - Date.parse(blockStart)) / (7 * DAY))
  return (((weeks % 4) + 4) % 4) + 1
}

export function isWinter(monday: string, a: AthleteProfile) {
  const month = new Date(addDays(monday, 3) + 'T12:00:00').getMonth() + 1
  return a.winterMonths.includes(month)
}

const LOAD = [0, 0.95, 1.0, 1.08, 0.6] // Faktor je Blockwoche

interface Ctx {
  a: AthleteProfile
  s: Settings
  z2: [number, number] | null
  recentHours: number | null // Ø Stunden/Woche der letzten 4 Wochen
  tsb: number | null
}

async function context(s: Settings): Promise<Ctx> {
  const a = await getAthlete()
  const acts = await db.activities.toArray()
  const sessions = toSessions(acts, s)
  const since = Date.now() - 28 * DAY
  const recent = sessions.filter((x) => x.date >= since)
  const recentHours = recent.length ? recent.reduce((t, x) => t + x.seconds, 0) / 3600 / 4 : null
  const series = loadSeries(sessions, 60)
  const tsb = series.length ? series[series.length - 1].tsb : null
  const z = s.maxHr ? hrZones(s.maxHr, s.restHr)[1] : null
  return { a, s, z2: z ? [z.from, z.to ?? z.from] : null, recentHours, tsb }
}

/** Wochenumfang in Minuten: Ziel aus den Einstellungen, behutsam an den bisherigen Umfang angepasst */
function weekBudget(c: Ctx, week: number) {
  const target = c.s.weeklyHours * 60
  let base = target
  if (c.recentHours != null) base = Math.max(target * 0.6, Math.min(target, c.recentHours * 60 * 1.1))
  let mins = base * LOAD[week]
  if (c.tsb != null && c.tsb < -30 && week !== 4) mins *= 0.9 // hohe Ermüdung: etwas weniger
  return Math.round(mins / 15) * 15
}

function bikeSession(c: Ctx, date: string, w: BikeWorkout, minutes: number, week: number, extra: Partial<PlannedSession> = {}): PlannedSession {
  const steps = bikeSteps(w, minutes, week)
  const info = BIKE_INFO[w]
  const ftp = c.s.ftp ?? 250
  return {
    id: newId(),
    date,
    category: 'rad',
    workout: w,
    title: info.title,
    minutes,
    intensity: info.intensity,
    tss: stepsTss(steps),
    description: info.goal,
    steps,
    blockWeek: week,
    status: 'geplant',
    source: 'regel',
    outdoor: outdoorText(w, minutes, ftp, c.z2),
    ...extra,
  }
}

function gymSession(c: Ctx, date: string, v: GymVariant, minutes: number, week: number, time: string): PlannedSession {
  const info = GYM_INFO[v]
  const tm = c.a.equipment.includes('laufband') ? c.a.treadmillMin : 0
  return {
    id: newId(),
    date,
    time,
    category: 'kraft',
    workout: `gym-${v}`,
    title: `Studio: ${info.title}`,
    minutes,
    intensity: week === 4 ? 'locker' : 'mittel',
    tss: gymTss(minutes, week),
    description: `${info.goal}${tm ? ` Aufwärmen: ${tm} Min locker auf dem Laufband.` : ''} Pausen 60–90 s zwischen den Sätzen.`,
    exercises: gymExercises(v, week, c.a.experience).map((e) => {
      const r = resolveExercise(e.id, c.a.equipment)
      return r ? { ...e, id: r.id, name: r.name } : e
    }),
    treadmillMin: tm || undefined,
    blockWeek: week,
    status: 'geplant',
    source: 'regel',
  }
}

/** Erstellt eine Woche nach Regeln */
function buildWeek(c: Ctx, monday: string): PlannedSession[] {
  const { a } = c
  const week = blockWeek(monday, a.blockStart)
  const winter = isWinter(monday, a)
  const split = winter ? a.winterSplit : a.summerSplit
  const budget = weekBudget(c, week)
  const used = [0, 0, 0, 0, 0, 0, 0]
  const out: PlannedSession[] = []
  const date = (wd: number) => addDays(monday, wd)
  const timeFor = (wd: number) => (wd >= 5 ? a.weekendTime : a.weekdayTime)

  // 1. Feste Termine
  const fixedBike: { slot: FixedSlot; s: PlannedSession }[] = []
  for (const f of a.fixed) {
    const w: BikeWorkout = f.role === 'lang' ? (week === 2 || week === 3 ? 'lang-kraftausdauer' : week === 4 ? 'grundlage' : 'lang') : f.role === 'grundlage' ? 'grundlage' : f.role === 'intensiv' ? 'grundlage' : 'grundlage'
    const s = bikeSession(c, date(f.weekday), w, f.minutes, week, { time: f.time, fixed: true, title: `${f.title} · ${BIKE_INFO[w].title}` })
    if (f.role === 'frei') {
      s.title = f.title
      s.description = 'Fester Termin – Inhalt nach eigener Wahl.'
      s.workout = 'frei'
      s.steps = undefined
      s.intensity = 'mittel'
      s.tss = Math.round((f.minutes / 60) * 60)
    }
    if (week === 4 && f.role === 'lang') s.description += ' Entlastungswoche: gern auf 90 Min kürzen.'
    used[f.weekday] += f.minutes
    out.push(s)
    fixedBike.push({ slot: f, s })
  }

  // 2. Studio
  const gymCount = winter ? a.gymPerWeekWinter : a.gymPerWeekSummer
  const gymMin = Math.max(45, Math.min(80, Math.round((budget * split.kraft) / 100 / Math.max(1, gymCount) / 5) * 5))
  const gymDays = [...a.gymDays, 0, 1, 3, 5, 4].filter((d, i, arr) => arr.indexOf(d) === i && a.dayMinutes[d] > 0).slice(0, gymCount)
  const variants: GymVariant[] = winter ? (gymCount >= 3 ? ['A', 'B', 'C'] : gymCount === 2 ? ['A', 'B'] : ['K']) : gymCount >= 2 ? ['K', 'C'] : ['K']
  gymDays.sort((x, y) => x - y).forEach((d, i) => {
    // Tag vor der langen Einheit: Athletik/Leicht statt schwerer Beine
    let v = variants[i % variants.length]
    if (a.fixed.some((f) => f.role === 'lang' && f.weekday === (d + 1) % 7) && v === 'A' && variants.includes('C')) v = 'C'
    const s = gymSession(c, date(d), v, gymMin, week, timeFor(d))
    used[d] += gymMin
    out.push(s)
  })
  // Varianten nicht doppelt
  const gyms = out.filter((x) => x.category === 'kraft')
  if (winter && gyms.length >= 2) {
    const seen = new Set<string>()
    const rest = variants.filter((v) => !gyms.some((g) => g.workout === `gym-${v}`))
    for (const g of gyms) {
      if (seen.has(g.workout) && rest.length) {
        const nv = rest.shift()!
        Object.assign(g, gymSession(c, g.date, nv, g.minutes, week, g.time!), { id: g.id })
      }
      seen.add(g.workout)
    }
  }

  // 3. Laufen (im Sommer eigene Läufe, im Winter Laufband beim Studio)
  if (!winter) {
    let runBudget = Math.round((budget * split.laufen) / 100)
    const runDays = [1, 4, 3, 0].filter((d) => a.dayMinutes[d] - used[d] >= 30 && !out.some((x) => x.date === date(d) && x.intensity === 'hart'))
    let n = 0
    for (const d of runDays) {
      if (runBudget < 25) break
      const m = Math.min(45, Math.max(25, Math.round(Math.min(runBudget, a.dayMinutes[d] - used[d]) / 5) * 5))
      const kind = n === 1 && week !== 4 ? 'steigerungen' : 'locker'
      out.push({
        id: newId(), date: date(d), time: timeFor(d), category: 'laufen', workout: `lauf-${kind}`, title: kind === 'steigerungen' ? 'Lauf mit Steigerungen' : 'Lockerer Lauf',
        minutes: m, intensity: 'locker', tss: Math.round((m / 60) * 55), description: runText(kind, m, c.z2), blockWeek: week, status: 'geplant', source: 'regel',
      })
      used[d] += m
      runBudget -= m
      n++
      if (n >= 2) break
    }
  }

  // 4. Weitere Radeinheiten bis zum Rad-Budget
  let bikeLeft = Math.round((budget * split.rad) / 100) - fixedBike.reduce((t, f) => t + f.slot.minutes, 0)
  // zuerst freie Tage, dann Zweit-Einheiten am Wochenende
  const order = [4, 0, 1, 3, 2, 5, 6].filter((d) => !out.some((x) => x.date === date(d))).concat([5, 6].filter((d) => out.some((x) => x.date === date(d))))
  const added: PlannedSession[] = []
  for (const d of order) {
    if (bikeLeft < 40) break
    const cap = a.dayMinutes[d] - used[d]
    const hasSession = out.some((x) => x.date === date(d))
    if (cap < 45) continue
    const m = Math.round(Math.min(cap, bikeLeft, d >= 5 ? 150 : 90) / 15) * 15
    if (m < 45) continue
    const s = bikeSession(c, date(d), 'grundlage', m, week, { time: hasSession ? (d >= 5 ? '15:00' : '19:30') : timeFor(d) })
    out.push(s)
    added.push(s)
    used[d] += m
    bikeLeft -= m
  }

  // 5. Intensität (polarisiert): feste Intensiv-Termine + eine weitere harte Einheit
  const intensiveFixed = fixedBike.filter((f) => f.slot.role === 'intensiv').map((f) => f.s)
  const hardPlan: BikeWorkout[] = week === 4 ? ['openers'] : winter ? (week === 2 ? ['schwelle', 'vo2max'] : ['vo2max', 'schwelle']) : week === 2 ? ['schwelle', 'kraftausdauer'] : ['vo2max', 'sweetspot']
  const longDay = a.fixed.find((f) => f.role === 'lang')?.weekday
  const beforeLong = longDay != null ? (longDay + 6) % 7 : -1
  const candidates = added
    .filter((x) => x.minutes >= 60 && !intensiveFixed.some((f) => Math.abs(weekdayOf(f.date) - weekdayOf(x.date)) < 2))
    .sort((x, y) => Number(weekdayOf(x.date) === beforeLong) - Number(weekdayOf(y.date) === beforeLong) || Math.abs(weekdayOf(y.date) - 2) - Math.abs(weekdayOf(x.date) - 2))
  const hardTargets = [...intensiveFixed, ...candidates].slice(0, week === 4 ? 1 : 2)
  hardTargets.forEach((t, i) => {
    const w = hardPlan[i] ?? hardPlan[0]
    const n = bikeSession(c, t.date, w, t.minutes, week, { time: t.time, fixed: t.fixed })
    const fixedTitle = a.fixed.find((f) => t.fixed && weekdayOf(t.date) === f.weekday)?.title
    Object.assign(t, { ...n, id: t.id, title: fixedTitle ? `${fixedTitle} · ${n.title}` : n.title })
  })
  // feste Intensiv-Termine in der Entlastungswoche: locker
  if (week === 4) for (const f of intensiveFixed) if (f.workout !== 'openers') Object.assign(f, { ...bikeSession(c, f.date, 'grundlage', f.minutes, week, { time: f.time, fixed: true }), id: f.id, title: `${a.fixed.find((x) => x.weekday === weekdayOf(f.date))?.title} · Grundlage` })

  return out.sort((x, y) => x.date.localeCompare(y.date) || (x.time ?? '').localeCompare(y.time ?? ''))
}

/** Plan für die nächsten Wochen erstellen bzw. aktualisieren. Erledigte, vergangene und geänderte Einheiten bleiben. */
export function generatePlan(s: Settings, weeks = 4, opts: { restartBlock?: boolean } = {}) {
  return serial(() => generatePlanNow(s, weeks, opts))
}

async function generatePlanNow(s: Settings, weeks: number, opts: { restartBlock?: boolean }) {
  let a = await getAthlete()
  const monday = mondayOf()
  if (!a.blockStart || opts.restartBlock) {
    await updateAthlete({ blockStart: monday })
    a = await getAthlete()
  }
  const c = await context(s)
  c.a = a
  const today = isoDay()
  const end = addDays(monday, weeks * 7)
  const existing = await db.plannedSessions.where('date').between(monday, end, true, false).toArray()
  const keep = existing.filter((x) => x.date < today || x.status !== 'geplant' || x.source !== 'regel')
  const keepDays = new Set(keep.filter((x) => x.source !== 'regel').map((x) => x.date))
  const remove = existing.filter((x) => !keep.includes(x)).map((x) => x.id)
  const fresh: PlannedSession[] = []
  for (let i = 0; i < weeks; i++) {
    const m = addDays(monday, i * 7)
    for (const x of buildWeek(c, m)) {
      if (x.date < today) continue
      if (keepDays.has(x.date) && keep.some((k) => k.date === x.date && k.category === x.category)) continue
      if (keep.some((k) => k.date === x.date && k.workout === x.workout)) continue
      fresh.push(x)
    }
  }
  await db.transaction('rw', db.plannedSessions, db.proposals, async () => {
    await db.plannedSessions.bulkDelete(remove)
    await db.plannedSessions.bulkPut(fresh)
    const open = await db.proposals.where('status').equals('offen').toArray()
    await db.proposals.bulkDelete(open.filter((p) => remove.includes(p.sessionId)).map((p) => p.id))
  })
  return { added: fresh.length, removed: remove.length }
}

/** Fehlende Wochen automatisch ergänzen (mindestens 2 Wochen im Voraus) */
export function ensurePlan(s: Settings) {
  return serial(async () => {
    const a = await getAthlete()
    if (!a.blockStart) return
    const last = await db.plannedSessions.orderBy('date').last()
    if (last && last.date < addDays(mondayOf(), 13)) await extendPlan(s, last.date)
  })
}

async function extendPlan(s: Settings, lastDate: string) {
  const c = await context(s)
  const start = addDays(mondayOf(new Date(lastDate + 'T12:00:00')), 7)
  const until = addDays(mondayOf(), 28)
  const fresh: PlannedSession[] = []
  for (let m = start; m < until; m = addDays(m, 7)) fresh.push(...buildWeek(c, m).filter((x) => x.date >= isoDay()))
  if (fresh.length) await db.plannedSessions.bulkPut(fresh)
}

/* ---------------- Abgleich mit Strava ---------------- */

const planCat = (type: string) => {
  const c = category(type)
  return c === 'sonstiges' ? null : c
}

export async function matchStrava() {
  const from = addDays(isoDay(), -21)
  const planned = await db.plannedSessions.where('date').between(from, isoDay(), true, true).toArray()
  const open = planned.filter((p) => p.status === 'geplant')
  if (!open.length) return 0
  const used = new Set(planned.filter((p) => p.activityId).map((p) => p.activityId))
  const acts = (await db.activities.where('startDate').aboveOrEqual(Date.parse(from)).toArray()).filter((x) => !used.has(x.id))
  const updates: PlannedSession[] = []
  for (const p of open.sort((x, y) => y.minutes - x.minutes)) {
    const match = acts.find((x) => !used.has(x.id) && isoDay(new Date(x.startDate)) === p.date && planCat(x.type) === (p.category === 'mobility' ? 'kraft' : p.category))
    if (match) {
      used.add(match.id)
      updates.push({ ...p, status: 'erledigt', activityId: match.id })
    }
  }
  if (updates.length) await db.plannedSessions.bulkPut(updates)
  return updates.length
}

/* ---------------- Vorschläge ---------------- */

export async function refreshProposals(s: Settings) {
  if (s.planAdjustMode === 'aus') return
  const today = isoDay()
  const monday = mondayOf()
  const week = await db.plannedSessions.where('date').between(monday, addDays(monday, 7), true, false).toArray()
  const existing = new Map((await db.proposals.toArray()).map((p) => [p.id, p]))
  const fresh: Proposal[] = []
  const later = (from: string) => week.filter((x) => x.date > from && x.date > today && x.category === 'rad' && !x.fixed && x.status === 'geplant' && (x.intensity === 'locker' || x.intensity === 'erholung'))

  // a) Erholung heute schlecht → harte Einheit tauschen oder entschärfen
  const rec = computeRecovery(await db.wellness.orderBy('date').toArray())
  if (rec && rec.date === today && rec.score < 50) {
    for (const x of week.filter((w) => w.date === today && w.status === 'geplant' && (w.intensity === 'hart' || w.intensity === 'mittel'))) {
      const swap = later(today)[0]
      const minutes = Math.max(45, Math.round((x.minutes * 0.7) / 15) * 15)
      const easy = bikeSteps('grundlage', minutes, x.blockWeek)
      fresh.push({
        id: `erholung-${x.id}`,
        createdAt: Date.now(),
        date: today,
        type: 'erholung',
        title: swap && !x.fixed && x.category === 'rad' ? `„${x.title}“ auf ${WEEKDAYS_LONG[weekdayOf(swap.date)]} verschieben` : x.category === 'rad' ? `„${x.title}“ heute locker fahren` : `„${x.title}“ heute leicht trainieren`,
        reason: `Erholungswert ${rec.score} (${rec.label}). ${rec.reasons.join(' · ')}`.trim(),
        sessionId: x.id,
        swapWithId: !x.fixed && x.category === 'rad' ? swap?.id : undefined,
        replacement:
          x.category === 'rad'
            ? { workout: 'grundlage', title: x.fixed ? `${x.title.split(' · ')[0]} · Grundlage` : 'Grundlage', minutes, intensity: 'locker', steps: easy, tss: stepsTss(easy), description: BIKE_INFO.grundlage.goal, outdoor: outdoorText('grundlage', minutes, s.ftp ?? 250, null) }
            : { intensity: 'locker', title: x.title + ' (leicht)', description: x.description + ' Heute nur 2 Sätze, leichtes Gewicht – Erholung ist eingeschränkt.' },
        status: 'offen',
      })
    }
  }

  // b) Verpasste harte Einheit diese Woche → auf einen späteren lockeren Tag legen
  for (const x of week.filter((w) => w.date < today && w.status === 'geplant' && w.intensity === 'hart' && w.category === 'rad')) {
    const swap = later(today).find((l) => l.minutes >= 60)
    if (!swap) continue
    fresh.push({
      id: `verpasst-${x.id}`,
      createdAt: Date.now(),
      date: today,
      type: 'verpasst',
      title: `Verpasste Einheit „${x.title.split(' · ').pop()}“ am ${WEEKDAYS_LONG[weekdayOf(swap.date)]} nachholen`,
      reason: `Am ${WEEKDAYS_LONG[weekdayOf(x.date)]} wurde keine passende Aktivität in Strava gefunden. Die lockere Einheit am ${WEEKDAYS_LONG[weekdayOf(swap.date)]} wird dafür durch den Inhalt ersetzt (Dauer ${swap.minutes} Min).`,
      sessionId: swap.id,
      replacement: (() => {
        const w = x.workout as BikeWorkout
        const steps = bikeSteps(w, swap.minutes, swap.blockWeek)
        return { workout: w, title: BIKE_INFO[w]?.title ?? x.title, intensity: x.intensity, steps, tss: stepsTss(steps), description: x.description }
      })(),
      status: 'offen',
    })
  }

  const toAdd = fresh.filter((p) => !existing.has(p.id))
  if (!toAdd.length) return
  if (s.planAdjustMode === 'automatisch') {
    await db.proposals.bulkPut(toAdd)
    for (const p of toAdd) await acceptProposal(p.id)
  } else await db.proposals.bulkPut(toAdd)
}

export async function acceptProposal(id: string) {
  const p = await db.proposals.get(id)
  if (!p) return
  await db.transaction('rw', db.plannedSessions, db.proposals, async () => {
    const x = await db.plannedSessions.get(p.sessionId)
    if (x) {
      if (p.swapWithId) {
        const y = await db.plannedSessions.get(p.swapWithId)
        if (y) {
          const content = (z: PlannedSession) => ({ workout: z.workout, title: z.title, intensity: z.intensity, steps: z.steps ? bikeSteps(z.workout as BikeWorkout, z === x ? y.minutes : x.minutes, z.blockWeek) : undefined, description: z.description, outdoor: z.outdoor })
          const cx = content(x)
          const cy = content(y)
          await db.plannedSessions.put({ ...x, ...cy, title: x.fixed ? `${x.title.split(' · ')[0]} · ${y.title}` : y.title, tss: cy.steps ? stepsTss(cy.steps) : y.tss, source: 'vorschlag' })
          await db.plannedSessions.put({ ...y, ...cx, title: x.title.split(' · ').pop()!, tss: cx.steps ? stepsTss(cx.steps) : x.tss, source: 'vorschlag' })
        }
      } else if (p.replacement) {
        await db.plannedSessions.put({ ...x, ...p.replacement, source: 'vorschlag' })
      }
    }
    await db.proposals.put({ ...p, status: 'angenommen' })
  })
}

export async function rejectProposal(id: string) {
  const p = await db.proposals.get(id)
  if (p) await db.proposals.put({ ...p, status: 'abgelehnt' })
}

export async function setSessionStatus(id: string, status: PlannedSession['status']) {
  const x = await db.plannedSessions.get(id)
  if (x) await db.plannedSessions.put({ ...x, status, activityId: status === 'geplant' ? undefined : x.activityId })
}

export { addDays, weekdayOf }
