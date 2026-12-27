-- 06_keep_alive.sql
-- Stops the Free plan pausing the project after a quiet week.
-- A scheduled GitHub job calls this every few days. It only answers "ok":
-- it can't see or change any of your data.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.

create or replace function public.keep_alive()
returns text
language sql
stable
set search_path = ''
as $$
  select 'ok'::text;
$$;

grant execute on function public.keep_alive() to anon, authenticated;
