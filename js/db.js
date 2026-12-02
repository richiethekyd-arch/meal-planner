// db.js
// Everything to do with the database (Supabase): signing in, signing out,
// and the small "last opened on…" check that proves the two devices are in sync.

const DB = (() => {
  const configured =
    CONFIG.SUPABASE_URL.startsWith("https://") && !CONFIG.SUPABASE_KEY.startsWith("PASTE");

  // The Supabase add-on remembers the sign-in on this device and keeps it fresh,
  // so you only sign in once per device.
  const client = configured && window.supabase
    ? window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true },
      })
    : null;

  // A friendly name for this device, e.g. "iPhone app" or "Mac (Chrome)"
  function deviceName() {
    const ua = navigator.userAgent;
    const installed =
      window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Mac/.test(ua) ? "Mac" : "this device";
    if (installed) return `${device} app`;
    const browser = /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "browser";
    return `${device} (${browser})`;
  }

  async function currentUser() {
    if (!client) return null;
    const { data } = await client.auth.getSession();
    return data.session ? data.session.user : null;
  }

  async function signIn(email, password) {
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (!error) return null;
    if (/invalid login/i.test(error.message)) return "That email and password don't match.";
    if (/fetch|network/i.test(error.message)) return "Couldn't reach the internet. Try again when you have signal.";
    return error.message;
  }

  async function signOut() {
    await client.auth.signOut();
  }

  // Reads when and where the app was last opened, then records this visit.
  // Returns the previous visit (from any device) so Settings can show it.
  async function checkIn() {
    const user = await currentUser();
    if (!user) return null;

    const { data: before, error: readError } = await client
      .from("profile")
      .select("last_device, last_seen")
      .eq("user_id", user.id)
      .maybeSingle();
    if (readError) throw readError;

    const { error: writeError } = await client
      .from("profile")
      .upsert({ user_id: user.id, last_device: deviceName(), last_seen: new Date().toISOString() });
    if (writeError) throw writeError;

    return before;
  }

  return { configured, client, deviceName, currentUser, signIn, signOut, checkIn };
})();
