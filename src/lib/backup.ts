import { db, TABLES } from '../db'

export async function exportAll(): Promise<Blob> {
  const data: Record<string, unknown[]> = {}
  for (const t of TABLES) data[t] = await db.table(t).toArray()
  const payload = { app: 'fitcoach', version: 1, exportedAt: new Date().toISOString(), data }
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
}

export async function importAll(file: File): Promise<void> {
  const payload = JSON.parse(await file.text())
  if (payload?.app !== 'fitcoach' || typeof payload.data !== 'object') {
    throw new Error('Keine gültige FitCoach-Sicherung')
  }
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear()
      const rows = payload.data[t]
      if (Array.isArray(rows)) await db.table(t).bulkAdd(rows)
    }
  })
}

export async function wipeAll(): Promise<void> {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) await db.table(t).clear()
  })
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
