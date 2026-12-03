import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Scale, Activity as ActivityIcon, Trash2, RefreshCw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { db, newId, type WeightEntry } from '../db'
import { fmtDate, fmtDuration, fmtHours, fmtNum, isoDay, fmtTime } from '../lib/format'
import { CATEGORIES, toSessions, type Category } from '../lib/load'
import { importStrava, useStrava } from '../lib/strava'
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

type CatFilter = 'alle' | Category

function Trainings() {
  const settings = useSettings()
  const strava = useStrava()
  const nav = useNavigate()
  const [filter, setFilter] = useState<CatFilter>('alle')
  const [limit, setLimit] = useState(100)
  const sessions = useLiveQuery(async () => {
    const acts = await db.activities.toArray()
    const runs = await db.runs.filter((r) => r.endedAt !== null).toArray()
    return toSessions(acts, runs, settings)
  }, [settings.ftp, settings.maxHr, settings.lthr])

  if (!sessions) return null
  const rows = filter === 'alle' ? sessions : sessions.filter((x) => x.category === filter)
  const sum = rows.reduce(
    (a, r) => ({ s: a.s + r.seconds, km: a.km + (r.distanceM ?? 0) / 1000, hm: a.hm + (r.elevationM ?? 0), tss: a.tss + r.tss }),
    { s: 0, km: 0, hm: 0, tss: 0 },
  )

  return (
    <>
      {strava.connected ? (
        <Card className="flex items-center gap-3">
          <ActivityIcon className="shrink-0 text-[#fc4c02]" size={20} />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-medium">Strava{strava.athlete ? ` · ${strava.athlete}` : ''}</div>
            <div className="text-ink3">
              {strava.busy ? 'Import läuft …' : strava.error ? strava.error : strava.lastSync ? `zuletzt ${fmtDate(Date.parse(strava.lastSync))}, ${fmtTime(Date.parse(strava.lastSync))}` : 'verbunden'}
            </div>
          </div>
          <Button size="sm" variant="secondary" disabled={strava.busy} onClick={() => importStrava().catch(() => {})}>
            <RefreshCw size={15} className={strava.busy ? 'animate-spin' : ''} /> Import
          </Button>
        </Card>
      ) : (
        <Card onClick={() => nav('/einstellungen')} className="flex items-start gap-3 border border-dashed border-line bg-transparent">
          <ActivityIcon className="mt-0.5 shrink-0 text-accent" size={20} />
          <p className="text-sm text-ink2">
            <b className="text-ink">Strava noch nicht verbunden.</b> In den Einstellungen verbinden – danach werden deine Aktivitäten automatisch importiert.
          </p>
        </Card>
      )}

      <Segmented<CatFilter>
        value={filter}
        onChange={setFilter}
        options={[{ value: 'alle', label: 'Alle' }, ...CATEGORIES.map((c) => ({ value: c.key, label: c.label }))]}
      />

      {rows.length === 0 ? (
        <Empty icon={<ActivityIcon size={40} />} title="Keine Trainings" />
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2 text-center">
            {[
              ['Einheiten', String(rows.length)],
              ['Zeit', fmtHours(sum.s)],
              ['km', fmtNum(sum.km, 0)],
              ['TSS', String(Math.round(sum.tss))],
            ].map(([l, v]) => (
              <Card key={l} className="px-2 py-3">
                <div className="text-[11px] text-ink3">{l}</div>
                <div className="tabular text-[15px] font-bold">{v}</div>
              </Card>
            ))}
          </div>
          <div className="overflow-x-auto rounded-2xl bg-card">
            <table className="tabular w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[12px] uppercase tracking-wide text-ink3">
                  <th className="px-4 py-2.5 font-semibold">Datum</th>
                  <th className="px-2 py-2.5 font-semibold">Sport</th>
                  <th className="px-2 py-2.5 font-semibold">Name</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Dauer</th>
                  <th className="px-2 py-2.5 text-right font-semibold">km</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Hm</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Ø Puls</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Ø W</th>
                  <th className="px-4 py-2.5 text-right font-semibold" title="Trainingsbelastung">TSS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.slice(0, limit).map((r) => (
                  <tr key={r.key}>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      {fmtDate(r.date)} <span className="text-ink3">{fmtTime(r.date)}</span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-ink2">
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: CATEGORIES.find((c) => c.key === r.category)!.color }} />
                      {r.source === 'checkliste' ? 'Checkliste' : sportLabel(r.type)}
                    </td>
                    <td className="max-w-[220px] truncate px-2 py-2.5">
                      {r.source === 'strava' ? (
                        <a href={`https://www.strava.com/activities/${r.key.replace('strava:', '')}`} target="_blank" rel="noreferrer" className="hover:underline">
                          {r.name}
                        </a>
                      ) : (
                        r.name
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-right">{fmtDuration(r.seconds * 1000)}</td>
                    <td className="px-2 py-2.5 text-right">{r.distanceM ? fmtNum(r.distanceM / 1000) : '–'}</td>
                    <td className="px-2 py-2.5 text-right">{r.elevationM ? Math.round(r.elevationM) : '–'}</td>
                    <td className="px-2 py-2.5 text-right">{r.avgHr ? Math.round(r.avgHr) : '–'}</td>
                    <td className="px-2 py-2.5 text-right">{r.normPower ?? r.avgPower ? Math.round((r.normPower ?? r.avgPower)!) : '–'}</td>
                    <td className="px-4 py-2.5 text-right" title={`berechnet über ${r.tssMethod}`}>
                      {r.tss}
                      {r.tssMethod === 'Schätzung' && <span className="text-ink3">*</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > limit && (
            <Button variant="secondary" size="lg" onClick={() => setLimit(limit + 200)}>
              Weitere {Math.min(200, rows.length - limit)} anzeigen
            </Button>
          )}
          <p className="px-1 text-xs text-ink3">
            TSS = Trainingsbelastung: Rad über Leistung (Normalized Power, FTP {settings.ftp ?? '–'} W), sonst über Puls; * = geschätzt über die Dauer.
          </p>
        </>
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
