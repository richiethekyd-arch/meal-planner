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
      db.from("plan_dinners").select("day, meal_id, eaten_at").gte("day", isoDate(monday)).lte("day", isoDate(addDays(monday, 6))),
      db.from("staples").select("slot, meal_id"),
    ]);
    for (const res of [dinners, staples]) if (res.error) throw res.error;
    return {
      meals: mealData.meals,
      dinners: Object.fromEntries(dinners.data.map((d) => [d.day, d.meal_id])),
      eaten: Object.fromEntries(dinners.data.filter((d) => d.eaten_at).map((d) => [d.day, true])),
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
        // Once the day comes, a planned dinner can be ticked as had (takes it off the stock)
        const canEat = name && key <= today;
        return `<div class="day-wrap ${key === today ? "is-today" : ""} ${eaten ? "is-eaten" : ""}">
          <button class="list-row day-row" data-day="${key}">
            <span class="day-label"><strong>${date.toLocaleDateString("en-NZ", { weekday: "short" })}</strong>
              <small>${date.getDate()}</small></span>
            <span class="list-text">${name ? `<strong>${escapeHtml(name)}</strong>${eaten ? "<small>Had it · taken off stock</small>" : ""}` : `<span class="muted">Pick dinner</span>`}</span>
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

    // Tap a day to pick its dinner
    screen.querySelectorAll("[data-day]").forEach((row) =>
      row.addEventListener("click", async () => {
        const day = row.dataset.day;
        const date = new Date(day + "T12:00:00");
        const choice = await pickFrom({
          title: `Dinner, ${date.toLocaleDateString("en-NZ", { weekday: "long", day: "numeric", month: "short" })}`,
          options: week.meals.filter((m) => m.type === "dinner").map((m) => ({ id: m.id, label: m.name })),
          selected: week.dinners[day] || null,
          clearLabel: week.dinners[day] ? "No dinner planned" : "",
        });
        if (choice === undefined) return;
        await save(screen, () =>
          // A new meal for the day starts as not had yet
          DB.client.from("plan_dinners").upsert({ user_id: currentUserId, day, meal_id: choice, eaten_at: null })
        );
      })
    );

    // Tick a dinner as had (or untick it)
    screen.querySelectorAll("[data-eat]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const day = btn.dataset.eat;
        const nowEaten = !week.eaten[day];
        btn.setAttribute("aria-pressed", nowEaten);
        btn.closest(".day-wrap").classList.toggle("is-eaten", nowEaten);
        await save(screen, () =>
          DB.client
            .from("plan_dinners")
            .update({ eaten_at: nowEaten ? new Date().toISOString() : null })
            .eq("day", day)
        );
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
