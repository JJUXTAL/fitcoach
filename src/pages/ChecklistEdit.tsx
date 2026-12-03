import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Trash2, Pencil } from 'lucide-react'
import { db, newId, type ChecklistItem } from '../db'
import { deleteChecklist, reorder } from '../lib/checklists'
import { Button, Field, Input, Page, SectionTitle, Sheet, TextArea, Card } from '../components/ui'
import { SortableList } from '../components/SortableList'

export default function ChecklistEdit() {
  const id = useParams().id ?? ''
  const nav = useNavigate()
  const checklist = useLiveQuery(() => db.checklists.get(id), [id])
  const items = useLiveQuery(() => db.checklistItems.where('checklistId').equals(id).sortBy('order'), [id])
  const [title, setTitle] = useState('')
  const [info, setInfo] = useState('')
  const [editing, setEditing] = useState<ChecklistItem | null>(null)

  if (checklist === undefined) return null

  const addItem = async () => {
    if (!title.trim()) return
    await db.checklistItems.add({ id: newId(), checklistId: id, order: items?.length ?? 0, title: title.trim(), info: info.trim() || undefined })
    setTitle('')
    setInfo('')
    document.getElementById('new-item-title')?.focus()
  }

  const remove = async () => {
    if (!confirm(`Checkliste „${checklist.name}“ inkl. Verlauf löschen?`)) return
    await deleteChecklist(id)
    nav('/checklisten', { replace: true })
  }

  return (
    <Page
      title="Bearbeiten"
      back
      action={
        <Button variant="ghost" size="sm" onClick={() => nav(`/checklisten/${id}`, { replace: true })}>
          Fertig
        </Button>
      }
    >
      <Card className="space-y-3">
        <Field label="Name">
          <Input value={checklist.name} onChange={(e) => db.checklists.update(id, { name: e.target.value })} />
        </Field>
        <Field label="Beschreibung (optional)">
          <Input
            value={checklist.description ?? ''}
            placeholder="z. B. Montag / Donnerstag"
            onChange={(e) => db.checklists.update(id, { description: e.target.value })}
          />
        </Field>
      </Card>

      <SectionTitle>Übungen ({items?.length ?? 0})</SectionTitle>
      {items && items.length > 0 && (
        <SortableList
          items={items}
          onReorder={(ids) => reorder('checklistItems', ids)}
          render={(it) => (
            <div className="flex items-center gap-2 py-2.5 pl-4">
              <div className="min-w-0 flex-1" onClick={() => setEditing(it)}>
                <div className="truncate">{it.title}</div>
                {it.info && <div className="truncate text-[13px] text-ink3">{it.info}</div>}
              </div>
              <button type="button" className="p-2 text-ink3" aria-label="Übung bearbeiten" onClick={() => setEditing(it)}>
                <Pencil size={16} />
              </button>
            </div>
          )}
        />
      )}

      <Card className="space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            addItem()
          }}
          className="space-y-3"
        >
          <Input id="new-item-title" placeholder="Übung, z. B. Bankdrücken" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input placeholder="Info, z. B. 3 × 10 · 60 kg · 90 s Pause" value={info} onChange={(e) => setInfo(e.target.value)} />
          <Button type="submit" disabled={!title.trim()} className="w-full">
            <Plus size={18} /> Übung hinzufügen
          </Button>
        </form>
      </Card>

      <Button variant="danger" size="lg" onClick={remove}>
        <Trash2 size={18} /> Checkliste löschen
      </Button>

      <ItemSheet item={editing} onClose={() => setEditing(null)} />
    </Page>
  )
}

function ItemSheet({ item, onClose }: { item: ChecklistItem | null; onClose: () => void }) {
  return (
    <Sheet open={!!item} onClose={onClose} title="Übung bearbeiten">
      {item && <ItemForm key={item.id} item={item} onClose={onClose} />}
    </Sheet>
  )
}

function ItemForm({ item, onClose }: { item: ChecklistItem; onClose: () => void }) {
  const [title, setTitle] = useState(item.title)
  const [info, setInfo] = useState(item.info ?? '')
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        await db.checklistItems.update(item.id!, { title: title.trim() || item.title, info: info.trim() || undefined })
        onClose()
      }}
    >
      <Field label="Übung">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Info">
        <TextArea rows={3} value={info} onChange={(e) => setInfo(e.target.value)} />
      </Field>
      <Button size="lg" type="submit">
        Speichern
      </Button>
      <Button
        size="lg"
        type="button"
        variant="danger"
        onClick={async () => {
          await db.checklistItems.delete(item.id!)
          onClose()
        }}
      >
        Übung entfernen
      </Button>
    </form>
  )
}
