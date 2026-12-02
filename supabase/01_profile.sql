-- 01_profile.sql
-- Stage 2: the first table, plus the lock that keeps it private.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again; it won't duplicate anything.

-- One row per account. Holds app-wide settings (used from stage 6 on)
-- and when/where the app was last opened, which proves the devices are in sync.
create table if not exists public.profile (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  settings    jsonb not null default '{}'::jsonb,
  last_device text,
  last_seen   timestamptz,
  updated_at  timestamptz not null default now()
);

-- Let signed-in users use the table at all (the rule below then limits them to their own row).
-- Signed-out visitors get no access.
grant select, insert, update, delete on public.profile to authenticated;
revoke all on public.profile from anon;

-- Turn on the lock: with this on, nobody can see any row unless a rule allows it.
alter table public.profile enable row level security;

-- The one rule: a signed-in user can only see and change their own row.
drop policy if exists "Owner only" on public.profile;
create policy "Owner only" on public.profile
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Keep updated_at current automatically
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profile_touch on public.profile;
create trigger profile_touch
  before update on public.profile
  for each row execute function public.touch_updated_at();
