// Strava, Intervals.icu (Erholung + Zwift), Analyse-Chat (Claude) und Kalender-Abo.
// Übernommen aus der früheren Supabase Edge Function „bright-responder“.

import Anthropic from '@anthropic-ai/sdk'
import { kvValue, sql, upsertRecords } from './db.ts'

const env = (k: string) => (process.env[k] ?? '').trim()
const PUBLIC_URL = env('PUBLIC_URL').replace(/\/+$/, '')
const CLIENT_ID = env('STRAVA_CLIENT_ID')
const CLIENT_SECRET = env('STRAVA_CLIENT_SECRET')
const INTERVALS_KEY = env('INTERVALS_API_KEY')
const INTERVALS_ATHLETE = env('INTERVALS_ATHLETE_ID') || '0'
const ANTHROPIC_KEY = env('ANTHROPIC_API_KEY')

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** POST /api/fn – eine Aktion der App ausführen */
export async function runAction(body: any): Promise<unknown> {
  switch (body?.action) {
    case 'intervals-status':
      return intervalsStatus()
    case 'intervals-sync':
      return intervalsSync(Number(body.days) || 14)
    case 'intervals-workout':
      return intervalsWorkout(body.workout)
    case 'intervals-remove':
      return intervalsRemove(String(body.id ?? ''), String(body.date ?? ''))
    case 'chat-status':
      return { configured: !!ANTHROPIC_KEY }
    case 'chat':
      return chat(body.messages, body.context)
  }
  if (!CLIENT_ID || !CLIENT_SECRET) throw new HttpError(500, 'STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET fehlen in den Umgebungsvariablen')
  switch (body?.action) {
    case 'strava-start':
      return stravaStart()
    case 'status':
      return stravaStatus()
    case 'sync':
      return stravaSync(!!body.full)
    case 'disconnect':
      return stravaDisconnect()
  }
  throw new HttpError(400, 'Unbekannte Aktion')
}

/* ---------------- Strava ---------------- */

const stravaRedirect = () => `${PUBLIC_URL}/api/strava/callback`

async function stravaStart() {
  if (!PUBLIC_URL) throw new HttpError(500, 'PUBLIC_URL fehlt in den Umgebungsvariablen')
  const state = crypto.randomUUID()
  await sql`delete from strava_oauth_states where created_at < now() - interval '1 hour'`
  await sql`insert into strava_oauth_states (state) values (${state})`
  const url =
    'https://www.strava.com/oauth/authorize?' +
    new URLSearchParams({ client_id: CLIENT_ID, response_type: 'code', redirect_uri: stravaRedirect(), approval_prompt: 'auto', scope: 'read,activity:read_all', state })
  return { url }
}

/** GET /api/strava/callback – Rückleitung von Strava; leitet zur Ergebnisseite der App weiter */
export async function stravaCallback(url: URL): Promise<string> {
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state') ?? ''
  const scope = url.searchParams.get('scope') ?? ''
  if (url.searchParams.get('error') || !code) return result('Verbindung abgebrochen', 'Strava wurde nicht verbunden. Du kannst es in der App erneut versuchen.', false)
  if (!scope.includes('activity:read')) return result('Berechtigung fehlt', 'Bitte erlaube beim Verbinden den Zugriff auf deine Aktivitäten („View data about your activities“).', false)
  const [st] = await sql<{ created_at: Date }[]>`delete from strava_oauth_states where state = ${state} returning created_at`
  if (!st || Date.now() - st.created_at.getTime() > 3600_000) return result('Link abgelaufen', 'Bitte starte die Verbindung in der App erneut.', false)
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, code, grant_type: 'authorization_code' }),
  })
  const t = await res.json()
  if (!res.ok) return result('Fehler bei Strava', t.message ?? 'Token konnte nicht abgerufen werden.', false)
  const name = [t.athlete?.firstname, t.athlete?.lastname].filter(Boolean).join(' ') || null
  await sql`
    insert into strava_connection (one, athlete_id, athlete_name, access_token, refresh_token, expires_at, scope)
    values (true, ${t.athlete?.id ?? null}, ${name}, ${t.access_token}, ${t.refresh_token}, ${t.expires_at}, ${scope})
    on conflict (one) do update set athlete_id = excluded.athlete_id, athlete_name = excluded.athlete_name,
      access_token = excluded.access_token, refresh_token = excluded.refresh_token, expires_at = excluded.expires_at, scope = excluded.scope`
  return result('Strava verbunden ✓', 'Du kannst dieses Fenster schließen und zu FitCoach zurückkehren. Deine Aktivitäten werden jetzt importiert.', true)
}

function result(title: string, text: string, ok: boolean) {
  return `${PUBLIC_URL || ''}/#/strava-ergebnis?` + new URLSearchParams({ ok: ok ? '1' : '0', title, text })
}

type Conn = Record<string, any>
const connection = async () => (await sql<Conn[]>`select * from strava_connection where one`)[0]

async function stravaStatus() {
  const c = await connection()
  return c ? { connected: true, athlete: c.athlete_name, athleteId: c.athlete_id, lastSync: c.last_sync } : { connected: false }
}

async function stravaDisconnect() {
  const c = await connection()
  if (c) {
    await fetch('https://www.strava.com/oauth/deauthorize', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ access_token: c.access_token }),
    }).catch(() => {})
    await sql`delete from strava_connection`
  }
  return { connected: false }
}

async function accessToken(c: Conn): Promise<string> {
  if (Number(c.expires_at) - 300 > Date.now() / 1000) return c.access_token
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: c.refresh_token }),
  })
  const t = await res.json()
  if (!res.ok) throw new Error(`Strava-Token abgelaufen – bitte neu verbinden (${t.message ?? res.status})`)
  await sql`update strava_connection set access_token = ${t.access_token}, refresh_token = ${t.refresh_token}, expires_at = ${t.expires_at}`
  return t.access_token
}

function mapActivity(a: any) {
  return {
    id: `strava:${a.id}`,
    source: 'strava',
    type: a.sport_type ?? a.type,
    name: a.name,
    startDate: Date.parse(a.start_date),
    movingTimeS: a.moving_time ?? 0,
    elapsedTimeS: a.elapsed_time ?? undefined,
    distanceM: a.distance || undefined,
    elevationM: a.total_elevation_gain || undefined,
    avgHr: a.has_heartrate ? a.average_heartrate : undefined,
    maxHr: a.has_heartrate ? a.max_heartrate : undefined,
    avgPower: a.average_watts ?? undefined,
    normPower: a.device_watts ? a.weighted_average_watts : undefined,
    kilojoules: a.kilojoules ?? undefined,
    sufferScore: a.suffer_score ?? undefined,
    trainer: a.trainer || undefined,
    stravaId: a.id,
  }
}

async function stravaSync(full: boolean) {
  const c = await connection()
  if (!c) return { connected: false, imported: 0 }
  const token = await accessToken(c)
  // 2 Tage Überlappung, damit nachträglich hochgeladene oder geänderte Aktivitäten mitkommen
  const after = full ? 0 : Math.max(0, Number(c.last_activity_at ?? 0) - 2 * 86400)
  let page = 1
  let imported = 0
  let newest = Number(c.last_activity_at ?? 0)
  let rateLimited = false
  for (;;) {
    const res = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=200&page=${page}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (res.status === 429) {
      rateLimited = true
      break
    }
    if (!res.ok) throw new Error(`Strava-Fehler ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const list = await res.json()
    if (!Array.isArray(list) || list.length === 0) break
    await upsertRecords(list.map((a) => ({ tbl: 'activities', id: `strava:${a.id}`, data: mapActivity(a), deleted: false })))
    imported += list.length
    for (const a of list) newest = Math.max(newest, Math.floor(Date.parse(a.start_date) / 1000))
    if (list.length < 200 || page >= 20) break
    page++
  }
  const now = new Date()
  await sql`update strava_connection set last_activity_at = ${newest}, last_sync = ${now}`
  return { connected: true, athlete: c.athlete_name, imported, rateLimited, lastSync: now.toISOString() }
}

/* ---------------- Intervals.icu (Garmin-Wellness) ---------------- */

const icuHeaders = () => ({ Authorization: 'Basic ' + Buffer.from(`API_KEY:${INTERVALS_KEY}`).toString('base64'), Accept: 'application/json' })
const icuBase = () => `https://intervals.icu/api/v1/athlete/${INTERVALS_ATHLETE}`
const day = (d: Date) => d.toISOString().slice(0, 10)

async function intervalsStatus() {
  if (!INTERVALS_KEY) return { configured: false }
  const res = await fetch(icuBase(), { headers: icuHeaders() })
  if (!res.ok) return { configured: true, connected: false, error: `Intervals.icu antwortet mit ${res.status} – API-Schlüssel prüfen` }
  const a = await res.json()
  return { configured: true, connected: true, athlete: a.name ?? a.firstname ?? null, athleteId: a.id ?? null }
}

const n = (v: any) => (typeof v === 'number' && Number.isFinite(v) && v !== 0 ? v : undefined)

async function intervalsSync(days: number) {
  if (!INTERVALS_KEY) return { configured: false, imported: 0 }
  days = Math.min(Math.max(days, 1), 730)
  const oldest = new Date(Date.now() - days * 86400000)
  const res = await fetch(`${icuBase()}/wellness?oldest=${day(oldest)}&newest=${day(new Date())}`, { headers: icuHeaders() })
  if (!res.ok) throw new Error(`Intervals.icu-Fehler ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const list = await res.json()
  if (!Array.isArray(list)) return { configured: true, imported: 0 }
  const records = list
    .filter((w) => w?.id)
    .map((w) => {
      const data = {
        id: w.id,
        date: w.id,
        restingHR: n(w.restingHR),
        hrv: n(w.hrv),
        hrvSDNN: n(w.hrvSDNN),
        sleepSecs: n(w.sleepSecs),
        sleepScore: n(w.sleepScore),
        sleepQuality: n(w.sleepQuality),
        avgSleepingHR: n(w.avgSleepingHR),
        weight: n(w.weight),
        bodyFat: n(w.bodyFat),
        vo2max: n(w.vo2max),
        systolic: n(w.systolic),
        diastolic: n(w.diastolic),
        steps: n(w.steps),
        readiness: n(w.readiness),
        spO2: n(w.spO2),
        respiration: n(w.respiration),
        stress: n(w.stress),
        source: 'intervals',
      }
      return { tbl: 'wellness', id: String(w.id), data, deleted: false }
    })
    // nur Tage mit mindestens einem Messwert
    .filter((r) => Object.entries(r.data).some(([k, v]) => !['id', 'date', 'source'].includes(k) && v !== undefined))
  await upsertRecords(records)
  return { configured: true, imported: records.length, lastSync: new Date().toISOString() }
}

/* ---------------- Trainingsplan → Intervals.icu → Zwift ---------------- */

const EXT_PREFIX = 'fitcoach-'
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)
const plusDays = (d: string, k: number) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10)
const cleanId = (id: string) => id.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80)

// Eine Rad-Einheit als geplantes Indoor-Workout anlegen bzw. aktualisieren (Schlüssel: external_id).
// Intervals.icu überträgt die nächsten 7 Tage an Zwift (in Intervals.icu unter Settings → Zwift verbinden).
async function intervalsWorkout(w: any) {
  if (!INTERVALS_KEY) return { configured: false }
  if (!w || !w.id || !isDay(String(w.date)) || typeof w.zwo !== 'string') throw new HttpError(400, 'Ungültige Einheit')
  const id = cleanId(String(w.id))
  const time = /^\d{2}:\d{2}$/.test(String(w.time)) ? w.time : '18:00'
  const event = {
    category: 'WORKOUT',
    start_date_local: `${w.date}T${time}:00`,
    type: 'VirtualRide',
    indoor: true,
    name: String(w.name ?? 'FitCoach').slice(0, 120),
    description: String(w.description ?? '').slice(0, 4000),
    moving_time: Math.round(Number(w.minutes) || 60) * 60,
    external_id: EXT_PREFIX + id,
    filename: `${id}.zwo`,
    file_contents: w.zwo.slice(0, 100_000),
  }
  const res = await fetch(`${icuBase()}/events/bulk?upsert=true`, {
    method: 'POST',
    headers: { ...icuHeaders(), 'content-type': 'application/json' },
    body: JSON.stringify([event]),
  })
  if (!res.ok) throw new Error(`Intervals.icu-Fehler ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const saved = await res.json().catch(() => null)
  return { configured: true, eventId: Array.isArray(saved) ? saved[0]?.id ?? null : null, at: new Date().toISOString() }
}

async function intervalsRemove(id: string, date: string) {
  if (!INTERVALS_KEY) return { configured: false }
  if (!id || !isDay(date)) throw new HttpError(400, 'Ungültige Einheit')
  const ext = EXT_PREFIX + cleanId(id)
  let removed = 0
  const res = await fetch(`${icuBase()}/events?oldest=${plusDays(date, -1)}&newest=${plusDays(date, 1)}`, { headers: icuHeaders() })
  const list = res.ok ? await res.json() : []
  for (const ev of (Array.isArray(list) ? list : []).filter((e: any) => e?.id && e.external_id === ext)) {
    const del = await fetch(`${icuBase()}/events/${ev.id}`, { method: 'DELETE', headers: icuHeaders() })
    if (del.ok) removed++
  }
  return { configured: true, removed }
}

/* ---------------- Analyse-Chat (Claude) ---------------- */

const CHAT_PROMPT = `Du bist der Analyse-Assistent der Fitness-App FitCoach. Du beantwortest Fragen zu den Trainings-, Körper- und Erholungsdaten des Nutzers.

Regeln:
- Antworte auf Deutsch, knapp und konkret, mit Zahlen aus den Daten (km, kg, Stunden, Watt, Puls).
- Stütze dich nur auf die Daten unten. Fehlt etwas für eine Antwort, sag es offen, statt zu raten.
- Rechne selbst nach (Summen, Durchschnitte, Vergleiche von Zeiträumen) und nenne den Zeitraum, auf den du dich beziehst.
- Gib bei Bedarf eine kurze Einschätzung oder Empfehlung, aber keine medizinischen Diagnosen.
- Formatierung: kurze Absätze, Aufzählungen oder kleine Markdown-Tabellen, wenn sie helfen. Keine Überschriften über eine einzelne Zeile hinaus.

Begriffe: TSS = Trainingsbelastung einer Einheit; Fitness (CTL, 42 Tage), Ermüdung (ATL, 7 Tage), Form (TSB = CTL − ATL). Checklisten gehören nicht zur Trainingsstatistik.`

type ChatMsg = { role: 'user' | 'assistant'; content: string }

async function chat(messages: unknown, context: unknown) {
  if (!ANTHROPIC_KEY) throw new HttpError(500, 'Analyse-Chat ist nicht eingerichtet: Umgebungsvariable ANTHROPIC_API_KEY fehlt.')
  if (!Array.isArray(messages) || messages.length === 0) throw new HttpError(400, 'Keine Frage übergeben')
  const msgs: ChatMsg[] = messages
    .filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-30)
    .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, 8000) }))
  if (msgs.length === 0 || msgs[msgs.length - 1].role !== 'user') throw new HttpError(400, 'Die letzte Nachricht muss eine Frage sein')
  const data = typeof context === 'string' ? context.slice(0, 400_000) : ''

  const client = new Anthropic({ apiKey: ANTHROPIC_KEY })
  try {
    const params: any = {
      model: 'claude-sonnet-5-5',
      max_tokens: 16000,
      output_config: { effort: 'medium' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      cache_control: { type: 'ephemeral' },
      system: [
        { type: 'text', text: CHAT_PROMPT },
        { type: 'text', text: `Daten des Nutzers (JSON):\n${data}` },
      ],
      messages: msgs,
    }
    const res: any = await client.beta.messages.create(params)
    if (res.stop_reason === 'refusal') return { answer: 'Diese Frage kann ich leider nicht beantworten.' }
    const answer = res.content
      .filter((b: any) => b.type === 'text')
      .map((b: any) => b.text)
      .join('\n')
      .trim()
    return {
      answer: answer || 'Keine Antwort erhalten.',
      truncated: res.stop_reason === 'max_tokens',
      usage: {
        input: res.usage.input_tokens,
        cacheRead: res.usage.cache_read_input_tokens ?? 0,
        cacheWrite: res.usage.cache_creation_input_tokens ?? 0,
        output: res.usage.output_tokens,
      },
    }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('API-Schlüssel für Claude ist ungültig (ANTHROPIC_API_KEY prüfen).')
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error('Der Claude-API-Schlüssel hat keine Berechtigung (Guthaben/Abrechnung in der Claude Console prüfen).')
    if (e instanceof Anthropic.RateLimitError) throw new Error('Zu viele Anfragen – bitte kurz warten.')
    if (e instanceof Anthropic.BadRequestError) throw new Error(`Claude-Anfrage abgelehnt: ${e.message}`)
    if (e instanceof Anthropic.APIError) throw new Error(`Claude-Fehler ${e.status}: ${e.message}`)
    throw e
  }
}

/* ---------------- Kalender-Abo (ICS) ---------------- */

const icsEsc = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
function fold(line: string) {
  const out: string[] = []
  let cur = ''
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 73) {
      out.push(cur)
      cur = ' ' + ch
    } else cur += ch
  }
  out.push(cur)
  return out.join('\r\n')
}
const icsDate = (date: string, time: string) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`
function addMinutes(date: string, time: string, minutes: number) {
  const [h, m] = time.split(':').map(Number)
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCMinutes(h * 60 + m + minutes)
  return [d.toISOString().slice(0, 10), d.toISOString().slice(11, 16)] as const
}

const VTIMEZONE = [
  'BEGIN:VTIMEZONE', 'TZID:Europe/Berlin',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE',
]

/** GET /api/ics?token=… – null = ungültiger Link */
export async function ics(token: string): Promise<string | null> {
  if (!/^[a-f0-9]{32,64}$/.test(token)) return null
  const cal = await kvValue<{ token?: string }>('calendar')
  if (!cal?.token || cal.token !== token) return null
  const settings = await kvValue<{ calendarExport?: boolean }>('settings')
  const enabled = settings?.calendarExport !== false
  const from = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10)
  const rows = enabled
    ? await sql<{ data: Conn }[]>`select data from records where tbl = 'plannedSessions' and not deleted and data->>'date' >= ${from}`
    : []
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FitCoach//Trainingsplan//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:FitCoach Training', 'X-WR-TIMEZONE:Europe/Berlin', 'REFRESH-INTERVAL;VALUE=DURATION:PT2H', 'X-PUBLISHED-TTL:PT2H', ...VTIMEZONE]
  for (const r of rows) {
    const x = r.data
    if (!x?.date || x.status === 'ausgelassen') continue
    const time = x.time || '18:00'
    const [ed, et] = addMinutes(x.date, time, x.minutes || 60)
    const steps: string[] = (x.steps ?? []).map((s: any) =>
      s.kind === 'intervals' ? `${s.repeat} × ${Math.round(s.onDur / 60)} Min @ ${Math.round(s.onPower * 100)} % FTP, Pause ${Math.round(s.offDur / 60)} Min` : `${Math.round(s.dur / 60)} Min ${s.text ?? ''}`,
    )
    const ex: string[] = (x.exercises ?? []).map((e: any) => `${e.name ?? e.id}: ${e.sets} × ${e.reps}`)
    const desc = [x.description, steps.length ? 'Ablauf:\n' + steps.join('\n') : '', ex.length ? 'Übungen:\n' + ex.join('\n') : '', x.outdoor ? 'Draußen: ' + x.outdoor : '', `${x.minutes} Min · ${x.tss} TSS · Block-Woche ${x.blockWeek}/4`]
      .filter(Boolean)
      .join('\n\n')
    const icon = x.category === 'rad' ? '🚴' : x.category === 'laufen' ? '🏃' : '🏋️'
    lines.push(
      'BEGIN:VEVENT',
      `UID:${x.id}@fitcoach`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Europe/Berlin:${icsDate(x.date, time)}`,
      `DTEND;TZID=Europe/Berlin:${icsDate(ed, et)}`,
      fold(`SUMMARY:${icsEsc(`${icon} ${x.title}${x.status === 'erledigt' ? ' ✓' : ''}`)}`),
      fold(`DESCRIPTION:${icsEsc(desc)}`),
      'TRANSP:OPAQUE',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}
