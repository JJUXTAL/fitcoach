import { db, newId, type ChecklistRun } from '../db'

export async function createChecklist(name: string): Promise<string> {
  const count = await db.checklists.count()
  const id = newId()
  await db.checklists.add({ id, name, order: count, createdAt: Date.now() })
  return id
}

export async function deleteChecklist(id: string) {
  await db.transaction('rw', db.checklists, db.checklistItems, db.runs, async () => {
    await db.checklistItems.where('checklistId').equals(id).delete()
    await db.runs.where('checklistId').equals(id).delete()
    await db.checklists.delete(id)
  })
}

export async function reorder(table: 'checklists' | 'checklistItems', ids: string[]) {
  await db.transaction('rw', db.table(table), async () => {
    await Promise.all(ids.map((id, i) => db.table(table).update(id, { order: i })))
  })
}

export async function getActiveRun(checklistId: string): Promise<ChecklistRun | undefined> {
  return db.runs.where('checklistId').equals(checklistId).filter((r) => r.endedAt === null).first()
}

export async function startRun(checklistId: string): Promise<string> {
  const existing = await getActiveRun(checklistId)
  if (existing) return existing.id!
  const cl = await db.checklists.get(checklistId)
  const id = newId()
  await db.runs.add({
    id,
    checklistId,
    checklistName: cl?.name ?? '',
    startedAt: Date.now(),
    endedAt: null,
    checkedItemIds: [],
  })
  return id
}

export async function toggleItem(checklistId: string, itemId: string) {
  const runId = await startRun(checklistId)
  await db.transaction('rw', db.runs, async () => {
    const run = await db.runs.get(runId)
    if (!run) return
    const set = new Set(run.checkedItemIds)
    if (set.has(itemId)) set.delete(itemId)
    else set.add(itemId)
    await db.runs.update(runId, { checkedItemIds: [...set] })
  })
}

export async function finishRun(runId: string): Promise<ChecklistRun | undefined> {
  const run = await db.runs.get(runId)
  if (!run) return
  const items = await db.checklistItems.where('checklistId').equals(run.checklistId).sortBy('order')
  const checked = new Set(run.checkedItemIds)
  const cl = await db.checklists.get(run.checklistId)
  const patch = {
    endedAt: Date.now(),
    checklistName: cl?.name ?? run.checklistName,
    checkedItemIds: run.checkedItemIds.filter((id) => items.some((i) => i.id === id)),
    items: items.map((i) => ({ title: i.title, info: i.info, checked: checked.has(i.id!) })),
  }
  await db.runs.update(runId, patch)
  return { ...run, ...patch }
}

export async function discardRun(runId: string) {
  await db.runs.delete(runId)
}
