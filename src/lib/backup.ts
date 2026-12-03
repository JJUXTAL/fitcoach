import { db, TABLES } from '../db'
import { convertLegacy } from './migrate'

export async function exportAll(): Promise<Blob> {
  const data: Record<string, unknown[]> = {}
  for (const t of TABLES) data[t] = await db.table(t).toArray()
  const payload = { app: 'fitcoach', version: 2, exportedAt: new Date().toISOString(), data }
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
}

/** Löscht über Schlüssel (nicht clear()), damit die Synchronisation die Löschungen mitbekommt. */
async function deleteEverything() {
  for (const t of TABLES) {
    const keys = await db.table(t).toCollection().primaryKeys()
    await db.table(t).bulkDelete(keys)
  }
}

export async function importAll(file: File): Promise<void> {
  const payload = JSON.parse(await file.text())
  if (payload?.app !== 'fitcoach' || typeof payload.data !== 'object') {
    throw new Error('Keine gültige FitCoach-Sicherung')
  }
  const data = payload.version === 1 ? convertLegacy(payload.data) : payload.data
  await db.transaction('rw', db.tables, async () => {
    await deleteEverything()
    for (const t of TABLES) {
      const rows = data[t]
      if (Array.isArray(rows)) await db.table(t).bulkPut(rows)
    }
  })
}

export async function wipeAll(): Promise<void> {
  await db.transaction('rw', db.tables, deleteEverything)
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
