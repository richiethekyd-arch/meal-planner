-- 04_pantry.sql
-- Stage 5: pantry, fridge and freezer stock, with a history of every stock take.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again; it won't duplicate anything.

-- Where each ingredient is kept. Blank means it isn't tracked in the pantry.
alter table public.ingredients
  add column if not exists storage text not null default ''
  check (storage in ('', 'pantry', 'fridge', 'freezer'));

-- Every stock count ever made. The newest one for an ingredient is what you have now.
-- Amounts use the ingredient's own unit, the same as in recipes.
create table if not exists public.stock_counts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ingredient_id uuid not null references public.ingredients (id) on delete cascade,
  quantity      numeric not null default 0,
  counted_at    timestamptz not null default now()
);
create index if not exists stock_counts_latest
  on public.stock_counts (ingredient_id, counted_at desc);

-- The lock: signed-in owner only, no signed-out access
alter table public.stock_counts enable row level security;

drop policy if exists "Owner only" on public.stock_counts;
create policy "Owner only" on public.stock_counts
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.stock_counts to authenticated;
revoke all on public.stock_counts from anon;

-- A ready-made "what's in stock now" list: the newest count for each ingredient.
-- security_invoker makes it follow the same lock as the table above.
create or replace view public.current_stock
  with (security_invoker = true) as
  select distinct on (ingredient_id)
    ingredient_id, quantity, counted_at
  from public.stock_counts
  order by ingredient_id, counted_at desc;

grant select on public.current_stock to authenticated;
revoke all on public.current_stock from anon;
