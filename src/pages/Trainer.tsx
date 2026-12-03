import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Flag, Plus, CalendarDays } from 'lucide-react'
import { db, newId, type Goal } from '../db'
import { daysBetween, fmtDate, isoDay, toDate } from '../lib/format'
import { useSettings } from '../lib/settings'
import { hrZones, powerZones, type Zone } from '../lib/zones'
import { Badge, Button, Card, Empty, Field, IconButton, Input, Page, Row, SectionTitle, Segmented, Sheet, TextArea, Toggle, List } from '../components/ui'
import { PlanView } from '../components/PlanView'
import { AthleteForm } from '../components/AthleteForm'
import { useSearchParams } from 'react-router-dom'

const FOCUS: { value: Goal['focus']; label: string }[] = [
  { value: 'rad', label: 'Rad' },
  { value: 'laufen', label: 'Laufen' },
  { value: 'fitness', label: 'Fitness' },
  { value: 'allgemein', label: 'Allgemein' },
]

export default function Trainer() {
  const s = useSettings()
  const goals = useLiveQuery(() => db.goals.toArray(), [])
  const [editing, setEditing] = useState<Goal | 'new' | null>(null)
  const [zoneTab, setZoneTab] = useState<'watt' | 'puls'>('watt')
  const [params] = useSearchParams()
  const [tab, setTab] = useState<'plan' | 'profil' | 'ziele'>((params.get('tab') as 'plan') || 'plan')

  const sorted = (goals ?? []).sort((a, b) => Number(b.active) - Number(a.active) || (a.eventDate ?? '9').localeCompare(b.eventDate ?? '9'))

  return (
    <Page
      title="Trainer"
      action={
        tab === 'ziele' ? (
          <IconButton onClick={() => setEditing('new')} aria-label="Ziel hinzufügen">
            <Plus size={20} />
          </IconButton>
        ) : undefined
      }
    >
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'plan', label: 'Plan' },
          { value: 'profil', label: 'Athletenprofil' },
          { value: 'ziele', label: 'Ziele & Zonen' },
        ]}
      />
      {tab === 'plan' && <PlanView />}
      {tab === 'profil' && <AthleteForm />}
      {tab === 'ziele' && (
      <>
      <SectionTitle>Ziele</SectionTitle>
      {goals && goals.length === 0 ? (
        <Empty
          icon={<Flag size={40} />}
          title="Noch keine Ziele"
          text="Ziele dienen zur Orientierung – mit Wettkampfdatum oder ohne festen Termin (z. B. „allgemeine Fitness“)."
          action={<Button onClick={() => setEditing('new')}>Ziel anlegen</Button>}
        />
      ) : (
        <List>
          {sorted.map((g) => {
            const days = g.eventDate ? daysBetween(new Date(), toDate(g.eventDate)) : null
            return (
              <Row
                key={g.id}
                onClick={() => setEditing(g)}
                icon={g.eventDate ? <CalendarDays size={20} className="text-accent" /> : <Flag size={20} className="text-accent" />}
                title={
                  <span className={g.active ? '' : 'text-ink3 line-through'}>
                    {g.title}
                  </span>
                }
                subtitle={`${FOCUS.find((f) => f.value === g.focus)?.label} · Priorität ${g.priority}${g.eventDate ? ` · ${fmtDate(g.eventDate)}` : ' · ohne Termin'}`}
                right={
                  days != null && g.active ? (
                    <Badge tone={days >= 0 ? 'accent' : 'neutral'}>{days >= 0 ? `in ${days} T` : 'vorbei'}</Badge>
                  ) : undefined
                }
              />
            )
          })}
        </List>
      )}

      <SectionTitle>Trainingszonen</SectionTitle>
      <Card className="space-y-3">
        <Segmented
          value={zoneTab}
          onChange={setZoneTab}
          options={[
            { value: 'watt', label: `Watt · FTP ${s.ftp ?? '–'}` },
            { value: 'puls', label: `Puls · max ${s.maxHr ?? '–'}` },
          ]}
        />
        {zoneTab === 'watt' ? (
          s.ftp ? <ZoneTable zones={powerZones(s.ftp)} unit="W" /> : <p className="text-sm text-ink3">FTP in den Einstellungen eintragen.</p>
        ) : s.maxHr ? (
          <>
            <ZoneTable zones={hrZones(s.maxHr, s.restHr)} unit="bpm" />
            <p className="text-xs text-ink3">
              {s.restHr ? `Berechnet nach Karvonen (Ruhepuls ${s.restHr}).` : 'Berechnet in % der HFmax. Mit Ruhepuls (Einstellungen) wird nach Karvonen gerechnet.'}
            </p>
          </>
        ) : (
          <p className="text-sm text-ink3">Max. Puls in den Einstellungen eintragen.</p>
        )}
      </Card>
      </>
      )}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Neues Ziel' : 'Ziel bearbeiten'}>
        {editing !== null && <GoalForm key={editing === 'new' ? 'new' : editing.id} goal={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}
      </Sheet>
    </Page>
  )
}

const ZONE_COLORS = ['#8e8e93', '#0a84ff', '#30d158', '#ffd60a', '#ff9f0a', '#ff453a', '#bf5af2']

function ZoneTable({ zones, unit }: { zones: Zone[]; unit: string }) {
  return (
    <div className="divide-y divide-line">
      {zones.map((z, i) => (
        <div key={z.name} className="tabular flex items-center gap-3 py-2 text-sm">
          <span className="h-6 w-1.5 rounded-full" style={{ background: ZONE_COLORS[i] }} />
          <span className="w-7 font-semibold">{z.name}</span>
          <span className="flex-1 text-ink2">{z.label}</span>
          <span className="font-medium">
            {z.to == null ? `> ${z.from}` : `${z.from}–${z.to}`} <span className="text-ink3">{unit}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

function GoalForm({ goal, onDone }: { goal?: Goal; onDone: () => void }) {
  const [title, setTitle] = useState(goal?.title ?? '')
  const [focus, setFocus] = useState<Goal['focus']>(goal?.focus ?? 'rad')
  const [hasDate, setHasDate] = useState(!!goal?.eventDate)
  const [eventDate, setEventDate] = useState(goal?.eventDate ?? isoDay(new Date(Date.now() + 90 * 86400000)))
  const [priority, setPriority] = useState<Goal['priority']>(goal?.priority ?? 'A')
  const [notes, setNotes] = useState(goal?.notes ?? '')
  const [active, setActive] = useState(goal?.active ?? true)

  const save = async () => {
    const data = { title: title.trim(), focus, eventDate: hasDate ? eventDate : undefined, priority, notes: notes.trim() || undefined, active }
    if (goal?.id) await db.goals.update(goal.id, data)
    else await db.goals.add({ id: newId(), ...data, createdAt: Date.now() })
    onDone()
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (title.trim()) save()
      }}
    >
      <Field label="Ziel">
        <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Ötztaler Radmarathon / fitter werden" />
      </Field>
      <Field label="Schwerpunkt">
        <Segmented value={focus} onChange={setFocus} options={FOCUS} />
      </Field>
      <Field label="Priorität" hint="A = Hauptziel, B = wichtig, C = Vorbereitung / Spaß">
        <Segmented
          value={priority}
          onChange={setPriority}
          options={[
            { value: 'A', label: 'A' },
            { value: 'B', label: 'B' },
            { value: 'C', label: 'C' },
          ]}
        />
      </Field>
      <div className="flex items-center justify-between rounded-xl bg-card px-4 py-3">
        <span>Wettkampf / Termin</span>
        <Toggle checked={hasDate} onChange={setHasDate} label="Wettkampf / Termin" />
      </div>
      {hasDate && (
        <Field label="Datum">
          <Input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
        </Field>
      )}
      <Field label="Notizen">
        <TextArea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="z. B. 230 km, 5.500 Hm, Zielzeit < 9 h" />
      </Field>
      <div className="flex items-center justify-between rounded-xl bg-card px-4 py-3">
        <span>Aktiv</span>
        <Toggle checked={active} onChange={setActive} label="Aktiv" />
      </div>
      <Button size="lg" type="submit" disabled={!title.trim()}>
        Speichern
      </Button>
      {goal?.id && (
        <Button
          size="lg"
          variant="danger"
          type="button"
          onClick={async () => {
            await db.goals.delete(goal.id!)
            onDone()
          }}
        >
          Ziel löschen
        </Button>
      )}
    </form>
  )
}
