import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ListChecks, Plus, ChevronRight } from 'lucide-react'
import { db } from '../db'
import { createChecklist, reorder } from '../lib/checklists'
import { fmtDate } from '../lib/format'
import { Badge, Button, Empty, IconButton, Input, Page, Sheet, SectionTitle, Row } from '../components/ui'
import { SortableList } from '../components/SortableList'

export default function Checklists() {
  const nav = useNavigate()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')

  const data = useLiveQuery(async () => {
    const lists = await db.checklists.orderBy('order').toArray()
    const items = await db.checklistItems.toArray()
    const runs = await db.runs.toArray()
    return lists.map((l) => {
      const own = runs.filter((r) => r.checklistId === l.id)
      const done = own.filter((r) => r.endedAt !== null).sort((a, b) => b.startedAt - a.startedAt)
      return {
        ...l,
        itemCount: items.filter((i) => i.checklistId === l.id).length,
        active: own.some((r) => r.endedAt === null),
        lastRun: done[0]?.endedAt ?? null,
        runCount: done.length,
      }
    })
  }, [])

  const create = async () => {
    if (!name.trim()) return
    const id = await createChecklist(name.trim())
    setCreating(false)
    setName('')
    nav(`/checklisten/${id}/bearbeiten`)
  }

  return (
    <Page
      title="Checklisten"
      action={
        <IconButton onClick={() => setCreating(true)} aria-label="Neue Checkliste">
          <Plus size={20} />
        </IconButton>
      }
    >
      {data && data.length === 0 && (
        <Empty
          icon={<ListChecks size={40} />}
          title="Noch keine Checklisten"
          text="Lege z. B. eine Liste für deine Übungen im Fitnessstudio an. Die Übungsdetails (Sätze, Gewicht …) gibst du beim Erfassen mit ein."
          action={<Button onClick={() => setCreating(true)}>Checkliste anlegen</Button>}
        />
      )}

      {data && data.length > 0 && (
        <>
          <SectionTitle>Reihenfolge per Griff ziehen</SectionTitle>
          <SortableList
            items={data}
            onReorder={(ids) => reorder('checklists', ids)}
            render={(l) => (
              <Row
                onClick={() => nav(`/checklisten/${l.id}`)}
                title={
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{l.name}</span>
                    {l.active && <Badge tone="accent">läuft</Badge>}
                  </span>
                }
                subtitle={`${l.itemCount} Übungen · ${l.runCount}× erledigt${l.lastRun ? ` · zuletzt ${fmtDate(l.lastRun)}` : ''}`}
                right={<ChevronRight size={18} className="text-ink3" />}
              />
            )}
          />
        </>
      )}

      <Sheet open={creating} onClose={() => setCreating(false)} title="Neue Checkliste">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            create()
          }}
          className="space-y-4"
        >
          <Input autoFocus placeholder="z. B. Studio – Oberkörper" value={name} onChange={(e) => setName(e.target.value)} />
          <Button size="lg" type="submit" disabled={!name.trim()}>
            Anlegen & Übungen hinzufügen
          </Button>
        </form>
      </Sheet>
    </Page>
  )
}
