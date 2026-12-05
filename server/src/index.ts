// FitCoach-Server: liefert die App (Ordner public) und die Schnittstelle unter /api aus.
//
// POST /api/login            { email, password } → { token, user }
// GET  /api/me               Anmeldung prüfen
// GET  /api/records?since=n  Änderungen seit Änderungsnummer n (max. 1000, aufsteigend)
// POST /api/records          { records: [{ tbl, id, data, deleted }] } speichern
// GET  /api/events?token=…   Echtzeit-Hinweise (Server-Sent Events) bei jeder Änderung
// POST /api/fn               { action, … } Strava, Intervals.icu, Zwift, Chat
// GET  /api/strava/callback  Rückleitung nach der Strava-Anmeldung
// GET  /api/ics?token=…      Kalender-Abo (Trainingsplan) für Outlook & Co.
// GET  /api/health           für Coolify

import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { getConnInfo } from '@hono/node-server/conninfo'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { streamSSE } from 'hono/streaming'
import { checkLogin, createToken, loginBlocked, USER, verifyToken } from './auth.ts'
import { changes, migrate, recordsSince, sql, upsertRecords, type RecordRow } from './db.ts'
import { HttpError, ics, runAction, stravaCallback } from './services.ts'

const PORT = Number(process.env.PORT) || 3000
const TABLES = new Set(['kv', 'weights', 'checklists', 'checklistItems', 'runs', 'goals', 'activities', 'wellness', 'plannedSessions', 'proposals'])

const app = new Hono()

const bearer = (c: Context) => (c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, '')
const clientIp = (c: Context) => (c.req.header('x-forwarded-for') ?? '').split(',')[0].trim() || getConnInfo(c).remote.address || '?'

app.onError((e, c) => {
  const status = e instanceof HttpError ? e.status : 500
  if (status >= 500) console.error(e)
  return c.json({ error: e.message || 'Serverfehler' }, status as 400)
})

app.get('/api/health', async (c) => {
  await sql`select 1`
  return c.json({ ok: true })
})

/* ---------------- Anmeldung ---------------- */

app.post('/api/login', async (c) => {
  const ip = clientIp(c)
  if (loginBlocked(ip)) return c.json({ error: 'Zu viele Fehlversuche – bitte 15 Minuten warten.' }, 429)
  const b = await c.req.json().catch(() => ({}))
  if (!(await checkLogin(ip, String(b.email ?? ''), String(b.password ?? '')))) return c.json({ error: 'E-Mail oder Passwort falsch' }, 401)
  return c.json({ token: createToken(), user: USER })
})

// Ab hier nur mit gültigem Token (Ausnahmen: Strava-Rückleitung, Kalender-Abo, Echtzeit mit Token in der Adresse)
app.use('/api/*', async (c, next) => {
  const p = c.req.path
  if (p === '/api/strava/callback' || p === '/api/ics' || p === '/api/events' || p === '/api/health') return next()
  if (!verifyToken(bearer(c))) return c.json({ error: 'Nicht angemeldet' }, 401)
  return next()
})

app.get('/api/me', (c) => c.json({ user: USER }))

/* ---------------- Abgleich ---------------- */

app.get('/api/records', async (c) => {
  const since = Math.max(0, Number(c.req.query('since')) || 0)
  return c.json({ records: await recordsSince(since) })
})

app.post('/api/records', bodyLimit({ maxSize: 25 * 1024 * 1024 }), async (c) => {
  const b = await c.req.json().catch(() => null)
  const list = Array.isArray(b?.records) ? (b.records as RecordRow[]) : null
  if (!list) throw new HttpError(400, 'records fehlt')
  for (const r of list) {
    if (!TABLES.has(r?.tbl) || typeof r.id !== 'string' || !r.id) throw new HttpError(400, `Ungültiger Datensatz ${r?.tbl}/${r?.id}`)
  }
  const saved = await upsertRecords(list)
  return c.json({ saved })
})

app.get('/api/events', (c) => {
  if (!verifyToken(c.req.query('token'))) return c.json({ error: 'Nicht angemeldet' }, 401)
  c.header('X-Accel-Buffering', 'no')
  return streamSSE(c, async (stream) => {
    let alive = true
    const notify = () => void stream.writeSSE({ event: 'change', data: '1' }).catch(() => (alive = false))
    changes.on('change', notify)
    stream.onAbort(() => {
      alive = false
    })
    await stream.writeSSE({ event: 'ready', data: '1' })
    while (alive) {
      await stream.sleep(25_000)
      if (alive) await stream.write(': ping\n\n').catch(() => (alive = false))
    }
    changes.off('change', notify)
  })
})

/* ---------------- Dienste ---------------- */

app.post('/api/fn', bodyLimit({ maxSize: 5 * 1024 * 1024 }), async (c) => {
  const b = await c.req.json().catch(() => ({}))
  return c.json(await runAction(b))
})

app.get('/api/strava/callback', async (c) => c.redirect(await stravaCallback(new URL(c.req.url)), 302))

app.get('/api/ics', async (c) => {
  const body = await ics(c.req.query('token') ?? '')
  if (body == null) return c.text('Ungültiger Link', 404)
  return c.body(body, 200, { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-cache' })
})

app.all('/api/*', (c) => c.json({ error: 'Nicht gefunden' }, 404))

/* ---------------- App ---------------- */

const noCache = (path: string, c: Context) => {
  if (/(^|\/)(index\.html|sw\.js|registerSW\.js|manifest\.webmanifest)$/.test(path) || path.endsWith('/')) c.header('Cache-Control', 'no-cache')
  else if (path.includes('/assets/')) c.header('Cache-Control', 'public, max-age=31536000, immutable')
}
app.use('/*', serveStatic({ root: './public', onFound: noCache }))
app.get('*', serveStatic({ path: './public/index.html', onFound: noCache }))

await migrate()
serve({ fetch: app.fetch, port: PORT }, (info) => console.log(`FitCoach-Server läuft auf Port ${info.port}`))
