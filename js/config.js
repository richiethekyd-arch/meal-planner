// config.js
// Where the app's database lives. Both values are safe to be public:
// the key is Supabase's "publishable" key, and your data is still locked
// so only your signed-in account can read or write it.
// NEVER put the "secret" key here.

const CONFIG = {
  SUPABASE_URL: "https://vugwhoxhpnwobudnxjei.supabase.co",
  SUPABASE_KEY: "sb_publishable_RDVhjqIn3kZ5WBBSPXndjQ_hLis4i6M",
  // Public key for reminders (web push). Public by design; the private half is a Supabase secret.
  VAPID_PUBLIC_KEY: "BDPvg-_0IPvXe-yObLXdbSuWY3RW7EkdtyFUpBfTP15pBdQYMvoNy6w84Nnv3q78Jn1IV8fXT2sLJZoVDpooq0I",
};
