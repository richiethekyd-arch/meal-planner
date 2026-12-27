// app.js
// The app's logic: the four tabs, the Settings screen, the theme switch and sign-in.
// Database work lives in db.js.

// ---------- Icons ----------
// Simple line drawings for the tabs. Each is the inside of a 24x24 <svg>.
const ICONS = {
  week: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  meals: '<path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5M9 3v5M17 21V3c-2.2 1-3.5 3.5-3.5 7 0 2 1 3 3.5 3"/>',
  shopping: '<path d="M4 5h2l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h7.6a1.5 1.5 0 0 0 1.5-1.1L20.5 8H7"/><circle cx="10" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>',
  pantry: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M5 10h14M9 6.5v1M9 13v3"/>',
};

// ---------- Sections ----------
// Each tab is one entry in this list. Adding a new section later
// (for example training or weight) means adding one entry here.
const SECTIONS = [
  {
    id: "week",
    title: "Week",
    icon: ICONS.week,
    blurb: "Pick dinners for each day, Monday to Sunday, and set your weekly staples.",
    stage: 4,
  },
  // Tabs follow the weekly routine: plan the week, stock take, shop.
  // Meals is last because it's the library you set up, not part of the routine.
  {
    id: "pantry",
    title: "Pantry",
    icon: ICONS.pantry,
    blurb: "What's in the pantry and fridge, updated at the Sunday stock take.",
    stage: 5,
  },
  {
    id: "shopping",
    title: "Shopping",
    icon: ICONS.shopping,
    blurb: "A list built from the week's plan, grouped by shop, ready to tick off.",
    stage: 6,
  },
  {
    id: "meals",
    title: "Meals",
    icon: ICONS.meals,
    blurb: "Your library of breakfasts, lunches, dinners and snacks, with ingredients and recipes.",
    stage: 3,
  },
];

// ---------- Finding things on the page ----------
const screen = document.getElementById("screen");
const pageTitle = document.getElementById("page-title");
const tabbar = document.getElementById("tabbar");
const settingsBtn = document.getElementById("settings-btn");
const backBtn = document.getElementById("back-btn");

// ---------- Bottom tabs ----------
// Build one button per section.
SECTIONS.forEach((section) => {
  const btn = document.createElement("button");
  btn.className = "tab";
  btn.dataset.id = section.id;
  btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${section.icon}</svg><span>${section.title}</span>`;
  btn.addEventListener("click", () => go(section.id));
  tabbar.appendChild(btn);
});

// ---------- Moving between screens ----------
// The current screen is kept in the web address after the "#" (for example #meals),
// so the Mac browser's back button works and a refresh stays on the same screen.
// Pages inside a tab add to the address, e.g. #meals/<meal>/edit.
let lastTab = "week";
let backTo = "week"; // where the top-left back arrow goes

async function go(route) {
  // Unsaved changes on an edit page: ask first
  if (leaveGuard && leaveGuard.isDirty()) {
    const choice = await pickFrom({
      title: `Save your changes to ${leaveGuard.name}?`,
      options: [
        { id: "save", label: "Save changes" },
        { id: "discard", label: "Don't save" },
      ],
      clearLabel: "Keep editing",
    });
    if (choice === "save") {
      pendingRoute = route; // the page's own Save goes here once it has saved
      leaveGuard.form.requestSubmit();
      return;
    }
    if (choice !== "discard") return;
  }
  leaveGuard = null;
  pendingRoute = null;
  location.hash = route;
}

// ---------- "Save your changes?" ----------
// An edit page calls guardLeaving(form, name) once it's drawn. Leaving with
// changes not saved (a tab, the back arrow, the gear) asks first.
let leaveGuard = null;
let pendingRoute = null;
function formState(form) {
  return [...form.querySelectorAll("input, select, textarea, button[aria-pressed]")]
    .map((el) => (el.tagName === "BUTTON" ? el.getAttribute("aria-pressed") : el.value))
    .join("\u0001");
}
function guardLeaving(form, name) {
  const start = formState(form);
  leaveGuard = { form, name, isDirty: () => document.body.contains(form) && formState(form) !== start };
}
// After a successful save (or delete): go where you were heading, or to the usual page
function savedAndGo(route) {
  const target = pendingRoute || route;
  leaveGuard = null;
  pendingRoute = null;
  location.hash = target;
}
// Closing or reloading the page with unsaved changes (Mac browser)
window.addEventListener("beforeunload", (event) => {
  if (leaveGuard && leaveGuard.isDirty()) event.preventDefault();
});

// Changes the big title at the top (sections use this for sub-pages)
function setTitle(text) {
  pageTitle.textContent = text;
}

function showScreen() {
  const parts = (location.hash.slice(1) || "week").split("/");
  const [id, ...params] = parts;
  window.scrollTo(0, 0);
  shownHash = location.hash;
  leaveGuard = null; // the new page sets its own if it has a form

  if (id === "settings") {
    renderSettings();
    setTitle("Settings");
    settingsBtn.hidden = true;
    backBtn.hidden = false;
    backTo = lastTab;
    highlightTab(null);
    return;
  }

  const section = SECTIONS.find((s) => s.id === id) || SECTIONS[0];
  lastTab = section.id;
  setTitle(section.title);
  // On a sub-page, show the back arrow (one level up) instead of the gear
  const isSubPage = params.length > 0;
  settingsBtn.hidden = isSubPage;
  backBtn.hidden = !isSubPage;
  backTo = [section.id, ...params.slice(0, -1)].join("/");
  highlightTab(section.id);

  if (section.render) section.render(screen, params);
  else renderPlaceholder(section);
}

function highlightTab(id) {
  tabbar.querySelectorAll(".tab").forEach((tab) => {
    if (tab.dataset.id === id) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
}

// Placeholder for tabs that are built in later stages
function renderPlaceholder(section) {
  screen.innerHTML = `
    <div class="card empty" style="--section: var(--${section.id})">
      <div class="badge"><svg viewBox="0 0 24 24" aria-hidden="true">${section.icon}</svg></div>
      <h2>${section.title}</h2>
      <p>${section.blurb}</p>
      <span class="coming">Coming in stage ${section.stage}</span>
    </div>`;
}

settingsBtn.addEventListener("click", () => go("settings"));
backBtn.addEventListener("click", () => go(backTo));
let shownHash = location.hash;
let revertingHash = false;
window.addEventListener("hashchange", () => {
  if (revertingHash) {
    revertingHash = false;
    return;
  }
  // The Mac browser's back button skips go(), so check for unsaved changes here too
  if (leaveGuard && leaveGuard.isDirty()) {
    const target = location.hash.slice(1);
    revertingHash = true;
    location.hash = shownHash;
    go(target);
    return;
  }
  if (signedIn) showScreen();
});

// ---------- Sign-in ----------
// You sign in once on each device. After that the app opens straight to your tabs.
let signedIn = false;
let currentEmail = "";
let lastVisit; // where and when the app was last opened (undefined = still checking)
let syncError = "";

function showSignIn(message = "") {
  signedIn = false;
  document.body.classList.add("signed-out");
  screen.innerHTML = `
    <form class="signin" id="signin-form" novalidate>
      <img class="signin-logo" src="icons/icon-192.png" alt="">
      <h2>Meals &amp; Shopping</h2>
      <p class="hint">Sign in once on this device.</p>
      <label class="field">
        <span>Email</span>
        <input type="email" name="email" autocomplete="username" inputmode="email" autocapitalize="off" required>
      </label>
      <label class="field">
        <span>Password</span>
        <input type="password" name="password" autocomplete="current-password" required>
      </label>
      <p class="error" id="signin-error" role="alert">${message}</p>
      <button class="btn btn-primary" type="submit">Sign in</button>
    </form>`;

  const form = document.getElementById("signin-form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = form.email.value.trim();
    const password = form.password.value;
    const errorBox = document.getElementById("signin-error");
    if (!email || !password) {
      errorBox.textContent = "Enter your email and password.";
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    button.textContent = "Signing in…";
    const problem = await DB.signIn(email, password);
    if (problem) {
      errorBox.textContent = problem;
      button.disabled = false;
      button.textContent = "Sign in";
      return;
    }
    enterApp(await DB.currentUser());
  });
}

function enterApp(user) {
  signedIn = true;
  currentEmail = user ? user.email : "";
  document.body.classList.remove("signed-out");
  showScreen();

  // Record this visit in the database and fetch the previous one (from either device)
  if (!DB.client) return;
  lastVisit = undefined;
  syncError = "";
  DB.checkIn()
    .then((previous) => {
      lastVisit = previous || null;
    })
    .catch((error) => {
      syncError = /fetch|network/i.test(error.message)
        ? "Offline. It will sync next time you have signal."
        : error.message;
    })
    .finally(() => {
      if (location.hash === "#settings") renderSettings();
    });
}

function describeVisit(visit) {
  if (syncError) return syncError;
  if (visit === undefined) return "Checking…";
  if (!visit || !visit.last_seen) return "This is the first visit";
  const when = new Date(visit.last_seen).toLocaleString("en-NZ", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${visit.last_device || "Unknown device"}, ${when}`;
}

// ---------- Theme ----------
// "system" follows the phone; "light" and "dark" force one look.
// The choice is remembered on this device only.
const THEME_KEY = "theme";

function getTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || "system";
  } catch (e) {
    return "system";
  }
}

function setTheme(theme) {
  try {
    if (theme === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch (e) {}
  applyTheme();
}

function applyTheme() {
  const theme = getTheme();
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;

  // Match the browser/status bar colour to the page background
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  document.querySelector('meta[name="theme-color"]').setAttribute("content", bg);
}

// Re-colour the status bar if the phone switches between light and dark
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

// ---------- Keep the screen on (used by the Shopping tab) ----------
// Uses the browser's "wake lock". It switches off after the chosen time,
// when you leave the Shopping tab, or when the app goes into the background.
const KeepAwake = (() => {
  const KEY = "keep-awake";
  const OPTIONS = [
    { value: "off", label: "Off" },
    { value: "10", label: "10 min" },
    { value: "30", label: "30 min" },
    { value: "60", label: "1 hour" },
  ];
  const supported = "wakeLock" in navigator;
  let lock = null;
  let until = 0;
  let timer = null;

  const get = () => localStorage.getItem(KEY) || "30";
  function set(value) {
    localStorage.setItem(KEY, value);
    if (lock || until) start(); // apply the new time straight away
  }

  async function grab() {
    if (!supported || lock || Date.now() >= until || document.visibilityState !== "visible") return;
    try {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => (lock = null));
    } catch (e) {
      lock = null; // e.g. low battery mode: just carry on
    }
  }

  function start() {
    stop();
    const minutes = Number(get());
    if (!supported || !minutes) return;
    until = Date.now() + minutes * 60000;
    timer = setTimeout(stop, minutes * 60000);
    grab();
  }

  function stop() {
    until = 0;
    clearTimeout(timer);
    if (lock) lock.release().catch(() => {});
    lock = null;
  }

  // Coming back to the app (e.g. after checking a message): switch it back on if time's left
  document.addEventListener("visibilitychange", grab);
  // Leaving the Shopping tab switches it off
  window.addEventListener("hashchange", () => {
    if (!location.hash.startsWith("#shopping")) stop();
  });

  return { OPTIONS, supported, get, set, start, stop };
})();

// ---------- Settings screen ----------
function renderSettings() {
  const current = getTheme();
  const options = [
    { value: "system", label: "Phone" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ];

  screen.innerHTML = `
    <div class="section-label">Theme</div>
    <div class="segmented" role="group" aria-label="Theme">
      ${options
        .map(
          (o) =>
            `<button data-theme-option="${o.value}" aria-pressed="${o.value === current}">${o.label}</button>`
        )
        .join("")}
    </div>
    <p class="hint">"Phone" follows your iPhone or Mac's light or dark mode.</p>
    <div class="section-label">Keep screen on while shopping</div>
    <div class="segmented" role="group" aria-label="Keep screen on while shopping">
      ${KeepAwake.OPTIONS.map(
        (o) => `<button data-awake-option="${o.value}" aria-pressed="${o.value === KeepAwake.get()}">${o.label}</button>`
      ).join("")}
    </div>
    <p class="hint">Stops the phone going to sleep while the Shopping tab is open. Set on each device.${KeepAwake.supported ? "" : " (This browser can't do this.)"}</p>
    ${
      DB.client
        ? `
    <div id="reminder-settings"></div>
    <div id="shops-settings"></div>
    <div class="section-label">Account</div>
    <div class="card rows">
      <div class="row"><span>Signed in as</span><strong>${escapeHtml(currentEmail)}</strong></div>
      <div class="row"><span>This device</span><strong>${DB.deviceName()}</strong></div>
      <div class="row"><span>Last opened before this</span><strong>${escapeHtml(describeVisit(lastVisit))}</strong></div>
    </div>
    <button class="btn btn-quiet" id="sign-out">Sign out</button>`
        : ""
    }`;

  screen.querySelectorAll("[data-theme-option]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setTheme(btn.dataset.themeOption);
      renderSettings();
    });
  });

  screen.querySelectorAll("[data-awake-option]").forEach((btn) => {
    btn.addEventListener("click", () => {
      KeepAwake.set(btn.dataset.awakeOption);
      renderSettings();
    });
  });

  if (DB.client && signedIn) {
    renderReminderSettings();
    renderShopSettings();
  }

  const signOutBtn = document.getElementById("sign-out");
  if (signOutBtn) {
    signOutBtn.addEventListener("click", async () => {
      await DB.signOut();
      try {
        localStorage.removeItem("shopping-list");
        localStorage.removeItem("shopping-pending");
      } catch (e) {}
      location.hash = "";
      showSignIn();
    });
  }
}

// ---------- Shops (in Settings) ----------
// Add, rename or remove the shops the shopping list is grouped by.
// ---------- Reminders (stage 7) ----------
// Times are saved in your profile; Supabase's schedule checks them every 15 minutes
// and sends a notification to each device that turned reminders on.
// Same defaults as supabase/functions/send-reminders. Day: 0 = Sunday ... 6 = Saturday.
const DEFAULT_REMINDERS = [
  { id: "plan", on: true, day: 0, time: "19:30", title: "Plan the week", body: "Pick dinners and do the stock take.", url: "#week" },
  { id: "shop", on: true, day: 1, time: "16:00", title: "Time to go shopping", body: "Your shopping list is ready.", url: "#shopping" },
];
const REMINDER_LABELS = { plan: "Pick meals and stock take", shop: "Go shopping" };
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function urlKeyToBytes(key) {
  const b64 = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function pushState() {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) return { supported: false };
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  return { supported: true, reg, sub, permission: Notification.permission };
}

async function renderReminderSettings() {
  const box = document.getElementById("reminder-settings");
  if (!box) return;
  const user = await DB.currentUser();
  const { data: profile } = await DB.client.from("profile").select("settings").eq("user_id", user.id).maybeSingle();
  const settings = (profile && profile.settings) || {};
  const reminders = DEFAULT_REMINDERS.map((d) => ({ ...d, ...((settings.reminders || []).find((r) => r.id === d.id) || {}) }));
  const state = await pushState().catch(() => ({ supported: false }));
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (!document.body.contains(box)) return;

  let deviceHtml;
  if (!state.supported) {
    deviceHtml = /iPhone|iPad/.test(navigator.userAgent) && !standalone
      ? `<p class="hint">To get reminders on this iPhone, open the app from its home-screen icon and turn them on there.</p>`
      : `<p class="hint">This browser can't show reminders.</p>`;
  } else if (state.permission === "denied") {
    deviceHtml = `<p class="hint">Notifications are blocked for this app. Turn them on in the phone's Settings → Notifications, then come back here.</p>`;
  } else if (state.sub) {
    deviceHtml = `<div class="card rows"><div class="row"><span>This device</span><strong class="ok-text">Reminders on</strong></div></div>
      <div class="two-col"><button class="btn btn-soft" id="push-test">Send a test</button>
      <button class="btn btn-quiet" id="push-off">Turn off here</button></div>`;
  } else {
    deviceHtml = `<button class="btn btn-primary" id="push-on">Turn on reminders on this device</button>`;
  }

  box.innerHTML = `
    <div class="section-label">Reminders</div>
    <div class="card list">${reminders
      .map(
        (r) => `<div class="reminder-row" data-id="${r.id}">
          <button type="button" class="choice-row reminder-on" aria-pressed="${r.on}">
            <span class="tickbox" aria-hidden="true"></span><span>${REMINDER_LABELS[r.id]}</span></button>
          <div class="reminder-when">
            <select class="rem-day" aria-label="Day">${DAY_NAMES.map((n, i) => `<option value="${i}" ${i === r.day ? "selected" : ""}>${n}</option>`).join("")}</select>
            <input class="rem-time" type="time" value="${r.time}" aria-label="Time">
          </div>
        </div>`
      )
      .join("")}</div>
    <p class="hint" id="rem-saved">New Zealand time. Sent within 15 minutes of the time set.</p>
    ${deviceHtml}
    <p class="error" id="push-error" role="alert"></p>`;

  // Save any change to the times straight away
  async function saveTimes() {
    const out = [...box.querySelectorAll(".reminder-row")].map((row) => {
      const base = reminders.find((r) => r.id === row.dataset.id);
      return {
        ...base,
        on: row.querySelector(".reminder-on").getAttribute("aria-pressed") === "true",
        day: Number(row.querySelector(".rem-day").value),
        time: row.querySelector(".rem-time").value || base.time,
      };
    });
    const { data: fresh } = await DB.client.from("profile").select("settings").eq("user_id", user.id).maybeSingle();
    const { error } = await DB.client.from("profile").upsert({ user_id: user.id, settings: { ...((fresh && fresh.settings) || {}), reminders: out } });
    document.getElementById("rem-saved").textContent = error ? `Not saved: ${error.message}` : "Saved. New Zealand time. Sent within 15 minutes of the time set.";
  }
  box.querySelectorAll(".reminder-on").forEach((btn) =>
    btn.addEventListener("click", () => {
      btn.setAttribute("aria-pressed", btn.getAttribute("aria-pressed") !== "true");
      saveTimes();
    })
  );
  box.querySelectorAll(".rem-day, .rem-time").forEach((el) => el.addEventListener("change", saveTimes));

  const errorBox = document.getElementById("push-error");
  const onBtn = document.getElementById("push-on");
  if (onBtn) {
    onBtn.addEventListener("click", async () => {
      onBtn.disabled = true;
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") throw new Error("Notifications weren't allowed.");
        const sub = await state.reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlKeyToBytes(CONFIG.VAPID_PUBLIC_KEY),
        });
        const json = sub.toJSON();
        const { error } = await DB.client.from("push_subscriptions").upsert(
          { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, device: DB.deviceName() },
          { onConflict: "endpoint" }
        );
        if (error) throw error;
        renderReminderSettings();
      } catch (error) {
        errorBox.textContent = error.message;
        onBtn.disabled = false;
      }
    });
  }
  const testBtn = document.getElementById("push-test");
  if (testBtn) {
    testBtn.addEventListener("click", async () => {
      testBtn.disabled = true;
      testBtn.textContent = "Sending…";
      const { data, error } = await DB.client.functions.invoke("send-reminders", { body: { test: true } });
      testBtn.disabled = false;
      testBtn.textContent = "Send a test";
      errorBox.textContent = error
        ? `Couldn't send: ${error.message}`
        : data && data.sent
          ? ""
          : "Sent to no devices. Try turning reminders off and on again.";
    });
  }
  const offBtn = document.getElementById("push-off");
  if (offBtn) {
    offBtn.addEventListener("click", async () => {
      const endpoint = state.sub.endpoint;
      await state.sub.unsubscribe().catch(() => {});
      await DB.client.from("push_subscriptions").delete().eq("endpoint", endpoint);
      renderReminderSettings();
    });
  }
}

async function renderShopSettings() {
  const box = document.getElementById("shops-settings");
  if (!box) return;
  let d;
  try {
    d = await Meals.load();
  } catch (error) {
    box.innerHTML = `<div class="section-label">Shops</div><p class="hint">Couldn't load shops right now.</p>`;
    return;
  }
  if (!document.body.contains(box)) return;

  box.innerHTML = `
    <div class="section-label">Shops</div>
    <div class="card rows shop-rows">
      ${d.shops
        .map(
          (s) => `<div class="row shop-edit" data-id="${s.id}">
            <input value="${escapeHtml(s.name)}" aria-label="Shop name" autocomplete="off">
            <button class="icon-btn remove-shop" aria-label="Remove ${escapeHtml(s.name)}">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </div>`
        )
        .join("")}
      <div class="row shop-edit">
        <input id="new-shop" placeholder="Add a shop" autocomplete="off" aria-label="New shop name">
        <button class="icon-btn" id="add-shop" aria-label="Add shop">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        </button>
      </div>
    </div>
    <p class="hint" id="shop-msg">Tap a name to rename it. The shopping list follows this order.</p>`;

  const message = (text) => (document.getElementById("shop-msg").textContent = text);
  const done = async (text) => {
    await Meals.load(true);
    renderShopSettings().then(() => message(text));
  };

  box.querySelectorAll(".shop-edit[data-id]").forEach((row) => {
    const shop = d.shops.find((s) => s.id === row.dataset.id);
    const input = row.querySelector("input");
    input.addEventListener("change", async () => {
      const name = input.value.trim();
      if (!name) return (input.value = shop.name);
      const { error } = await DB.client.from("shops").update({ name }).eq("id", shop.id);
      if (error) return message(`Couldn't rename: ${error.message}`);
      done(`Renamed to ${name}.`);
    });
    row.querySelector(".remove-shop").addEventListener("click", async () => {
      const count = d.ingredients.filter((i) => i.shop_id === shop.id).length;
      const warning = count
        ? `Remove ${shop.name}? Its ${count} ingredient${count === 1 ? "" : "s"} will show under "No shop" until you give them a new one.`
        : `Remove ${shop.name}?`;
      if (!confirm(warning)) return;
      const { error } = await DB.client.from("shops").delete().eq("id", shop.id);
      if (error) return message(`Couldn't remove: ${error.message}`);
      done(`Removed ${shop.name}.`);
    });
  });

  const addShop = async () => {
    const input = document.getElementById("new-shop");
    const name = input.value.trim();
    if (!name) return input.focus();
    const position = d.shops.reduce((max, s) => Math.max(max, s.position), -1) + 1;
    const { error } = await DB.client.from("shops").insert({ name, position });
    if (error) return message(`Couldn't add: ${error.message}`);
    done(`Added ${name}.`);
  };
  document.getElementById("add-shop").addEventListener("click", addShop);
  document.getElementById("new-shop").addEventListener("keydown", (e) => {
    if (e.key === "Enter") addShop();
  });
}

// ---------- Pick-from-a-list panel ----------
// Slides up from the bottom (easy to reach one-handed).
// Resolves with the chosen id, null for "clear", or undefined if closed without choosing.
function pickFrom({ title, options, selected = null, clearLabel = "" }) {
  return new Promise((resolve) => {
    const sheet = document.createElement("div");
    sheet.className = "sheet-backdrop";
    sheet.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <div class="sheet-handle"></div>
        <h2>${escapeHtml(title)}</h2>
        <div class="sheet-options">
          ${options
            .map(
              (o) => `<button class="sheet-option" data-id="${escapeHtml(o.id)}" aria-pressed="${o.id === selected}">
                <span>${escapeHtml(o.label)}</span>${o.id === selected ? '<span class="tick">✓</span>' : ""}</button>`
            )
            .join("")}
          ${options.length === 0 ? `<p class="muted sheet-empty">Nothing to choose yet.</p>` : ""}
        </div>
        ${clearLabel ? `<button class="sheet-option sheet-clear" data-id="">${escapeHtml(clearLabel)}</button>` : ""}
      </div>`;

    function close(value) {
      sheet.classList.remove("open");
      setTimeout(() => sheet.remove(), 200);
      resolve(value);
    }
    sheet.addEventListener("click", (event) => {
      const option = event.target.closest(".sheet-option");
      if (option) close(option.dataset.id || null);
      else if (event.target === sheet) close(undefined);
    });
    document.body.appendChild(sheet);
    requestAnimationFrame(() => sheet.classList.add("open"));
  });
}

// ---------- "Is this the same as…?" check ----------
// Finds ingredients whose names look like the one being added:
// plurals ("Tomatoes" / "Tomato"), one name inside the other ("Oil" / "Olive oil"),
// or small spelling differences ("Yogurt" / "Yoghurt").
function similarIngredients(name, ingredients) {
  const words = (text) =>
    text
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w.replace(/(oes|es|s)$/, (end) => (end === "oes" ? "o" : w.length > 4 && end === "es" ? "e" : "")));
  const close = (a, b) => {
    // Edit distance, stopping early once it's clearly different
    if (Math.abs(a.length - b.length) > 2) return false;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = row;
    }
    return prev[b.length] <= (a.length >= 6 ? 2 : 1);
  };
  const mine = words(name);
  if (!mine.length) return [];
  return ingredients
    .filter((i) => i.name.toLowerCase() !== name.trim().toLowerCase())
    .filter((i) => {
      const theirs = words(i.name);
      const [short, long] = mine.length <= theirs.length ? [mine, theirs] : [theirs, mine];
      const inside = short.every((w) => long.some((x) => x === w || (w.length >= 4 && close(w, x))));
      const typo = mine.join(" ").length >= 4 && close(mine.join(" "), theirs.join(" "));
      return inside || typo;
    })
    .slice(0, 4);
}

// Asks whether a new name is really an existing ingredient.
// Resolves with that ingredient, "new" to add it anyway, or null if closed (cancel).
async function sameOrNew(name, ingredients) {
  const matches = similarIngredients(name, ingredients);
  if (!matches.length) return "new";
  const choice = await pickFrom({
    title: `Is "${name}" the same as…`,
    options: [
      ...matches.map((m) => ({ id: m.id, label: `Yes, use ${m.name}` })),
      { id: "__new", label: `No, "${name}" is a new item` },
    ],
  });
  if (choice === undefined || choice === null) return null;
  if (choice === "__new") return "new";
  return matches.find((m) => m.id === choice);
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// ---------- Offline support ----------
// The service worker (sw.js) keeps a copy of the app so it opens quickly
// and still opens without signal in the shop.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}

// ---------- Start ----------
applyTheme();

// Wait until every script (meals.js etc.) has loaded, then open the app
window.addEventListener("DOMContentLoaded", async function start() {
  // Before the database is connected, the app just opens (as in stage 1)
  if (!DB.client) {
    enterApp(null);
    return;
  }
  const user = await DB.currentUser();
  if (user) enterApp(user);
  else showSignIn();
});
