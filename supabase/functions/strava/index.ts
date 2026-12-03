// FitCoach – Supabase Edge Function „strava“
//
// GET  /strava/callback?code=…&state=…     Rückleitung von Strava nach der Anmeldung (ohne Login-Token)
// POST { action: 'status' }               Verbindungsstatus
// POST { action: 'sync', full?: boolean } neue Aktivitäten von Strava holen und in `records` speichern
// POST { action: 'disconnect' }           Verbindung trennen
//
// Benötigte Secrets (Edge Functions → Secrets): STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, APP_URL
// Einstellung der Funktion: „Verify JWT“ AUS (die Funktion prüft das Login selbst).

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SERVICE_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEY') || ''
const CLIENT_ID = Deno.env.get('STRAVA_CLIENT_ID') ?? ''
const CLIENT_SECRET = Deno.env.get('STRAVA_CLIENT_SECRET') ?? ''
const APP_URL = Deno.env.get('APP_URL') ?? ''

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
    if (req.method !== 'POST') return json({ error: 'Methode nicht erlaubt' }, 405)
    if (!CLIENT_ID || !CLIENT_SECRET) return json({ error: 'Secrets STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET fehlen in Supabase' }, 500)
    if (!SERVICE_KEY) return json({ error: 'Server-Schlüssel fehlt: Secret Key als Secret SERVICE_KEY hinterlegen' }, 500)

    // Login prüfen
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    const db = admin()
    const { data: userData, error: userErr } = await db.auth.getUser(token)
    if (userErr || !userData.user) return json({ error: 'Nicht angemeldet' }, 401)
    const uid = userData.user.id

    const body = await req.json().catch(() => ({}))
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

function page(title: string, text: string, ok: boolean): Response {
  const back = APP_URL ? `<a href="${APP_URL}" style="display:inline-block;margin-top:20px;padding:12px 20px;border-radius:12px;background:#f5365c;color:#fff;text-decoration:none;font-weight:600">Zurück zu FitCoach</a>` : ''
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title></head><body style="font-family:-apple-system,system-ui,sans-serif;display:flex;min-height:90vh;align-items:center;justify-content:center;text-align:center;padding:24px;background:#f2f3f7;color:#12141a">
<div style="max-width:420px"><div style="font-size:48px">${ok ? '✅' : '⚠️'}</div><h1 style="font-size:22px">${title}</h1><p style="color:#5b6170;line-height:1.5">${text}</p>${back}</div></body></html>`
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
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
