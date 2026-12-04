import { db, newId, type ChecklistRun, type PlannedSession } from '../db'
import { resolveExercise } from './exercises'
import type { Equipment } from './athlete'
import { stepLines } from './workouts'
import { fmtDate } from './format'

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

/** Zähler (erledigte Zyklen) einer Übung um `delta` ändern, nie unter 0 */
export async function countItem(checklistId: string, itemId: string, delta: number) {
  const runId = await startRun(checklistId)
  await db.transaction('rw', db.runs, async () => {
    const run = await db.runs.get(runId)
    if (!run) return
    const counts = { ...(run.counts ?? {}) }
    const next = Math.max(0, (counts[itemId] ?? 0) + delta)
    if (next) counts[itemId] = next
    else delete counts[itemId]
    await db.runs.update(runId, { counts })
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
    items: items.map((i) => ({ title: i.title, info: i.info, checked: checked.has(i.id!), count: run.counts?.[i.id!] || undefined })),
  }
  await db.runs.update(runId, patch)
  // Aus dem Plan übernommene Liste abgeschlossen → Einheit als erledigt markieren
  if (cl?.sessionId) {
    const ps = await db.plannedSessions.get(cl.sessionId)
    if (ps && ps.status === 'geplant') await db.plannedSessions.update(ps.id, { status: 'erledigt' })
  }
  return { ...run, ...patch }
}

export async function discardRun(runId: string) {
  await db.runs.delete(runId)
}

/** Inhalt einer Plan-Einheit als Checkliste anlegen (oder die bereits übernommene zurückgeben) */
export async function checklistFromSession(x: PlannedSession, equipment: Equipment[], ftp: number): Promise<string> {
  const existing = (await db.checklists.toArray()).find((c) => c.sessionId === x.id)
  if (existing) return existing.id
  const lines: { title: string; info?: string; exerciseId?: string }[] = []
  if (x.treadmillMin) lines.push({ title: `Aufwärmen Laufband`, info: `${x.treadmillMin} Min locker` })
  for (const pe of x.exercises ?? []) {
    const e = resolveExercise(pe.id, equipment)
    lines.push({ title: e?.name ?? pe.name ?? pe.id, exerciseId: e?.id, info: [`${pe.sets} × ${pe.reps}`, pe.note].filter(Boolean).join(' · ') })
  }
  if (!x.exercises?.length && x.steps?.length) stepLines(x.steps, ftp).forEach((l) => lines.push({ title: l }))
  if (!lines.length) lines.push({ title: x.title, info: `${x.minutes} Min` })

  const id = newId()
  const count = await db.checklists.count()
  await db.transaction('rw', db.checklists, db.checklistItems, async () => {
    await db.checklists.add({
      id,
      name: `${x.title} · ${fmtDate(x.date)}`,
      description: `Aus dem Trainingsplan: ${x.description}`,
      order: count,
      createdAt: Date.now(),
      sessionId: x.id,
    })
    await db.checklistItems.bulkAdd(lines.map((l, i) => ({ id: newId(), checklistId: id, order: i, title: l.title, info: l.info, exerciseId: l.exerciseId })))
  })
  return id
}
