-- 02_meals.sql
-- Stage 3: shops, ingredients and meals, each locked to your account.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again; it won't duplicate anything.

-- Shops (Countdown, Veggie shop, Meat shop). Editable in Settings from stage 6.
create table if not exists public.shops (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null,
  position   int  not null default 0,
  created_at timestamptz not null default now()
);

-- Ingredients. Each one has ONE unit and ONE shop, used in every meal
-- (and in the pantry later), so amounts can be added up and stock taken off.
create table if not exists public.ingredients (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null,
  unit       text not null default '',
  shop_id    uuid references public.shops (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- No two ingredients with the same name (ignoring capitals)
create unique index if not exists ingredients_name_unique
  on public.ingredients (user_id, lower(name));

-- Meals: breakfasts, lunches, dinners and snacks
create table if not exists public.meals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null,
  type       text not null check (type in ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe     text not null default '',
  notes      text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Which ingredients go in which meal, and how much
create table if not exists public.meal_ingredients (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  meal_id       uuid not null references public.meals (id) on delete cascade,
  ingredient_id uuid not null references public.ingredients (id) on delete cascade,
  quantity      numeric,
  position      int not null default 0
);
create index if not exists meal_ingredients_meal on public.meal_ingredients (meal_id);

-- The lock, the same as the profile table: signed-in owner only, no signed-out access.
do $$
declare
  t text;
begin
  foreach t in array array['shops', 'ingredients', 'meals', 'meal_ingredients'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Owner only" on public.%I', t);
    execute format(
      'create policy "Owner only" on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end
$$;

-- Keep updated_at current (the function was made in 01_profile.sql)
drop trigger if exists ingredients_touch on public.ingredients;
create trigger ingredients_touch
  before update on public.ingredients
  for each row execute function public.touch_updated_at();

drop trigger if exists meals_touch on public.meals;
create trigger meals_touch
  before update on public.meals
  for each row execute function public.touch_updated_at();
