-- 03_week.sql
-- Stage 4: the weekly plan (dinner for each day) and the weekly staples.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again; it won't duplicate anything.

-- One dinner per date. Kept for past weeks too.
create table if not exists public.plan_dinners (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day     date not null,
  meal_id uuid references public.meals (id) on delete set null,
  primary key (user_id, day)
);

-- Staples that carry over each week until changed
create table if not exists public.staples (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  slot    text not null check (slot in
            ('weekday_breakfast', 'weekday_lunch', 'weekend_breakfast', 'weekend_lunch', 'snack')),
  meal_id uuid references public.meals (id) on delete set null,
  primary key (user_id, slot)
);

-- The lock: signed-in owner only, no signed-out access
alter table public.plan_dinners enable row level security;
alter table public.staples enable row level security;

drop policy if exists "Owner only" on public.plan_dinners;
create policy "Owner only" on public.plan_dinners
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Owner only" on public.staples;
create policy "Owner only" on public.staples
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.plan_dinners to authenticated;
grant select, insert, update, delete on public.staples to authenticated;
revoke all on public.plan_dinners from anon;
revoke all on public.staples from anon;
