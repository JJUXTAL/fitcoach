import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Scale, Activity as ActivityIcon, Trash2 } from 'lucide-react'
import { db, newId, type WeightEntry } from '../db'
import { fmtDate, fmtDuration, fmtNum, isoDay, fmtTime } from '../lib/format'
import { useSettings } from '../lib/settings'
import { bmi } from '../lib/zones'
import { Button, Card, Empty, Field, IconButton, Input, Page, Segmented, SectionTitle, Sheet } from '../components/ui'
import { WeightChart } from '../components/WeightChart'
import { sportLabel } from '../lib/sports'

type Tab = 'trainings' | 'koerper'

export default function Data() {
  const [tab, setTab] = useState<Tab>('trainings')
  const [adding, setAdding] = useState(false)
  return (
    <Page
      title="Daten"
      action={
        tab === 'koerper' ? (
          <IconButton onClick={() => setAdding(true)} aria-label="Gewicht eintragen">
            <Plus size={20} />
          </IconButton>
        ) : undefined
      }
    >
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'trainings', label: 'Trainings' },
          { value: 'koerper', label: 'Körper' },
        ]}
      />
      {tab === 'trainings' ? <Trainings /> : <Body adding={adding} setAdding={setAdding} />}
    </Page>
  )
}

/* ---------------- Trainings ---------------- */

interface TrainingRow {
  key: string
  date: number
  sport: string
  name: string
  durationMs: number
  distanceKm?: number
  elevation?: number
  avgHr?: number
  avgPower?: number
}

function Trainings() {
  const rows = useLiveQuery(async () => {
    const acts = await db.activities.toArray()
    const runs = await db.runs.filter((r) => r.endedAt !== null).toArray()
    const out: TrainingRow[] = [
      ...acts.map((a) => ({
        key: a.id,
        date: a.startDate,
        sport: sportLabel(a.type),
        name: a.name,
        durationMs: a.movingTimeS * 1000,
        distanceKm: a.distanceM ? a.distanceM / 1000 : undefined,
        elevation: a.elevationM,
        avgHr: a.avgHr,
        avgPower: a.avgPower,
      })),
      ...runs.map((r) => ({
        key: `run:${r.id}`,
        date: r.startedAt,
        sport: 'Checkliste',
        name: `${r.checklistName} (${r.checkedItemIds.length}/${r.items?.length ?? '?'})`,
        durationMs: r.endedAt! - r.startedAt,
      })),
    ]
    return out.sort((a, b) => b.date - a.date)
  }, [])

  if (!rows) return null
  return (
    <>
      <Card className="flex items-start gap-3 border border-dashed border-line bg-transparent">
        <ActivityIcon className="mt-0.5 shrink-0 text-accent" size={20} />
        <p className="text-sm text-ink2">
          <b className="text-ink">Strava-Import folgt in Phase 3.</b> Bis dahin erscheinen hier deine abgeschlossenen Checklisten-Trainings.
        </p>
      </Card>
      {rows.length === 0 ? (
        <Empty icon={<ActivityIcon size={40} />} title="Noch keine Trainings" />
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-card">
          <table className="tabular w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[12px] uppercase tracking-wide text-ink3">
                <th className="px-4 py-2.5 font-semibold">Datum</th>
                <th className="px-2 py-2.5 font-semibold">Sport</th>
                <th className="px-2 py-2.5 font-semibold">Name</th>
                <th className="px-2 py-2.5 text-right font-semibold">Dauer</th>
                <th className="px-2 py-2.5 text-right font-semibold">km</th>
                <th className="px-2 py-2.5 text-right font-semibold">Hm</th>
                <th className="px-2 py-2.5 text-right font-semibold">Ø Puls</th>
                <th className="px-4 py-2.5 text-right font-semibold">Ø Watt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    {fmtDate(r.date)} <span className="text-ink3">{fmtTime(r.date)}</span>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-ink2">{r.sport}</td>
                  <td className="max-w-[220px] truncate px-2 py-2.5">{r.name}</td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right">{fmtDuration(r.durationMs)}</td>
                  <td className="px-2 py-2.5 text-right">{r.distanceKm ? fmtNum(r.distanceKm) : '–'}</td>
                  <td className="px-2 py-2.5 text-right">{r.elevation ? Math.round(r.elevation) : '–'}</td>
                  <td className="px-2 py-2.5 text-right">{r.avgHr ? Math.round(r.avgHr) : '–'}</td>
                  <td className="px-4 py-2.5 text-right">{r.avgPower ? Math.round(r.avgPower) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/* ---------------- Körper ---------------- */

type Range = '30' | '90' | '365' | 'all'

function Body({ adding, setAdding }: { adding: boolean; setAdding: (v: boolean) => void }) {
  const s = useSettings()
  const entries = useLiveQuery(() => db.weights.orderBy('date').reverse().toArray(), [])
  const [range, setRange] = useState<Range>('90')
  const [editing, setEditing] = useState<WeightEntry | null>(null)

  const filtered = useMemo(() => {
    if (!entries) return []
    if (range === 'all') return entries
    const from = new Date()
    from.setDate(from.getDate() - Number(range))
    return entries.filter((e) => e.date >= isoDay(from))
  }, [entries, range])

  if (!entries) return null
  const latest = entries[0]

  return (
    <>
      {entries.length === 0 ? (
        <Empty
          icon={<Scale size={40} />}
          title="Noch kein Gewicht erfasst"
          text={s.heightCm ? undefined : 'Tipp: Trage in den Einstellungen deine Körpergröße ein, dann wird auch der BMI berechnet.'}
          action={<Button onClick={() => setAdding(true)}>Gewicht eintragen</Button>}
        />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Card>
              <div className="text-[13px] text-ink2">Aktuell</div>
              <div className="tabular text-xl font-bold">
                {fmtNum(latest.weightKg)} <span className="text-sm text-ink2">kg</span>
              </div>
            </Card>
            <Card>
              <div className="text-[13px] text-ink2">BMI</div>
              <div className="tabular text-xl font-bold">{s.heightCm ? fmtNum(bmi(latest.weightKg, s.heightCm)) : '–'}</div>
            </Card>
            <Card>
              <div className="text-[13px] text-ink2">Körperfett</div>
              <div className="tabular text-xl font-bold">
                {latest.bodyFatPct ? fmtNum(latest.bodyFatPct) : '–'} <span className="text-sm text-ink2">%</span>
              </div>
            </Card>
          </div>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Gewichtsverlauf</h3>
            </div>
            <Segmented<Range>
              value={range}
              onChange={setRange}
              options={[
                { value: '30', label: '30 T' },
                { value: '90', label: '90 T' },
                { value: '365', label: '1 J' },
                { value: 'all', label: 'Alle' },
              ]}
            />
            <WeightChart entries={filtered} />
          </Card>

          <SectionTitle>Historie</SectionTitle>
          <div className="overflow-hidden rounded-2xl bg-card">
            <table className="tabular w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[12px] uppercase tracking-wide text-ink3">
                  <th className="px-4 py-2.5 font-semibold">Datum</th>
                  <th className="px-2 py-2.5 text-right font-semibold">kg</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Δ</th>
                  <th className="px-2 py-2.5 text-right font-semibold">KF %</th>
                  <th className="px-4 py-2.5 text-right font-semibold">BMI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {entries.map((e, i) => {
                  const prev = entries[i + 1]
                  const delta = prev ? e.weightKg - prev.weightKg : null
                  return (
                    <tr key={e.id} onClick={() => setEditing(e)} className="cursor-pointer active:bg-card2">
                      <td className="px-4 py-2.5">
                        {fmtDate(e.date)}
                        {e.note && <div className="text-xs text-ink3">{e.note}</div>}
                      </td>
                      <td className="px-2 py-2.5 text-right font-medium">{fmtNum(e.weightKg)}</td>
                      <td className="px-2 py-2.5 text-right text-ink2">
                        {delta == null ? '–' : `${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${fmtNum(Math.abs(delta))}`}
                      </td>
                      <td className="px-2 py-2.5 text-right">{e.bodyFatPct ? fmtNum(e.bodyFatPct) : '–'}</td>
                      <td className="px-4 py-2.5 text-right">{s.heightCm ? fmtNum(bmi(e.weightKg, s.heightCm)) : '–'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} title="Gewicht eintragen">
        <WeightForm defaults={latest} onDone={() => setAdding(false)} />
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Eintrag bearbeiten">
        {editing && <WeightForm key={editing.id} entry={editing} onDone={() => setEditing(null)} />}
      </Sheet>
    </>
  )
}

function parseNum(v: string): number | null {
  const n = parseFloat(v.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function WeightForm({ entry, defaults, onDone }: { entry?: WeightEntry; defaults?: WeightEntry; onDone: () => void }) {
  const [date, setDate] = useState(entry?.date ?? isoDay())
  const [kg, setKg] = useState(entry ? String(entry.weightKg).replace('.', ',') : defaults ? String(defaults.weightKg).replace('.', ',') : '')
  const [fat, setFat] = useState(entry?.bodyFatPct ? String(entry.bodyFatPct).replace('.', ',') : '')
  const [note, setNote] = useState(entry?.note ?? '')
  const weight = parseNum(kg)
  const valid = weight != null && weight > 20 && weight < 400

  const save = async () => {
    if (!valid) return
    const data = { date, weightKg: weight!, bodyFatPct: parseNum(fat), note: note.trim() || undefined }
    if (entry?.id) await db.weights.update(entry.id, data)
    else {
      // pro Tag nur ein Eintrag: vorhandenen überschreiben
      const existing = await db.weights.where('date').equals(date).first()
      if (existing) await db.weights.update(existing.id!, data)
      else await db.weights.add({ id: newId(), ...data })
    }
    onDone()
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <Field label="Datum">
        <Input type="date" value={date} max={isoDay()} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Gewicht (kg)">
          <Input inputMode="decimal" autoFocus value={kg} onChange={(e) => setKg(e.target.value)} placeholder="78,5" />
        </Field>
        <Field label="Körperfett (%)">
          <Input inputMode="decimal" value={fat} onChange={(e) => setFat(e.target.value)} placeholder="optional" />
        </Field>
      </div>
      <Field label="Notiz">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" />
      </Field>
      <Button size="lg" type="submit" disabled={!valid}>
        Speichern
      </Button>
      {entry?.id && (
        <Button
          size="lg"
          type="button"
          variant="danger"
          onClick={async () => {
            await db.weights.delete(entry.id!)
            onDone()
          }}
        >
          <Trash2 size={18} /> Löschen
        </Button>
      )}
    </form>
  )
}
