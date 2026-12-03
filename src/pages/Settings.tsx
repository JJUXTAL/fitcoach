import { viewportInfo } from '../lib/viewport'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Download, Upload, Trash2, Check } from 'lucide-react'
import { type Settings, type Sport } from '../db'
import { updateSettings, useSettings } from '../lib/settings'
import { download, exportAll, importAll, wipeAll } from '../lib/backup'
import { SPORTS } from '../lib/sports'
import { age, isoDay } from '../lib/format'
import { Page, SectionTitle, Segmented, Toggle, cx } from '../components/ui'
import SyncSection from '../components/SyncSection'
import { CalendarSection } from '../components/CalendarSection'
import StravaSection from '../components/StravaSection'
import IntervalsSection from '../components/IntervalsSection'
import { useSyncStatus } from '../lib/sync'

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const ACCENTS = ['#f5365c', '#ff7a1a', '#34c759', '#0a84ff', '#5e5ce6', '#bf5af2']

function Group({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div>
      <div className="divide-y divide-line overflow-hidden rounded-2xl bg-card">{children}</div>
      {footer && <p className="px-4 pt-1.5 text-xs text-ink3">{footer}</p>}
    </div>
  )
}

function Line({ label, children, sub }: { label: string; children: ReactNode; sub?: string }) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2">
      <div className="min-w-0">
        <div className="text-[16px]">{label}</div>
        {sub && <div className="text-xs text-ink3">{sub}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

/** Zahlenfeld, speichert beim Verlassen */
function NumInput({ value, onSave, unit, placeholder, step = 1 }: { value: number | null; onSave: (v: number | null) => void; unit?: string; placeholder?: string; step?: number }) {
  const [v, setV] = useState(value == null ? '' : String(value).replace('.', ','))
  const [prev, setPrev] = useState(value)
  if (value !== prev) {
    setPrev(value)
    setV(value == null ? '' : String(value).replace('.', ','))
  }
  return (
    <div className="flex items-center gap-1.5">
      <input
        inputMode={step < 1 ? 'decimal' : 'numeric'}
        value={v}
        placeholder={placeholder ?? '–'}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          const n = parseFloat(v.replace(',', '.'))
          onSave(Number.isFinite(n) ? n : null)
        }}
        className="tabular w-20 rounded-lg bg-card2 px-2 py-1.5 text-right outline-none focus:ring-2 focus:ring-accent"
      />
      {unit && <span className="w-9 text-sm text-ink3">{unit}</span>}
    </div>
  )
}

export default function SettingsPage() {
  const s = useSettings()
  const set = (patch: Partial<Settings>) => updateSettings(patch)
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const wakeSupported = 'wakeLock' in navigator
  const sync = useSyncStatus()

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(null), 2500)
  }

  return (
    <Page title="Einstellungen">
      <SectionTitle>Profil</SectionTitle>
      <Group>
        <Line label="Name">
          <input
            defaultValue={s.name}
            key={s.name}
            onBlur={(e) => set({ name: e.target.value.trim() })}
            placeholder="Vorname"
            className="w-40 rounded-lg bg-card2 px-2 py-1.5 text-right outline-none focus:ring-2 focus:ring-accent"
          />
        </Line>
        <Line label="Geburtsdatum" sub={s.birthDate ? `${age(s.birthDate)} Jahre` : undefined}>
          <input
            type="date"
            value={s.birthDate}
            max={isoDay()}
            onChange={(e) => set({ birthDate: e.target.value })}
            className="rounded-lg bg-card2 px-2 py-1.5 outline-none"
          />
        </Line>
        <Line label="Geschlecht">
          <Segmented
            value={s.sex}
            onChange={(v) => set({ sex: v })}
            options={[
              { value: 'm', label: 'm' },
              { value: 'w', label: 'w' },
              { value: 'd', label: 'd' },
            ]}
          />
        </Line>
        <Line label="Körpergröße">
          <NumInput value={s.heightCm} unit="cm" onSave={(v) => set({ heightCm: v })} />
        </Line>
      </Group>

      <SectionTitle>Leistungswerte</SectionTitle>
      <Group footer="Grundlage für Trainingszonen und Trainingsplan. FTP alle 6–8 Wochen testen.">
        <Line label="FTP">
          <NumInput value={s.ftp} unit="W" onSave={(v) => set({ ftp: v })} />
        </Line>
        <Line label="Max. Puls">
          <NumInput value={s.maxHr} unit="bpm" onSave={(v) => set({ maxHr: v })} />
        </Line>
        <Line label="Ruhepuls" sub="optional, für Karvonen-Zonen">
          <NumInput value={s.restHr} unit="bpm" onSave={(v) => set({ restHr: v })} />
        </Line>
        <Line label="Laktatschwelle (Puls)" sub="optional">
          <NumInput value={s.lthr} unit="bpm" onSave={(v) => set({ lthr: v })} />
        </Line>
        <Line label="Schwellen-Pace Laufen" sub="optional, mm:ss pro km">
          <div className="flex items-center gap-1.5">
            <input
              defaultValue={s.runThresholdPace}
              key={s.runThresholdPace}
              placeholder="4:45"
              onBlur={(e) => {
                const v = e.target.value.trim()
                if (v === '' || /^\d{1,2}:[0-5]\d$/.test(v)) set({ runThresholdPace: v })
                else e.target.value = s.runThresholdPace
              }}
              className="tabular w-20 rounded-lg bg-card2 px-2 py-1.5 text-right outline-none focus:ring-2 focus:ring-accent"
            />
            <span className="w-9 text-sm text-ink3">/km</span>
          </div>
        </Line>
      </Group>

      <SectionTitle>Training</SectionTitle>
      <Group>
        <Line label="Zeit pro Woche">
          <NumInput value={s.weeklyHours} unit="h" step={0.5} onSave={(v) => set({ weeklyHours: v ?? 0 })} />
        </Line>
        <div className="px-4 py-3">
          <div className="mb-2 text-[16px]">Trainingstage</div>
          <div className="flex gap-1.5">
            {WEEKDAYS.map((d, i) => (
              <button type="button"
                key={d}
                onClick={() => set({ trainingDays: s.trainingDays.map((x, j) => (j === i ? !x : x)) })}
                className={cx(
                  'h-10 flex-1 rounded-xl text-sm font-semibold transition',
                  s.trainingDays[i] ? 'bg-accent text-white' : 'bg-card2 text-ink3',
                )}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="mb-2 text-[16px]">Sportarten & Ausstattung</div>
          <div className="flex flex-wrap gap-2">
            {SPORTS.map((sp) => {
              const on = s.sports[sp.key as Sport]
              return (
                <button type="button"
                  key={sp.key}
                  onClick={() => set({ sports: { ...s.sports, [sp.key]: !on } })}
                  className={cx(
                    'inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium transition',
                    on ? 'bg-accent/15 text-accent' : 'bg-card2 text-ink3',
                  )}
                >
                  {on && <Check size={14} />} {sp.label}
                </button>
              )
            })}
          </div>
        </div>
      </Group>

      <SectionTitle>Trainer</SectionTitle>
      <Group footer="„Vorschlag“: Der Trainer schlägt Änderungen mit Begründung vor – du kannst sie annehmen oder ablehnen.">
        <div className="px-4 py-3">
          <div className="mb-2 text-[16px]">Plananpassung</div>
          <Segmented
            value={s.planAdjustMode}
            onChange={(v) => set({ planAdjustMode: v })}
            options={[
              { value: 'vorschlag', label: 'Vorschlag' },
              { value: 'automatisch', label: 'Automatisch' },
              { value: 'aus', label: 'Aus' },
            ]}
          />
        </div>
        <Line label="KI-Chat" sub="Analyse-Chat unter Analytics – benötigt ANTHROPIC_API_KEY in Supabase">
          <Toggle checked={s.aiEnabled} onChange={(v) => set({ aiEnabled: v })} label="KI-Chat" />
        </Line>
        <Line label="Trainings in Kalender exportieren" sub="Kalender-Abo für Outlook, iPhone & Co.">
          <Toggle checked={s.calendarExport} onChange={(v) => set({ calendarExport: v })} label="Kalender-Export" />
        </Line>
        {s.calendarExport && <CalendarSection />}
      </Group>

      <SyncSection />

      <StravaSection />

      <IntervalsSection />

      <SectionTitle>Bildschirm & Checklisten</SectionTitle>
      <Group footer={wakeSupported ? undefined : 'Dieser Browser unterstützt „Bildschirm wach halten“ nicht.'}>
        <div className="px-4 py-3">
          <div className="mb-2 text-[16px]">Bildschirm wach halten</div>
          <Segmented
            value={s.keepAwake}
            onChange={(v) => set({ keepAwake: v })}
            options={[
              { value: 'immer', label: 'Immer' },
              { value: 'checkliste', label: 'Bei Training' },
              { value: 'aus', label: 'Aus' },
            ]}
          />
        </div>
        <Line label="Abschluss bestätigen" sub="Rückfrage vor dem Speichern einer Checkliste">
          <Toggle checked={s.confirmFinish} onChange={(v) => set({ confirmFinish: v })} label="Abschluss bestätigen" />
        </Line>
      </Group>

      <SectionTitle>Darstellung</SectionTitle>
      <Group>
        <div className="px-4 py-3">
          <div className="mb-2 text-[16px]">Erscheinungsbild</div>
          <Segmented
            value={s.theme}
            onChange={(v) => set({ theme: v })}
            options={[
              { value: 'auto', label: 'Automatisch' },
              { value: 'hell', label: 'Hell' },
              { value: 'dunkel', label: 'Dunkel' },
            ]}
          />
        </div>
        <Line label="Akzentfarbe">
          <div className="flex gap-2">
            {ACCENTS.map((c) => (
              <button type="button"
                key={c}
                aria-label={`Akzentfarbe ${c}`}
                onClick={() => set({ accent: c })}
                className={cx('h-7 w-7 rounded-full transition', s.accent === c && 'ring-2 ring-ink ring-offset-2 ring-offset-card')}
                style={{ background: c }}
              />
            ))}
          </div>
        </Line>
      </Group>

      <SectionTitle>Daten</SectionTitle>
      <Group
        footer={
          sync.session
            ? 'Löschen wirkt auf allen verbundenen Geräten. Eine Sicherung als Datei ist trotzdem sinnvoll.'
            : 'Ohne Anmeldung liegen die Daten nur auf diesem Gerät – regelmäßig sichern.'
        }
      >
        <button type="button"
          className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-accent active:bg-card2"
          onClick={async () => download(await exportAll(), `fitcoach-sicherung-${isoDay()}.json`)}
        >
          <Download size={18} /> Sicherung exportieren
        </button>
        <button type="button" className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-accent active:bg-card2" onClick={() => fileRef.current?.click()}>
          <Upload size={18} /> Sicherung importieren
        </button>
        <button type="button"
          className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-red-500 active:bg-card2"
          onClick={async () => {
            if (confirm(sync.session ? 'Wirklich ALLE Daten löschen – auf allen verbundenen Geräten?' : 'Wirklich ALLE Daten auf diesem Gerät löschen?')) {
              await wipeAll()
              flash('Alle Daten gelöscht')
            }
          }}
        >
          <Trash2 size={18} /> Alle Daten löschen
        </button>
      </Group>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          if (!confirm('Import ersetzt alle vorhandenen Daten. Fortfahren?')) return
          try {
            await importAll(f)
            flash('Sicherung importiert')
          } catch (err) {
            flash((err as Error).message)
          }
        }}
      />

      <p className="pt-2 text-center text-xs text-ink3">FitCoach · Version 0.8.0</p>
      <ViewportLine />

      {msg && (
        <div className="animate-pop fixed inset-x-0 bottom-24 z-50 mx-auto w-fit rounded-full bg-ink px-4 py-2 text-sm font-medium text-bg shadow-lg">{msg}</div>
      )}
    </Page>
  )
}

function ViewportLine() {
  const [v, setV] = useState<ReturnType<typeof viewportInfo> | null>(null)
  useEffect(() => {
    const t = setTimeout(() => setV(viewportInfo()), 400)
    return () => clearTimeout(t)
  }, [])
  if (!v) return null
  return (
    <p className="text-center text-[11px] text-ink3">
      Anzeige: Bildschirm {v.screen} · Fenster {v.window} · dvh {v.dvh} · Rand {v.safeTop}/{v.safeBottom} · {v.standalone ? 'Home-App' : 'Browser'}{v.short ? ' · iOS-Korrektur aktiv' : ''}
    </p>
  )
}
