import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { EQUIPMENT, updateAthlete, useAthlete, WEEKDAYS, WEEKDAYS_LONG, type AthleteProfile, type FixedSlot } from '../lib/athlete'
import { Card, Field, Input, SectionTitle, Segmented, TextArea, cx } from './ui'

/** Eingabefeld, das erst beim Verlassen speichert */
function Draft({ value, onCommit, area, ...rest }: { value: string; onCommit: (v: string) => void; area?: boolean; placeholder?: string; rows?: number; type?: string; inputMode?: 'numeric' | 'decimal' | 'text' }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  const commit = () => v !== value && onCommit(v)
  return area ? <TextArea {...rest} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} /> : <Input {...rest} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} />
}

const num = (v: string) => {
  const n = parseFloat(v.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function Chips<T extends string | number>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.value)
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}
            className={cx('rounded-full px-3 py-1.5 text-[14px] font-medium', on ? 'bg-accent text-white' : 'bg-card2 text-ink2')}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']
const ROLES: { value: FixedSlot['role']; label: string }[] = [
  { value: 'intensiv', label: 'Intensiv' },
  { value: 'lang', label: 'Lang' },
  { value: 'grundlage', label: 'Grundlage' },
  { value: 'frei', label: 'Frei' },
]

function SplitRow({ label, value, onChange }: { label: string; value: AthleteProfile['winterSplit']; onChange: (v: AthleteProfile['winterSplit']) => void }) {
  const sum = value.rad + value.laufen + value.kraft
  return (
    <Field label={`${label}${sum !== 100 ? ` – Summe ${sum} %` : ''}`}>
      <div className="grid grid-cols-3 gap-2">
        {(['rad', 'laufen', 'kraft'] as const).map((k) => (
          <label key={k} className="flex items-center gap-1.5 rounded-xl bg-card2 px-3">
            <span className="text-[13px] text-ink3">{k === 'rad' ? 'Rad' : k === 'laufen' ? 'Lauf' : 'Kraft'}</span>
            <Draft inputMode="numeric" value={String(value[k])} onCommit={(v) => onChange({ ...value, [k]: num(v) ?? 0 })} />
            <span className="text-[13px] text-ink3">%</span>
          </label>
        ))}
      </div>
    </Field>
  )
}

export function AthleteForm() {
  const a = useAthlete()
  if (!a) return null
  const set = (patch: Partial<AthleteProfile>) => updateAthlete(patch)
  const setFixed = (id: string, patch: Partial<FixedSlot>) => set({ fixed: a.fixed.map((f) => (f.id === id ? { ...f, ...patch } : f)) })

  return (
    <div className="space-y-3">
      <Card className="space-y-4">
        <Field label="Was soll der Trainingsplan berücksichtigen? (Freitext)">
          <Draft
            area
            rows={6}
            value={a.freeText}
            onCommit={(v) => set({ freeText: v })}
            placeholder="z. B. Ziele für die Saison, Vorlieben, Abneigungen, berufliche Belastung, Urlaube, wie du dich bei Intervallen fühlst …"
          />
        </Field>
        <Field label="Schwerpunkte">
          <Draft value={a.focus} onCommit={(v) => set({ focus: v })} placeholder="z. B. Grundlage, lange Bergtouren" />
        </Field>
        <Field label="Einschränkungen / Beschwerden">
          <Draft value={a.limitations} onCommit={(v) => set({ limitations: v })} placeholder="keine" />
        </Field>
        <Field label="Zielgewicht (kg)">
          <Draft inputMode="decimal" value={a.goalWeightKg != null ? String(a.goalWeightKg).replace('.', ',') : ''} onCommit={(v) => set({ goalWeightKg: num(v) })} placeholder="optional" />
        </Field>
        <Field label="Erfahrung im Krafttraining">
          <Segmented
            value={a.experience}
            onChange={(v) => set({ experience: v })}
            options={[
              { value: 'einsteiger', label: 'Einsteiger' },
              { value: 'fortgeschritten', label: 'Fortgeschr.' },
              { value: 'erfahren', label: 'Erfahren' },
            ]}
          />
        </Field>
      </Card>

      <SectionTitle>Verfügbare Zeit</SectionTitle>
      <Card className="space-y-3">
        <p className="text-[13px] text-ink3">Minuten pro Tag (0 = Ruhetag). Wochenziel aus den Einstellungen.</p>
        <div className="grid grid-cols-7 gap-1.5">
          {WEEKDAYS.map((d, i) => (
            <label key={d} className="flex flex-col items-center gap-1">
              <span className="text-[12px] font-semibold text-ink3">{d}</span>
              <Draft inputMode="numeric" value={String(a.dayMinutes[i])} onCommit={(v) => set({ dayMinutes: a.dayMinutes.map((m, j) => (j === i ? (num(v) ?? 0) : m)) })} />
            </label>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Uhrzeit unter der Woche">
            <Draft type="time" value={a.weekdayTime} onCommit={(v) => set({ weekdayTime: v })} />
          </Field>
          <Field label="Uhrzeit am Wochenende">
            <Draft type="time" value={a.weekendTime} onCommit={(v) => set({ weekendTime: v })} />
          </Field>
        </div>
      </Card>

      <SectionTitle
        action={
          <button
            type="button"
            aria-label="Festen Termin hinzufügen"
            className="text-accent"
            onClick={() => set({ fixed: [...a.fixed, { id: crypto.randomUUID(), weekday: 0, time: '18:00', minutes: 60, title: 'Termin', role: 'grundlage' }] })}
          >
            <Plus size={20} />
          </button>
        }
      >
        Feste Termine
      </SectionTitle>
      {a.fixed.map((f) => (
        <Card key={f.id} className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <Draft value={f.title} onCommit={(v) => setFixed(f.id, { title: v })} />
            </div>
            <button type="button" aria-label="Termin löschen" className="p-2 text-red-500" onClick={() => set({ fixed: a.fixed.filter((x) => x.id !== f.id) })}>
              <Trash2 size={18} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select value={f.weekday} onChange={(e) => setFixed(f.id, { weekday: Number(e.target.value) })} className="rounded-xl border border-line bg-card2 px-2 py-2.5 text-ink">
              {WEEKDAYS_LONG.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
            <Draft type="time" value={f.time} onCommit={(v) => setFixed(f.id, { time: v })} />
            <label className="flex items-center gap-1 rounded-xl bg-card2 pr-2">
              <Draft inputMode="numeric" value={String(f.minutes)} onCommit={(v) => setFixed(f.id, { minutes: num(v) ?? f.minutes })} />
              <span className="text-[13px] text-ink3">Min</span>
            </label>
          </div>
          <Segmented value={f.role} onChange={(v) => setFixed(f.id, { role: v })} options={ROLES} />
        </Card>
      ))}

      <SectionTitle>Saison & Verteilung</SectionTitle>
      <Card className="space-y-4">
        <Field label="Wintermonate (mehr Studio)">
          <Chips options={MONTHS.map((m, i) => ({ value: i + 1, label: m }))} value={a.winterMonths} onChange={(v) => set({ winterMonths: v })} />
        </Field>
        <SplitRow label="Verteilung Winter" value={a.winterSplit} onChange={(v) => set({ winterSplit: v })} />
        <SplitRow label="Verteilung Sommer" value={a.summerSplit} onChange={(v) => set({ summerSplit: v })} />
        <div className="grid grid-cols-3 gap-2">
          <Field label="Studio Winter">
            <Draft inputMode="numeric" value={String(a.gymPerWeekWinter)} onCommit={(v) => set({ gymPerWeekWinter: num(v) ?? 0 })} />
          </Field>
          <Field label="Studio Sommer">
            <Draft inputMode="numeric" value={String(a.gymPerWeekSummer)} onCommit={(v) => set({ gymPerWeekSummer: num(v) ?? 0 })} />
          </Field>
          <Field label="Laufband (Min)">
            <Draft inputMode="numeric" value={String(a.treadmillMin)} onCommit={(v) => set({ treadmillMin: num(v) ?? 0 })} />
          </Field>
        </div>
        <Field label="Bevorzugte Studio-Tage">
          <Chips options={WEEKDAYS.map((d, i) => ({ value: i, label: d }))} value={a.gymDays} onChange={(v) => set({ gymDays: v })} />
        </Field>
        <Field label="Rad drinnen oder draußen">
          <Segmented
            value={a.indoorPreference}
            onChange={(v) => set({ indoorPreference: v })}
            options={[
              { value: 'zwift', label: 'Zwift' },
              { value: 'gemischt', label: 'Gemischt' },
              { value: 'draussen', label: 'Draußen' },
            ]}
          />
        </Field>
      </Card>

      <SectionTitle>Geräte im Studio</SectionTitle>
      <Card>
        <Chips options={EQUIPMENT.map((e) => ({ value: e.key, label: e.label }))} value={a.equipment} onChange={(v) => set({ equipment: v })} />
      </Card>
      <p className="px-1 text-[12px] text-ink3">Änderungen wirken beim nächsten „Plan neu berechnen“ im Tab Plan.</p>
    </div>
  )
}
