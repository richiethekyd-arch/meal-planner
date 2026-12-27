// pantry.js
// The Pantry tab: what's in the pantry, fridge, freezer and household cupboard,
// a page for each item, adding items, and the quick Sunday stock take.
// Amounts shown are "almost live": the last count, plus what was ticked off the
// shopping list since, minus dinners ticked as had since (worked out by the database).

const Pantry = (() => {
  const PLACES = [
    { id: "pantry", label: "Pantry" },
    { id: "fridge", label: "Fridge" },
    { id: "freezer", label: "Freezer" },
    { id: "household", label: "Household supplies", short: "Household" }, // not food: toilet paper, soap...
  ];

  // Best guesses for where the starting ingredients live (easy to change on each item)
  const STARTER_PLACES = {
    fridge: ["Greek yoghurt", "Cheese slices", "Mustard", "Pickles", "Coleslaw mix", "Tomato", "Lettuce", "Spinach",
      "Grated carrot", "Salad bag", "Fresh pasta", "Skinless chicken thighs", "Chicken breast", "Lean beef mince (5%)",
      "Lean steak", "Eggs", "Apples", "Berries"],
    freezer: ["Frozen veg"],
    pantry: ["Burger buns", "Butter chicken packet", "Indian-flavoured canned tomatoes", "Rice", "Pasta", "Canned tomatoes",
      "Stir-fry sauce", "Tomato pasta sauce", "Onion", "Kumara", "Oats", "English muffins", "Tuna", "Crackers"],
  };
  const BASICS = ["Salt", "Pepper", "Oil"];

  // ---------- Starting setup (once only) ----------
  async function seedIfNeeded() {
    const db = DB.client;
    const user = await DB.currentUser();
    const { data: profile } = await db.from("profile").select("settings").eq("user_id", user.id).maybeSingle();
    const settings = (profile && profile.settings) || {};
    if (settings.pantrySeeded) return;

    const d = await Meals.load();
    const countdown = d.shops.find((s) => s.name === "Countdown");
    for (const name of BASICS) {
      if (!d.ingredients.some((i) => i.name.toLowerCase() === name.toLowerCase())) {
        const { error } = await db.from("ingredients").insert({ name, unit: "", shop_id: countdown ? countdown.id : null, storage: "pantry" });
        if (error) throw error;
      }
    }
    for (const [place, names] of Object.entries(STARTER_PLACES)) {
      const ids = d.ingredients.filter((i) => names.includes(i.name) && !i.storage).map((i) => i.id);
      if (ids.length) {
        const { error } = await db.from("ingredients").update({ storage: place }).in("id", ids);
        if (error) throw error;
      }
    }
    await db.from("profile").upsert({ user_id: user.id, settings: { ...settings, pantrySeeded: true } });
    await Meals.load(true);
  }

  // ---------- Loading ----------
  let seeding = null;
  async function load() {
    if (!seeding) seeding = seedIfNeeded().catch((e) => { seeding = null; throw e; });
    await seeding;
    const [d, stock, profile, draft] = await Promise.all([
      Meals.load(),
      DB.client.from("current_stock").select("*"),
      DB.client.from("profile").select("settings").maybeSingle(),
      DB.client.from("stock_take_draft").select("counts, started_at").maybeSingle(),
    ]);
    if (stock.error) throw stock.error;
    // If the draft table isn't set up yet, carry on without it
    const settings = (profile.data && profile.data.settings) || {};
    return {
      ...d,
      stock: Object.fromEntries(stock.data.map((s) => [s.ingredient_id, s])),
      lastStockTake: settings.lastStockTake,
      lastManualUpdate: settings.lastManualUpdate,
      notDuplicates: settings.notDuplicates || [],
      draft: draft.error ? null : draft.data, // a stock take in progress, or null
    };
  }

  // Merges a change into the saved settings
  async function patchSettings(patch) {
    const user = await DB.currentUser();
    const { data: profile } = await DB.client.from("profile").select("settings").eq("user_id", user.id).maybeSingle();
    await DB.client.from("profile").upsert({
      user_id: user.id,
      settings: { ...((profile && profile.settings) || {}), ...patch },
    });
  }

  async function withData(screen, draw) {
    const route = location.hash;
    screen.innerHTML = `<p class="loading">Loading…</p>`;
    try {
      const d = await load();
      if (location.hash === route) draw(d);
    } catch (error) {
      if (location.hash !== route) return;
      screen.innerHTML = `<div class="card empty"><h2>Couldn't load the pantry</h2>
        <p>${/fetch|network/i.test(error.message || "") ? "No internet connection. Try again when you have signal." : escapeHtml(error.message)}</p></div>`;
    }
  }

  // ---------- Helpers ----------
  const tracked = (d) => d.ingredients.filter((i) => i.storage);
  function amountText(qty, unit) {
    if (qty === null || qty === undefined) return "";
    const n = Number(qty);
    const shown = Number.isInteger(n) ? String(n) : String(+n.toFixed(2));
    return unit ? `${shown} ${unit}` : shown;
  }
  function when(iso) {
    return new Date(iso).toLocaleDateString("en-NZ", { weekday: "short", day: "numeric", month: "short" });
  }
  // How much the − and + buttons change an amount, based on the unit
  function stepFor(unit) {
    const u = (unit || "").toLowerCase();
    if (u === "g" || u === "ml") return 100;
    if (u === "kg" || u === "l") return 0.5;
    return 1;
  }
  const CHEVRON = '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

  // ---------- Pantry list ----------
  function renderList(screen) {
    withData(screen, (d) => {
      const items = tracked(d);
      const groups = PLACES.map((place) => {
        const here = items.filter((i) => i.storage === place.id);
        if (!here.length) return "";
        return `<div class="section-label">${place.label}</div>
          <div class="card list">${here
            .map((i) => {
              const s = d.stock[i.id];
              const amount = s ? amountText(s.quantity, i.unit) : "";
              const out = s && Number(s.quantity) === 0;
              return `<a class="list-row" href="#pantry/${i.id}">
                <span class="list-text"><strong>${escapeHtml(i.name)}</strong></span>
                <span class="stock-value ${!s ? "muted" : out ? "is-out" : ""}">${!s ? "Not counted" : out ? "None" : escapeHtml(amount)}</span>
                ${CHEVRON}</a>`;
            })
            .join("")}</div>`;
      }).join("");

      // Stock take status: in progress, done this week, or due
      let status;
      let button = "Start";
      let state = "due";
      if (d.draft) {
        const counted = items.filter((i) => d.draft.counts[i.id] !== undefined).length;
        status = `In progress · ${counted} of ${items.length} counted`;
        button = "Continue";
        state = "progress";
      } else if (d.lastStockTake && Date.now() - new Date(d.lastStockTake) < 6.5 * 864e5) {
        status = `Done ${when(d.lastStockTake)}`;
        state = "done";
      } else {
        status = d.lastStockTake ? `Last done ${when(d.lastStockTake)}` : "Not done yet";
      }
      const handUpdate =
        d.lastManualUpdate && (!d.lastStockTake || d.lastManualUpdate > d.lastStockTake)
          ? `<small>Updated by hand ${when(d.lastManualUpdate)}</small>`
          : "";

      screen.innerHTML = `
        <a class="card take-card take-state-${state}" href="#pantry/take">
          <span class="list-text"><strong>Sunday stock take</strong>
            <small>${state === "done" ? "✓ " : ""}${status}</small>${handUpdate}</span>
          <span class="take-go">${button}</span>
        </a>
        ${groups || `<div class="card empty"><h2>Nothing in the pantry yet</h2><p>Tap + to add an item.</p></div>`}
        ${(() => {
          const n = issueCount(findIssues(d));
          return `<a class="card list-row tidy-link" href="#pantry/tidy">
            <span class="list-text"><strong>Tidy up</strong><small>${n ? `${n} thing${n > 1 ? "s" : ""} to look at: duplicates, missing shops…` : "Check for duplicates and gaps"}</small></span>
            ${n ? `<span class="tidy-badge">${n}</span>` : ""}${CHEVRON}</a>`;
        })()}
        <a class="fab" href="#pantry/new" aria-label="Add a pantry item">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        </a>`;
    });
  }

  // ---------- Stock take ----------
  // Starts blank. Counts are saved as you go (stock_take_draft), so you can stop
  // part-way or switch devices. Blank means "not counted yet".
  function renderTake(screen) {
    withData(screen, (d) => {
      setTitle("Stock take");
      const items = tracked(d);
      const counts = { ...((d.draft && d.draft.counts) || {}) };
      const startedAt = (d.draft && d.draft.started_at) || new Date().toISOString();

      const groups = PLACES.map((place) => {
        const here = items.filter((i) => i.storage === place.id);
        if (!here.length) return "";
        return `<div class="section-label">${place.label}</div>
          <div class="card list">${here
            .map((i) => {
              const last = d.stock[i.id];
              const value = counts[i.id] !== undefined ? amountText(counts[i.id], "") : "";
              return `<div class="take-row ${value === "" ? "is-uncounted" : ""}" data-id="${i.id}" data-step="${stepFor(i.unit)}">
                <button type="button" class="list-text take-name" aria-label="Edit ${escapeHtml(i.name)}">
                  <strong>${escapeHtml(i.name)}</strong>
                  <small>${i.unit ? escapeHtml(i.unit) : "no unit set"}${last ? ` · last ${escapeHtml(amountText(last.quantity, ""))}` : ""}</small>
                </button>
                <div class="stepper">
                  <button type="button" class="step-btn" data-dir="-1" aria-label="Less ${escapeHtml(i.name)}">−</button>
                  <input class="step-input" inputmode="decimal" value="${value}" placeholder="?" aria-label="${escapeHtml(i.name)} amount">
                  <button type="button" class="step-btn" data-dir="1" aria-label="More ${escapeHtml(i.name)}">+</button>
                </div>
              </div>`;
            })
            .join("")}</div>`;
      }).join("");

      screen.innerHTML = `
        <div class="card take-progress">
          <div><strong id="take-count"></strong><small id="take-saved"></small></div>
          <div class="progress"><span id="take-bar"></span></div>
        </div>
        <p class="hint take-hint">Count everything you have. Items still showing ? haven't been counted. Tap a name to edit it.</p>
        ${groups || `<div class="card empty"><h2>Nothing to count</h2><p>Add items to the pantry first.</p></div>`}
        <button type="button" class="btn btn-soft top-gap" id="take-add">+ Add an item</button>
        <button type="button" class="btn btn-quiet top-gap" id="take-cancel">Cancel this stock take</button>
        <p class="error" id="take-error" role="alert"></p>
        <div class="save-bar"><button class="btn btn-primary" id="save-take">Save stock take</button></div>`;

      // Progress at the top
      function showProgress() {
        const done = items.filter((i) => counts[i.id] !== undefined).length;
        document.getElementById("take-count").textContent =
          done === items.length ? `All ${items.length} counted` : `${items.length - done} left to count`;
        document.getElementById("take-bar").style.width = `${items.length ? Math.round((done / items.length) * 100) : 0}%`;
      }
      showProgress();

      // Save the counts so far, half a second after the last change
      let timer = null;
      let saving = Promise.resolve();
      const savedNote = (text) => (document.getElementById("take-saved") || {}).textContent = text;
      function saveDraft() {
        clearTimeout(timer);
        savedNote("Saving…");
        return new Promise((resolve) => {
          timer = setTimeout(() => {
            saving = saving.then(async () => {
              const user = await DB.currentUser();
              const { error } = await DB.client
                .from("stock_take_draft")
                .upsert({ user_id: user.id, counts, started_at: startedAt });
              savedNote(error ? "Not saved – no signal?" : "Saved");
            });
            saving.then(resolve);
          }, 500);
        });
      }
      async function flush() {
        if (timer) {
          clearTimeout(timer);
          timer = null;
          const user = await DB.currentUser();
          await DB.client.from("stock_take_draft").upsert({ user_id: user.id, counts, started_at: startedAt });
        }
        await saving;
      }

      function setCount(row, text) {
        const id = row.dataset.id;
        const clean = text.trim().replace(",", ".");
        if (clean === "") delete counts[id];
        else if (!isNaN(Number(clean)) && Number(clean) >= 0) counts[id] = Number(clean);
        else return;
        row.classList.toggle("is-uncounted", counts[id] === undefined);
        showProgress();
        saveDraft();
      }

      screen.querySelectorAll(".take-row").forEach((row) => {
        const input = row.querySelector(".step-input");
        const step = Number(row.dataset.step);
        row.querySelectorAll(".step-btn").forEach((btn) =>
          btn.addEventListener("click", () => {
            const now = Number((input.value || "0").replace(",", ".")) || 0;
            const next = Math.max(0, +(now + step * Number(btn.dataset.dir)).toFixed(2));
            input.value = String(next);
            setCount(row, input.value);
          })
        );
        input.addEventListener("input", () => setCount(row, input.value));

        // Tap the name to edit the item without leaving the stock take
        row.querySelector(".take-name").addEventListener("click", async () => {
          const item = d.ingredients.find((i) => i.id === row.dataset.id);
          const values = await itemSheet(d, item);
          if (!values) return;
          await flush();
          const problem = await saveItemFields(d, item, values);
          if (problem) return problem === "cancelled" || alert(problem);
          await Meals.load(true);
          renderTake(screen);
        });
      });

      document.getElementById("take-add").addEventListener("click", async () => {
        const values = await itemSheet(d, null);
        if (!values) return;
        await flush();
        const problem = await saveItemFields(d, null, values);
        if (problem) return problem === "cancelled" || alert(problem);
        await Meals.load(true);
        renderTake(screen);
      });

      document.getElementById("take-cancel").addEventListener("click", async () => {
        if (!confirm("Cancel this stock take? The counts entered so far will be thrown away. Your pantry amounts stay as they were.")) return;
        clearTimeout(timer);
        timer = null;
        await saving;
        await DB.client.from("stock_take_draft").delete().not("user_id", "is", null);
        go("pantry");
      });

      document.getElementById("save-take").addEventListener("click", async (event) => {
        const errorBox = document.getElementById("take-error");
        const uncounted = items.filter((i) => counts[i.id] === undefined);
        if (uncounted.length) {
          const names = uncounted.slice(0, 6).map((i) => i.name).join(", ") + (uncounted.length > 6 ? ` and ${uncounted.length - 6} more` : "");
          if (!confirm(`${uncounted.length} not counted yet: ${names}.\n\nSave anyway? Those keep their last amount.`)) return;
        }
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = "Saving…";
        await flush();
        const now = new Date().toISOString();
        const rows = items
          .filter((i) => counts[i.id] !== undefined)
          .map((i) => ({ ingredient_id: i.id, quantity: counts[i.id], counted_at: now }));
        const { error } = rows.length ? await DB.client.from("stock_counts").insert(rows) : { error: null };
        if (error) {
          errorBox.textContent = /fetch|network/i.test(error.message || "")
            ? "No internet connection, so it wasn't saved. Your counts are kept here; try again when you have signal."
            : error.message;
          button.disabled = false;
          button.textContent = "Save stock take";
          return;
        }
        await DB.client.from("stock_take_draft").delete().not("user_id", "is", null);
        await patchSettings({ lastStockTake: now });
        go("pantry");
      });
    });
  }

  // A panel that slides up to edit an item's name, unit and place (or add a new one)
  function itemSheet(d, item) {
    return new Promise((resolve) => {
      const sheet = document.createElement("div");
      sheet.className = "sheet-backdrop";
      const place = item ? item.storage || "pantry" : "pantry";
      sheet.innerHTML = `
        <form class="sheet" novalidate>
          <div class="sheet-handle"></div>
          <h2>${item ? "Edit item" : "Add an item"}</h2>
          <label class="field"><span>Name</span>
            <input name="name" value="${escapeHtml(item ? item.name : "")}" placeholder="e.g. Brown onion" autocomplete="off"></label>
          <div class="two-col">
            <label class="field"><span>Unit</span>
              <input name="unit" value="${escapeHtml(item ? item.unit : "")}" placeholder="e.g. each, g" autocomplete="off" autocapitalize="off"></label>
            <label class="field"><span>Kept in</span>
              <select name="place">${PLACES.map((p) => `<option value="${p.id}" ${p.id === place ? "selected" : ""}>${p.label}</option>`).join("")}</select></label>
          </div>
          ${item ? `<p class="hint">Changes show in every meal that uses this item.</p>` : `<label class="field"><span>Shop</span>
            <select name="shop">${d.shops.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}<option value="">No shop</option></select></label>`}
          <button type="submit" class="btn btn-primary">${item ? "Save" : "Add"}</button>
          <button type="button" class="btn btn-quiet top-gap sheet-cancel">Cancel</button>
        </form>`;
      const form = sheet.querySelector("form");
      function close(value) {
        sheet.classList.remove("open");
        setTimeout(() => sheet.remove(), 200);
        resolve(value);
      }
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!form.name.value.trim()) return form.name.focus();
        close({
          name: form.name.value.trim(),
          unit: form.unit.value.trim(),
          storage: form.place.value,
          shop_id: form.shop ? form.shop.value || null : undefined,
        });
      });
      form.querySelector(".sheet-cancel").addEventListener("click", () => close(null));
      sheet.addEventListener("click", (e) => e.target === sheet && close(null));
      document.body.appendChild(sheet);
      requestAnimationFrame(() => sheet.classList.add("open"));
      setTimeout(() => form.name.focus(), 250);
    });
  }

  // Saves name/unit/place for an item. Adding a name that already exists reuses that ingredient.
  async function saveItemFields(d, item, values) {
    let clash = d.ingredients.find((i) => i.name.toLowerCase() === values.name.toLowerCase() && (!item || i.id !== item.id));
    if (item && clash) return `There's already an item called ${clash.name}.`;
    if (!item && !clash) {
      // Adding: check for anything similar already there
      const answer = await sameOrNew(values.name, d.ingredients);
      if (answer === null) return "cancelled";
      if (answer !== "new") {
        clash = answer;
        values = { ...values, name: answer.name, unit: values.unit || answer.unit };
        if (answer.storage) values.storage = answer.storage;
        delete values.shop_id;
      }
    }
    const fields = { name: values.name, unit: values.unit, storage: values.storage };
    if (values.shop_id !== undefined) fields.shop_id = values.shop_id;
    const target = item || clash;
    const res = target
      ? await DB.client.from("ingredients").update(fields).eq("id", target.id)
      : await DB.client.from("ingredients").insert(fields);
    return res.error ? res.error.message : null;
  }

  // ---------- One item (also used to add a new one) ----------
  function renderItem(screen, id) {
    withData(screen, async (d) => {
      const item = id ? d.ingredients.find((i) => i.id === id) : null;
      if (id && !item) {
        screen.innerHTML = `<div class="card empty"><h2>Item not found</h2></div>`;
        return;
      }
      setTitle(item ? item.name : "Add item");
      const s = item ? d.stock[item.id] : null;

      let history = [];
      if (item) {
        const res = await DB.client
          .from("stock_counts")
          .select("quantity, counted_at")
          .eq("ingredient_id", item.id)
          .order("counted_at", { ascending: false })
          .limit(8);
        history = res.data || [];
      }

      const shopOptions = d.shops
        .map((sh) => `<option value="${sh.id}" ${item && item.shop_id === sh.id ? "selected" : ""}>${escapeHtml(sh.name)}</option>`)
        .join("") + `<option value="" ${item && !item.shop_id ? "selected" : ""}>No shop</option>`;
      const untracked = d.ingredients.filter((i) => !i.storage);
      const place = item ? item.storage || "pantry" : "pantry";

      screen.innerHTML = `
        <form id="item-form" novalidate>
          <label class="field"><span>Name</span>
            <input name="name" value="${escapeHtml(item ? item.name : "")}" ${item ? "" : 'list="untracked-names"'} placeholder="e.g. Soy sauce, Toilet paper" autocomplete="off">
          </label>
          <div class="field"><span>Kept in</span>
            <div class="segmented" role="group" aria-label="Kept in">
              ${PLACES.map((p) => `<button type="button" data-place="${p.id}" aria-pressed="${p.id === place}">${p.short || p.label}</button>`).join("")}
            </div>
          </div>
          <div class="two-col">
            <label class="field"><span>Amount you have</span>
              <input name="amount" inputmode="decimal" value="${s ? amountText(s.quantity, "") : ""}" placeholder="Not counted">
            </label>
            <label class="field"><span>Unit</span>
              <input name="unit" list="unit-list-p" value="${escapeHtml(item ? item.unit : "")}" placeholder="e.g. g, can" autocomplete="off" autocapitalize="off">
            </label>
          </div>
          ${s && (Number(s.bought) > 0 || Number(s.used) > 0) ? `<p class="hint live-note">Counted ${escapeHtml(amountText(s.counted, item.unit))} on ${when(s.counted_at)}${Number(s.bought) > 0 ? `, +${escapeHtml(amountText(s.bought, ""))} bought` : ""}${Number(s.used) > 0 ? `, −${escapeHtml(amountText(s.used, ""))} used in dinners` : ""} since.</p>` : ""}
          <label class="field"><span>Shop</span><select name="shop">${shopOptions}</select></label>
          <div class="two-col">
            <label class="field"><span>Usually bought as</span>
              <input name="pack_size" inputmode="decimal" value="${item && item.pack_size != null ? escapeHtml(amountText(item.pack_size, "")) : ""}" placeholder="e.g. 10">
            </label>
            <label class="field"><span>Per</span>
              <input name="pack_name" value="${escapeHtml(item ? item.pack_name || "" : "")}" placeholder="e.g. packet" autocomplete="off" autocapitalize="off">
            </label>
          </div>
          <p class="hint">Optional. The usual pack, in the same unit (e.g. 10 slices per packet, 1000 g per bag). The shopping list shows it as a hint.</p>
          <label class="field"><span>Keep at least</span>
            <input name="keep" inputmode="decimal" value="${item && item.keep_at_least != null ? escapeHtml(amountText(item.keep_at_least, "")) : ""}" placeholder="e.g. 4">
          </label>
          <p class="hint">Optional. When you have less than this, it goes on the shopping list by itself (e.g. keep at least 4 rolls of toilet paper). On top of what meals need.</p>
          ${item ? `<p class="hint">The unit and shop are shared with every meal that uses this.</p>` : ""}
          <p class="error" id="item-error" role="alert"></p>
          <div class="save-bar"><button type="submit" class="btn btn-primary">Save</button></div>
          ${item ? `<a class="btn btn-soft top-gap" href="#pantry/${item.id}/split">Split into two items</a>` : ""}
          ${item ? `<button type="button" class="btn btn-quiet top-gap" id="untrack">Remove from pantry</button>` : ""}
        </form>
        ${history.length ? `<div class="section-label">History</div><div class="card">${history
          .map((h) => `<div class="ing-row"><span>${when(h.counted_at)}</span><span>${escapeHtml(amountText(h.quantity, item.unit))}</span></div>`)
          .join("")}</div>` : ""}
        <datalist id="untracked-names">${untracked.map((i) => `<option value="${escapeHtml(i.name)}">`).join("")}</datalist>
        <datalist id="unit-list-p">${["g", "kg", "ml", "L", "each", "pack", "can", "jar", "bag", "bottle", "bunch"].map((u) => `<option value="${u}">`).join("")}</datalist>`;

      const form = document.getElementById("item-form");
      guardLeaving(form, item ? item.name : "this new item");
      let chosenPlace = place;
      form.querySelectorAll("[data-place]").forEach((btn) =>
        btn.addEventListener("click", () => {
          chosenPlace = btn.dataset.place;
          form.querySelectorAll("[data-place]").forEach((b) => b.setAttribute("aria-pressed", b === btn));
        })
      );
      // Adding: picking an existing ingredient fills in its unit and shop
      if (!item) {
        form.name.addEventListener("change", () => {
          const known = d.ingredients.find((i) => i.name.toLowerCase() === form.name.value.trim().toLowerCase());
          if (known) {
            form.unit.value = known.unit;
            form.shop.value = known.shop_id || "";
          }
        });
      }

      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const errorBox = document.getElementById("item-error");
        const name = form.name.value.trim();
        const amountText_ = form.amount.value.trim().replace(",", ".");
        if (!name) return (errorBox.textContent = "Give the item a name.");
        const packText = form.pack_size.value.trim().replace(",", ".");
        if (packText && (isNaN(Number(packText)) || Number(packText) <= 0)) {
          return (errorBox.textContent = "The usual pack needs to be a number, like 10 or 500.");
        }
        const keepText = form.keep.value.trim().replace(",", ".");
        if (keepText && (isNaN(Number(keepText)) || Number(keepText) < 0)) {
          return (errorBox.textContent = "Keep at least needs to be a number, like 4.");
        }
        if (amountText_ && (isNaN(Number(amountText_)) || Number(amountText_) < 0)) {
          return (errorBox.textContent = "The amount needs to be a number, like 2 or 0.5.");
        }
        let clash = d.ingredients.find((i) => i.name.toLowerCase() === name.toLowerCase() && (!item || i.id !== item.id));
        if (item && clash) return (errorBox.textContent = `There's already an ingredient called ${clash.name}.`);
        let finalName = name;
        if (!item && !clash) {
          // Check for anything similar already there ("Tomato" vs "Tomatoes")
          const answer = await sameOrNew(name, d.ingredients);
          if (answer === null) return;
          if (answer !== "new") {
            clash = answer;
            finalName = answer.name;
          }
        }

        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        button.textContent = "Saving…";
        try {
          const fields = {
            name: finalName,
            unit: form.unit.value.trim() || (clash ? clash.unit : ""),
            shop_id: form.shop.value || null,
            storage: chosenPlace,
            pack_size: packText ? Number(packText) : null,
            pack_name: form.pack_name.value.trim(),
            keep_at_least: keepText ? Number(keepText) : null,
          };
          let ingredientId;
          const existing = item || clash; // adding an ingredient that's already in a meal
          if (existing) {
            const { error } = await DB.client.from("ingredients").update(fields).eq("id", existing.id);
            if (error) throw error;
            ingredientId = existing.id;
          } else {
            const { data: created, error } = await DB.client.from("ingredients").insert(fields).select().single();
            if (error) throw error;
            ingredientId = created.id;
          }
          // Record the amount if it's new or changed
          const before = d.stock[ingredientId];
          const changed = amountText_ !== "" && (!before || Number(before.quantity) !== Number(amountText_));
          if (changed) {
            const { error } = await DB.client.from("stock_counts").insert({ ingredient_id: ingredientId, quantity: Number(amountText_) });
            if (error) throw error;
            await patchSettings({ lastManualUpdate: new Date().toISOString() });
          }
          await Meals.load(true);
          savedAndGo("pantry");
        } catch (error) {
          errorBox.textContent = /fetch|network/i.test(error.message || "")
            ? "No internet connection, so it wasn't saved."
            : error.message;
          button.disabled = false;
          button.textContent = "Save";
        }
      });

      const untrack = document.getElementById("untrack");
      if (untrack) {
        untrack.addEventListener("click", async () => {
          if (!confirm(`Remove ${item.name} from the pantry? It stays in your meals, and its history is kept.`)) return;
          const { error } = await DB.client.from("ingredients").update({ storage: "" }).eq("id", item.id);
          if (error) return (document.getElementById("item-error").textContent = error.message);
          await Meals.load(true);
          savedAndGo("pantry");
        });
      }
    });
  }

  // ---------- Tidy up: likely duplicates and gaps ----------
  // Looks through every item and lists what's worth a look:
  // names that look like the same thing, items with no shop,
  // and leftovers that aren't in the pantry or any meal.
  function findIssues(d) {
    const dismissed = new Set(d.notDuplicates || []);
    const pairKey = (a, b) => [a.id, b.id].sort().join("+");
    const wordCount = (n) => n.trim().split(/\s+/).length;
    const dupes = [];
    const seen = new Set();
    for (const a of d.ingredients) {
      for (const b of similarIngredients(a.name, d.ingredients)) {
        const key = pairKey(a, b);
        if (seen.has(key) || dismissed.has(key)) continue;
        // Stricter than when adding: at most one extra word ("Oil" / "Olive oil" yes,
        // "Tomato" / "Indian-flavoured canned tomatoes" no)
        if (Math.abs(wordCount(a.name) - wordCount(b.name)) > 1) continue;
        seen.add(key);
        dupes.push({ a, b, key });
      }
    }
    const inMeals = new Set(d.meals.flatMap((m) => m.meal_ingredients.map((mi) => mi.ingredient_id)));
    const used = (i) => i.storage || inMeals.has(i.id);
    const sorted = [...d.ingredients].sort((x, y) => x.name.localeCompare(y.name));
    return {
      dupes,
      noShop: sorted.filter((i) => used(i) && !i.shop_id),
      unused: sorted.filter((i) => !used(i)),
    };
  }
  const issueCount = (x) => x.dupes.length + x.noShop.length + x.unused.length;

  function renderTidy(screen) {
    withData(screen, (d) => {
      setTitle("Tidy up");
      const x = findIssues(d);
      const itemRow = (i, note) => `<a class="list-row" href="#pantry/${i.id}">
          <span class="list-text"><strong>${escapeHtml(i.name)}</strong>${note ? `<small>${escapeHtml(note)}</small>` : ""}</span>${CHEVRON}</a>`;
      const section = (title, hint, rows) =>
        rows.length ? `<div class="section-label">${title} (${rows.length})</div><p class="hint tidy-hint">${hint}</p><div class="card list">${rows.join("")}</div>` : "";

      const dupeRows = x.dupes.map(
        ({ a, b, key }) => `<button class="list-row tidy-dupe" data-a="${a.id}" data-b="${b.id}" data-key="${key}">
          <span class="list-text"><strong>${escapeHtml(a.name)} · ${escapeHtml(b.name)}</strong>
            <small>${escapeHtml(a.unit || "no unit")} · ${escapeHtml(b.unit || "no unit")}</small></span>
          <span class="take-go tidy-go">Check</span></button>`
      );
      const unusedRows = x.unused.map(
        (i) => `<div class="extra-wrap"><a class="list-row" href="#pantry/${i.id}">
            <span class="list-text"><strong>${escapeHtml(i.name)}</strong><small>not in the pantry or any meal</small></span></a>
          <button class="icon-btn remove-extra tidy-delete" data-id="${i.id}" aria-label="Delete ${escapeHtml(i.name)}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`
      );

      const total = issueCount(x);
      screen.innerHTML = `
        <div class="card tidy-summary"><strong>${total ? `${total} thing${total > 1 ? "s" : ""} to look at` : "All tidy"}</strong>
          <small>${d.ingredients.length} items checked</small></div>
        ${total ? "" : `<div class="card empty"><h2>Nothing to tidy</h2><p>No likely duplicates or gaps.</p></div>`}
        ${section("Might be the same item", "Tap to merge them into one, or mark them as different.", dupeRows)}
        ${section("No shop", "These show under \"No shop\" on the shopping list.", x.noShop.map((i) => itemRow(i, "")))}
        ${section("Not used anywhere", "Left over from old meals. Delete them, or tap to add to the pantry.", unusedRows)}`;

      screen.querySelectorAll(".tidy-dupe").forEach((btn) =>
        btn.addEventListener("click", async () => {
          const a = d.ingredients.find((i) => i.id === btn.dataset.a);
          const b = d.ingredients.find((i) => i.id === btn.dataset.b);
          const choice = await pickFrom({
            title: `${a.name} and ${b.name}`,
            options: [
              { id: a.id, label: `Same item: keep "${a.name}"` },
              { id: b.id, label: `Same item: keep "${b.name}"` },
              { id: "different", label: "Different items" },
            ],
          });
          if (!choice) return;
          if (choice === "different") {
            await patchSettings({ notDuplicates: [...(d.notDuplicates || []), btn.dataset.key] });
          } else {
            const keep = choice === a.id ? a : b;
            const drop = choice === a.id ? b : a;
            const unitNote = keep.unit !== drop.unit && drop.unit
              ? `\n\nNote: ${drop.name} uses "${drop.unit}" and ${keep.name} uses "${keep.unit || "no unit"}". Check the amounts in its meals afterwards.`
              : "";
            if (!confirm(`Merge ${drop.name} into ${keep.name}? Meals that use ${drop.name} will use ${keep.name}, and ${drop.name} is removed.${unitNote}`)) return;
            const problem = await merge(d, keep, drop);
            if (problem) return alert(problem);
          }
          await Meals.load(true);
          renderTidy(screen);
        })
      );
      screen.querySelectorAll(".tidy-delete").forEach((btn) =>
        btn.addEventListener("click", async () => {
          const item = d.ingredients.find((i) => i.id === btn.dataset.id);
          if (!confirm(`Delete ${item.name}? It isn't in the pantry or any meal.`)) return;
          const { error } = await DB.client.from("ingredients").delete().eq("id", item.id);
          if (error) return alert(error.message);
          await Meals.load(true);
          renderTidy(screen);
        })
      );
    });
  }

  // Moves everything from one item onto another, then removes the spare
  async function merge(d, keep, drop) {
    const db = DB.client;
    const steps = [
      () => db.from("meal_ingredients").update({ ingredient_id: keep.id }).eq("ingredient_id", drop.id),
    ];
    // Keep where it's stored, its unit, shop and pack details if the kept one has none
    const fill = {};
    for (const f of ["storage", "unit", "shop_id", "pack_name"]) if (!keep[f] && drop[f]) fill[f] = drop[f];
    for (const f of ["pack_size", "keep_at_least"]) if (keep[f] == null && drop[f] != null) fill[f] = drop[f];
    if (Object.keys(fill).length) steps.push(() => db.from("ingredients").update(fill).eq("id", keep.id));
    // Keep the dropped one's stock if the kept one was never counted
    const dropStock = d.stock[drop.id];
    if (!d.stock[keep.id] && dropStock) {
      steps.push(() => db.from("stock_counts").insert({ ingredient_id: keep.id, quantity: Number(dropStock.quantity) }));
    }
    steps.push(() => db.from("ingredients").delete().eq("id", drop.id));
    for (const step of steps) {
      const { error } = await step();
      if (error) return error.message;
    }
    return null;
  }

  // ---------- Split one item into two (e.g. Onion -> Brown onion + Red onion) ----------
  // Makes a second item with the same unit, shop and place, then you choose
  // which meals use which. The first item keeps its stock history.
  function renderSplit(screen, id) {
    withData(screen, (d) => {
      const item = d.ingredients.find((i) => i.id === id);
      if (!item) {
        screen.innerHTML = `<div class="card empty"><h2>Item not found</h2></div>`;
        return;
      }
      setTitle(`Split ${item.name}`);
      const meals = d.meals.filter((m) => m.meal_ingredients.some((mi) => mi.ingredient_id === item.id));

      screen.innerHTML = `
        <form id="split-form" novalidate>
          <p class="hint">Turn one item into two, then choose which meals use which.</p>
          <div class="two-col">
            <label class="field"><span>First item</span>
              <input name="first" value="${escapeHtml(item.name)}" autocomplete="off"></label>
            <label class="field"><span>Second item</span>
              <input name="second" placeholder="e.g. Red onion" autocomplete="off"></label>
          </div>
          <p class="hint">E.g. rename "Onion" to "Brown onion", and add "Red onion". The first keeps its stock; count the second at the next stock take.</p>
          ${meals.length ? `<div class="section-label">Which meals use which</div>
          <div class="card list">${meals
            .map(
              (m) => `<div class="split-row" data-meal="${m.id}">
                <span class="list-text"><strong>${escapeHtml(m.name)}</strong></span>
                <div class="segmented small" role="group" aria-label="${escapeHtml(m.name)}">
                  <button type="button" data-pick="first" aria-pressed="true">First</button>
                  <button type="button" data-pick="second" aria-pressed="false">Second</button>
                </div></div>`
            )
            .join("")}</div>` : `<p class="hint">No meals use ${escapeHtml(item.name)} yet.</p>`}
          <p class="error" id="split-error" role="alert"></p>
          <div class="save-bar"><button type="submit" class="btn btn-primary">Split</button></div>
        </form>`;

      const form = document.getElementById("split-form");
      // Show the actual names on the meal buttons as you type
      const label = () => {
        const a = form.first.value.trim() || "First";
        const b = form.second.value.trim() || "Second";
        form.querySelectorAll('[data-pick="first"]').forEach((x) => (x.textContent = a));
        form.querySelectorAll('[data-pick="second"]').forEach((x) => (x.textContent = b));
      };
      form.first.addEventListener("input", label);
      form.second.addEventListener("input", label);
      form.querySelectorAll(".split-row").forEach((row) =>
        row.querySelectorAll("[data-pick]").forEach((btn) =>
          btn.addEventListener("click", () =>
            row.querySelectorAll("[data-pick]").forEach((b) => b.setAttribute("aria-pressed", b === btn))
          )
        )
      );
      guardLeaving(form, `the split of ${item.name}`);

      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const errorBox = document.getElementById("split-error");
        const first = form.first.value.trim();
        const second = form.second.value.trim();
        if (!first || !second) return (errorBox.textContent = "Give both items a name.");
        if (first.toLowerCase() === second.toLowerCase()) return (errorBox.textContent = "The two names need to be different.");
        const taken = (name, except) => d.ingredients.find((i) => i.id !== except && i.name.toLowerCase() === name.toLowerCase());
        if (taken(first, item.id)) return (errorBox.textContent = `There's already an item called ${taken(first, item.id).name}.`);
        if (taken(second, null)) return (errorBox.textContent = `There's already an item called ${taken(second, null).name}. Use Tidy up to merge items instead.`);

        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        button.textContent = "Splitting…";
        try {
          const db = DB.client;
          if (first !== item.name) {
            const { error } = await db.from("ingredients").update({ name: first }).eq("id", item.id);
            if (error) throw error;
          }
          const copy = { name: second, unit: item.unit, shop_id: item.shop_id, storage: item.storage };
          for (const f of ["pack_size", "pack_name", "keep_at_least"]) if (item[f] !== undefined) copy[f] = item[f];
          const { data: created, error } = await db.from("ingredients").insert(copy).select().single();
          if (error) throw error;
          const moving = [...form.querySelectorAll('.split-row [data-pick="second"][aria-pressed="true"]')].map(
            (b) => b.closest(".split-row").dataset.meal
          );
          if (moving.length) {
            const res = await db.from("meal_ingredients").update({ ingredient_id: created.id }).eq("ingredient_id", item.id).in("meal_id", moving);
            if (res.error) throw res.error;
          }
          await Meals.load(true);
          savedAndGo("pantry");
        } catch (error) {
          errorBox.textContent = /fetch|network/i.test(error.message || "") ? "No internet connection, so it wasn't split." : error.message;
          button.disabled = false;
          button.textContent = "Split";
        }
      });
    });
  }

  // ---------- Which page to show ----------
  function render(screen, params) {
    const [first] = params;
    if (first === "take") renderTake(screen);
    else if (first === "tidy") renderTidy(screen);
    else if (first === "new") renderItem(screen, null);
    else if (first && params[1] === "split") renderSplit(screen, first);
    else if (first) renderItem(screen, first);
    else renderList(screen);
  }

  return { render, load };
})();

// Plug the Pantry screens into the Pantry tab
SECTIONS.find((s) => s.id === "pantry").render = Pantry.render;
