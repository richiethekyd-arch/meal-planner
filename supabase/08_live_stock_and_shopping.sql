-- 08_live_stock_and_shopping.sql
-- Wish list batch: pack sizes, one-off shopping items, "I've had that meal",
-- and almost-live stock.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again; it won't duplicate anything or lose data.

-- 1. Pack sizes: how an ingredient is usually bought (e.g. 10 slices per packet)
alter table public.ingredients add column if not exists pack_size numeric;
alter table public.ingredients add column if not exists pack_name text not null default '';

-- 2. When ticking a shopping item, how much went into stock
alter table public.shopping_ticks add column if not exists amount numeric;

-- 3. "I've had that meal": when a day's dinner was eaten
alter table public.plan_dinners add column if not exists eaten_at timestamptz;

-- 4. One-off shopping items (e.g. dishwashing liquid), for one week's list
create table if not exists public.shopping_extras (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  week       date not null,  -- the Monday the list is for
  name       text not null,
  shop_id    uuid references public.shops (id) on delete set null,
  ticked     boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.shopping_extras enable row level security;

drop policy if exists "Owner only" on public.shopping_extras;
create policy "Owner only" on public.shopping_extras
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.shopping_extras to authenticated;
revoke all on public.shopping_extras from anon;

-- 5. Almost-live stock: the last count, plus what was bought since,
--    minus what eaten dinners used since. Never below zero.
--    "counted" is the last count on its own (the shopping list uses that,
--    so the list doesn't shift around as you shop and eat during the week).
drop view if exists public.current_stock;
create view public.current_stock
  with (security_invoker = true) as
with latest as (
  select distinct on (ingredient_id) ingredient_id, quantity, counted_at
  from public.stock_counts
  order by ingredient_id, counted_at desc
),
bought as (
  select t.ingredient_id, sum(t.amount) as amount
  from public.shopping_ticks t
  join latest l on l.ingredient_id = t.ingredient_id
  where t.amount is not null and t.ticked_at > l.counted_at
  group by t.ingredient_id
),
used as (
  select mi.ingredient_id, sum(mi.quantity) as amount
  from public.plan_dinners pd
  join public.meal_ingredients mi on mi.meal_id = pd.meal_id
  join latest l on l.ingredient_id = mi.ingredient_id
  where pd.eaten_at is not null and pd.eaten_at > l.counted_at and mi.quantity is not null
  group by mi.ingredient_id
)
select
  l.ingredient_id,
  greatest(0, l.quantity + coalesce(b.amount, 0) - coalesce(u.amount, 0)) as quantity,
  l.counted_at,
  l.quantity as counted,
  coalesce(b.amount, 0) as bought,
  coalesce(u.amount, 0) as used
from latest l
left join bought b on b.ingredient_id = l.ingredient_id
left join used u on u.ingredient_id = l.ingredient_id;

grant select on public.current_stock to authenticated;
revoke all on public.current_stock from anon;
