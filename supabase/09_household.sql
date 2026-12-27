-- 09_household.sql
-- Household supplies (toilet paper, soap, cleaning products...) alongside food,
-- and a "keep at least" level so low items go on the shopping list by themselves.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again; it won't duplicate anything or lose data.

-- 1. Allow "household" as a place items are kept
alter table public.ingredients drop constraint if exists ingredients_storage_check;
alter table public.ingredients add constraint ingredients_storage_check
  check (storage in ('', 'pantry', 'fridge', 'freezer', 'household'));

-- 2. How many to keep spare (e.g. 4 rolls of toilet paper). Blank means no level.
alter table public.ingredients add column if not exists keep_at_least numeric;
