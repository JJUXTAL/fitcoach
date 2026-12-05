// Anmeldung für genau einen Nutzer: E-Mail und Passwort stehen in den Umgebungsvariablen.
// Nach dem Login bekommt das Gerät ein signiertes Token (1 Jahr gültig). Alle Geräte abmelden:
// AUTH_SECRET ändern und den Container neu starten.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const SECRET = process.env.AUTH_SECRET ?? ''
const EMAIL = (process.env.APP_EMAIL ?? '').trim().toLowerCase()
const PASSWORD = process.env.APP_PASSWORD ?? ''
const TOKEN_DAYS = 365

if (SECRET.length < 32) throw new Error('AUTH_SECRET fehlt oder ist zu kurz (mindestens 32 Zeichen, z. B. openssl rand -hex 32)')
if (!EMAIL || PASSWORD.length < 10) throw new Error('APP_EMAIL und APP_PASSWORD (mindestens 10 Zeichen) setzen')

export const USER = { id: 'me', email: EMAIL }

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url')
const mac = (data: string) => createHmac('sha256', SECRET).update(data).digest()
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())

export function createToken(): string {
  const body = b64(JSON.stringify({ sub: USER.id, exp: Date.now() + TOKEN_DAYS * 86400_000 }))
  return `${body}.${b64(mac(body))}`
}

export function verifyToken(token: string | null | undefined): boolean {
  if (!token) return false
  const [body, sig] = token.split('.')
  if (!body || !sig) return false
  const expected = mac(body)
  const given = Buffer.from(sig, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString())
    return p.sub === USER.id && typeof p.exp === 'number' && p.exp > Date.now()
  } catch {
    return false
  }
}

// Schutz gegen Passwort-Raten: höchstens 5 Fehlversuche je Adresse in 15 Minuten
const fails = new Map<string, number[]>()
export function loginBlocked(ip: string): boolean {
  const now = Date.now()
  const list = (fails.get(ip) ?? []).filter((t) => now - t < 15 * 60_000)
  fails.set(ip, list)
  return list.length >= 5
}

export async function checkLogin(ip: string, email: string, password: string): Promise<boolean> {
  const ok = same(email.trim().toLowerCase(), EMAIL) && same(password, PASSWORD)
  if (!ok) {
    fails.set(ip, [...(fails.get(ip) ?? []), Date.now()])
    await new Promise((r) => setTimeout(r, 600))
  } else fails.delete(ip)
  return ok
}
