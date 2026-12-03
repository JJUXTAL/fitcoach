import { db, type Settings } from '../db'
import { age, isoDay } from './format'
import { CATEGORIES, loadSeries, toSessions } from './load'
import { computeRecovery } from './recovery'
import { sportLabel } from './sports'
import { getAthlete } from './athlete'

const r1 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 10) / 10)

/**
 * Stellt die eigenen Daten kompakt für den Analyse-Chat zusammen.
 * Tabellen werden als Spalten + Zeilen übergeben, das spart Platz.
 */
export async function buildChatContext(s: Settings, days = 730): Promise<string> {
  const today = isoDay()
  const [acts, weights, wellness, goals, athlete, plan] = await Promise.all([
    db.activities.toArray(),
    db.weights.orderBy('date').toArray(),
    db.wellness.orderBy('date').toArray(),
    db.goals.toArray(),
    getAthlete(),
    db.plannedSessions.where('date').between(isoDay(new Date(Date.now() - 7 * 864e5)), isoDay(new Date(Date.now() + 21 * 864e5)), true, true).sortBy('date'),
  ])
  const sessions = toSessions(acts, s).sort((a, b) => a.date - b.date)
  const cut = Date.now() - days * 864e5
  const recent = sessions.filter((x) => x.date >= cut)
  const older = sessions.filter((x) => x.date < cut)

  // ältere Einheiten nur als Monatssummen
  const monthly = new Map<string, Record<string, number>>()
  for (const x of older) {
    const m = isoDay(new Date(x.date)).slice(0, 7)
    const row = monthly.get(m) ?? { einheiten: 0, stunden: 0, km: 0, tss: 0 }
    row.einheiten++
    row.stunden += x.seconds / 3600
    row.km += (x.distanceM ?? 0) / 1000
    row.tss += x.tss
    monthly.set(m, row)
  }

  const load = loadSeries(sessions, 180).filter((_, i, a) => i % 7 === (a.length - 1) % 7)
  const rec = computeRecovery(wellness)
  const wellCut = isoDay(new Date(Date.now() - Math.min(days, 180) * 864e5))

  return JSON.stringify({
    heute: today,
    profil: {
      alter: age(s.birthDate),
      geschlecht: s.sex,
      groesseCm: s.heightCm,
      ftpWatt: s.ftp,
      maxPuls: s.maxHr,
      ruhepuls: s.restHr,
      laktatschwellePuls: s.lthr,
      schwellenPaceLaufen: s.runThresholdPace || null,
      zeitProWocheStunden: s.weeklyHours,
      trainingstage: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].filter((_, i) => s.trainingDays[i]),
      sportarten: Object.entries(s.sports).filter(([, v]) => v).map(([k]) => k),
    },
    athletenprofil: {
      freitext: athlete.freeText || null,
      schwerpunkte: athlete.focus,
      einschraenkungen: athlete.limitations || 'keine',
      erfahrungKraft: athlete.experience,
      zielgewichtKg: athlete.goalWeightKg,
      verfuegbareMinutenMoBisSo: athlete.dayMinutes,
      festeTermine: athlete.fixed.map((f) => ({ wochentag: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][f.weekday], uhrzeit: f.time, minuten: f.minutes, titel: f.title, rolle: f.role })),
      wintermonate: athlete.winterMonths,
      verteilungWinter: athlete.winterSplit,
      verteilungSommer: athlete.summerSplit,
      studioProWocheWinter: athlete.gymPerWeekWinter,
      geraeteImStudio: athlete.equipment,
      radDrinnenDraussen: athlete.indoorPreference,
    },
    trainingsplan: {
      hinweis: 'Geplante Einheiten letzte Woche bis 3 Wochen voraus; blockWoche 4 = Entlastung',
      spalten: ['datum', 'uhrzeit', 'kategorie', 'titel', 'minuten', 'intensitaet', 'tss', 'blockWoche', 'status'],
      zeilen: plan.map((p) => [p.date, p.time ?? null, p.category, p.title, p.minutes, p.intensity, p.tss, p.blockWeek, p.date < today && p.status === 'geplant' ? 'verpasst' : p.status]),
    },
    ziele: goals.filter((g) => g.active).map((g) => ({ titel: g.title, schwerpunkt: g.focus, prioritaet: g.priority, termin: g.eventDate ?? null, notiz: g.notes ?? null })),
    kategorien: CATEGORIES.map((c) => `${c.key} = ${c.label}`),
    trainings: {
      hinweis: `Einheiten der letzten ${days} Tage aus Strava, ältere nur als Monatssummen. tssMethode: L = Leistung, P = Puls, S = Schätzung über die Dauer.`,
      spalten: ['datum', 'uhrzeit', 'sport', 'kategorie', 'name', 'minuten', 'km', 'hm', 'puls', 'watt', 'np', 'tss', 'tssMethode'],
      zeilen: recent.map((x) => {
        const d = new Date(x.date)
        return [
          isoDay(d),
          `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
          sportLabel(x.type),
          x.category,
          x.name,
          Math.round(x.seconds / 60),
          x.distanceM ? r1(x.distanceM / 1000) : null,
          x.elevationM ? Math.round(x.elevationM) : null,
          x.avgHr ? Math.round(x.avgHr) : null,
          x.avgPower ? Math.round(x.avgPower) : null,
          x.normPower ? Math.round(x.normPower) : null,
          x.tss,
          x.tssMethod[0],
        ]
      }),
    },
    trainingsAelterMonatssummen: [...monthly.entries()].map(([monat, v]) => ({ monat, einheiten: v.einheiten, stunden: r1(v.stunden), km: Math.round(v.km), tss: Math.round(v.tss) })),
    belastungWoechentlich: {
      hinweis: 'Fitness (CTL), Ermüdung (ATL), Form (TSB), jeweils am Stichtag, letzte 180 Tage',
      spalten: ['datum', 'fitness', 'ermuedung', 'form'],
      zeilen: load.map((p) => [p.day, r1(p.ctl), r1(p.atl), r1(p.tsb)]),
    },
    koerper: {
      spalten: ['datum', 'gewichtKg', 'koerperfettProzent', 'muskelProzent', 'wasserProzent'],
      zeilen: weights.map((w) => [w.date, w.weightKg, w.bodyFatPct ?? null, w.musclePct ?? null, w.waterPct ?? null]),
    },
    erholung: {
      hinweis: `Tageswerte aus Intervals.icu (Garmin), letzte ${Math.min(days, 180)} Tage`,
      spalten: ['datum', 'ruhepuls', 'hrv', 'schlafStunden', 'schlafScore', 'schritte', 'vo2max', 'stress', 'bereitschaft'],
      zeilen: wellness
        .filter((w) => w.date >= wellCut)
        .map((w) => [w.date, w.restingHR ?? null, w.hrv ?? null, w.sleepSecs ? r1(w.sleepSecs / 3600) : null, w.sleepScore ?? null, w.steps ?? null, w.vo2max ?? null, w.stress ?? null, w.readiness ?? null]),
    },
    erholungswertHeute: rec ? { datum: rec.date, wert: rec.score, einordnung: rec.label, gruende: rec.reasons } : null,
  })
}

/** Einleitung für den Export in eine KI-App (Copilot, Claude, …) */
export const EXPORT_PROMPT = `Du bist mein Analyse-Assistent für Training und Gesundheit. Unten stehen meine Daten aus der App FitCoach als JSON (Tabellen als Spalten + Zeilen).

Bitte:
- Antworte auf Deutsch, knapp und konkret, mit Zahlen aus den Daten (km, kg, Stunden, Watt, Puls).
- Stütze dich nur auf diese Daten; fehlt etwas, sag es offen.
- Rechne selbst nach und nenne den Zeitraum, auf den du dich beziehst.
- Keine medizinischen Diagnosen.

Begriffe: TSS = Trainingsbelastung einer Einheit; Fitness (CTL, 42 Tage), Ermüdung (ATL, 7 Tage), Form (TSB = CTL − ATL).

Bestätige kurz, dass du die Daten gelesen hast, und warte dann auf meine Fragen.

DATEN:
`
