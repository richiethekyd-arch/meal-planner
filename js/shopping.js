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
      DB.client.from("plan_dinners").select("day, meal_id, choices").gte("day", week).lte("day", sunday),
      DB.client.from("staples").select("slot, meal_id"),
      DB.client.from("shopping_ticks").select("ingredient_id, amount").eq("week", week),
      DB.client.from("shopping_extras").select("id, name, shop_id, ticked").eq("week", week).order("created_at"),
    ]);
    for (const res of [dinners, staples, ticks, extras]) if (res.error) throw res.error;

    // Every meal eaten this week: each dinner once (with that day's add-ons),
    // each staple as many times as it's eaten
    const servings = []; // { meal, count, choices }
    dinners.data.forEach((row) => {
      const meal = d.meals.find((m) => m.id === row.meal_id);
      if (meal) servings.push({ meal, count: 1, choices: row.choices || {} });
    });
    staples.data.forEach((row) => {
      const slot = Week.SLOTS.find((s) => s.id === row.slot);
      const meal = d.meals.find((m) => m.id === row.meal_id);
      if (slot && meal) servings.push({ meal, count: slot.times, choices: {} });
    });

    // Add up every ingredient across those meals (add-ons only when chosen)
    const needed = new Map(); // ingredient id -> { total, unknown, meals }
    for (const { meal, count, choices } of servings) {
      for (const mi of meal.meal_ingredients) {
        const on = choices[mi.ingredient_id] ?? !mi.optional;
        if (!on) continue;
        const entry = needed.get(mi.ingredient_id) || { total: 0, unknown: false, meals: new Set() };
        if (mi.quantity === null || mi.quantity === undefined) entry.unknown = true;
        else entry.total += Number(mi.quantity) * count;
        entry.meals.add(meal.name);
        needed.set(mi.ingredient_id, entry);
      }
    }

    // "Keep at least" levels (e.g. 4 rolls of toilet paper): on top of what meals need
    for (const ing of d.ingredients) {
      const keep = Number(ing.keep_at_least);
      if (!ing.storage || !keep) continue;
      const entry = needed.get(ing.id) || { total: 0, unknown: false, meals: new Set() };
      entry.total += keep;
      entry.keep = keep;
      needed.set(ing.id, entry);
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
        keep: entry.keep || 0,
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
      // How much went into stock for each ticked item
      bought: Object.fromEntries(ticks.data.map((t) => [t.ingredient_id, t.amount])),
      planned: servings.length > 0,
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
      if (op.ticked) {
        list.ticked.push(op.ingredient_id);
        list.bought[op.ingredient_id] = op.amount ?? null;
      }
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
    return `≈ ${packs} ${name}${packs > 1 ? "s" : ""} of ${size}`;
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
                i.keep ? `keeping ${num(i.keep)} spare` : "",
                packHint(i),
              ].filter(Boolean);
              const isTicked = ticked.has(i.id);
              const got = (list.bought || {})[i.id];
              const gotText = got === null || got === undefined ? "" : `${num(got)}${i.unit ? " " + i.unit : ""}`;
              return `<div class="extra-wrap ${isTicked ? "is-ticked" : ""}">
                <button class="list-row shop-item" data-id="${i.id}" aria-pressed="${isTicked}">
                  <span class="tickbox" aria-hidden="true"></span>
                  <span class="list-text"><strong>${escapeHtml(i.name)}</strong>${notes.length ? `<small>${escapeHtml(notes.join(" · "))}</small>` : ""}</span>
                  ${isTicked ? "" : `<span class="stock-value">${amount ? `<small>need</small> ${escapeHtml(amount)}` : ""}</span>`}
                </button>
                ${isTicked ? `<button class="bought-btn" data-bought="${i.id}" aria-label="Change how much ${escapeHtml(i.name)} you bought">
                  <small>bought</small><strong>${gotText ? escapeHtml(gotText) : "how much?"}</strong></button>` : ""}
              </div>`;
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
    screen.querySelectorAll(".bought-btn").forEach((btn) =>
      btn.addEventListener("click", () => changeBought(screen, list, btn.dataset.bought))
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

    const item = list.toBuy.find((i) => i.id === ingredientId);
    const amount = item ? boughtAmount(item) : null;
    list.bought = { ...(list.bought || {}), [ingredientId]: nowTicked ? amount : undefined };
    writeLocal(CACHE_KEY, list);
    draw(screen, list, currentNote);
    sendTick(list, ingredientId, nowTicked, amount);
  }

  function sendTick(list, ingredientId, ticked, amount) {
    const op = { week: list.week, user_id: list.user_id, ingredient_id: ingredientId, ticked, amount };
    queue(op, (p) => !p.extra && p.week === op.week && p.ingredient_id === op.ingredient_id);
  }

  // Change how much was bought (e.g. a 2 L milk instead of 1 L), so stock goes up by the right amount
  function changeBought(screen, list, ingredientId) {
    const item = list.toBuy.find((i) => i.id === ingredientId);
    if (!item) return;
    const now = (list.bought || {})[ingredientId];
    const packs = item.pack_size
      ? [1, 2, 3].map((n) => +(n * item.pack_size).toFixed(2))
      : [];
    const sheet = document.createElement("div");
    sheet.className = "sheet-backdrop";
    sheet.innerHTML = `
      <form class="sheet" novalidate>
        <div class="sheet-handle"></div>
        <h2>How much ${escapeHtml(item.name)} did you buy?</h2>
        ${packs.length ? `<div class="segmented quick-amounts">${packs
          .map((p, n) => `<button type="button" data-amount="${p}">${n + 1} ${escapeHtml(item.pack_name || "pack")}${n ? "s" : ""}</button>`)
          .join("")}</div>` : ""}
        <label class="field"><span>Amount${item.unit ? ` (${escapeHtml(item.unit)})` : ""}</span>
          <input name="amount" inputmode="decimal" value="${now === null || now === undefined ? "" : num(now)}" placeholder="e.g. ${item.amount ?? 1}"></label>
        <p class="hint">This is added to your stock. Needed for the plan: ${escapeHtml(amountText(item) || "not set")}.</p>
        <p class="error" role="alert"></p>
        <button type="submit" class="btn btn-primary">Save</button>
        <button type="button" class="btn btn-quiet top-gap sheet-cancel">Cancel</button>
      </form>`;
    const form = sheet.querySelector("form");
    const close = () => {
      sheet.classList.remove("open");
      setTimeout(() => sheet.remove(), 200);
    };
    sheet.querySelectorAll("[data-amount]").forEach((b) =>
      b.addEventListener("click", () => (form.amount.value = b.dataset.amount))
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = form.amount.value.trim().replace(",", ".");
      if (text && (isNaN(Number(text)) || Number(text) < 0)) {
        form.querySelector(".error").textContent = "That needs to be a number, like 2 or 500.";
        return;
      }
      const amount = text === "" ? null : Number(text);
      list.bought = { ...(list.bought || {}), [ingredientId]: amount };
      writeLocal(CACHE_KEY, list);
      close();
      draw(screen, list, currentNote);
      sendTick(list, ingredientId, true, amount);
    });
    form.querySelector(".sheet-cancel").addEventListener("click", close);
    sheet.addEventListener("click", (e) => e.target === sheet && close());
    document.body.appendChild(sheet);
    requestAnimationFrame(() => sheet.classList.add("open"));
    setTimeout(() => form.amount.select(), 250);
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
    KeepAwake.start(); // keep the phone awake while shopping (see Settings)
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
