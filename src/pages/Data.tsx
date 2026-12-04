import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, SquarePen, Scale, Activity as ActivityIcon, Trash2, RefreshCw, CalendarRange, Upload, HeartPulse } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { db, newId, type WeightEntry, type Wellness } from '../db'
import { fmtDate, fmtDuration, fmtHours, fmtNum, isoDay, fmtTime, startOfWeek, toDate } from '../lib/format'
import { CATEGORIES, toSessions, type Category } from '../lib/load'
import { importStrava, useStrava } from '../lib/strava'
import { importMeasurements, parseScaleCsv, type CsvPreview } from '../lib/csvImport'
import { computeRecovery } from '../lib/recovery'
import { RecoveryCard } from '../components/RecoveryCard'
import { WellnessChart } from '../components/WellnessCharts'
import { syncIntervalsNow, useIntervals } from '../lib/intervals'
import { useSyncStatus } from '../lib/sync'
import { useSettings } from '../lib/settings'
import { bmi } from '../lib/zones'
import { Button, Card, Empty, Field, IconButton, Input, Page, Segmented, SectionTitle, Sheet } from '../components/ui'
import { WeightChart } from '../components/WeightChart'
import { sportLabel } from '../lib/sports'
import { AnalyticsChat } from './AnalyticsChat'
import { clearChat } from '../lib/chat'

type Tab = 'trainings' | 'koerper' | 'wellness' | 'chat'

export default function Data() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'trainings')
  const [adding, setAdding] = useState(false)
  return (
    <Page
      title="Analytics"
      action={
        tab === 'koerper' ? (
          <IconButton onClick={() => setAdding(true)} aria-label="Gewicht eintragen">
            <Plus size={20} />
          </IconButton>
        ) : tab === 'chat' ? (
          <IconButton
            onClick={() => {
              if (confirm('Neuen Chat beginnen? Der bisherige Verlauf wird gelöscht.')) clearChat()
            }}
            aria-label="Neuer Chat"
          >
            <SquarePen size={18} />
          </IconButton>
        ) : undefined
      }
    >
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'trainings', label: 'Trainings' },
          { value: 'koerper', label: 'Body' },
          { value: 'wellness', label: 'Insights' },
          { value: 'chat', label: 'Chat' },
        ]}
      />
      {tab === 'trainings' ? <Trainings /> : tab === 'koerper' ? <Body adding={adding} setAdding={setAdding} /> : tab === 'wellness' ? <WellnessView /> : <AnalyticsChat />}
    </Page>
  )
}

/* ---------------- Trainings ---------------- */

type CatFilter = 'alle' | Category
type Period = 'woche' | 'monat' | '30' | '90' | 'jahr' | '365' | 'alle' | 'frei'

const PERIODS: { value: Period; label: string }[] = [
  { value: 'woche', label: 'Diese Woche' },
  { value: 'monat', label: 'Dieser Monat' },
  { value: '30', label: 'Letzte 30 Tage' },
  { value: '90', label: 'Letzte 90 Tage' },
  { value: 'jahr', label: 'Dieses Jahr' },
  { value: '365', label: 'Letzte 12 Monate' },
  { value: 'alle', label: 'Gesamter Zeitraum' },
  { value: 'frei', label: 'Benutzerdefiniert …' },
]

/** Zeitraum → [von, bis) in Millisekunden */
function periodRange(p: Period, from: string, to: string): [number, number] {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const end = today.getTime() + 86400000
  switch (p) {
    case 'woche':
      return [startOfWeek().getTime(), end]
    case 'monat':
      return [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), end]
    case '30':
    case '90':
    case '365':
      return [end - Number(p) * 86400000, end]
    case 'jahr':
      return [new Date(now.getFullYear(), 0, 1).getTime(), end]
    case 'frei':
      return [from ? toDate(from).getTime() : 0, to ? toDate(to).getTime() + 86400000 : end]
    default:
      return [0, Number.MAX_SAFE_INTEGER]
  }
}

function Trainings() {
  const settings = useSettings()
  const strava = useStrava()
  const nav = useNavigate()
  const [filter, setFilter] = useState<CatFilter>('alle')
  const [period, setPeriodState] = useState<Period>(() => (localStorage.getItem('fitcoach-period') as Period) || '30')
  const [from, setFrom] = useState(() => isoDay(new Date(Date.now() - 30 * 86400000)))
  const [to, setTo] = useState(() => isoDay())
  const [limit, setLimit] = useState(100)
  const setPeriod = (p: Period) => {
    setPeriodState(p)
    localStorage.setItem('fitcoach-period', p)
  }
  const sessions = useLiveQuery(async () => toSessions(await db.activities.toArray(), settings), [settings.ftp, settings.maxHr, settings.lthr])

  if (!sessions) return null
  const [rFrom, rTo] = periodRange(period, from, to)
  const rows = sessions.filter((x) => (filter === 'alle' || x.category === filter) && x.date >= rFrom && x.date < rTo)
  const sum = rows.reduce(
    (a, r) => ({ s: a.s + r.seconds, km: a.km + (r.distanceM ?? 0) / 1000, hm: a.hm + (r.elevationM ?? 0), tss: a.tss + r.tss }),
    { s: 0, km: 0, hm: 0, tss: 0 },
  )
  const lastSync = strava.lastSync ? `${fmtDate(Date.parse(strava.lastSync))}, ${fmtTime(Date.parse(strava.lastSync))}` : null

  return (
    <>
      {strava.connected ? (
        <div className="flex items-center gap-2 px-1 text-[13px] text-ink3">
          <ActivityIcon className="shrink-0 text-[#fc4c02]" size={15} />
          <span className="min-w-0 flex-1 truncate">
            {strava.busy ? 'Strava-Import läuft …' : strava.error ? <span className="text-red-500">{strava.error}</span> : `Strava · zuletzt ${lastSync ?? '–'}`}
          </span>
          <button
            type="button"
            aria-label="Strava jetzt importieren"
            disabled={strava.busy}
            onClick={() => importStrava().catch(() => {})}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-card2 text-ink2 active:opacity-70 disabled:opacity-40"
          >
            <RefreshCw size={14} className={strava.busy ? 'animate-spin' : ''} />
          </button>
        </div>
      ) : (
        <Card onClick={() => nav('/einstellungen')} className="flex items-start gap-3 border border-dashed border-line bg-transparent">
          <ActivityIcon className="mt-0.5 shrink-0 text-accent" size={20} />
          <p className="text-sm text-ink2">
            <b className="text-ink">Strava noch nicht verbunden.</b> In den Einstellungen verbinden – danach werden deine Aktivitäten automatisch importiert.
          </p>
        </Card>
      )}

      <div className="flex items-center gap-2">
        <CalendarRange size={18} className="shrink-0 text-ink3" />
        <select
          aria-label="Zeitraum"
          value={period}
          onChange={(e) => setPeriod(e.target.value as Period)}
          className="flex-1 rounded-xl border border-line bg-card px-3 py-2 font-medium text-ink outline-none focus:border-accent"
        >
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      {period === 'frei' && (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Von">
            <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Bis">
            <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
      )}

      <Segmented<CatFilter>
        value={filter}
        onChange={setFilter}
        options={[{ value: 'alle', label: 'Alle' }, ...CATEGORIES.map((c) => ({ value: c.key, label: c.label }))]}
      />

      <div className="grid grid-cols-5 gap-1.5 text-center">
        {[
          ['Einheiten', String(rows.length)],
          ['Zeit', fmtHours(sum.s).replace(' h', '')],
          ['km', fmtNum(sum.km, 0)],
          ['Hm', fmtNum(sum.hm, 0)],
          ['TSS', fmtNum(sum.tss, 0)],
        ].map(([l, v]) => (
          <Card key={l} className="px-1 py-2.5">
            <div className="text-[11px] text-ink3">{l}</div>
            <div className="tabular text-[15px] font-bold">{v}</div>
          </Card>
        ))}
      </div>

      {rows.length === 0 ? (
        <Empty icon={<ActivityIcon size={40} />} title="Keine Trainings im Zeitraum" />
      ) : (
        <>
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
                      {sportLabel(r.type)}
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
  const [importing, setImporting] = useState(false)

  const filtered = useMemo(() => {
    if (!entries) return []
    if (range === 'all') return entries
    const from = new Date()
    from.setDate(from.getDate() - Number(range))
    return entries.filter((e) => e.date >= isoDay(from))
  }, [entries, range])

  if (!entries) return null
  const latest = entries[0]
  const hasMuscle = entries.some((e) => e.musclePct)
  const hasWater = entries.some((e) => e.waterPct)

  return (
    <>
      {entries.length === 0 ? (
        <Empty
          icon={<Scale size={40} />}
          title="Noch kein Gewicht erfasst"
          text={s.heightCm ? undefined : 'Tipp: Trage in den Einstellungen deine Körpergröße ein, dann wird auch der BMI berechnet.'}
          action={
            <div className="flex flex-col gap-2">
              <Button onClick={() => setAdding(true)}>Gewicht eintragen</Button>
              <Button variant="secondary" onClick={() => setImporting(true)}>
                <Upload size={16} /> Waagen-Daten (CSV) importieren
              </Button>
            </div>
          }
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
          <div className="overflow-x-auto rounded-2xl bg-card">
            <table className={`tabular w-full text-sm ${hasMuscle || hasWater ? 'min-w-[520px]' : ''}`}>
              <thead>
                <tr className="border-b border-line text-left text-[12px] uppercase tracking-wide text-ink3">
                  <th className="px-4 py-2.5 font-semibold">Datum</th>
                  <th className="px-2 py-2.5 text-right font-semibold">kg</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Δ</th>
                  <th className="px-2 py-2.5 text-right font-semibold">KF %</th>
                  {hasMuscle && <th className="px-2 py-2.5 text-right font-semibold">Muskel %</th>}
                  {hasWater && <th className="px-2 py-2.5 text-right font-semibold">Wasser %</th>}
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
                      {hasMuscle && <td className="px-2 py-2.5 text-right">{e.musclePct ? fmtNum(e.musclePct) : '–'}</td>}
                      {hasWater && <td className="px-2 py-2.5 text-right">{e.waterPct ? fmtNum(e.waterPct) : '–'}</td>}
                      <td className="px-4 py-2.5 text-right">{s.heightCm ? fmtNum(bmi(e.weightKg, s.heightCm)) : '–'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {entries.length > 0 && (
        <Button variant="secondary" size="lg" onClick={() => setImporting(true)}>
          <Upload size={18} /> Waagen-Daten (CSV) importieren
        </Button>
      )}
      <Sheet open={importing} onClose={() => setImporting(false)} title="Waagen-Daten importieren">
        {importing && <CsvImport onDone={() => setImporting(false)} />}
      </Sheet>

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
  const str = (v?: number | null) => (v ? String(v).replace('.', ',') : '')
  const [fat, setFat] = useState(str(entry?.bodyFatPct))
  const [muscle, setMuscle] = useState(str(entry?.musclePct))
  const [water, setWater] = useState(str(entry?.waterPct))
  const [note, setNote] = useState(entry?.note ?? '')
  const weight = parseNum(kg)
  const valid = weight != null && weight > 20 && weight < 400

  const save = async () => {
    if (!valid) return
    const data = { date, weightKg: weight!, bodyFatPct: parseNum(fat), musclePct: parseNum(muscle), waterPct: parseNum(water), note: note.trim() || undefined }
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
        <Field label="Muskel (%)">
          <Input inputMode="decimal" value={muscle} onChange={(e) => setMuscle(e.target.value)} placeholder="optional" />
        </Field>
        <Field label="Wasser (%)">
          <Input inputMode="decimal" value={water} onChange={(e) => setWater(e.target.value)} placeholder="optional" />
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

function CsvImport({ onDone }: { onDone: () => void }) {
  const [preview, setPreview] = useState<CsvPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <div className="space-y-4">
      {!preview && !result && (
        <>
          <p className="text-sm text-ink2">
            So exportierst du die Daten aus <b className="text-ink">VitaDock Online</b> (Webseite, nicht App): anmelden → Menü <b>„Aktivität“</b> → Reiter{' '}
            <b>„Gesamtübersicht“</b> → <b>„Daten exportieren“</b>. Die CSV-Datei dann hier auswählen (z. B. aus „Dateien“ / iCloud Drive).
          </p>
          <p className="text-xs text-ink3">Andere Waagen funktionieren auch, wenn die CSV eine Spalte für Datum und Gewicht hat. Pro Tag wird die erste Messung übernommen.</p>
          <Button size="lg" onClick={() => fileRef.current?.click()}>
            <Upload size={18} /> CSV-Datei auswählen
          </Button>
        </>
      )}
      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv,text/plain"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setError(null)
          try {
            setPreview(parseScaleCsv(await f.text()))
          } catch (err) {
            setError((err as Error).message)
          }
        }}
      />
      {error && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-500">{error}</p>}
      {preview && !result && (
        <>
          <Card className="space-y-1 text-sm">
            <div>
              <b>{preview.rows.length}</b> Tage mit Messwerten · {fmtDate(preview.from)} – {fmtDate(preview.to)}
            </div>
            <div className="text-ink3">
              Erkannte Spalten: {[preview.columns.date, preview.columns.weight, preview.columns.fat, preview.columns.muscle, preview.columns.water].filter(Boolean).join(' · ')}
            </div>
            {preview.skipped > 0 && <div className="text-ink3">{preview.skipped} Zeilen ohne gültige Werte übersprungen</div>}
          </Card>
          <div className="overflow-hidden rounded-2xl bg-card">
            <table className="tabular w-full text-sm">
              <tbody className="divide-y divide-line">
                {preview.rows.slice(-5).reverse().map((r) => (
                  <tr key={r.date}>
                    <td className="px-4 py-2">{fmtDate(r.date)}</td>
                    <td className="px-2 py-2 text-right font-medium">{fmtNum(r.weightKg)} kg</td>
                    <td className="px-4 py-2 text-right text-ink3">{r.bodyFatPct != null ? `${fmtNum(r.bodyFatPct)} % KF` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-ink3">Vorhandene Einträge an denselben Tagen werden mit den Waagen-Werten aktualisiert.</p>
          <Button
            size="lg"
            onClick={async () => {
              const r = await importMeasurements(preview.rows)
              setResult(`${r.added} neue Einträge, ${r.updated} aktualisiert.`)
            }}
          >
            {preview.rows.length} Tage importieren
          </Button>
        </>
      )}
      {result && (
        <>
          <p className="rounded-xl bg-[#34c759]/12 p-3 text-sm font-medium">✓ Import abgeschlossen: {result}</p>
          <Button size="lg" onClick={onDone}>
            Fertig
          </Button>
        </>
      )}
    </div>
  )
}

/* ---------------- Erholung / Wellness ---------------- */

function WellnessView() {
  const nav = useNavigate()
  const st = useIntervals()
  const all = useLiveQuery(() => db.wellness.orderBy('date').toArray(), [])
  const [range, setRange] = useState<Range>('90')
  if (!all) return null
  if (all.length === 0) {
    return (
      <>
      <IntervalsSyncRow />
      <Empty
        icon={<HeartPulse size={40} />}
        title="Noch keine Erholungswerte"
        text={
          st.connected
            ? 'Intervals.icu ist verbunden, hat aber noch keine Werte geliefert. Prüfe in Intervals.icu unter „Wellness“, ob Garmin die Daten überträgt.'
            : 'HRV, Ruhepuls und Schlaf kommen von deiner Garmin über Intervals.icu. Richte die Verbindung in den Einstellungen ein.'
        }
        action={!st.connected ? <Button onClick={() => nav('/einstellungen')}>Zu den Einstellungen</Button> : undefined}
      />
      </>
    )
  }
  const from = range === 'all' ? '' : isoDay(new Date(Date.now() - Number(range) * 86400000))
  const data = all.filter((w) => w.date >= from)
  const rec = computeRecovery(all)
  const band = (b?: { mean: number; sd: number } | null): [number, number] | null => (b ? [b.mean - b.sd, b.mean + b.sd] : null)
  const has = (k: keyof Wellness) => data.some((w) => w[k] != null)
  const rows = [...data].reverse()

  return (
    <>
      <IntervalsSyncRow />
      {rec && <RecoveryCard r={rec} />}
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
      {has('hrv') && (
        <Card>
          <h3 className="font-semibold">HRV (nächtlich)</h3>
          <p className="mb-2 text-xs text-ink3">Band = dein Normalbereich der letzten 60 Tage</p>
          <WellnessChart data={data} field="hrv" unit="ms" color="var(--s1)" band={band(rec?.hrvBase)} />
        </Card>
      )}
      {has('restingHR') && (
        <Card>
          <h3 className="mb-2 font-semibold">Ruhepuls</h3>
          <WellnessChart data={data} field="restingHR" unit="bpm" color="var(--s2)" band={band(rec?.rhrBase)} />
        </Card>
      )}
      {has('sleepSecs') && (
        <Card>
          <h3 className="mb-2 font-semibold">Schlafdauer</h3>
          <WellnessChart data={data.slice(-60)} field="sleepH" unit="h" color="var(--s3)" bars />
        </Card>
      )}
      {has('steps') && (
        <Card>
          <h3 className="font-semibold">Schritte</h3>
          <p className="mb-2 text-xs text-ink3">
            Ø {Math.round(data.filter((w) => w.steps).reduce((s, w) => s + (w.steps ?? 0), 0) / Math.max(1, data.filter((w) => w.steps).length)).toLocaleString('de-DE')} pro Tag im gewählten Zeitraum
          </p>
          <WellnessChart data={data} field="steps" unit="Schritte" color="var(--s4)" bars />
        </Card>
      )}
      <SectionTitle>Tageswerte</SectionTitle>
      <div className="overflow-x-auto rounded-2xl bg-card">
        <table className="tabular w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[12px] uppercase tracking-wide text-ink3">
              <th className="px-4 py-2.5 font-semibold">Datum</th>
              <th className="px-2 py-2.5 text-right font-semibold">HRV</th>
              <th className="px-2 py-2.5 text-right font-semibold">Ruhepuls</th>
              <th className="px-2 py-2.5 text-right font-semibold">Schlaf</th>
              {has('sleepScore') && <th className="px-2 py-2.5 text-right font-semibold">Score</th>}
              {has('vo2max') && <th className="px-2 py-2.5 text-right font-semibold">VO2max</th>}
              {has('steps') && <th className="px-2 py-2.5 text-right font-semibold">Schritte</th>}
              {has('systolic') && <th className="px-2 py-2.5 text-right font-semibold">Blutdruck</th>}
              {has('weight') && <th className="px-4 py-2.5 text-right font-semibold">kg</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((w) => (
              <tr key={w.id}>
                <td className="whitespace-nowrap px-4 py-2.5">{fmtDate(w.date)}</td>
                <td className="px-2 py-2.5 text-right">{w.hrv ? Math.round(w.hrv) : '–'}</td>
                <td className="px-2 py-2.5 text-right">{w.restingHR ? Math.round(w.restingHR) : '–'}</td>
                <td className="px-2 py-2.5 text-right">{w.sleepSecs ? fmtHours(w.sleepSecs) : '–'}</td>
                {has('sleepScore') && <td className="px-2 py-2.5 text-right">{w.sleepScore ? Math.round(w.sleepScore) : '–'}</td>}
                {has('vo2max') && <td className="px-2 py-2.5 text-right">{w.vo2max ? fmtNum(w.vo2max, 0) : '–'}</td>}
                {has('steps') && <td className="px-2 py-2.5 text-right">{w.steps ? w.steps.toLocaleString('de-DE') : '–'}</td>}
                {has('systolic') && <td className="px-2 py-2.5 text-right">{w.systolic ? `${w.systolic}/${w.diastolic ?? '–'}` : '–'}</td>}
                {has('weight') && <td className="px-4 py-2.5 text-right">{w.weight ? fmtNum(w.weight) : '–'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-1 text-xs text-ink3">Die Erholungs-Einschätzung ist eine Orientierung aus HRV, Ruhepuls und Schlaf im Vergleich zu deinen eigenen Werten – keine medizinische Bewertung.</p>
    </>
  )
}

/** Schmale Statuszeile mit Sync-Knopf für Intervals.icu */
function IntervalsSyncRow() {
  const st = useIntervals()
  const sync = useSyncStatus()
  const [busy, setBusy] = useState(false)
  if (!sync.session) return null
  const last = st.lastSync ? `${fmtDate(Date.parse(st.lastSync))}, ${fmtTime(Date.parse(st.lastSync))}` : null
  const running = busy || st.busy
  return (
    <div className="flex items-center gap-2 px-1 text-[13px] text-ink3">
      <HeartPulse className="shrink-0 text-accent" size={15} />
      <span className="min-w-0 flex-1 truncate">
        {running ? 'Intervals.icu wird synchronisiert …' : st.error ? <span className="text-red-500">{st.error}</span> : `Intervals.icu · zuletzt ${last ?? '–'}`}
      </span>
      <button
        type="button"
        aria-label="Intervals.icu jetzt synchronisieren"
        disabled={running}
        onClick={async () => {
          setBusy(true)
          try {
            await syncIntervalsNow(14)
          } catch {
            /* Fehler steht in der Statuszeile */
          } finally {
            setBusy(false)
          }
        }}
        className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-card2 text-ink2 active:opacity-70 disabled:opacity-40"
      >
        <RefreshCw size={14} className={running ? 'animate-spin' : ''} />
      </button>
    </div>
  )
}
