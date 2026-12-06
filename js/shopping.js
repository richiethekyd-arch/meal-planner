// shopping.js
// The Shopping tab. The list is worked out from:
//   the week's dinners (each meal's amounts are for one cook of it)
//   + the staples (each staple's amounts are for one serving, times how often it's eaten)
//   − what the latest stock take says you have.
// It's grouped by shop, and items can be ticked off.
// A copy is kept on the device so it still works with poor signal in a shop.

const Shopping = (() => {
  const CACHE_KEY = "shopping-list";
  const PENDING_KEY = "shopping-pending";

  // ---------- Device copy (works offline) ----------
  function readLocal(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch (e) {
      return fallback;
    }
  }
  function writeLocal(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }

  // Ticks made without signal wait here until they can be sent
  async function sendPending() {
    const pending = readLocal(PENDING_KEY, []);
    if (!pending.length) return;
    const left = [];
    for (const op of pending) {
      const res = op.ticked
        ? await DB.client.from("shopping_ticks").upsert({ user_id: op.user_id, week: op.week, ingredient_id: op.ingredient_id })
        : await DB.client.from("shopping_ticks").delete().eq("week", op.week).eq("ingredient_id", op.ingredient_id);
      if (res.error) left.push(op);
    }
    writeLocal(PENDING_KEY, left);
  }

  // ---------- Working out the list ----------
  async function build() {
    const monday = Week.defaultMonday();
    const week = Week.isoDate(monday);
    const sunday = Week.isoDate(Week.addDays(monday, 6));

    await sendPending().catch(() => {});
    const d = await Pantry.load();
    const [dinners, staples, ticks] = await Promise.all([
      DB.client.from("plan_dinners").select("day, meal_id").gte("day", week).lte("day", sunday),
      DB.client.from("staples").select("slot, meal_id"),
      DB.client.from("shopping_ticks").select("ingredient_id").eq("week", week),
    ]);
    for (const res of [dinners, staples, ticks]) if (res.error) throw res.error;

    // How many times each meal is eaten this week
    const times = new Map();
    const add = (mealId, n) => mealId && times.set(mealId, (times.get(mealId) || 0) + n);
    dinners.data.forEach((row) => add(row.meal_id, 1));
    staples.data.forEach((row) => {
      const slot = Week.SLOTS.find((s) => s.id === row.slot);
      if (slot) add(row.meal_id, slot.times);
    });

    // Add up every ingredient across those meals
    const needed = new Map(); // ingredient id -> { total, unknown, meals }
    for (const [mealId, count] of times) {
      const meal = d.meals.find((m) => m.id === mealId);
      if (!meal) continue;
      for (const mi of meal.meal_ingredients) {
        const entry = needed.get(mi.ingredient_id) || { total: 0, unknown: false, meals: new Set() };
        if (mi.quantity === null || mi.quantity === undefined) entry.unknown = true;
        else entry.total += Number(mi.quantity) * count;
        entry.meals.add(meal.name);
        needed.set(mi.ingredient_id, entry);
      }
    }

    // Take off what's in stock
    const toBuy = [];
    const inStock = [];
    for (const [id, entry] of needed) {
      const ing = d.ingredients.find((i) => i.id === id);
      if (!ing) continue;
      const have = d.stock[id] ? Number(d.stock[id].quantity) : 0;
      const item = {
        id,
        name: ing.name,
        unit: ing.unit,
        shop_id: ing.shop_id || null,
        meals: [...entry.meals],
        have,
      };
      if (entry.unknown && entry.total === 0) {
        // No amounts set in the meals: buy it unless you have some
        item.amount = null;
        (have > 0 ? inStock : toBuy).push(item);
      } else {
        const short = +(entry.total - have).toFixed(2);
        item.amount = short;
        item.unknownExtra = entry.unknown; // some meals didn't say how much
        (short > 0 ? toBuy : inStock).push(item);
      }
    }
    const byName = (a, b) => a.name.localeCompare(b.name);
    toBuy.sort(byName);
    inStock.sort(byName);

    const user = await DB.currentUser();
    const list = {
      week,
      user_id: user.id,
      shops: d.shops.map((s) => ({ id: s.id, name: s.name })),
      toBuy,
      inStock,
      ticked: ticks.data.map((t) => t.ingredient_id),
      planned: times.size > 0,
      savedAt: new Date().toISOString(),
    };
    // Keep any ticks still waiting to be sent
    readLocal(PENDING_KEY, []).forEach((op) => {
      if (op.week !== week) return;
      list.ticked = list.ticked.filter((x) => x !== op.ingredient_id);
      if (op.ticked) list.ticked.push(op.ingredient_id);
    });
    writeLocal(CACHE_KEY, list);
    return list;
  }

  // ---------- Drawing ----------
  function amountText(item) {
    if (item.amount === null) return "";
    const n = item.amount;
    const shown = Number.isInteger(n) ? String(n) : String(+n.toFixed(2));
    return item.unit ? `${shown} ${item.unit}` : shown;
  }

  function draw(screen, list, offlineNote) {
    const ticked = new Set(list.ticked);
    const shopOrder = [...list.shops, { id: null, name: "No shop" }];
    const total = list.toBuy.length;
    const done = list.toBuy.filter((i) => ticked.has(i.id)).length;

    const groups = shopOrder
      .map((shop) => {
        const items = list.toBuy.filter((i) => i.shop_id === shop.id);
        if (!items.length) return "";
        const shopDone = items.filter((i) => ticked.has(i.id)).length;
        return `<div class="section-label shop-label"><span>${escapeHtml(shop.name)}</span>
            <span>${shopDone} of ${items.length}</span></div>
          <div class="card list">${items
            .map((i) => {
              const amount = amountText(i);
              const note = i.amount === null
                ? "amount not set in meals"
                : i.unknownExtra ? "plus some with no amount set" : i.have > 0 ? `have ${+i.have.toFixed(2)}` : "";
              return `<button class="list-row shop-item ${ticked.has(i.id) ? "is-ticked" : ""}" data-id="${i.id}" aria-pressed="${ticked.has(i.id)}">
                <span class="tickbox" aria-hidden="true"></span>
                <span class="list-text"><strong>${escapeHtml(i.name)}</strong>${note ? `<small>${escapeHtml(note)}</small>` : ""}</span>
                <span class="stock-value">${escapeHtml(amount)}</span>
              </button>`;
            })
            .join("")}</div>`;
      })
      .join("");

    const monday = new Date(list.week + "T12:00:00");
    const range = `${monday.toLocaleDateString("en-NZ", { day: "numeric", month: "short" })} – ${Week.addDays(monday, 6).toLocaleDateString("en-NZ", { day: "numeric", month: "short" })}`;

    screen.innerHTML = `
      <div class="card shop-summary">
        <div><strong>Week of ${range}</strong>
          <small>${total ? `${done} of ${total} ticked` : ""}</small></div>
        <div class="progress"><span style="width:${total ? Math.round((done / total) * 100) : 0}%"></span></div>
      </div>
      ${offlineNote ? `<p class="hint offline-note">${offlineNote}</p>` : ""}
      ${
        !list.planned
          ? `<div class="card empty"><h2>Nothing planned yet</h2><p>Pick dinners on the Week tab and the list will build itself.</p></div>`
          : groups || `<div class="card empty"><h2>Nothing to buy</h2><p>You have everything for this week's meals.</p></div>`
      }
      ${
        list.inStock.length
          ? `<details class="card in-stock"><summary>Already in stock (${list.inStock.length})</summary>
              ${list.inStock
                .map((i) => `<div class="ing-row"><span>${escapeHtml(i.name)}</span><span class="muted">have ${+i.have.toFixed(2)}${i.unit ? " " + escapeHtml(i.unit) : ""}</span></div>`)
                .join("")}</details>`
          : ""
      }`;

    screen.querySelectorAll(".shop-item").forEach((row) =>
      row.addEventListener("click", () => toggle(screen, list, row.dataset.id))
    );
  }

  // Tick or untick: show it straight away, save on the device, then send it
  async function toggle(screen, list, ingredientId) {
    const nowTicked = !list.ticked.includes(ingredientId);
    list.ticked = nowTicked ? [...list.ticked, ingredientId] : list.ticked.filter((x) => x !== ingredientId);
    writeLocal(CACHE_KEY, list);
    draw(screen, list, currentNote);

    const op = { week: list.week, user_id: list.user_id, ingredient_id: ingredientId, ticked: nowTicked };
    const pending = readLocal(PENDING_KEY, []).filter((p) => !(p.week === op.week && p.ingredient_id === op.ingredient_id));
    writeLocal(PENDING_KEY, [...pending, op]);
    try {
      await sendPending();
    } catch (e) {
      // No signal: it stays waiting and is sent next time the list loads
    }
  }

  let currentNote = "";

  async function render(screen) {
    const route = location.hash;
    const cached = readLocal(CACHE_KEY, null);
    const week = Week.isoDate(Week.defaultMonday());
    // Show the saved copy straight away while the fresh list loads
    if (cached && cached.week === week) {
      currentNote = "";
      draw(screen, cached, "");
    } else {
      screen.innerHTML = `<p class="loading">Working out your list…</p>`;
    }
    try {
      const list = await build();
      if (location.hash !== route) return;
      currentNote = "";
      draw(screen, list, "");
    } catch (error) {
      if (location.hash !== route) return;
      const offline = /fetch|network/i.test(error.message || "");
      if (cached && cached.week === week) {
        const saved = new Date(cached.savedAt).toLocaleString("en-NZ", { weekday: "short", hour: "numeric", minute: "2-digit" });
        currentNote = offline
          ? `No signal. Showing the list as of ${saved}. Ticks are saved and will sync later.`
          : `Couldn't refresh the list (${escapeHtml(error.message)}). Showing the copy from ${saved}.`;
        draw(screen, cached, currentNote);
      } else {
        screen.innerHTML = `<div class="card empty"><h2>Couldn't build the list</h2>
          <p>${offline ? "No internet connection. Try again when you have signal." : escapeHtml(error.message)}</p></div>`;
      }
    }
  }

  return { render };
})();

// Plug the Shopping screen into the Shopping tab
SECTIONS.find((s) => s.id === "shopping").render = (screen) => Shopping.render(screen);
