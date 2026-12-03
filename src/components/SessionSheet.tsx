import { useState } from 'react'
import { Check, ChevronDown, Download, ListChecks, Mountain, RotateCcw, Send, Trash2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { checklistFromSession } from '../lib/checklists'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type PlannedSession } from '../db'
import { useSettings } from '../lib/settings'
import { useAthlete, WEEKDAYS_LONG } from '../lib/athlete'
import { resolveExercise } from '../lib/exercises'
import { ExerciseInfo } from './ExerciseInfo'
import { stepLines, toZwo } from '../lib/workouts'
import { setSessionStatus, weekdayOf } from '../lib/planner'
import { fmtDate, fmtTime } from '../lib/format'
import { canSendToZwift, removeSessionFromZwift, sendSessionToZwift, sessionHash, useZwiftSent } from '../lib/intervalsPlan'
import { useSyncStatus } from '../lib/sync'
import { Badge, Button, Card } from './ui'

export const INTENSITY_LABEL: Record<PlannedSession['intensity'], string> = { erholung: 'Erholung', locker: 'locker', mittel: 'mittel', hart: 'hart' }

function downloadZwo(x: PlannedSession, ftp: number) {
  const name = `${x.date} ${x.title}`
  const xml = toZwo(name, `${x.description} (FTP ${ftp} W)`, x.steps ?? [])
  const blob = new Blob([xml], { type: 'application/xml' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `FitCoach_${x.date}_${x.workout}.zwo`
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    URL.revokeObjectURL(a.href)
    a.remove()
  }, 1000)
}

function ZwiftSend({ x, ftp }: { x: PlannedSession; ftp: number }) {
  const sync = useSyncStatus()
  const sent = useZwiftSent(x.id)
  const [busy, setBusy] = useState<'send' | 'remove' | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!canSendToZwift(x) || sent === undefined) return null
  if (!sync.session) return <p className="text-[12px] text-ink3">Zum Senden an Zwift zuerst in den Einstellungen bei „Synchronisation“ anmelden.</p>
  const changed = !!sent && sent.hash !== sessionHash(x, ftp)
  const run = async (kind: 'send' | 'remove') => {
    setBusy(kind)
    setError(null)
    try {
      if (kind === 'send') await sendSessionToZwift(x, ftp)
      else await removeSessionFromZwift(x)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="space-y-2">
      <div className={sent ? 'grid grid-cols-[1fr_auto] gap-2' : ''}>
        <Button disabled={!!busy} onClick={() => run('send')}>
          <Send size={18} className={busy === 'send' ? 'animate-pulse' : ''} />
          {busy === 'send' ? 'Wird gesendet …' : sent ? (changed ? 'Änderung an Zwift senden' : 'Erneut an Zwift senden') : 'An Zwift senden'}
        </Button>
        {sent && (
          <Button variant="secondary" disabled={!!busy} onClick={() => run('remove')} aria-label="Aus Zwift entfernen" title="Aus Zwift entfernen">
            <Trash2 size={18} />
          </Button>
        )}
      </div>
      <p className="text-[12px] text-ink3">
        {error ? (
          <span className="text-red-500">{error}</span>
        ) : sent ? (
          <>
            ✓ Gesendet am {fmtDate(Date.parse(sent.at))}, {fmtTime(Date.parse(sent.at))}
            {changed ? ' – die Einheit wurde seitdem geändert.' : '.'} In Zwift unter Workouts → Custom Workouts (Intervals.icu überträgt die nächsten 7 Tage).
          </>
        ) : (
          'Über Intervals.icu nach Zwift auf dem iPad – erscheint dort unter Workouts → Custom Workouts, sobald die Einheit in den nächsten 7 Tagen liegt.'
        )}
      </p>
    </div>
  )
}

export function SessionDetail({ session: x, onClose }: { session: PlannedSession; onClose: () => void }) {
  const s = useSettings()
  const a = useAthlete()
  const ftp = s.ftp ?? 250
  const [open, setOpen] = useState<string | null>(null)
  const act = useLiveQuery(() => (x.activityId ? db.activities.get(x.activityId) : undefined), [x.activityId])
  const linked = useLiveQuery(async () => (await db.checklists.toArray()).some((c) => c.sessionId === x.id), [x.id])
  const nav = useNavigate()
  const toChecklist = async () => {
    const id = await checklistFromSession(x, a?.equipment ?? [], ftp)
    onClose()
    nav(`/checklisten/${id}`)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink2">
        <span>
          {WEEKDAYS_LONG[weekdayOf(x.date)]}, {fmtDate(x.date)}
          {x.time ? ` · ${x.time} Uhr` : ''}
        </span>
        <Badge>{x.minutes} Min</Badge>
        <Badge tone={x.intensity === 'hart' ? 'accent' : 'neutral'}>{INTENSITY_LABEL[x.intensity]}</Badge>
        <Badge>{x.tss} TSS</Badge>
        {x.fixed && <Badge>fester Termin</Badge>}
        {x.blockWeek === 4 && <Badge tone="good">Entlastungswoche</Badge>}
      </div>
      <p className="text-[15px] text-ink">{x.description}</p>

      {x.steps && x.steps.length > 0 && (
        <Card className="space-y-2">
          <p className="text-[13px] font-semibold uppercase tracking-wide text-ink3">Ablauf · FTP {ftp} W</p>
          <ol className="space-y-1.5 text-[14px]">
            {stepLines(x.steps, ftp).map((l, i) => (
              <li key={i} className="flex gap-2">
                <span className="w-5 shrink-0 text-ink3">{i + 1}.</span>
                <span>{l}</span>
              </li>
            ))}
          </ol>
          <Button variant="secondary" onClick={() => downloadZwo(x, ftp)}>
            <Download size={18} /> Zwift-Workout (.zwo)
          </Button>
          <ZwiftSend x={x} ftp={ftp} />
        </Card>
      )}

      {x.outdoor && (
        <Card className="flex gap-3">
          <Mountain size={20} className="mt-0.5 shrink-0 text-accent" />
          <p className="text-[14px] text-ink2">
            <b className="text-ink">Alternative draußen:</b> {x.outdoor}
          </p>
        </Card>
      )}

      {x.exercises && a && (
        <div className="space-y-2">
          {x.treadmillMin ? <p className="px-1 text-[14px] text-ink2">Aufwärmen: {x.treadmillMin} Min Laufband, locker.</p> : null}
          <div className="divide-y divide-line overflow-hidden rounded-2xl bg-card">
            {x.exercises.map((pe, i) => {
              const e = resolveExercise(pe.id, a.equipment)
              if (!e) return null
              const key = `${pe.id}-${i}`
              const isOpen = open === key
              return (
                <div key={key}>
                  <button type="button" onClick={() => setOpen(isOpen ? null : key)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-card2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink">{e.name}</p>
                      <p className="text-[13px] text-ink3">
                        {pe.sets} × {pe.reps}
                        {pe.note ? ` · ${pe.note}` : ''}
                      </p>
                    </div>
                    <ChevronDown size={18} className={`shrink-0 text-ink3 transition ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4">
                      <ExerciseInfo e={e} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {act && (
        <p className="px-1 text-[14px] text-ink2">
          Erledigt mit Strava-Aktivität: <b className="text-ink">{act.name}</b> ({Math.round(act.movingTimeS / 60)} Min)
        </p>
      )}

      <Button variant="secondary" onClick={toChecklist}>
        <ListChecks size={18} /> {linked ? 'Zur Checkliste' : 'Als Checkliste übernehmen'}
      </Button>

      <div className="grid grid-cols-2 gap-2">
        {x.status !== 'erledigt' && (
          <Button
            onClick={async () => {
              await setSessionStatus(x.id, 'erledigt')
              onClose()
            }}
          >
            <Check size={18} /> Erledigt
          </Button>
        )}
        {x.status !== 'ausgelassen' && x.status !== 'erledigt' && (
          <Button
            variant="secondary"
            onClick={async () => {
              await setSessionStatus(x.id, 'ausgelassen')
              onClose()
            }}
          >
            <X size={18} /> Ausgelassen
          </Button>
        )}
        {x.status !== 'geplant' && (
          <Button
            variant="secondary"
            onClick={async () => {
              await setSessionStatus(x.id, 'geplant')
              onClose()
            }}
          >
            <RotateCcw size={18} /> Zurücksetzen
          </Button>
        )}
      </div>
    </div>
  )
}
