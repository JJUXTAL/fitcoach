-- FitCoach: Datenbank für die Synchronisation iPhone ↔ iPad
-- In Supabase: SQL Editor → New query → diesen Text einfügen → Run

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text        not null,
  id         text        not null,
  data       jsonb,
  deleted    boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, tbl, id)
);

create index if not exists records_user_updated on public.records (user_id, updated_at);

-- Zeitstempel immer vom Server setzen (wichtig für den Abgleich)
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
for each row execute function public.records_touch();

-- Zugriff für angemeldete Nutzer (neuere Supabase-Projekte vergeben das nicht automatisch)
grant usage on schema public to authenticated;
grant select, insert, update on table public.records to authenticated;

-- Jede Person sieht und ändert nur ihre eigenen Daten
alter table public.records enable row level security;

drop policy if exists "eigene Daten lesen" on public.records;
create policy "eigene Daten lesen" on public.records
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "eigene Daten anlegen" on public.records;
create policy "eigene Daten anlegen" on public.records
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "eigene Daten ändern" on public.records;
create policy "eigene Daten ändern" on public.records
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Sofort-Benachrichtigung anderer Geräte (Realtime)
do $$
begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null;
end $$;
