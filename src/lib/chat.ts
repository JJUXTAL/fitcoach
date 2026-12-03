import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, type Settings } from '../db'
import { call } from './strava'
import { buildChatContext } from './chatContext'

export interface ChatEntry {
  id: string
  role: 'user' | 'assistant'
  content: string
  at: number
}

interface ChatState {
  messages: ChatEntry[]
}

const KV_KEY = 'analytics-chat'

export function useChatMessages(): ChatEntry[] | undefined {
  const v = useLiveQuery(() => db.kv.get(KV_KEY), [])
  if (v === undefined) return undefined
  return ((v?.value as ChatState | undefined)?.messages ?? []) as ChatEntry[]
}

async function getMessages(): Promise<ChatEntry[]> {
  return (((await db.kv.get(KV_KEY))?.value as ChatState | undefined)?.messages ?? []) as ChatEntry[]
}

async function append(e: ChatEntry) {
  const messages = [...(await getMessages()), e]
  await db.kv.put({ key: KV_KEY, value: { messages } })
}

export async function clearChat() {
  await db.kv.put({ key: KV_KEY, value: { messages: [] } })
}

export async function chatStatus(): Promise<boolean> {
  const r = await call<{ configured: boolean }>('chat-status')
  return r.configured
}

/** Frage stellen. Die Frage wird sofort gespeichert, die Antwort nach Eingang. */
export async function askChat(question: string, s: Settings) {
  const q = question.trim()
  if (!q) return
  await append({ id: newId(), role: 'user', content: q, at: Date.now() })
  const history = (await getMessages()).map((m) => ({ role: m.role, content: m.content }))
  const context = await buildChatContext(s)
  const r = await call<{ answer: string; truncated?: boolean }>('chat', { messages: history, context })
  await append({
    id: newId(),
    role: 'assistant',
    content: r.answer + (r.truncated ? '\n\n_(Antwort wurde abgeschnitten.)_' : ''),
    at: Date.now(),
  })
}

/** Letzte Frage ohne Antwort erneut senden */
export async function retryChat(s: Settings) {
  const msgs = await getMessages()
  const last = msgs[msgs.length - 1]
  if (!last || last.role !== 'user') return
  await db.kv.put({ key: KV_KEY, value: { messages: msgs.slice(0, -1) } })
  await askChat(last.content, s)
}
