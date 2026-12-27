// shopping.js
// The Shopping tab. The list is worked out from:
//   the week's dinners (each meal's amounts are for one cook of it)
//   + the staples (each staple's amounts are for one serving, times how often it's eaten)
//   − what the last count says you have (stock take, or an amount changed by hand).
// It's grouped by shop, and items can be ticked off. Ticking an item adds what
// you bought to the stock (the usual pack if one is set, otherwise the amount needed).
// One-off items (e.g. dishwashing liquid) can be added for the week.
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
      let res;
      if (op.extra) {
        res = await DB.client.from("shopping_extras").update({ ticked: op.ticked }).eq("id", op.extra);
      } else if (op.ticked) {
        // Delete first so the "bought at" time is fresh, then add the tick
        await DB.client.from("shopping_ticks").delete().eq("week", op.week).eq("ingredient_id", op.ingredient_id);
        res = await DB.client
          .from("shopping_ticks")
          .insert({ user_id: op.user_id, week: op.week, ingredient_id: op.ingredient_id, amount: op.amount ?? null });
      } else {
        res = await DB.client.from("shopping_ticks").delete().eq("week", op.week).eq("ingredient_id", op.ingredient_id);
      }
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
    const [dinners, staples, ticks, extras] = await Promise.all([
      DB.client.from("plan_dinners").select("day, meal_id").gte("day", week).lte("day", sunday),
      DB.client.from("staples").select("slot, meal_id"),
      DB.client.from("shopping_ticks").select("ingredient_id").eq("week", week),
      DB.client.from("shopping_extras").select("id, name, shop_id, ticked").eq("week", week).order("created_at"),
    ]);
    for (const res of [dinners, staples, ticks, extras]) if (res.error) throw res.error;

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

    // Take off what's in stock. Uses the last count (not the live amount),
    // so the list stays put while you shop and eat through the week.
    const toBuy = [];
    const inStock = [];
    for (const [id, entry] of needed) {
      const ing = d.ingredients.find((i) => i.id === id);
      if (!ing) continue;
      const s = d.stock[id];
      const have = s ? Number(s.counted ?? s.quantity) : 0;
      const item = {
        id,
        name: ing.name,
        unit: ing.unit,
        shop_id: ing.shop_id || null,
        pack_size: ing.pack_size ? Number(ing.pack_size) : null,
        pack_name: ing.pack_name || "",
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
      extras: extras.data,
      ticked: ticks.data.map((t) => t.ingredient_id),
      planned: times.size > 0,
      savedAt: new Date().toISOString(),
    };
    // Keep any ticks still waiting to be sent
    readLocal(PENDING_KEY, []).forEach((op) => {
      if (op.extra) {
        const x = list.extras.find((e) => e.id === op.extra);
        if (x) x.ticked = op.ticked;
        return;
      }
      if (op.week !== week) return;
      list.ticked = list.ticked.filter((x) => x !== op.ingredient_id);
      if (op.ticked) list.ticked.push(op.ingredient_id);
    });
    writeLocal(CACHE_KEY, list);
    return list;
  }

  // ---------- Amounts and pack hints ----------
  const num = (n) => (Number.isInteger(n) ? String(n) : String(+Number(n).toFixed(2)));
  function amountText(item) {
    if (item.amount === null) return "";
    return item.unit ? `${num(item.amount)} ${item.unit}` : num(item.amount);
  }
  function packsFor(item) {
    if (!item.pack_size || item.amount === null) return null;
    return Math.ceil(item.amount / item.pack_size - 1e-9);
  }
  function packHint(item) {
    const packs = packsFor(item);
    if (!packs) return "";
    const name = item.pack_name || "pack";
    const size = `${num(item.pack_size)}${item.unit ? " " + item.unit : ""}`;
    return `usually ${size} ${name} → ${packs} ${name}${packs > 1 ? "s" : ""}`;
  }
  // What goes into stock when ticked: whole usual packs if set, otherwise the amount needed
  function boughtAmount(item) {
    if (item.amount === null) return null;
    const packs = packsFor(item);
    return packs ? +(packs * item.pack_size).toFixed(2) : item.amount;
  }

  // ---------- Sharing (to paste into Woolworths, Pak'nSave, Notes or a message) ----------
  function listText(list, shopId) {
    const ticked = new Set(list.ticked);
    const shops = [...list.shops, { id: null, name: "No shop" }].filter((s) => shopId === undefined || s.id === shopId);
    return shops
      .map((shop) => {
        const lines = [
          ...list.toBuy
            .filter((i) => i.shop_id === shop.id && !ticked.has(i.id))
            .map((i) => {
              const packs = packsFor(i);
              const amount = amountText(i);
              return `- ${i.name}${amount ? `: ${amount}` : ""}${packs ? ` (${packs} × ${num(i.pack_size)}${i.unit ? " " + i.unit : ""})` : ""}`;
            }),
          ...(list.extras || []).filter((x) => (x.shop_id || null) === shop.id && !x.ticked).map((x) => `- ${x.name}`),
        ];
        return lines.length ? `${shop.name}\n${lines.join("\n")}` : "";
      })
      .filter(Boolean)
      .join("\n\n");
  }

  async function share(text, title) {
    if (!text) return alert("Nothing left to buy on this list.");
    if (navigator.share) {
      try {
        await navigator.share({ title, text });
        return;
      } catch (e) {
        if (e.name === "AbortError") return; // closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      alert("Copied. Paste it into the shop's website, Notes or a message.");
    } catch (e) {
      prompt("Copy this list:", text);
    }
  }

  // ---------- Drawing ----------
  const SHARE_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';

  function draw(screen, list, offlineNote) {
    const ticked = new Set(list.ticked);
    const extras = list.extras || [];
    const shopOrder = [...list.shops, { id: null, name: "No shop" }];
    const total = list.toBuy.length + extras.length;
    const done = list.toBuy.filter((i) => ticked.has(i.id)).length + extras.filter((x) => x.ticked).length;

    const groups = shopOrder
      .map((shop) => {
        const items = list.toBuy.filter((i) => i.shop_id === shop.id);
        const mine = extras.filter((x) => (x.shop_id || null) === shop.id);
        if (!items.length && !mine.length) return "";
        const shopDone = items.filter((i) => ticked.has(i.id)).length + mine.filter((x) => x.ticked).length;
        return `<div class="section-label shop-label"><span>${escapeHtml(shop.name)}</span>
            <span class="shop-label-right">${shopDone} of ${items.length + mine.length}
              <button class="icon-btn small share-shop" data-shop="${shop.id || ""}" aria-label="Share the ${escapeHtml(shop.name)} list">${SHARE_ICON}</button></span></div>
          <div class="card list">${items
            .map((i) => {
              const amount = amountText(i);
              const notes = [
                i.amount === null ? "amount not set in meals" : i.unknownExtra ? "plus some with no amount set" : i.have > 0 ? `have ${num(i.have)}` : "",
                packHint(i),
              ].filter(Boolean);
              return `<button class="list-row shop-item ${ticked.has(i.id) ? "is-ticked" : ""}" data-id="${i.id}" aria-pressed="${ticked.has(i.id)}">
                <span class="tickbox" aria-hidden="true"></span>
                <span class="list-text"><strong>${escapeHtml(i.name)}</strong>${notes.length ? `<small>${escapeHtml(notes.join(" · "))}</small>` : ""}</span>
                <span class="stock-value">${amount ? `<small>need</small> ${escapeHtml(amount)}` : ""}</span>
              </button>`;
            })
            .join("")}${mine
            .map(
              (x) => `<div class="extra-wrap ${x.ticked ? "is-ticked" : ""}">
                <button class="list-row shop-extra" data-extra="${x.id}" aria-pressed="${x.ticked}">
                  <span class="tickbox" aria-hidden="true"></span>
                  <span class="list-text"><strong>${escapeHtml(x.name)}</strong><small>one-off</small></span>
                </button>
                <button class="icon-btn remove-extra" data-remove="${x.id}" aria-label="Remove ${escapeHtml(x.name)}">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
                </button>
              </div>`
            )
            .join("")}</div>`;
      })
      .join("");

    const monday = new Date(list.week + "T12:00:00");
    const range = `${monday.toLocaleDateString("en-NZ", { day: "numeric", month: "short" })} – ${Week.addDays(monday, 6).toLocaleDateString("en-NZ", { day: "numeric", month: "short" })}`;
    const nothing = !list.planned && !extras.length;

    screen.innerHTML = `
      <div class="card shop-summary">
        <div><strong>Week of ${range}</strong>
          <small>${total ? `${done} of ${total} ticked` : ""}</small></div>
        <div class="progress"><span style="width:${total ? Math.round((done / total) * 100) : 0}%"></span></div>
        ${total ? `<button class="btn btn-soft share-all">${SHARE_ICON}<span>Share or copy the list</span></button>` : ""}
      </div>
      ${offlineNote ? `<p class="hint offline-note">${offlineNote}</p>` : ""}
      ${
        nothing
          ? `<div class="card empty"><h2>Nothing planned yet</h2><p>Pick dinners on the Week tab and the list will build itself.</p></div>`
          : groups || `<div class="card empty"><h2>Nothing to buy</h2><p>You have everything for this week's meals.</p></div>`
      }
      <button class="btn btn-soft top-gap" id="add-extra">+ Add a one-off item</button>
      ${
        list.inStock.length
          ? `<details class="card in-stock"><summary>Already in stock (${list.inStock.length})</summary>
              ${list.inStock
                .map((i) => `<div class="ing-row"><span>${escapeHtml(i.name)}</span><span class="muted">have ${num(i.have)}${i.unit ? " " + escapeHtml(i.unit) : ""}</span></div>`)
                .join("")}</details>`
          : ""
      }
      <p class="hint">Ticking an item adds it to your stock (the usual pack if one is set).</p>`;

    screen.querySelectorAll(".shop-item").forEach((row) =>
      row.addEventListener("click", () => toggle(screen, list, row.dataset.id))
    );
    screen.querySelectorAll(".shop-extra").forEach((row) =>
      row.addEventListener("click", () => toggleExtra(screen, list, row.dataset.extra))
    );
    screen.querySelectorAll(".remove-extra").forEach((btn) =>
      btn.addEventListener("click", () => removeExtra(screen, list, btn.dataset.remove))
    );
    const shareAll = screen.querySelector(".share-all");
    if (shareAll) shareAll.addEventListener("click", () => share(listText(list), "Shopping list"));
    screen.querySelectorAll(".share-shop").forEach((btn) =>
      btn.addEventListener("click", () => {
        const shop = shopOrder.find((s) => (s.id || "") === btn.dataset.shop);
        share(listText(list, shop.id), `${shop.name} list`);
      })
    );
    document.getElementById("add-extra").addEventListener("click", () => addExtra(screen, list));
  }

  // Tick or untick: show it straight away, save on the device, then send it
  async function toggle(screen, list, ingredientId) {
    const nowTicked = !list.ticked.includes(ingredientId);
    list.ticked = nowTicked ? [...list.ticked, ingredientId] : list.ticked.filter((x) => x !== ingredientId);
    writeLocal(CACHE_KEY, list);
    draw(screen, list, currentNote);

    const item = list.toBuy.find((i) => i.id === ingredientId);
    const op = {
      week: list.week,
      user_id: list.user_id,
      ingredient_id: ingredientId,
      ticked: nowTicked,
      amount: item ? boughtAmount(item) : null,
    };
    queue(op, (p) => !p.extra && p.week === op.week && p.ingredient_id === op.ingredient_id);
  }

  async function toggleExtra(screen, list, id) {
    const x = list.extras.find((e) => e.id === id);
    if (!x) return;
    x.ticked = !x.ticked;
    writeLocal(CACHE_KEY, list);
    draw(screen, list, currentNote);
    queue({ extra: id, ticked: x.ticked }, (p) => p.extra === id);
  }

  async function queue(op, sameAs) {
    const pending = readLocal(PENDING_KEY, []).filter((p) => !sameAs(p));
    writeLocal(PENDING_KEY, [...pending, op]);
    try {
      await sendPending();
    } catch (e) {
      // No signal: it stays waiting and is sent next time the list loads
    }
  }

  async function removeExtra(screen, list, id) {
    const { error } = await DB.client.from("shopping_extras").delete().eq("id", id);
    if (error) return alert(/fetch|network/i.test(error.message || "") ? "No signal, so it wasn't removed. Try again in a moment." : error.message);
    list.extras = list.extras.filter((x) => x.id !== id);
    writeLocal(CACHE_KEY, list);
    draw(screen, list, currentNote);
  }

  // A panel that slides up to add a one-off item
  function addExtra(screen, list) {
    const sheet = document.createElement("div");
    sheet.className = "sheet-backdrop";
    sheet.innerHTML = `
      <form class="sheet" novalidate>
        <div class="sheet-handle"></div>
        <h2>Add a one-off item</h2>
        <label class="field"><span>What</span>
          <input name="name" placeholder="e.g. Dishwashing liquid" autocomplete="off"></label>
        <label class="field"><span>Shop</span>
          <select name="shop">${list.shops.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}<option value="">No shop</option></select></label>
        <p class="hint">Just for this week's list. For something you buy often, add it to a meal or the pantry instead.</p>
        <p class="error" role="alert"></p>
        <button type="submit" class="btn btn-primary">Add</button>
        <button type="button" class="btn btn-quiet top-gap sheet-cancel">Cancel</button>
      </form>`;
    const form = sheet.querySelector("form");
    const close = () => {
      sheet.classList.remove("open");
      setTimeout(() => sheet.remove(), 200);
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = form.name.value.trim();
      if (!name) return form.name.focus();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      const { data, error } = await DB.client
        .from("shopping_extras")
        .insert({ week: list.week, name, shop_id: form.shop.value || null })
        .select()
        .single();
      if (error) {
        button.disabled = false;
        form.querySelector(".error").textContent = /fetch|network/i.test(error.message || "")
          ? "No signal, so it wasn't added. Try again in a moment."
          : error.message;
        return;
      }
      list.extras = [...(list.extras || []), data];
      writeLocal(CACHE_KEY, list);
      close();
      draw(screen, list, currentNote);
    });
    form.querySelector(".sheet-cancel").addEventListener("click", close);
    sheet.addEventListener("click", (e) => e.target === sheet && close());
    document.body.appendChild(sheet);
    requestAnimationFrame(() => sheet.classList.add("open"));
    setTimeout(() => form.name.focus(), 250);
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
