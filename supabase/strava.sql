-- FitCoach Phase 3: Strava-Anbindung
-- In Supabase: SQL Editor → New query → diesen Text einfügen → Run

-- Strava-Zugangsdaten pro Person. Kein Zugriff aus der App – nur die Server-Funktion „strava“ liest/schreibt hier.
create table if not exists public.strava_connections (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  athlete_id       bigint,
  athlete_name     text,
  access_token     text not null,
  refresh_token    text not null,
  expires_at       bigint not null,
  scope            text,
  last_activity_at bigint not null default 0,
  last_sync        timestamptz,
  created_at       timestamptz not null default now()
);
alter table public.strava_connections enable row level security;
revoke all on table public.strava_connections from anon, authenticated;

-- Einmal-Codes für die Strava-Anmeldung (verknüpfen die Rückmeldung von Strava mit deinem Konto)
create table if not exists public.strava_oauth_states (
  state      text primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.strava_oauth_states enable row level security;
grant insert on table public.strava_oauth_states to authenticated;
drop policy if exists "eigenen Code anlegen" on public.strava_oauth_states;
create policy "eigenen Code anlegen" on public.strava_oauth_states
  for insert to authenticated with check (user_id = auth.uid());

-- Die Server-Funktion braucht vollen Zugriff auf beide Tabellen und auf records
grant all on table public.strava_connections, public.strava_oauth_states, public.records to service_role;
