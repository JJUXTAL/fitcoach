// FitCoach – Supabase Edge Function (Strava + Intervals.icu)
// Im Supabase-Projekt als „bright-responder“ angelegt.
//
// GET  /strava/callback?code=…&state=…     Rückleitung von Strava nach der Anmeldung (ohne Login-Token)
// POST { action: 'status' }               Verbindungsstatus
// POST { action: 'sync', full?: boolean } neue Aktivitäten von Strava holen und in `records` speichern
// POST { action: 'disconnect' }           Verbindung trennen
// POST { action: 'intervals-status' }     ist Intervals.icu eingerichtet?
// POST { action: 'intervals-sync', days } Wellness-Werte (HRV, Ruhepuls, Schlaf …) der letzten n Tage holen
// POST { action: 'intervals-workout', workout } eine Rad-Einheit in den Intervals.icu-Kalender senden (→ Zwift)
// POST { action: 'intervals-remove', id, date } diese Einheit dort wieder entfernen
// GET  ?action=ics&token=…              Kalender-Abo (Trainingsplan) für Outlook & Co.
// POST { action: 'chat-status' }          ist der Analyse-Chat eingerichtet?
// POST { action: 'chat', messages, context } Frage an Claude zu den eigenen Trainingsdaten
//
// Benötigte Secrets (Edge Functions → Secrets): STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, APP_URL
// Für Intervals.icu: INTERVALS_API_KEY (optional INTERVALS_ATHLETE_ID, Standard: Konto des Schlüssels)
// Für den Analyse-Chat: ANTHROPIC_API_KEY (API-Schlüssel aus der Claude Console, wird nach Nutzung abgerechnet)
// Einstellung der Funktion: „Verify JWT“ AUS (die Funktion prüft das Login selbst).

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SERVICE_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEY') || ''
const CLIENT_ID = Deno.env.get('STRAVA_CLIENT_ID') ?? ''
const CLIENT_SECRET = Deno.env.get('STRAVA_CLIENT_SECRET') ?? ''
const APP_URL = Deno.env.get('APP_URL') ?? ''
const INTERVALS_KEY = Deno.env.get('INTERVALS_API_KEY') ?? ''
const INTERVALS_ATHLETE = Deno.env.get('INTERVALS_ATHLETE_ID') || '0'
const ANTHROPIC_KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? ''

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })

const admin = (): SupabaseClient => createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const url = new URL(req.url)
    if (req.method === 'GET' && (url.pathname.endsWith('/callback') || url.searchParams.get('action') === 'callback')) return await callback(url)
    if (req.method === 'GET' && url.searchParams.get('action') === 'ics') return await ics(url.searchParams.get('token') ?? '')
    if (req.method !== 'POST') return json({ error: 'Methode nicht erlaubt' }, 405)
    if (!SERVICE_KEY) return json({ error: 'Server-Schlüssel fehlt: Secret Key als Secret SERVICE_KEY hinterlegen' }, 500)

    // Login prüfen
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    const db = admin()
    const { data: userData, error: userErr } = await db.auth.getUser(token)
    if (userErr || !userData.user) return json({ error: 'Nicht angemeldet' }, 401)
    const uid = userData.user.id

    const body = await req.json().catch(() => ({}))
    if (String(body.action).startsWith('intervals-')) {
      if (body.action === 'intervals-status') return json(await intervalsStatus())
      if (body.action === 'intervals-sync') return json(await intervalsSync(db, uid, Number(body.days) || 14))
      if (body.action === 'intervals-workout') return json(await intervalsWorkout(body.workout))
      if (body.action === 'intervals-remove') return json(await intervalsRemove(String(body.id ?? ''), String(body.date ?? '')))
    }
    if (body.action === 'chat-status') return json({ configured: !!ANTHROPIC_KEY })
    if (body.action === 'chat') return json(await chat(body.messages, body.context))
    if (!CLIENT_ID || !CLIENT_SECRET) return json({ error: 'Secrets STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET fehlen in Supabase' }, 500)
    switch (body.action) {
      case 'status':
        return json(await status(db, uid))
      case 'sync':
        return json(await sync(db, uid, !!body.full))
      case 'disconnect':
        return json(await disconnect(db, uid))
      default:
        return json({ error: 'Unbekannte Aktion' }, 400)
    }
  } catch (e) {
    console.error(e)
    return json({ error: (e as Error).message }, 500)
  }
})

/* ---------------- OAuth-Rückleitung ---------------- */

async function callback(url: URL): Promise<Response> {
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state') ?? ''
  const scope = url.searchParams.get('scope') ?? ''
  const err = url.searchParams.get('error')
  if (err || !code) return page('Verbindung abgebrochen', 'Strava wurde nicht verbunden. Du kannst es in der App erneut versuchen.', false)
  if (!scope.includes('activity:read')) {
    return page('Berechtigung fehlt', 'Bitte erlaube beim Verbinden den Zugriff auf deine Aktivitäten („View data about your activities“).', false)
  }
  const db = admin()
  const { data: st } = await db.from('strava_oauth_states').select('user_id, created_at').eq('state', state).maybeSingle()
  await db.from('strava_oauth_states').delete().eq('state', state)
  // alte, nicht benutzte Codes aufräumen
  await db.from('strava_oauth_states').delete().lt('created_at', new Date(Date.now() - 3600_000).toISOString())
  if (!st || Date.now() - Date.parse(st.created_at) > 3600_000) {
    return page('Link abgelaufen', 'Bitte starte die Verbindung in der App erneut.', false)
  }
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, code, grant_type: 'authorization_code' }),
  })
  const t = await res.json()
  if (!res.ok) return page('Fehler bei Strava', t.message ?? 'Token konnte nicht abgerufen werden.', false)
  const { error } = await db.from('strava_connections').upsert({
    user_id: st.user_id,
    athlete_id: t.athlete?.id ?? null,
    athlete_name: [t.athlete?.firstname, t.athlete?.lastname].filter(Boolean).join(' ') || null,
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: t.expires_at,
    scope,
  })
  if (error) return page('Fehler', error.message, false)
  return page('Strava verbunden ✓', 'Du kannst dieses Fenster schließen und zu FitCoach zurückkehren. Deine Aktivitäten werden jetzt importiert.', true)
}

// Supabase liefert HTML aus Edge Functions nur als Text aus – deshalb Weiterleitung zur Ergebnisseite der App
function page(title: string, text: string, ok: boolean): Response {
  if (APP_URL) {
    const target = `${APP_URL.replace(/#.*$/, '').replace(/\/?$/, '/')}#/strava-ergebnis?` + new URLSearchParams({ ok: ok ? '1' : '0', title, text })
    return new Response(null, { status: 302, headers: { Location: target } })
  }
  return new Response(`${title}\n\n${text}`, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } })
}

/* ---------------- Status / Trennen ---------------- */

async function status(db: SupabaseClient, uid: string) {
  const { data } = await db.from('strava_connections').select('athlete_name, athlete_id, last_sync, last_activity_at').eq('user_id', uid).maybeSingle()
  return data ? { connected: true, athlete: data.athlete_name, athleteId: data.athlete_id, lastSync: data.last_sync } : { connected: false }
}

async function disconnect(db: SupabaseClient, uid: string) {
  const { data: c } = await db.from('strava_connections').select('*').eq('user_id', uid).maybeSingle()
  if (c) {
    await fetch('https://www.strava.com/oauth/deauthorize', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ access_token: c.access_token }),
    }).catch(() => {})
    await db.from('strava_connections').delete().eq('user_id', uid)
  }
  return { connected: false }
}

/* ---------------- Import ---------------- */

// deno-lint-ignore no-explicit-any
type Conn = Record<string, any>

async function accessToken(db: SupabaseClient, c: Conn): Promise<string> {
  if (c.expires_at - 300 > Date.now() / 1000) return c.access_token
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: c.refresh_token }),
  })
  const t = await res.json()
  if (!res.ok) throw new Error(`Strava-Token abgelaufen – bitte neu verbinden (${t.message ?? res.status})`)
  await db.from('strava_connections').update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at }).eq('user_id', c.user_id)
  return t.access_token
}

// deno-lint-ignore no-explicit-any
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

async function sync(db: SupabaseClient, uid: string, full: boolean) {
  const { data: c } = await db.from('strava_connections').select('*').eq('user_id', uid).maybeSingle()
  if (!c) return { connected: false, imported: 0 }
  const token = await accessToken(db, c)
  // 2 Tage Überlappung, damit nachträglich hochgeladene oder geänderte Aktivitäten mitkommen
  const after = full ? 0 : Math.max(0, (c.last_activity_at ?? 0) - 2 * 86400)
  let page = 1
  let imported = 0
  let newest = c.last_activity_at ?? 0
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
    const records = list.map((a) => ({ user_id: uid, tbl: 'activities', id: `strava:${a.id}`, data: mapActivity(a), deleted: false }))
    const { error } = await db.from('records').upsert(records, { onConflict: 'user_id,tbl,id' })
    if (error) throw new Error(error.message)
    imported += list.length
    for (const a of list) newest = Math.max(newest, Math.floor(Date.parse(a.start_date) / 1000))
    if (list.length < 200 || page >= 20) break
    page++
  }
  await db.from('strava_connections').update({ last_activity_at: newest, last_sync: new Date().toISOString() }).eq('user_id', uid)
  return { connected: true, athlete: c.athlete_name, imported, rateLimited, lastSync: new Date().toISOString() }
}

/* ---------------- Intervals.icu (Garmin-Wellness) ---------------- */

const icuHeaders = () => ({ Authorization: 'Basic ' + btoa(`API_KEY:${INTERVALS_KEY}`), Accept: 'application/json' })
const day = (d: Date) => d.toISOString().slice(0, 10)

async function intervalsStatus() {
  if (!INTERVALS_KEY) return { configured: false }
  const res = await fetch(`https://intervals.icu/api/v1/athlete/${INTERVALS_ATHLETE}`, { headers: icuHeaders() })
  if (!res.ok) return { configured: true, connected: false, error: `Intervals.icu antwortet mit ${res.status} – API-Schlüssel prüfen` }
  const a = await res.json()
  return { configured: true, connected: true, athlete: a.name ?? a.firstname ?? null, athleteId: a.id ?? null }
}

// deno-lint-ignore no-explicit-any
const n = (v: any) => (typeof v === 'number' && Number.isFinite(v) && v !== 0 ? v : undefined)

async function intervalsSync(db: SupabaseClient, uid: string, days: number) {
  if (!INTERVALS_KEY) return { configured: false, imported: 0 }
  days = Math.min(Math.max(days, 1), 730)
  const newest = new Date()
  const oldest = new Date(Date.now() - days * 86400000)
  const url = `https://intervals.icu/api/v1/athlete/${INTERVALS_ATHLETE}/wellness?oldest=${day(oldest)}&newest=${day(newest)}`
  const res = await fetch(url, { headers: icuHeaders() })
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
      return { user_id: uid, tbl: 'wellness', id: w.id, data, deleted: false }
    })
    // nur Tage mit mindestens einem Messwert
    .filter((r) => Object.entries(r.data).some(([k, v]) => !['id', 'date', 'source'].includes(k) && v !== undefined))
  for (let i = 0; i < records.length; i += 500) {
    const { error } = await db.from('records').upsert(records.slice(i, i + 500), { onConflict: 'user_id,tbl,id' })
    if (error) throw new Error(error.message)
  }
  return { configured: true, imported: records.length, lastSync: new Date().toISOString() }
}

/* ---------------- Trainingsplan → Intervals.icu → Zwift ---------------- */

const EXT_PREFIX = 'fitcoach-'
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)

const icuBase = () => `https://intervals.icu/api/v1/athlete/${INTERVALS_ATHLETE}`
const plusDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

// FitCoach-Workouts im Zeitraum mit dieser external_id (z. B. nach Verschieben auf einen anderen Tag)
async function findEvents(ext: string, from: string, to: string) {
  const res = await fetch(`${icuBase()}/events?oldest=${from}&newest=${to}`, { headers: icuHeaders() })
  if (!res.ok) return []
  const list = await res.json()
  // deno-lint-ignore no-explicit-any
  return (Array.isArray(list) ? list : []).filter((ev: any) => ev?.id && ev.external_id === ext)
}

// Eine Rad-Einheit als geplantes Indoor-Workout anlegen bzw. aktualisieren (Schlüssel: external_id).
// Intervals.icu überträgt die nächsten 7 Tage an Zwift (in Intervals.icu unter Settings → Zwift verbinden).
// deno-lint-ignore no-explicit-any
async function intervalsWorkout(w: any) {
  if (!INTERVALS_KEY) return { configured: false }
  if (!w || !w.id || !isDay(String(w.date)) || typeof w.zwo !== 'string') throw new Error('Ungültige Einheit')
  const id = String(w.id).replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80)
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
  const eventId = Array.isArray(saved) ? saved[0]?.id ?? null : null
  return { configured: true, eventId, at: new Date().toISOString() }
}

async function intervalsRemove(id: string, date: string) {
  if (!INTERVALS_KEY) return { configured: false }
  if (!id || !isDay(date)) throw new Error('Ungültige Einheit')
  const ext = EXT_PREFIX + id.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80)
  let removed = 0
  for (const ev of await findEvents(ext, plusDays(date, -1), plusDays(date, 1))) {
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
  if (!ANTHROPIC_KEY) throw new Error('Analyse-Chat ist nicht eingerichtet: Secret ANTHROPIC_API_KEY in Supabase fehlt.')
  if (!Array.isArray(messages) || messages.length === 0) throw new Error('Keine Frage übergeben')
  const msgs: ChatMsg[] = messages
    .filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-30)
    .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, 8000) }))
  if (msgs.length === 0 || msgs[msgs.length - 1].role !== 'user') throw new Error('Die letzte Nachricht muss eine Frage sein')
  const data = typeof context === 'string' ? context.slice(0, 400_000) : ''

  const client = new Anthropic({ apiKey: ANTHROPIC_KEY })
  try {
    // deno-lint-ignore no-explicit-any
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
    const res = await client.beta.messages.create(params)
    if (res.stop_reason === 'refusal') return { answer: 'Diese Frage kann ich leider nicht beantworten.', usage: res.usage }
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
    if (new TextEncoder().encode(cur + ch).length > 73) {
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

async function ics(token: string): Promise<Response> {
  const headers = { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-cache' }
  if (!/^[a-f0-9]{32,64}$/.test(token)) return new Response('Ungültiger Link', { status: 404 })
  const db = admin()
  const { data: cal } = await db.from('records').select('user_id').eq('tbl', 'kv').eq('id', 'calendar').eq('deleted', false).eq('data->value->>token', token).maybeSingle()
  if (!cal) return new Response('Ungültiger Link', { status: 404 })
  const uid = cal.user_id as string
  const { data: st } = await db.from('records').select('data').eq('user_id', uid).eq('tbl', 'kv').eq('id', 'settings').maybeSingle()
  const enabled = (st?.data as any)?.value?.calendarExport !== false
  const from = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10)
  const { data: rows } = enabled
    ? await db.from('records').select('data').eq('user_id', uid).eq('tbl', 'plannedSessions').eq('deleted', false).gte('data->>date', from)
    : { data: [] }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FitCoach//Trainingsplan//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:FitCoach Training', 'X-WR-TIMEZONE:Europe/Berlin', 'REFRESH-INTERVAL;VALUE=DURATION:PT2H', 'X-PUBLISHED-TTL:PT2H', ...VTIMEZONE]
  for (const r of rows ?? []) {
    const x = r.data as any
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
  return new Response(lines.join('\r\n') + '\r\n', { headers })
}
