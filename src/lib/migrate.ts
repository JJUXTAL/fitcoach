import Dexie from 'dexie'
import { db, newId } from '../db'

const LEGACY_TABLES = ['kv', 'weights', 'checklists', 'checklistItems', 'runs', 'goals', 'activities']

/* eslint-disable @typescript-eslint/no-explicit-any */
type Tables = Record<string, any[]>

/** Wandelt Daten der ersten Version (Zahlen-IDs) in das neue Format mit eindeutigen IDs um. */
export function convertLegacy(d: Tables): Tables {
  const listMap = new Map<number, string>()
  const itemMap = new Map<number, string>()
  ;(d.checklists ?? []).forEach((c) => listMap.set(c.id, newId()))
  ;(d.checklistItems ?? []).forEach((i) => itemMap.set(i.id, newId()))
  return {
    kv: d.kv ?? [],
    weights: (d.weights ?? []).map((w) => ({ ...w, id: newId() })),
    checklists: (d.checklists ?? []).map((c) => ({ ...c, id: listMap.get(c.id)! })),
    checklistItems: (d.checklistItems ?? [])
      .filter((i) => listMap.has(i.checklistId))
      .map((i) => ({ ...i, id: itemMap.get(i.id)!, checklistId: listMap.get(i.checklistId)! })),
    runs: (d.runs ?? [])
      .filter((r) => listMap.has(r.checklistId))
      .map((r) => ({
        ...r,
        id: newId(),
        checklistId: listMap.get(r.checklistId)!,
        checkedItemIds: (r.checkedItemIds ?? []).map((x: number) => itemMap.get(x)).filter(Boolean),
      })),
    goals: (d.goals ?? []).map((g) => ({ ...g, id: newId() })),
    activities: d.activities ?? [],
  }
}

/**
 * Übernimmt einmalig Daten aus der ersten App-Version (Datenbank „fitcoach“)
 * in die neue Datenbank und löscht danach die alte.
 */
export async function migrateLegacy(): Promise<void> {
  try {
    const names = (await indexedDB.databases?.())?.map((d) => d.name) ?? []
    if (!names.includes('fitcoach')) return
    const old = new Dexie('fitcoach')
    old.version(1).stores({
      kv: 'key',
      weights: '++id, date',
      checklists: '++id, order',
      checklistItems: '++id, checklistId, order',
      runs: '++id, checklistId, startedAt, endedAt',
      goals: '++id, active, eventDate',
      activities: 'id, startDate, type',
    })
    await old.open()
    const raw: Tables = {}
    for (const t of LEGACY_TABLES) raw[t] = await old.table(t).toArray()
    const data = convertLegacy(raw)
    await db.transaction('rw', db.tables, async () => {
      for (const t of LEGACY_TABLES) await db.table(t).bulkPut(data[t])
    })
    old.close()
    await Dexie.delete('fitcoach')
  } catch (e) {
    console.error('Migration fehlgeschlagen', e)
  }
}
