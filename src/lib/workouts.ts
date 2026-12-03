import type { Intensity, PlannedExercise, WorkoutStep } from '../db'

/* ---------------- Rad-Workouts ---------------- */

export type BikeWorkout = 'grundlage' | 'lang' | 'lang-kraftausdauer' | 'vo2max' | 'schwelle' | 'sweetspot' | 'kraftausdauer' | 'openers' | 'erholung'

const min = (m: number) => Math.round(m * 60)

export const BIKE_INFO: Record<BikeWorkout, { title: string; intensity: Intensity; goal: string }> = {
  grundlage: { title: 'Grundlage', intensity: 'locker', goal: 'Aerobe Grundlage und Fettstoffwechsel. Locker, gleichmäßig, Unterhaltung möglich.' },
  lang: { title: 'Lange Grundlage', intensity: 'locker', goal: 'Ausdauer für lange Touren. Gleichmäßig in Zone 2, regelmäßig essen und trinken (ca. 60 g Kohlenhydrate pro Stunde).' },
  'lang-kraftausdauer': { title: 'Lange Grundlage mit Kraftausdauer', intensity: 'mittel', goal: 'Lange Ausdauer plus Bergkraft: Intervalle mit niedriger Trittfrequenz (60–70 U/min) wie an langen Anstiegen.' },
  vo2max: { title: 'VO2max-Intervalle', intensity: 'hart', goal: 'Hebt die maximale Sauerstoffaufnahme – das Dach für alle anderen Leistungen.' },
  schwelle: { title: 'Schwellenintervalle', intensity: 'hart', goal: 'Verbessert die Leistung, die du lange halten kannst (FTP) – entscheidend für lange Anstiege.' },
  sweetspot: { title: 'Sweet Spot', intensity: 'mittel', goal: 'Viel Trainingsreiz knapp unter der Schwelle bei überschaubarer Ermüdung.' },
  kraftausdauer: { title: 'Kraftausdauer (Berg)', intensity: 'mittel', goal: 'Niedrige Trittfrequenz unter Last – simuliert steile Anstiege.' },
  openers: { title: 'Locker mit Aktivierung', intensity: 'locker', goal: 'Entlastungswoche: locker fahren, kurze Spritzer halten die Beine wach.' },
  erholung: { title: 'Regeneration', intensity: 'erholung', goal: 'Aktive Erholung – sehr locker, Durchblutung fördern.' },
}

/** Baut die Schritte eines Workouts passend zur Dauer. week: 1–4 im Block */
export function bikeSteps(w: BikeWorkout, minutes: number, week: number): WorkoutStep[] {
  const total = min(minutes)
  const wu = min(minutes >= 75 ? 15 : 10)
  const cd = min(minutes >= 75 ? 10 : 5)
  const out: WorkoutStep[] = [{ kind: 'warmup', dur: wu, from: 0.45, to: 0.68, text: 'Einfahren' }]
  const fill = (used: number, power = 0.65, text = 'Grundlage Zone 2') => {
    const rest = total - wu - cd - used
    if (rest >= 60) out.push({ kind: 'steady', dur: rest, power, cadence: 90, text })
  }
  const block = (repeat: number, onMin: number, onPower: number, offMin: number, offPower: number, text: string, cadence?: number) => {
    const s: WorkoutStep = { kind: 'intervals', repeat, onDur: min(onMin), onPower, offDur: min(offMin), offPower, dur: repeat * min(onMin + offMin), text, cadence }
    out.push(s)
    return s.dur
  }
  let used = 0
  switch (w) {
    case 'grundlage':
      break
    case 'lang':
      fill(0, 0.68, 'Lange Grundlage Zone 2')
      out.push({ kind: 'cooldown', dur: cd, from: 0.6, to: 0.45, text: 'Ausfahren' })
      return out
    case 'lang-kraftausdauer': {
      const reps = week >= 3 ? 5 : 4
      out.push({ kind: 'steady', dur: min(20), power: 0.68, cadence: 90, text: 'Grundlage' })
      used += min(20) + block(reps, 8, 0.85, 6, 0.6, 'Kraftausdauer: 60–70 U/min, sitzend', 65)
      break
    }
    case 'vo2max':
      used = week >= 3 ? block(6, 4, 1.15, 4, 0.5, 'VO2max: hart, aber gleichmäßig') : block(5, 4, 1.12, 4, 0.5, 'VO2max: hart, aber gleichmäßig')
      break
    case 'schwelle':
      used = week >= 3 ? block(2, 20, 0.95, 8, 0.55, 'Schwelle') : block(3, 10, 0.98, 5, 0.55, 'Schwelle')
      break
    case 'sweetspot':
      used = week >= 3 ? block(3, 15, 0.9, 5, 0.55, 'Sweet Spot') : block(3, 12, 0.88, 5, 0.55, 'Sweet Spot')
      break
    case 'kraftausdauer':
      used = block(week >= 3 ? 6 : 5, 6, 0.82, 4, 0.55, 'Niedrige Trittfrequenz 60–70 U/min', 65)
      break
    case 'openers':
      out.push({ kind: 'steady', dur: min(10), power: 0.65, cadence: 90, text: 'Grundlage' })
      used = min(10) + block(3, 1, 1.1, 3, 0.55, 'Kurze Aktivierung, hohe Trittfrequenz')
      break
    case 'erholung':
      fill(0, 0.5, 'Sehr locker')
      out.push({ kind: 'cooldown', dur: cd, from: 0.5, to: 0.4, text: 'Ausfahren' })
      return out
  }
  fill(used)
  out.push({ kind: 'cooldown', dur: cd, from: 0.6, to: 0.45, text: 'Ausfahren' })
  return out
}

/** Trainingsbelastung (TSS) aus den Schritten */
export function stepsTss(steps: WorkoutStep[]): number {
  let sum = 0
  for (const s of steps) {
    if (s.kind === 'intervals') {
      sum += (s.repeat ?? 1) * ((s.onDur ?? 0) * (s.onPower ?? 0) ** 2 + (s.offDur ?? 0) * (s.offPower ?? 0) ** 2)
    } else {
      const p = s.power ?? ((s.from ?? 0.5) + (s.to ?? 0.5)) / 2
      sum += s.dur * p * p
    }
  }
  return Math.round((sum / 3600) * 100)
}

/** Schritte als lesbare Zeilen mit Watt */
export function stepLines(steps: WorkoutStep[], ftp: number): string[] {
  const w = (p: number) => `${Math.round(p * ftp)} W`
  const m = (sec: number) => (sec % 60 === 0 ? `${sec / 60} Min` : `${Math.round(sec / 6) / 10} Min`)
  return steps.map((s) => {
    if (s.kind === 'intervals') return `${s.repeat} × ${m(s.onDur!)} @ ${w(s.onPower!)} (${Math.round(s.onPower! * 100)} %), Pause ${m(s.offDur!)} @ ${w(s.offPower!)}${s.text ? ` – ${s.text}` : ''}`
    if (s.kind === 'steady') return `${m(s.dur)} @ ${w(s.power!)} (${Math.round(s.power! * 100)} %)${s.text ? ` – ${s.text}` : ''}`
    return `${m(s.dur)} ${s.text ?? ''}: ${w(s.from!)} → ${w(s.to!)}`
  })
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Zwift-Workout (.zwo) */
export function toZwo(name: string, description: string, steps: WorkoutStep[]): string {
  const body = steps
    .map((s) => {
      const cad = s.cadence ? ` Cadence="${s.cadence}"` : ''
      if (s.kind === 'warmup') return `    <Warmup Duration="${s.dur}" PowerLow="${s.from}" PowerHigh="${s.to}"/>`
      if (s.kind === 'cooldown') return `    <Cooldown Duration="${s.dur}" PowerLow="${s.from}" PowerHigh="${s.to}"/>`
      if (s.kind === 'steady') return `    <SteadyState Duration="${s.dur}" Power="${s.power}"${cad}/>`
      return `    <IntervalsT Repeat="${s.repeat}" OnDuration="${s.onDur}" OffDuration="${s.offDur}" OnPower="${s.onPower}" OffPower="${s.offPower}"${s.cadence ? ` Cadence="${s.cadence}"` : ''}/>`
    })
    .join('\n')
  return `<workout_file>
  <author>FitCoach</author>
  <name>${esc(name)}</name>
  <description>${esc(description)}</description>
  <sportType>bike</sportType>
  <tags><tag name="FitCoach"/></tags>
  <workout>
${body}
  </workout>
</workout_file>
`
}

/** Alternative für draußen */
export function outdoorText(w: BikeWorkout, minutes: number, ftp: number, z2: [number, number] | null): string {
  const out = Math.round((minutes * 1.15) / 15) * 15
  const hr = z2 ? ` bzw. Puls ${z2[0]}–${z2[1]}` : ''
  const base = `Draußen ca. ${out} Min (draußen rollt man öfter, darum etwas länger). Grundlage mit ${Math.round(0.56 * ftp)}–${Math.round(0.75 * ftp)} W${hr}.`
  switch (w) {
    case 'vo2max':
    case 'schwelle':
    case 'sweetspot':
      return `${base} Intervalle mit gleichen Watt an einem gleichmäßigen Anstieg oder auf einer ampelfreien Strecke.`
    case 'kraftausdauer':
    case 'lang-kraftausdauer':
      return `${base} Kraftausdauer-Intervalle an einem längeren Anstieg mit großem Gang (60–70 U/min, sitzend).`
    case 'openers':
      return `${base} 3 kurze Antritte von je 1 Minute.`
    default:
      return `${base} Flaches oder welliges Profil, Anstiege ruhig hochfahren.`
  }
}

/* ---------------- Studio ---------------- */

export type GymVariant = 'A' | 'B' | 'C' | 'K'

export const GYM_INFO: Record<GymVariant, { title: string; goal: string; exercises: string[] }> = {
  A: {
    title: 'Kraft Beine & Rumpf',
    goal: 'Grundkraft für Oberschenkel, Gesäß und Rumpf – mehr Druck am Berg.',
    exercises: ['goblet-squat', 'beinpresse', 'rdl-kh', 'step-up', 'beinbeuger', 'pallof-press', 'dead-bug'],
  },
  B: {
    title: 'Oberkörper & Stabi',
    goal: 'Rücken, Schultern und Rumpf für eine stabile, schmerzfreie Haltung auf langen Touren.',
    exercises: ['rudern-kabel', 'bankdruecken-kh', 'latzug-kabel', 'face-pull', 'farmers-walk', 'seitstuetz', 'bird-dog'],
  },
  C: {
    title: 'Athletik & Balance',
    goal: 'Explosivität, Koordination und Stabilität – leicht für die Beine, weil am Sonntag die lange Einheit folgt.',
    exercises: ['kb-swing', 'medball-slam', 'einbein-kreuzheben', 'box-step-down', 'bosu-einbein', 'copenhagen', 'plank'],
  },
  K: {
    title: 'Kraft-Erhalt Ganzkörper',
    goal: 'Kraft aus dem Winter halten mit wenig Zeitaufwand.',
    exercises: ['goblet-squat', 'rdl-kh', 'rudern-kabel', 'liegestuetz', 'pallof-press', 'seitstuetz'],
  },
}

const MOBILITY = ['hueftbeuger', 'brustwirbel-rotation', '90-90']

/** Sätze/Wiederholungen nach Blockwoche – für Einsteiger: Technik zuerst, dann steigern */
export function gymExercises(v: GymVariant, week: number, experience: string): PlannedExercise[] {
  const beginner = experience === 'einsteiger'
  const scheme =
    week === 4 ? { sets: 2, reps: '10', note: 'Entlastung: leichtes Gewicht' }
    : week === 1 ? { sets: beginner ? 2 : 3, reps: '12', note: 'Technik: Gewicht, mit dem 3 Wiederholungen mehr möglich wären' }
    : week === 2 ? { sets: 3, reps: '10', note: 'Gewicht etwas erhöhen, 2 Wiederholungen Reserve' }
    : { sets: 3, reps: beginner ? '8–10' : '6–8', note: 'Schwerer, 1–2 Wiederholungen Reserve' }
  const hold: Record<string, string> = { plank: '30–45 s', seitstuetz: '20–30 s je Seite', copenhagen: '15–20 s je Seite', 'bosu-einbein': '30 s je Bein', 'farmers-walk': '30 m', 'dead-bug': '8 je Seite', 'bird-dog': '8 je Seite', 'pallof-press': '10 je Seite', 'einbein-kreuzheben': '8 je Bein', 'step-up': '8 je Bein', 'box-step-down': '8 je Bein', 'medball-slam': '8', 'kb-swing': '15' }
  const ex = GYM_INFO[v].exercises.map((id) => ({ id, sets: scheme.sets, reps: hold[id] ?? scheme.reps, note: hold[id] ? undefined : scheme.note }))
  return [...ex, ...MOBILITY.map((id) => ({ id, sets: 1, reps: '45 s je Seite' }))]
}

/** Belastung einer Studio-Einheit (grobe Schätzung) */
export const gymTss = (minutes: number, week: number) => Math.round((minutes / 60) * (week === 4 ? 30 : 40))

/* ---------------- Laufen ---------------- */

export function runText(kind: 'locker' | 'steigerungen', minutes: number, z2: [number, number] | null) {
  const hr = z2 ? ` (Puls ${z2[0]}–${z2[1]})` : ''
  return kind === 'steigerungen'
    ? `${minutes} Min locker${hr}, am Ende 4 × 20 s Steigerungsläufe mit je 1 Min Gehpause.`
    : `${minutes} Min locker${hr} – Unterhaltungstempo, eher kurze Schritte.`
}
