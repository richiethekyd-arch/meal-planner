// app.js
// The app's logic. Stage 1: the four tabs, the Settings screen, and the theme switch.
// Nothing is stored in a database yet; that arrives in stage 2.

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
  {
    id: "meals",
    title: "Meals",
    icon: ICONS.meals,
    blurb: "Your library of breakfasts, lunches, dinners and snacks, with ingredients and recipes.",
    stage: 3,
  },
  {
    id: "shopping",
    title: "Shopping",
    icon: ICONS.shopping,
    blurb: "A list built from the week's plan, grouped by shop, ready to tick off.",
    stage: 6,
  },
  {
    id: "pantry",
    title: "Pantry",
    icon: ICONS.pantry,
    blurb: "What's in the pantry and fridge, updated at the Sunday stock take.",
    stage: 5,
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
let lastTab = "week";

function go(id) {
  location.hash = id;
}

function showScreen() {
  const id = location.hash.slice(1) || "week";

  if (id === "settings") {
    renderSettings();
    pageTitle.textContent = "Settings";
    settingsBtn.hidden = true;
    backBtn.hidden = false;
    highlightTab(null);
    return;
  }

  const section = SECTIONS.find((s) => s.id === id) || SECTIONS[0];
  lastTab = section.id;
  renderPlaceholder(section);
  pageTitle.textContent = section.title;
  settingsBtn.hidden = false;
  backBtn.hidden = true;
  highlightTab(section.id);
  window.scrollTo(0, 0);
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
backBtn.addEventListener("click", () => go(lastTab));
window.addEventListener("hashchange", showScreen);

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
    <p class="hint">"Phone" follows your iPhone or Mac's light or dark mode.</p>`;

  screen.querySelectorAll("[data-theme-option]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setTheme(btn.dataset.themeOption);
      renderSettings();
    });
  });
}

// ---------- Offline support ----------
// The service worker (sw.js) keeps a copy of the app so it opens quickly
// and still opens without signal in the shop.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}

// ---------- Start ----------
applyTheme();
showScreen();
