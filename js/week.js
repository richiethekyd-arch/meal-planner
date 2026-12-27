// week.js
// The Week tab: a dinner for each day (Monday to Sunday) and the weekly staples.

const Week = (() => {
  // The staples, and how many times a week each one is eaten (used by the shopping list later)
  const SLOTS = [
    { id: "weekday_breakfast", label: "Weekday breakfast", days: "Mon–Fri", type: "breakfast", times: 5, starter: "Oats with apple" },
    { id: "weekday_lunch", label: "Weekday lunch", days: "Mon–Fri", type: "lunch", times: 5, starter: "Rice, tuna and crackers" },
    { id: "weekend_breakfast", label: "Weekend breakfast", days: "Sat–Sun", type: "breakfast", times: 2, starter: "Eggs on a muffin" },
    { id: "weekend_lunch", label: "Weekend lunch", days: "Sat–Sun", type: "lunch", times: 2, starter: "Leftovers" },
    { id: "snack", label: "After-dinner snack", days: "Every day", type: "snack", times: 7, starter: "Greek yoghurt and berries" },
  ];

  // ---------- Dates ----------
  // Dates are kept as "YYYY-MM-DD" in your local (NZ) time.
  function isoDate(d) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function addDays(d, n) {
    const copy = new Date(d);
    copy.setDate(copy.getDate() + n);
    return copy;
  }
  // The week to show first: this week, except on Sunday, when you're planning next week
  function defaultMonday() {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const sinceMonday = (today.getDay() + 6) % 7;
    const monday = addDays(today, -sinceMonday);
    return today.getDay() === 0 ? addDays(monday, 7) : monday;
  }

  // Which week is on screen, as a number of weeks from the default
  let weekOffset = 0;
  const mondayShown = () => addDays(defaultMonday(), weekOffset * 7);

  function weekLabel(monday) {
    const thisMonday = addDays(new Date(), -((new Date().getDay() + 6) % 7));
    const diff = Math.round((monday - thisMonday) / (7 * 864e5));
    if (diff === 0) return "This week";
    if (diff === 1) return "Next week";
    if (diff === -1) return "Last week";
    return diff > 0 ? `In ${diff} weeks` : `${-diff} weeks ago`;
  }
  function rangeLabel(monday) {
    const sunday = addDays(monday, 6);
    const day = (d) => d.toLocaleDateString("en-NZ", { day: "numeric" });
    const month = (d) => d.toLocaleDateString("en-NZ", { month: "short" });
    return monday.getMonth() === sunday.getMonth()
      ? `${day(monday)}–${day(sunday)} ${month(sunday)}`
      : `${day(monday)} ${month(monday)} – ${day(sunday)} ${month(sunday)}`;
  }

  // ---------- Loading ----------
  async function seedStaplesIfNeeded(meals) {
    const db = DB.client;
    const user = await DB.currentUser();
    const { data: profile } = await db.from("profile").select("settings").eq("user_id", user.id).maybeSingle();
    const settings = (profile && profile.settings) || {};
    if (settings.staplesSeeded) return;

    const { data: existing } = await db.from("staples").select("slot");
    if (!existing || existing.length === 0) {
      const rows = SLOTS.map((slot) => {
        const meal = meals.find((m) => m.name === slot.starter);
        return { user_id: user.id, slot: slot.id, meal_id: meal ? meal.id : null };
      });
      const { error } = await db.from("staples").insert(rows);
      if (error) throw error;
    }
    await db.from("profile").upsert({ user_id: user.id, settings: { ...settings, staplesSeeded: true } });
  }

  async function loadWeek(monday) {
    const db = DB.client;
    const mealData = await Meals.load();
    await seedStaplesIfNeeded(mealData.meals);
    const [dinners, staples] = await Promise.all([
      db.from("plan_dinners").select("day, meal_id, eaten_at, choices").gte("day", isoDate(monday)).lte("day", isoDate(addDays(monday, 6))),
      db.from("staples").select("slot, meal_id"),
    ]);
    for (const res of [dinners, staples]) if (res.error) throw res.error;
    return {
      meals: mealData.meals,
      dinners: Object.fromEntries(dinners.data.map((d) => [d.day, d.meal_id])),
      eaten: Object.fromEntries(dinners.data.filter((d) => d.eaten_at).map((d) => [d.day, true])),
      choices: Object.fromEntries(dinners.data.map((d) => [d.day, d.choices || {}])),
      ingredients: mealData.ingredients,
      staples: Object.fromEntries(staples.data.map((s) => [s.slot, s.meal_id])),
    };
  }

  // ---------- Drawing the screen ----------
  const CHEVRON = '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

  async function render(screen) {
    const route = location.hash;
    const monday = mondayShown();
    if (!screen.querySelector(".week-nav")) screen.innerHTML = `<p class="loading">Loading…</p>`;

    let week;
    try {
      week = await loadWeek(monday);
    } catch (error) {
      if (location.hash !== route) return;
      const offline = /fetch|network/i.test(error.message || "");
      screen.innerHTML = `<div class="card empty"><h2>Couldn't load the week</h2>
        <p>${offline ? "No internet connection. Try again when you have signal." : escapeHtml(error.message)}</p></div>`;
      return;
    }
    if (location.hash !== route) return;

    const mealName = (id) => {
      const meal = week.meals.find((m) => m.id === id);
      return meal ? meal.name : "";
    };
    const today = isoDate(new Date());

    const dayRows = [...Array(7)]
      .map((_, i) => {
        const date = addDays(monday, i);
        const key = isoDate(date);
        const name = mealName(week.dinners[key]);
        const eaten = !!week.eaten[key];
        const tweaks = tweakText(week, week.dinners[key], week.choices[key]);
        // Once the day comes, a planned dinner can be ticked as had (takes it off the stock)
        const canEat = name && key <= today;
        return `<div class="day-wrap ${key === today ? "is-today" : ""} ${eaten ? "is-eaten" : ""}">
          <button class="list-row day-row" data-day="${key}">
            <span class="day-label"><strong>${date.toLocaleDateString("en-NZ", { weekday: "short" })}</strong>
              <small>${date.getDate()}</small></span>
            <span class="list-text">${name ? `<strong>${escapeHtml(name)}</strong>${tweaks ? `<small class="tweaks">${escapeHtml(tweaks)}</small>` : ""}${eaten ? "<small>Had it · taken off stock</small>" : ""}` : `<span class="muted">Pick dinner</span>`}</span>
            ${canEat ? "" : CHEVRON}</button>
          ${canEat ? `<button class="eat-btn" data-eat="${key}" aria-pressed="${eaten}" aria-label="${eaten ? "Undo: had" : "Had"} ${escapeHtml(name)}">
            <span class="tickbox" aria-hidden="true"></span></button>` : ""}
        </div>`;
      })
      .join("");

    const stapleRows = SLOTS.map((slot) => {
      const name = mealName(week.staples[slot.id]);
      return `<button class="list-row" data-slot="${slot.id}">
        <span class="list-text">${name ? `<strong>${escapeHtml(name)}</strong>` : `<span class="muted">None</span>`}
          <small>${slot.label} · ${slot.days}</small></span>
        ${CHEVRON}</button>`;
    }).join("");

    screen.innerHTML = `
      <div class="week-nav">
        <button class="icon-btn" id="prev-week" aria-label="Previous week">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <div class="week-title"><strong>${weekLabel(monday)}</strong><small>${rangeLabel(monday)}</small></div>
        <button class="icon-btn" id="next-week" aria-label="Next week">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
        </button>
      </div>
      <div class="section-label">Dinners</div>
      <div class="card list">${dayRows}</div>
      <div class="section-label">Staples</div>
      <div class="card list">${stapleRows}</div>
      <p class="hint">Tick a dinner once you've had it, and its ingredients come off the stock. Staples stay the same each week until you change them.</p>`;

    document.getElementById("prev-week").addEventListener("click", () => { weekOffset--; render(screen); });
    document.getElementById("next-week").addEventListener("click", () => { weekOffset++; render(screen); });

    // Tap a day: pick its dinner, or (once picked) tune it with add-ons
    screen.querySelectorAll("[data-day]").forEach((row) =>
      row.addEventListener("click", async () => {
        const day = row.dataset.day;
        const date = new Date(day + "T12:00:00");
        const dayName = date.toLocaleDateString("en-NZ", { weekday: "long", day: "numeric", month: "short" });
        const pickMeal = async () => {
          const choice = await pickFrom({
            title: `Dinner, ${dayName}`,
            options: week.meals.filter((m) => m.type === "dinner").map((m) => ({ id: m.id, label: m.name })),
            selected: week.dinners[day] || null,
            clearLabel: week.dinners[day] ? "No dinner planned" : "",
          });
          if (choice === undefined) return;
          // A new meal for the day starts as not had yet, with its usual ingredients
          const res = await saveQuiet(() =>
            DB.client.from("plan_dinners").upsert({ user_id: currentUserId, day, meal_id: choice, eaten_at: null, choices: {} })
          );
          if (!res) return;
          week.dinners[day] = choice;
          week.choices[day] = {};
          const meal = week.meals.find((m) => m.id === choice);
          // Straight on to the add-ons if the meal has any
          if (meal && meal.meal_ingredients.some((mi) => mi.optional)) await tune(meal);
          render(screen);
        };
        const tune = async (meal) => {
          const result = await dayPanel(week, meal, week.choices[day] || {}, dayName);
          if (result === "change") return pickMeal();
          if (!result) return;
          await save(screen, () => DB.client.from("plan_dinners").update({ choices: result }).eq("day", day));
        };
        if (!currentUserId) currentUserId = (await DB.currentUser()).id;
        const meal = week.meals.find((m) => m.id === week.dinners[day]);
        if (meal) await tune(meal);
        else await pickMeal();
      })
    );

    // Tap a staple to change it
    screen.querySelectorAll("[data-slot]").forEach((row) =>
      row.addEventListener("click", async () => {
        const slot = SLOTS.find((s) => s.id === row.dataset.slot);
        const choice = await pickFrom({
          title: slot.label,
          options: week.meals.filter((m) => m.type === slot.type).map((m) => ({ id: m.id, label: m.name })),
          selected: week.staples[slot.id] || null,
          clearLabel: "None",
        });
        if (choice === undefined) return;
        await save(screen, () =>
          DB.client.from("staples").upsert({ user_id: currentUserId, slot: slot.id, meal_id: choice })
        );
      })
    );
  }

  let currentUserId = null;

  // A short note of the day's changes, e.g. "+ Jalapeños · no Lettuce"
  function tweakText(week, mealId, choices) {
    const meal = week.meals.find((m) => m.id === mealId);
    if (!meal || !choices) return "";
    const name = (id) => (week.ingredients.find((i) => i.id === id) || {}).name;
    const parts = [];
    for (const mi of meal.meal_ingredients) {
      const on = choices[mi.ingredient_id] ?? !mi.optional;
      if (mi.optional && on) parts.push(`+ ${name(mi.ingredient_id)}`);
      if (!mi.optional && !on) parts.push(`no ${name(mi.ingredient_id)}`);
    }
    return parts.join(" · ");
  }

  // Slide-up panel for a planned dinner: add-ons and usual ingredients to switch on or off.
  // Resolves with the new choices, "change" to pick another meal, or null if closed.
  function dayPanel(week, meal, choices, dayName) {
    return new Promise((resolve) => {
      const name = (id) => (week.ingredients.find((i) => i.id === id) || {}).name || "";
      const state = {};
      meal.meal_ingredients.forEach((mi) => (state[mi.ingredient_id] = choices[mi.ingredient_id] ?? !mi.optional));
      const rowHtml = (mi) => `<button type="button" class="choice-row" data-ing="${mi.ingredient_id}" aria-pressed="${state[mi.ingredient_id]}">
          <span class="tickbox" aria-hidden="true"></span><span>${escapeHtml(name(mi.ingredient_id))}</span></button>`;
      const addOns = meal.meal_ingredients.filter((mi) => mi.optional);
      const usual = meal.meal_ingredients.filter((mi) => !mi.optional);
      const sheet = document.createElement("div");
      sheet.className = "sheet-backdrop";
      sheet.innerHTML = `
        <div class="sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(meal.name)}">
          <div class="sheet-handle"></div>
          <h2>${escapeHtml(meal.name)}<small class="muted" style="display:block;font-size:0.85rem;font-weight:400">${escapeHtml(dayName)}</small></h2>
          <div class="choice-list">
            ${addOns.length ? `<div class="choice-label">Add-ons</div>${addOns.map(rowHtml).join("")}` : ""}
            ${usual.length ? `<div class="choice-label">Usual ingredients (untick to leave off)</div>${usual.map(rowHtml).join("")}` : ""}
          </div>
          <button type="button" class="btn btn-primary" data-act="done">Done</button>
          <button type="button" class="btn btn-soft top-gap" data-act="change">Change meal</button>
        </div>`;
      function close(value) {
        sheet.classList.remove("open");
        setTimeout(() => sheet.remove(), 200);
        resolve(value);
      }
      sheet.querySelectorAll(".choice-row").forEach((btn) =>
        btn.addEventListener("click", () => {
          const id = btn.dataset.ing;
          state[id] = !state[id];
          btn.setAttribute("aria-pressed", state[id]);
        })
      );
      sheet.querySelector('[data-act="done"]').addEventListener("click", () => {
        // Only keep what differs from the meal's normal setup
        const out = {};
        meal.meal_ingredients.forEach((mi) => {
          if (state[mi.ingredient_id] !== !mi.optional) out[mi.ingredient_id] = state[mi.ingredient_id];
        });
        close(out);
      });
      sheet.querySelector('[data-act="change"]').addEventListener("click", () => close("change"));
      sheet.addEventListener("click", (e) => e.target === sheet && close(null));
      document.body.appendChild(sheet);
      requestAnimationFrame(() => sheet.classList.add("open"));
    });
  }

  // Saves without redrawing; returns true if it worked
  async function saveQuiet(write) {
    const { error } = await write();
    if (error) {
      alert(/fetch|network/i.test(error.message || "") ? "No internet connection, so that wasn't saved." : `Couldn't save: ${error.message}`);
      return false;
    }
    return true;
  }

  async function save(screen, write) {
    if (!currentUserId) currentUserId = (await DB.currentUser()).id;
    const { error } = await write();
    if (error) {
      alert(/fetch|network/i.test(error.message || "")
        ? "No internet connection, so that wasn't saved."
        : `Couldn't save: ${error.message}`);
      return;
    }
    render(screen);
  }

  return { render, SLOTS, isoDate, addDays, defaultMonday };
})();

// Plug the Week screen into the Week tab
SECTIONS.find((s) => s.id === "week").render = (screen) => Week.render(screen);
