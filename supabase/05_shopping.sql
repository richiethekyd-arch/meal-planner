-- 05_shopping.sql
-- Stage 6: which shopping list items are ticked off, for each week.
-- (The list itself is worked out by the app from the plan, meals and stock.)
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again; it won't duplicate anything.

create table if not exists public.shopping_ticks (
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  week          date not null,  -- the Monday the list is for
  ingredient_id uuid not null references public.ingredients (id) on delete cascade,
  ticked_at     timestamptz not null default now(),
  primary key (user_id, week, ingredient_id)
);

-- The lock: signed-in owner only, no signed-out access
alter table public.shopping_ticks enable row level security;

drop policy if exists "Owner only" on public.shopping_ticks;
create policy "Owner only" on public.shopping_ticks
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.shopping_ticks to authenticated;
revoke all on public.shopping_ticks from anon;
