-- 07_stock_take_draft.sql
-- A stock take in progress. Counts are saved here as you go, so you can stop
-- part-way (or switch devices) and carry on. It's cleared when you save the stock take.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again; it won't duplicate anything.

create table if not exists public.stock_take_draft (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  counts     jsonb not null default '{}'::jsonb,  -- ingredient id -> amount counted
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The lock: signed-in owner only, no signed-out access
alter table public.stock_take_draft enable row level security;

drop policy if exists "Owner only" on public.stock_take_draft;
create policy "Owner only" on public.stock_take_draft
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.stock_take_draft to authenticated;
revoke all on public.stock_take_draft from anon;

drop trigger if exists stock_take_draft_touch on public.stock_take_draft;
create trigger stock_take_draft_touch
  before update on public.stock_take_draft
  for each row execute function public.touch_updated_at();
