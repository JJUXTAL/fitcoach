import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Scale, Timer, Flag, ListChecks, ChevronRight, Zap, HeartPulse } from 'lucide-react'
import { db } from '../db'
import { daysBetween, fmtDate, fmtHours, fmtNum, isoDay, startOfWeek, toDate } from '../lib/format'
import { useSettings } from '../lib/settings'
import { bmi, bmiLabel } from '../lib/zones'
import { Badge, Card, List, Page, Row, SectionTitle, Stat } from '../components/ui'
import { SyncIndicator } from '../components/SyncSection'
import { WeightChart } from '../components/WeightChart'

function greeting() {
  const h = new Date().getHours()
  if (h < 11) return 'Guten Morgen'
  if (h < 18) return 'Hallo'
  return 'Guten Abend'
}

export default function Dashboard() {
  const s = useSettings()
  const nav = useNavigate()

  const d = useLiveQuery(async () => {
    const weights = await db.weights.orderBy('date').toArray()
    const weekStart = startOfWeek().getTime()
    const acts = await db.activities.where('startDate').aboveOrEqual(weekStart).toArray()
    const runs = await db.runs.filter((r) => r.endedAt !== null).toArray()
    const weekRuns = runs.filter((r) => r.startedAt >= weekStart)
    const weekSeconds = acts.reduce((a, x) => a + x.movingTimeS, 0) + weekRuns.reduce((a, r) => a + (r.endedAt! - r.startedAt) / 1000, 0)
    const goals = (await db.goals.toArray()).filter((g) => g.active && g.eventDate && g.eventDate >= isoDay()).sort((a, b) => a.eventDate!.localeCompare(b.eventDate!))
    const activeRun = (await db.runs.toArray()).find((r) => r.endedAt === null)
    const lists = await db.checklists.orderBy('order').limit(4).toArray()
    return {
      weights,
      weekSessions: acts.length + weekRuns.length,
      weekSeconds,
      nextGoal: goals[0],
      activeRun,
      lists,
    }
  }, [])

  if (!d) return null
  const latest = d.weights.at(-1)
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - 30)
  const ref30 = d.weights.filter((w) => w.date <= isoDay(cutoff)).at(-1)
  const delta30 = latest && ref30 ? latest.weightKg - ref30.weightKg : null
  const recentWeights = d.weights.filter((w) => w.date >= isoDay(new Date(Date.now() - 90 * 86400000)))
  const weekTarget = s.weeklyHours * 3600

  return (
    <Page title={`${greeting()}${s.name ? `, ${s.name}` : ''}`} action={<SyncIndicator onClick={() => nav('/einstellungen')} />}>
      <p className="-mt-3 px-1 text-ink2">{new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</p>

      {d.activeRun && (
        <Card onClick={() => nav(`/checklisten/${d.activeRun!.checklistId}`)} className="flex items-center gap-3 bg-accent text-white">
          <Timer size={22} />
          <div className="flex-1">
            <div className="font-semibold">{d.activeRun.checklistName} läuft</div>
            <div className="text-sm opacity-90">{d.activeRun.checkedItemIds.length} Übungen abgehakt – weiter</div>
          </div>
          <ChevronRight size={20} />
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Stat
          icon={<Scale size={15} />}
          label="Gewicht"
          value={latest ? fmtNum(latest.weightKg) : '–'}
          unit={latest ? 'kg' : undefined}
          sub={
            delta30 != null
              ? `${delta30 > 0 ? '+' : delta30 < 0 ? '−' : '±'}${fmtNum(Math.abs(delta30))} kg / 30 Tage`
              : latest
                ? `am ${fmtDate(latest.date)}`
                : 'noch kein Eintrag'
          }
        />
        <Stat
          icon={<HeartPulse size={15} />}
          label="BMI"
          value={latest && s.heightCm ? fmtNum(bmi(latest.weightKg, s.heightCm)) : '–'}
          sub={latest && s.heightCm ? bmiLabel(bmi(latest.weightKg, s.heightCm)) : 'Größe in Einstellungen'}
        />
        <Stat
          icon={<Timer size={15} />}
          label="Diese Woche"
          value={fmtHours(d.weekSeconds).replace(' h', '')}
          unit="h"
          sub={
            <span className="block">
              {d.weekSessions} {d.weekSessions === 1 ? "Einheit" : "Einheiten"} · Ziel {s.weeklyHours} h
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-card2">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (d.weekSeconds / weekTarget) * 100)}%` }} />
              </span>
            </span>
          }
        />
        <Stat
          icon={<Zap size={15} />}
          label="FTP"
          value={s.ftp ?? '–'}
          unit={s.ftp ? 'W' : undefined}
          sub={s.ftp && latest ? `${fmtNum(s.ftp / latest.weightKg, 2)} W/kg` : 'Watt pro kg mit Gewicht'}
        />
      </div>

      {d.nextGoal && (
        <Card onClick={() => nav('/trainer')} className="flex items-center gap-3">
          <Flag className="text-accent" size={22} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{d.nextGoal.title}</div>
            <div className="text-sm text-ink2">{fmtDate(d.nextGoal.eventDate!)}</div>
          </div>
          <Badge tone="accent">noch {daysBetween(new Date(), toDate(d.nextGoal.eventDate!))} Tage</Badge>
        </Card>
      )}

      {recentWeights.length >= 2 && (
        <Card onClick={() => nav('/daten')}>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-semibold">Gewicht · 90 Tage</h3>
            <ChevronRight size={18} className="text-ink3" />
          </div>
          <WeightChart entries={recentWeights} height={150} />
        </Card>
      )}

      {d.lists.length > 0 && (
        <>
          <SectionTitle>Checklisten</SectionTitle>
          <List>
            {d.lists.map((l) => (
              <Row
                key={l.id}
                icon={<ListChecks size={20} className="text-accent" />}
                title={l.name}
                onClick={() => nav(`/checklisten/${l.id}`)}
                right={<ChevronRight size={18} className="text-ink3" />}
              />
            ))}
          </List>
        </>
      )}

      <Card className="border border-dashed border-line bg-transparent text-sm text-ink2">
        <b className="text-ink">Demnächst:</b> Strava-Trainings, Wochenumfang je Sportart, Fitness/Ermüdung/Form und der Tagesplan deines Trainers.
      </Card>
    </Page>
  )
}
