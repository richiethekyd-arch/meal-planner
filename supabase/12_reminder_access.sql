-- 12_reminder_access.sql
-- Lets the send-reminders function (which runs as Supabase's internal "service role")
-- read your devices and reminder times. This project doesn't grant table access
-- automatically, so it has to be given explicitly. The app's own access is unchanged.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.

grant select, update on public.profile to service_role;
grant select, delete on public.push_subscriptions to service_role;
