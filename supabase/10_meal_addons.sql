-- 10_meal_addons.sql
-- Optional add-ons for meals (e.g. pickles or jalapeños on a beef burger),
-- chosen each time the meal is planned. The base meal stays the same.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again; it won't duplicate anything or lose data.

-- 1. An ingredient in a meal can be optional (an add-on, off unless chosen)
alter table public.meal_ingredients add column if not exists optional boolean not null default false;

-- 2. Choices for a planned dinner: ingredient id -> true (add it) or false (leave it off).
--    Anything not listed follows the meal: usual ingredients in, add-ons out.
alter table public.plan_dinners add column if not exists choices jsonb not null default '{}'::jsonb;

-- 3. Almost-live stock, now counting only the ingredients chosen for each eaten dinner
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
    and coalesce((pd.choices ->> mi.ingredient_id::text)::boolean, not mi.optional)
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
