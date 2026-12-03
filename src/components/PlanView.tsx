import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bike, Check, ChevronLeft, ChevronRight, Dumbbell, Footprints, Lightbulb, RefreshCw, Sparkles, X } from 'lucide-react'
import { db, type PlannedSession } from '../db'
import { useSettings } from '../lib/settings'
import { useAthlete, WEEKDAYS_LONG } from '../lib/athlete'
import { acceptProposal, addDays, blockWeek, ensurePlan, generatePlan, isWinter, matchStrava, mondayOf, refreshProposals, rejectProposal } from '../lib/planner'
import { fmtDate, fmtShortDate, isoDay } from '../lib/format'
import { Badge, Button, Card, Empty, Sheet } from './ui'
import { INTENSITY_LABEL, SessionDetail } from './SessionSheet'
import { pushPlanToIntervals } from '../lib/intervalsPlan'

const ICON = { rad: Bike, laufen: Footprints, kraft: Dumbbell, mobility: Dumbbell }

export function PlanView() {
  const s = useSettings()
  const a = useAthlete()
  const [offset, setOffset] = useState(0)
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState<PlannedSession | null>(null)
  const monday = addDays(mondayOf(), offset * 7)
  const sessions = useLiveQuery(() => db.plannedSessions.where('date').between(monday, addDays(monday, 7), true, false).toArray(), [monday])
  const proposals = useLiveQuery(() => db.proposals.where('status').equals('offen').toArray(), [])
  const anyPlan = useLiveQuery(() => db.plannedSessions.count(), [])
  const sKey = JSON.stringify(s)

  useEffect(() => {
    if (!a?.blockStart) return
    ;(async () => {
      await ensurePlan(s)
      await matchStrava()
      await refreshProposals(s)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.blockStart, sKey])

  // Rad-Einheiten automatisch an Intervals.icu → Zwift senden, wenn sich etwas ändert
  const upcoming = useLiveQuery(async () => {
    const from = isoDay()
    const list = await db.plannedSessions.where('date').between(from, addDays(from, 14), true, true).toArray()
    return JSON.stringify(list.filter((x) => x.category === 'rad').map((x) => [x.id, x.date, x.time, x.minutes, x.status, x.workout, x.title]))
  }, [])
  useEffect(() => {
    if (!s.intervalsZwift || upcoming === undefined) return
    const t = setTimeout(() => pushPlanToIntervals(s).catch((e) => console.warn('Zwift-Senden fehlgeschlagen', e)), 2500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upcoming, s.intervalsZwift, s.ftp])

  const byDay = useMemo(() => {
    const m = new Map<string, PlannedSession[]>()
    for (const x of (sessions ?? []).sort((p, q) => (p.time ?? '').localeCompare(q.time ?? ''))) m.set(x.date, [...(m.get(x.date) ?? []), x])
    return m
  }, [sessions])

  if (!a || anyPlan === undefined) return null

  if (!a.blockStart || anyPlan === 0) {
    return (
      <Empty
        icon={<Sparkles size={36} />}
        title="Noch kein Trainingsplan"
        text="Der Plan richtet sich nach deinem Athletenprofil, deinen Strava-Daten der letzten Wochen und läuft in 4-Wochen-Blöcken (3 Wochen Belastung, 1 Woche Entlastung). Prüfe vorher kurz dein Profil."
        action={
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await generatePlan(s, 4, { restartBlock: true })
              setBusy(false)
            }}
          >
            Plan erstellen
          </Button>
        }
      />
    )
  }

  const week = blockWeek(monday, a.blockStart)
  const winter = isWinter(monday, a)
  const list = sessions ?? []
  const planned = list.reduce((t, x) => t + x.minutes, 0)
  const done = list.filter((x) => x.status === 'erledigt')
  const tss = list.reduce((t, x) => t + x.tss, 0)
  const split = winter ? a.winterSplit : a.summerSplit
  const today = isoDay()

  return (
    <div className="space-y-3">
      {(proposals ?? []).map((p) => (
        <Card key={p.id} className="space-y-2 border border-accent/40">
          <div className="flex items-start gap-2">
            <Lightbulb size={18} className="mt-0.5 shrink-0 text-accent" />
            <div>
              <p className="font-semibold text-ink">{p.title}</p>
              <p className="text-[14px] text-ink2">{p.reason}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => acceptProposal(p.id)}>
              <Check size={16} /> Annehmen
            </Button>
            <Button size="sm" variant="secondary" onClick={() => rejectProposal(p.id)}>
              <X size={16} /> Ablehnen
            </Button>
          </div>
        </Card>
      ))}

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Vorige Woche" onClick={() => setOffset(offset - 1)} className="rounded-full p-1.5 text-accent active:bg-card2">
            <ChevronLeft size={22} />
          </button>
          <div className="text-center">
            <p className="font-semibold text-ink">
              {offset === 0 ? 'Diese Woche' : offset === 1 ? 'Nächste Woche' : `Woche ab ${fmtShortDate(monday)}`}
            </p>
            <p className="text-[13px] text-ink3">
              {fmtShortDate(monday)} – {fmtShortDate(addDays(monday, 6))} · Block-Woche {week}/4 {week === 4 ? '(Entlastung)' : '(Belastung)'}
            </p>
          </div>
          <button type="button" aria-label="Nächste Woche" onClick={() => setOffset(offset + 1)} className="rounded-full p-1.5 text-accent active:bg-card2">
            <ChevronRight size={22} />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-card2 py-2">
            <p className="text-[17px] font-semibold tabular-nums text-ink">{(planned / 60).toFixed(1).replace('.', ',')} h</p>
            <p className="text-[12px] text-ink3">geplant</p>
          </div>
          <div className="rounded-xl bg-card2 py-2">
            <p className="text-[17px] font-semibold tabular-nums text-ink">
              {done.length}/{list.length}
            </p>
            <p className="text-[12px] text-ink3">erledigt</p>
          </div>
          <div className="rounded-xl bg-card2 py-2">
            <p className="text-[17px] font-semibold tabular-nums text-ink">{tss}</p>
            <p className="text-[12px] text-ink3">TSS</p>
          </div>
        </div>
        <p className="text-[12px] text-ink3">
          {winter ? 'Wintermodus' : 'Sommermodus'}: Rad {split.rad} % · Laufen {split.laufen} % · Kraft {split.kraft} % · polarisiert (überwiegend locker, wenige harte Einheiten)
        </p>
      </Card>

      {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d, i) => {
        const items = byDay.get(d) ?? []
        return (
          <div key={d}>
            <p className={`px-1 pb-1 text-[13px] font-semibold ${d === today ? 'text-accent' : 'text-ink3'}`}>
              {WEEKDAYS_LONG[i]} · {fmtDate(d)}
              {d === today ? ' · heute' : ''}
            </p>
            {items.length === 0 ? (
              <p className="rounded-2xl bg-card px-4 py-3 text-[14px] text-ink3">Ruhetag</p>
            ) : (
              <div className="divide-y divide-line overflow-hidden rounded-2xl bg-card">
                {items.map((x) => {
                  const Icon = ICON[x.category]
                  const missed = x.status === 'geplant' && x.date < today
                  return (
                    <button key={x.id} type="button" onClick={() => setDetail(x)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-card2">
                      <Icon size={20} className={x.status === 'erledigt' ? 'text-green-500' : 'text-accent'} />
                      <div className="min-w-0 flex-1">
                        <p className={`truncate font-medium ${x.status === 'ausgelassen' ? 'text-ink3 line-through' : 'text-ink'}`}>{x.title}</p>
                        <p className="text-[13px] text-ink3">
                          {x.time ? `${x.time} · ` : ''}
                          {x.minutes} Min · {INTENSITY_LABEL[x.intensity]}
                          {x.source === 'vorschlag' ? ' · angepasst' : ''}
                        </p>
                      </div>
                      {x.status === 'erledigt' ? <Check size={18} className="text-green-500" /> : missed ? <Badge>verpasst</Badge> : x.intensity === 'hart' ? <Badge tone="accent">hart</Badge> : null}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      <div className="grid grid-cols-1 gap-2 pt-2">
        <Button
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await generatePlan(s)
            await matchStrava()
            setBusy(false)
          }}
        >
          <RefreshCw size={16} className={busy ? 'animate-spin' : ''} /> Plan neu berechnen
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={async () => {
            if (!confirm('Neuen 4-Wochen-Block ab dieser Woche starten? Geplante Einheiten ab heute werden neu erstellt.')) return
            setBusy(true)
            await generatePlan(s, 4, { restartBlock: true })
            setBusy(false)
          }}
        >
          Neuen Block ab dieser Woche starten
        </Button>
        <p className="px-1 text-center text-[12px] text-ink3">Erledigte und angepasste Einheiten bleiben beim Neuberechnen erhalten. Strava-Aktivitäten werden automatisch zugeordnet.</p>
      </div>

      <Sheet open={!!detail} onClose={() => setDetail(null)} title={detail?.title ?? ''}>
        {detail && <SessionDetail key={detail.id} session={detail} onClose={() => setDetail(null)} />}
      </Sheet>
    </div>
  )
}
