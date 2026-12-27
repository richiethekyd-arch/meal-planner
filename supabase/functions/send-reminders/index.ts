// send-reminders: a Supabase "Edge Function" that sends the reminder notifications.
//
// Two ways it runs:
//  1. Every 15 minutes from Supabase's schedule (see 11_reminders.sql). It checks
//     the reminder times saved in Settings (New Zealand time) and sends any that
//     are due and haven't been sent today.
//  2. From the app's "Send a test" button, signed in as you, to check it works.
//
// Secrets it needs (Supabase: Edge Functions -> Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT  (the notification keys)
//   CRON_SECRET  (so only the schedule can trigger the timed reminders)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT")!,
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

// Same defaults as the app (js/app.js). Day: 0 = Sunday ... 6 = Saturday.
const DEFAULT_REMINDERS = [
  { id: "plan", on: true, day: 0, time: "19:30", title: "Plan the week", body: "Pick dinners and do the stock take.", url: "#week" },
  { id: "shop", on: true, day: 1, time: "16:00", title: "Time to go shopping", body: "Your shopping list is ready.", url: "#shopping" },
];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// The time now in New Zealand: weekday (0-6), minutes since midnight, and the date
function nzNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-NZ", {
      timeZone: "Pacific/Auckland",
      weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(new Date()).map((p) => [p.type, p.value]),
  );
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    day: days.indexOf(parts.weekday),
    minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute),
    date: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

// Sends one notification to every device that turned reminders on
async function sendTo(userId: string, message: { title: string; body: string; url: string }) {
  const { data: subs } = await db.from("push_subscriptions").select("*").eq("user_id", userId);
  let sent = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(message),
        { TTL: 60 * 60 * 3 },
      );
      sent++;
    } catch (error) {
      // 404/410: the device has turned notifications off or the app was removed
      const code = (error as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("id", s.id);
      else console.error("Push failed", code, (error as Error).message);
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const body = await req.json().catch(() => ({}));

  // From the app's "Send a test" button: only for the signed-in user
  if (body.test) {
    const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data } = await db.auth.getUser(token);
    if (!data?.user) return reply({ error: "Not signed in" }, 401);
    const sent = await sendTo(data.user.id, { title: "Test reminder", body: "Reminders are working on this device.", url: "#week" });
    return reply({ sent });
  }

  // From the schedule: check the secret, then send whatever is due
  if (req.headers.get("x-cron-secret") !== Deno.env.get("CRON_SECRET")) return reply({ error: "Not allowed" }, 401);

  const now = nzNow();
  const { data: profiles } = await db.from("profile").select("user_id, settings");
  const results: string[] = [];
  for (const p of profiles || []) {
    const settings = p.settings || {};
    const reminders = settings.reminders || DEFAULT_REMINDERS;
    const lastSent = { ...(settings.reminderSent || {}) };
    let changed = false;
    for (const r of reminders) {
      if (!r.on || r.day !== now.day || lastSent[r.id] === now.date) continue;
      const [h, m] = String(r.time).split(":").map(Number);
      const late = now.minutes - (h * 60 + m);
      // Due from its time until 30 minutes after (the schedule runs every 15 minutes)
      if (late < 0 || late >= 30) continue;
      const fallback = DEFAULT_REMINDERS.find((d) => d.id === r.id);
      await sendTo(p.user_id, {
        title: r.title || fallback?.title || "Reminder",
        body: r.body || fallback?.body || "",
        url: r.url || fallback?.url || "#week",
      });
      lastSent[r.id] = now.date;
      changed = true;
      results.push(`${r.id} sent`);
    }
    if (changed) {
      // Re-read settings so a change made in the app meanwhile isn't lost
      const { data: fresh } = await db.from("profile").select("settings").eq("user_id", p.user_id).single();
      await db.from("profile").update({ settings: { ...(fresh?.settings || {}), reminderSent: lastSent } }).eq("user_id", p.user_id);
    }
  }
  return reply({ now, results });
});
