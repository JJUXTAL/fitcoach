import { useLiveQuery } from 'dexie-react-hooks'
import { db, defaultSettings, type Settings } from '../db'

export function useSettings(): Settings {
  const stored = useLiveQuery(() => db.kv.get('settings'), [])
  return { ...defaultSettings, ...((stored?.value as Partial<Settings>) ?? {}) }
}

export async function updateSettings(patch: Partial<Settings>) {
  const stored = await db.kv.get('settings')
  const current = { ...defaultSettings, ...((stored?.value as Partial<Settings>) ?? {}) }
  await db.kv.put({ key: 'settings', value: { ...current, ...patch } })
}
