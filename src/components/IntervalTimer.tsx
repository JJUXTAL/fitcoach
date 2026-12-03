import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, Minus, Pause, Play, Plus, Square, Timer } from 'lucide-react'
import { db } from '../db'
import { buildPhases, canVibrate, DEFAULT_TIMER, fmtClock, phaseAt, signal, TIMER_PRESETS, totalDuration, unlockAudio, type TimerConfig } from '../lib/timer'
import { useWakeLock } from '../lib/wakelock'
import { Button, Card, Toggle, cx } from './ui'

const KEY = 'timer'
type Status = 'idle' | 'running' | 'paused' | 'done'

const PHASE_LABEL = { prep: 'Gleich geht’s los', work: 'Aktivität', rest: 'Pause' } as const

function Stepper({ label, value, step, min, max, unit, onChange }: { label: string; value: number; step: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, v)))
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-[15px]">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={`${label} verringern`} onClick={() => set(value - step)} className="flex h-9 w-9 items-center justify-center rounded-full bg-card2 active:opacity-60">
          <Minus size={16} />
        </button>
        <span className="tabular w-16 text-center text-[17px] font-semibold">
          {unit === 's' ? fmtClock(value) : value}
        </span>
        <button type="button" aria-label={`${label} erhöhen`} onClick={() => set(value + step)} className="flex h-9 w-9 items-center justify-center rounded-full bg-card2 active:opacity-60">
          <Plus size={16} />
        </button>
      </div>
    </div>
  )
}

export function IntervalTimer() {
  const stored = useLiveQuery(async () => (await db.kv.get(KEY)) ?? null, [])
  const cfg: TimerConfig = { ...DEFAULT_TIMER, ...((stored?.value as Partial<TimerConfig>) ?? {}) }
  const save = (patch: Partial<TimerConfig>) => db.kv.put({ key: KEY, value: { ...cfg, ...patch } })

  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [startAt, setStartAt] = useState(0) // ms, Beginn des aktuellen Laufabschnitts
  const [banked, setBanked] = useState(0) // bis zur letzten Pause gelaufene ms
  const [now, setNow] = useState(Date.now())
  // Ablauf beim Start einfrieren, damit Änderungen der Einstellungen ihn nicht verschieben
  const [phases, setPhases] = useState(() => buildPhases(DEFAULT_TIMER))
  const previewPhases = useMemo(() => buildPhases(cfg), [cfg.work, cfg.rest, cfg.rounds, cfg.prep, cfg.restFirst]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = status === 'idle' ? previewPhases : phases
  const total = totalDuration(shown)

  const elapsedMs = status === 'running' ? banked + (now - startAt) : banked
  const t = elapsedMs / 1000
  const pos = status === 'done' ? null : phaseAt(shown, status === 'idle' ? 0 : t)
  const phase = pos ? shown[pos.index] : null

  useWakeLock(status === 'running' || status === 'paused')

  // Takt
  useEffect(() => {
    if (status !== 'running') return
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(id)
  }, [status])

  // Signale bei Phasenwechsel, 3-2-1 vor Phasenende, Ende
  const last = useRef<{ index: number; tick: number }>({ index: -1, tick: -1 })
  useEffect(() => {
    if (status !== 'running') return
    if (!pos) {
      setStatus('done')
      setBanked(total * 1000)
      signal('end', cfg)
      return
    }
    if (pos.index !== last.current.index) {
      const p = phases[pos.index]
      if (last.current.index !== -1 || p.kind !== 'prep') signal(p.kind === 'rest' ? 'rest' : 'work', cfg)
      last.current = { index: pos.index, tick: -1 }
    }
    const sec = Math.ceil(pos.remaining)
    if (sec <= 3 && sec >= 1 && sec !== last.current.tick && phases[pos.index].dur > 3) {
      last.current.tick = sec
      signal('tick', cfg)
    }
  }, [now, status]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => {
    unlockAudio()
    const ph = buildPhases(cfg)
    if (!ph.length) return
    setPhases(ph)
    last.current = { index: -1, tick: -1 }
    setBanked(0)
    setStartAt(Date.now())
    setNow(Date.now())
    setStatus('running')
  }
  const pause = () => {
    setBanked(banked + (Date.now() - startAt))
    setStatus('paused')
  }
  const resume = () => {
    unlockAudio()
    setStartAt(Date.now())
    setNow(Date.now())
    setStatus('running')
  }
  const stop = () => {
    setStatus('idle')
    setBanked(0)
  }

  const active = status !== 'idle'
  const rounds = cfg.rounds
  const roundNow = phase?.round ?? (status === 'done' ? rounds : 0)
  const phaseProgress = phase && pos ? 1 - pos.remaining / phase.dur : status === 'done' ? 1 : 0

  if (!open && !active)
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Timer size={18} /> Timer / Tabata
      </Button>
    )

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 font-semibold">
          <Timer size={18} className="text-accent" /> Intervall-Timer
        </p>
        {!active && (
          <button type="button" onClick={() => setOpen(false)} className="flex items-center gap-1 text-sm text-ink3" aria-label="Timer einklappen">
            einklappen <ChevronDown size={16} className="rotate-180" />
          </button>
        )}
      </div>

      {/* Anzeige */}
      <div
        className={cx(
          'rounded-2xl px-4 py-5 text-center transition-colors',
          status === 'done' ? 'bg-[#34c759]/15' : phase?.kind === 'work' && active ? 'bg-accent text-white' : phase?.kind === 'rest' && active ? 'bg-[#34c759] text-white' : 'bg-card2',
        )}
      >
        <div className="text-[15px] font-semibold uppercase tracking-wide opacity-90">
          {status === 'done' ? 'Fertig 💪' : active && phase ? PHASE_LABEL[phase.kind] : 'Bereit'}
          {status === 'paused' && ' · angehalten'}
        </div>
        <div className="tabular text-[64px] font-bold leading-none tracking-tight">
          {status === 'done' ? '0:00' : active && pos ? fmtClock(pos.remaining) : fmtClock(shown[0]?.dur ?? 0)}
        </div>
        <div className="mt-1 text-[15px] opacity-90">
          {active ? `Runde ${Math.max(1, roundNow)}/${rounds}` : `${rounds} ${rounds === 1 ? 'Runde' : 'Runden'}`} · gesamt {fmtClock(Math.max(0, total - (active ? t : 0)))}
        </div>
        <div className="mx-auto mt-3 h-1.5 overflow-hidden rounded-full bg-black/10">
          <div className="h-full rounded-full bg-current opacity-70" style={{ width: `${Math.min(1, phaseProgress) * 100}%` }} />
        </div>
      </div>

      {/* Steuerung */}
      <div className="grid grid-cols-2 gap-2">
        {status === 'idle' && (
          <Button size="lg" className="col-span-2" onClick={start}>
            <Play size={20} /> Start
          </Button>
        )}
        {status === 'running' && (
          <Button size="lg" onClick={pause}>
            <Pause size={20} /> Anhalten
          </Button>
        )}
        {status === 'paused' && (
          <Button size="lg" onClick={resume}>
            <Play size={20} /> Weiter
          </Button>
        )}
        {status === 'done' && (
          <Button size="lg" onClick={start}>
            <Play size={20} /> Nochmal
          </Button>
        )}
        {active && (
          <Button size="lg" variant="secondary" onClick={stop}>
            <Square size={18} /> Stopp
          </Button>
        )}
      </div>

      {/* Einstellungen */}
      {!active && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {TIMER_PRESETS.map((p) => (
              <button
                type="button"
                key={p.label}
                onClick={() => save(p.cfg)}
                className="rounded-full bg-card2 px-3 py-1.5 text-[13px] font-medium text-ink2 active:opacity-60"
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="divide-y divide-line">
            <Stepper label="Aktivität" unit="s" value={cfg.work} step={5} min={5} max={1800} onChange={(v) => save({ work: v })} />
            <Stepper label="Pause" unit="s" value={cfg.rest} step={5} min={0} max={1800} onChange={(v) => save({ rest: v })} />
            <Stepper label="Wiederholungen" value={cfg.rounds} step={1} min={1} max={50} onChange={(v) => save({ rounds: v })} />
            <Stepper label="Vorlauf" unit="s" value={cfg.prep} step={5} min={0} max={30} onChange={(v) => save({ prep: v })} />
            <div className="flex items-center justify-between py-2">
              <span className="text-[15px]">Runde mit Pause beginnen</span>
              <Toggle label="Runde mit Pause beginnen" checked={cfg.restFirst} onChange={(v) => save({ restFirst: v })} />
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[15px]">Signalton</span>
              <Toggle label="Signalton" checked={cfg.sound} onChange={(v) => save({ sound: v })} />
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[15px]">Vibration</span>
              <Toggle label="Vibration" checked={cfg.vibrate} onChange={(v) => save({ vibrate: v })} />
            </div>
          </div>
          <p className="text-[12px] text-ink3">
            Ton bei jedem Wechsel, 3-2-1-Piepen vor Phasenende, Schlusssignal am Ende. Der Bildschirm bleibt während des Timers an.
            {!canVibrate() && ' Hinweis: Das iPhone erlaubt Web-Apps keine echte Vibration – es wird ein kurzes Haptik-Feedback versucht (ab iOS 18, nicht garantiert).'}
          </p>
        </div>
      )}
    </Card>
  )
}
