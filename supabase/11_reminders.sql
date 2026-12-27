-- 11_reminders.sql
-- Stage 7: reminders.
--  1. A table of the devices that turned reminders on (one row per phone/browser).
--  2. Supabase's schedule (pg_cron), calling the send-reminders function every 15 minutes.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again.
--
-- The copy saved in GitHub has CRON_SECRET_HERE in place of the real secret.
-- Claude puts the filled-in version on your clipboard; never commit that one.

-- 1. Devices with reminders on
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  device     text not null default '',
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Owner only" on public.push_subscriptions;
create policy "Owner only" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.push_subscriptions to authenticated;
revoke all on public.push_subscriptions from anon;

-- 2. The schedule
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Replace any earlier copy of the job, then add it
select cron.unschedule(jobid) from cron.job where jobname = 'send-reminders';
select cron.schedule(
  'send-reminders',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://vugwhoxhpnwobudnxjei.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', 'CRON_SECRET_HERE'),
    body := '{}'::jsonb
  );
  $$
);
