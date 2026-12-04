import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Info, Pencil, Play, Timer, Trophy, X, Sun } from 'lucide-react'
import { exerciseFor } from '../lib/exercises'
import { ExerciseInfo } from '../components/ExerciseInfo'
import { db, type ChecklistRun } from '../db'
import { countItem, discardRun, finishRun, startRun, toggleItem } from '../lib/checklists'
import { fmtDate, fmtDuration, fmtTime } from '../lib/format'
import { useSettings } from '../lib/settings'
import { Badge, Button, Card, Empty, IconButton, Page, SectionTitle, Sheet, cx, List, Row } from '../components/ui'
import { IntervalTimer } from '../components/IntervalTimer'

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [active])
  return now
}

/** Zähler für erledigte Zyklen: Tippen +1, lange drücken −1 */
function CycleCounter({ value, label, onChange }: { value: number; label: string; onChange: (delta: number) => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressed = useRef(false)
  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  return (
    <button
      type="button"
      aria-label={`Zyklen ${label}: ${value} – tippen für +1, lange drücken für −1`}
      title="Tippen: +1 · lange drücken: −1"
      onPointerDown={() => {
        longPressed.current = false
        clear()
        timer.current = setTimeout(() => {
          longPressed.current = true
          if (value > 0) {
            onChange(-1)
            navigator.vibrate?.(30)
          }
        }, 550)
      }}
      onPointerUp={clear}
      onPointerLeave={clear}
      onPointerCancel={clear}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (longPressed.current) return
        onChange(1)
      }}
      className={cx(
        'tabular ml-2 flex h-9 min-w-9 shrink-0 select-none items-center justify-center rounded-full px-2 text-[15px] font-semibold transition active:scale-90 [-webkit-touch-callout:none]',
        value > 0 ? 'bg-accent text-white' : 'bg-card2 text-ink3',
      )}
    >
      {value}
    </button>
  )
}

export default function ChecklistRunPage() {
  const id = useParams().id ?? ''
  const nav = useNavigate()
  const settings = useSettings()
  const checklist = useLiveQuery(() => db.checklists.get(id), [id])
  const items = useLiveQuery(() => db.checklistItems.where('checklistId').equals(id).sortBy('order'), [id])
  const runs = useLiveQuery(() => db.runs.where('checklistId').equals(id).toArray(), [id])
  const active = runs?.find((r) => r.endedAt === null)
  const history = (runs ?? []).filter((r) => r.endedAt !== null).sort((a, b) => b.startedAt - a.startedAt)
  const now = useNow(!!active)
  const [summary, setSummary] = useState<ChecklistRun | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [infoId, setInfoId] = useState<string | null>(null)

  if (checklist === undefined || items === undefined) return null
  if (checklist === null) return <Page title="Nicht gefunden" back>{null}</Page>

  const checked = new Set(active?.checkedItemIds ?? [])
  const doneCount = items.filter((i) => checked.has(i.id!)).length
  const progress = items.length ? doneCount / items.length : 0

  const finish = async () => {
    if (!active) return
    setConfirming(false)
    const r = await finishRun(active.id!)
    if (r) setSummary(r)
  }

  return (
    <Page
      title={checklist.name}
      back
      action={
        <IconButton onClick={() => nav(`/checklisten/${id}/bearbeiten`)} aria-label="Bearbeiten">
          <Pencil size={17} />
        </IconButton>
      }
    >
      {checklist.description && <p className="-mt-3 px-1 text-ink2">{checklist.description}</p>}

      {/* Status-Karte */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[13px] font-medium text-ink2">{active ? `Gestartet um ${fmtTime(active.startedAt)}` : 'Bereit'}</div>
            <div className="tabular text-[34px] font-bold leading-tight tracking-tight">
              {active ? fmtDuration(now - active.startedAt) : '0:00 min'}
            </div>
          </div>
          <div className="text-right">
            <div className="tabular text-[34px] font-bold leading-tight">
              {doneCount}
              <span className="text-[20px] text-ink3">/{items.length}</span>
            </div>
            <div className="text-[13px] text-ink2">abgehakt</div>
          </div>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-card2">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${progress * 100}%` }} />
        </div>
        {active && settings.keepAwake !== 'aus' && (
          <div className="flex items-center gap-1.5 text-xs text-ink3">
            <Sun size={13} /> Bildschirm bleibt an
          </div>
        )}
      </Card>

      <IntervalTimer />

      {items.length === 0 ? (
        <Empty
          icon={<Pencil size={36} />}
          title="Keine Übungen"
          text="Füge zuerst Übungen hinzu."
          action={<Button onClick={() => nav(`/checklisten/${id}/bearbeiten`)}>Übungen hinzufügen</Button>}
        />
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-2xl bg-card">
          {items.map((it) => {
            const on = checked.has(it.id!)
            const ex = exerciseFor(it)
            const showInfo = infoId === it.id
            return (
              <div key={it.id}>
                <div className="flex items-center">
                  <button type="button" onClick={() => toggleItem(id, it.id!)} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left active:bg-card2">
                    <span
                      className={cx(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition',
                        on ? 'animate-pop border-accent bg-accent text-white' : 'border-ink3/50',
                      )}
                    >
                      {on && <Check size={17} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cx('block text-[16px] transition', on && 'text-ink3 line-through')}>{it.title}</span>
                      {it.info && <span className="block text-[13px] text-ink3">{it.info}</span>}
                    </span>
                  </button>
                  <CycleCounter value={active?.counts?.[it.id!] ?? 0} label={it.title} onChange={(d) => countItem(id, it.id!, d)} />
                  {ex ? (
                    <button
                      type="button"
                      aria-label={`Erklärung ${ex.name}`}
                      aria-expanded={showInfo}
                      onClick={() => setInfoId(showInfo ? null : it.id!)}
                      className={cx('flex h-12 w-12 shrink-0 items-center justify-center active:opacity-60', showInfo ? 'text-accent' : 'text-ink3')}
                    >
                      <Info size={20} />
                    </button>
                  ) : (
                    <span className="w-4" />
                  )}
                </div>
                {ex && showInfo && (
                  <div className="px-4 pb-4 pl-[56px]">
                    <ExerciseInfo e={ex} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {items.length > 0 &&
        (active ? (
          <div className="space-y-2">
            <Button size="lg" onClick={() => (settings.confirmFinish ? setConfirming(true) : finish())}>
              <Trophy size={20} /> Abschließen & speichern
            </Button>
            <Button
              size="lg"
              variant="secondary"
              onClick={async () => {
                if (confirm('Aktuellen Durchgang verwerfen? Er wird nicht gespeichert.')) await discardRun(active.id!)
              }}
            >
              <X size={18} /> Verwerfen
            </Button>
          </div>
        ) : (
          <Button size="lg" onClick={() => startRun(id)}>
            <Play size={20} /> Training starten
          </Button>
        ))}

      {history.length > 0 && (
        <>
          <SectionTitle>Verlauf</SectionTitle>
          <List>
            {history.slice(0, 20).map((r) => (
              <Row
                key={r.id}
                icon={<Timer size={18} className="text-ink3" />}
                title={`${fmtDate(r.startedAt)} · ${fmtTime(r.startedAt)}–${fmtTime(r.endedAt!)}`}
                subtitle={`${fmtDuration(r.endedAt! - r.startedAt)} · ${r.checkedItemIds.length}/${r.items?.length ?? '?'} Übungen`}
                right={
                  r.items && r.checkedItemIds.length === r.items.length ? <Badge tone="good">komplett</Badge> : undefined
                }
              />
            ))}
          </List>
        </>
      )}

      <Sheet open={confirming} onClose={() => setConfirming(false)} title="Training abschließen?">
        <p className="mb-4 text-ink2">
          {doneCount} von {items.length} Übungen abgehakt
          {doneCount < items.length && ' – nicht abgehakte Übungen werden als ausgelassen gespeichert'}.
        </p>
        <Button size="lg" onClick={finish}>
          Abschließen
        </Button>
      </Sheet>

      <Sheet open={!!summary} onClose={() => setSummary(null)} title="Geschafft! 💪">
        {summary && <Summary run={summary} />}
        <Button size="lg" className="mt-4" onClick={() => setSummary(null)}>
          Fertig
        </Button>
      </Sheet>
    </Page>
  )
}

function Summary({ run }: { run: ChecklistRun }) {
  const total = run.items?.length ?? 0
  const done = run.checkedItemIds.length
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Card className="bg-card text-center">
          <div className="text-[13px] text-ink2">Dauer</div>
          <div className="tabular text-[28px] font-bold">{fmtDuration(run.endedAt! - run.startedAt)}</div>
        </Card>
        <Card className="text-center">
          <div className="text-[13px] text-ink2">Übungen</div>
          <div className="tabular text-[28px] font-bold">
            {done}
            <span className="text-lg text-ink3">/{total}</span>
          </div>
        </Card>
      </div>
      <p className="text-center text-sm text-ink2">
        {fmtTime(run.startedAt)} – {fmtTime(run.endedAt!)} Uhr · {fmtDate(run.startedAt)}
      </p>
    </div>
  )
}
