// meals.js
// The Meals tab: the list of meals, a page for each meal, and the add/edit form.
// Also loads the starting meals the first time you sign in.

const Meals = (() => {
  const TYPES = [
    { id: "breakfast", label: "Breakfast", plural: "Breakfasts" },
    { id: "lunch", label: "Lunch", plural: "Lunches" },
    { id: "dinner", label: "Dinner", plural: "Dinners" },
    { id: "snack", label: "Snack", plural: "Snacks" },
  ];

  // Suggestions for the unit box (any unit can be typed)
  const UNITS = ["g", "kg", "ml", "L", "each", "pack", "can", "jar", "bag", "bunch", "slice", "tbsp", "tsp", "cup"];

  // ---------- Starting data ----------
  const SHOPS = ["Countdown", "Veggie shop (Massey)", "Meat shop"];
  const C = "Countdown";
  const V = "Veggie shop (Massey)";
  const M = "Meat shop";

  const STARTER_MEALS = [
    { name: "Chicken burger", type: "dinner", items: [
      ["Burger buns", C], ["Cheese slices", C], ["Greek yoghurt", C], ["Mustard", C], ["Pickles", C], ["Coleslaw mix", C],
      ["Tomato", V], ["Lettuce", V], ["Skinless chicken thighs", M]] },
    { name: "Beef burger", type: "dinner", items: [
      ["Burger buns", C], ["Cheese slices", C], ["Greek yoghurt", C], ["Mustard", C], ["Pickles", C], ["Coleslaw mix", C],
      ["Tomato", V], ["Lettuce", V], ["Lean beef mince (5%)", M]] },
    { name: "Butter chicken", type: "dinner", items: [
      ["Butter chicken packet", C], ["Indian-flavoured canned tomatoes", C], ["Greek yoghurt", C], ["Rice", C],
      ["Onion", V], ["Spinach", V], ["Skinless chicken thighs", M]] },
    { name: "Fried rice", type: "dinner", items: [["Rice", C], ["Frozen veg", C], ["Chicken breast", M]] },
    { name: "Chicken pasta", type: "dinner", items: [
      ["Fresh pasta", C], ["Tomato pasta sauce", C], ["Spinach", V], ["Chicken breast", M]] },
    { name: "Bolognese", type: "dinner", items: [
      ["Pasta", C], ["Canned tomatoes", C], ["Onion", V], ["Grated carrot", V], ["Spinach", V], ["Lean beef mince (5%)", M]] },
    { name: "Chicken stir-fry", type: "dinner", items: [
      ["Rice", C], ["Frozen veg", C], ["Stir-fry sauce", C], ["Chicken breast", M]] },
    { name: "Steak and salad", type: "dinner", items: [
      ["Salad bag", C], ["Coleslaw mix", C], ["Greek yoghurt", C], ["Kumara", V], ["Tomato", V], ["Lettuce", V], ["Lean steak", M]] },
    // Staples
    { name: "Oats with apple", type: "breakfast", notes: "Weekday breakfast", items: [["Oats", C], ["Apples", V]] },
    { name: "Eggs on a muffin", type: "breakfast", notes: "Weekend breakfast", items: [["Eggs", C], ["English muffins", C]] },
    { name: "Omelette", type: "breakfast", notes: "Weekend breakfast", items: [["Eggs", C]] },
    { name: "Rice, tuna and crackers", type: "lunch", notes: "Weekday lunch. Home-cooked rice.", items: [["Rice", C], ["Tuna", C], ["Crackers", C]] },
    { name: "Leftovers", type: "lunch", notes: "Weekend lunch", items: [] },
    { name: "Greek yoghurt and berries", type: "snack", notes: "After-dinner snack", items: [["Greek yoghurt", C], ["Berries", C]] },
  ];

  // Loads the starting shops, ingredients and meals, once only.
  async function seedIfNeeded() {
    const db = DB.client;
    const user = await DB.currentUser();
    const { data: profile } = await db.from("profile").select("settings").eq("user_id", user.id).maybeSingle();
    const settings = (profile && profile.settings) || {};
    if (settings.seeded) return;

    const { count } = await db.from("meals").select("id", { count: "exact", head: true });
    if (count === 0) {
      // Shops
      let { data: shops } = await db.from("shops").select("*");
      if (!shops || shops.length === 0) {
        const res = await db.from("shops").insert(SHOPS.map((name, i) => ({ name, position: i }))).select();
        if (res.error) throw res.error;
        shops = res.data;
      }
      const shopId = Object.fromEntries(shops.map((s) => [s.name, s.id]));

      // Ingredients (each name once, skipping any that already exist)
      const { data: existing } = await db.from("ingredients").select("name");
      const have = new Set((existing || []).map((i) => i.name.toLowerCase()));
      const ingredientShop = new Map();
      STARTER_MEALS.forEach((m) => m.items.forEach(([name, shop]) => ingredientShop.set(name, shop)));
      const missing = [...ingredientShop].filter(([name]) => !have.has(name.toLowerCase()));
      if (missing.length) {
        const ingRes = await db
          .from("ingredients")
          .insert(missing.map(([name, shop]) => ({ name, unit: "", shop_id: shopId[shop] || null })));
        if (ingRes.error) throw ingRes.error;
      }
      const { data: allIngredients } = await db.from("ingredients").select("id, name");
      const ingredientId = Object.fromEntries(allIngredients.map((i) => [i.name.toLowerCase(), i.id]));

      // Meals, then what goes in each
      const mealRes = await db
        .from("meals")
        .insert(STARTER_MEALS.map((m) => ({ name: m.name, type: m.type, notes: m.notes || "" })))
        .select();
      if (mealRes.error) throw mealRes.error;
      const mealId = Object.fromEntries(mealRes.data.map((m) => [m.name, m.id]));

      const links = [];
      STARTER_MEALS.forEach((m) =>
        m.items.forEach(([name], position) =>
          links.push({ meal_id: mealId[m.name], ingredient_id: ingredientId[name.toLowerCase()], quantity: null, position })
        )
      );
      const linkRes = await db.from("meal_ingredients").insert(links);
      if (linkRes.error) throw linkRes.error;
    }

    await db.from("profile").upsert({ user_id: user.id, settings: { ...settings, seeded: true } });
  }

  // ---------- Loading data ----------
  let data = null; // { shops, ingredients, meals } once loaded
  let seeding = null;

  async function load(force = false) {
    if (data && !force) return data;
    if (!seeding) seeding = seedIfNeeded().catch((e) => { seeding = null; throw e; });
    await seeding;

    const db = DB.client;
    const [shops, ingredients, meals] = await Promise.all([
      db.from("shops").select("*").order("position"),
      db.from("ingredients").select("*").order("name"),
      db.from("meals").select("*, meal_ingredients(id, ingredient_id, quantity, position, optional)").order("name"),
    ]);
    for (const res of [shops, ingredients, meals]) if (res.error) throw res.error;

    data = { shops: shops.data, ingredients: ingredients.data, meals: meals.data };
    data.meals.forEach((m) => m.meal_ingredients.sort((a, b) => a.position - b.position));
    return data;
  }

  // Shows "Loading…", gets the data, and only draws if you're still on the same page
  async function withData(screen, draw) {
    const route = location.hash;
    if (!data) screen.innerHTML = `<p class="loading">Loading…</p>`;
    try {
      const d = await load();
      if (location.hash === route) draw(d);
    } catch (error) {
      if (location.hash !== route) return;
      const offline = /fetch|network/i.test(error.message || "");
      screen.innerHTML = `<div class="card empty"><h2>Couldn't load meals</h2>
        <p>${offline ? "No internet connection. Try again when you have signal." : escapeHtml(error.message)}</p></div>`;
    }
  }

  // ---------- Small helpers ----------
  const typeLabel = (id) => (TYPES.find((t) => t.id === id) || TYPES[2]).label;
  const ingredientById = (d, id) => d.ingredients.find((i) => i.id === id);
  const shopName = (d, id) => (d.shops.find((s) => s.id === id) || {}).name || "No shop";

  function formatAmount(quantity, unit) {
    if (quantity === null || quantity === undefined || quantity === "") return "";
    const n = Number(quantity);
    const amount = Number.isInteger(n) ? String(n) : String(+n.toFixed(2));
    return unit ? `${amount} ${unit}` : amount;
  }

  const CHEVRON = '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

  // ---------- Meals list ----------
  function renderList(screen) {
    withData(screen, (d) => {
      const groups = TYPES.map((type) => {
        const meals = d.meals.filter((m) => m.type === type.id);
        if (meals.length === 0) return "";
        return `
          <div class="section-label">${type.plural}</div>
          <div class="card list">
            ${meals
              .map((m) => {
                const n = m.meal_ingredients.length;
                return `<a class="list-row" href="#meals/${m.id}">
                  <span class="list-text"><strong>${escapeHtml(m.name)}</strong>
                  <small>${n === 0 ? "No ingredients" : n === 1 ? "1 ingredient" : `${n} ingredients`}</small></span>
                  ${CHEVRON}</a>`;
              })
              .join("")}
          </div>`;
      }).join("");

      screen.innerHTML = `
        ${groups || `<div class="card empty"><h2>No meals yet</h2><p>Tap + to add your first meal.</p></div>`}
        <a class="fab" href="#meals/new" aria-label="Add a meal">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        </a>`;
    });
  }

  // ---------- One meal ----------
  function renderDetail(screen, id) {
    withData(screen, (d) => {
      const meal = d.meals.find((m) => m.id === id);
      if (!meal) {
        screen.innerHTML = `<div class="card empty"><h2>Meal not found</h2><p>It may have been deleted.</p></div>`;
        return;
      }
      setTitle(meal.name);

      // Ingredients grouped by shop, in shop order
      const allRows = meal.meal_ingredients
        .map((mi) => ({ mi, ing: ingredientById(d, mi.ingredient_id) }))
        .filter((r) => r.ing);
      const rows = allRows.filter((r) => !r.mi.optional);
      const addOns = allRows.filter((r) => r.mi.optional);
      const shopOrder = [...d.shops.map((s) => s.id), null];
      const byShop = shopOrder
        .map((shopId) => {
          const items = rows.filter((r) => (r.ing.shop_id || null) === shopId);
          if (items.length === 0) return "";
          return `<div class="shop-group">
            <h3>${escapeHtml(shopName(d, shopId))}</h3>
            ${items
              .map((r) => {
                const amount = formatAmount(r.mi.quantity, r.ing.unit);
                return `<div class="ing-row"><span>${escapeHtml(r.ing.name)}</span>
                  <span class="${amount ? "" : "muted"}">${amount ? escapeHtml(amount) : "amount not set"}</span></div>`;
              })
              .join("")}
          </div>`;
        })
        .join("");

      const text = (value, empty) =>
        value.trim() ? `<div class="prose">${escapeHtml(value)}</div>` : `<p class="muted">${empty}</p>`;

      screen.innerHTML = `
        <span class="type-chip type-${meal.type}">${typeLabel(meal.type)}</span>
        <div class="section-label">Ingredients</div>
        <div class="card">${byShop || `<p class="muted">No ingredients yet.</p>`}</div>
        ${addOns.length ? `<div class="section-label">Add-ons</div>
        <div class="card">${addOns
          .map((r) => {
            const amount = formatAmount(r.mi.quantity, r.ing.unit);
            return `<div class="ing-row"><span>${escapeHtml(r.ing.name)}</span><span class="muted">${amount ? escapeHtml(amount) : ""}</span></div>`;
          })
          .join("")}</div>
        <p class="hint">Choose add-ons each time you plan it, by tapping the day on the Week tab.</p>` : ""}
        <div class="section-label">Recipe</div>
        <div class="card">${text(meal.recipe, "No recipe yet.")}</div>
        <div class="section-label">Cooking notes</div>
        <div class="card">${text(meal.notes, "No notes yet.")}</div>
        <a class="btn btn-primary bottom-action" href="#meals/${meal.id}/edit">Edit meal</a>`;
    });
  }

  // ---------- Add or edit a meal ----------
  function renderEdit(screen, id) {
    withData(screen, (d) => {
      const meal = id ? d.meals.find((m) => m.id === id) : null;
      if (id && !meal) {
        screen.innerHTML = `<div class="card empty"><h2>Meal not found</h2></div>`;
        return;
      }
      setTitle(meal ? "Edit meal" : "New meal");

      const startRows = meal
        ? meal.meal_ingredients
            .map((mi) => {
              const ing = ingredientById(d, mi.ingredient_id);
              return ing && { name: ing.name, quantity: mi.quantity ?? "", unit: ing.unit, shop_id: ing.shop_id, optional: !!mi.optional };
            })
            .filter(Boolean)
        : [];
      const startType = meal ? meal.type : "dinner";

      screen.innerHTML = `
        <form id="meal-form" class="meal-form" novalidate>
          <label class="field"><span>Name</span>
            <input name="name" value="${escapeHtml(meal ? meal.name : "")}" placeholder="e.g. Chicken curry" autocomplete="off">
          </label>

          <div class="field"><span>Type</span>
            <div class="segmented small" role="group" aria-label="Type">
              ${TYPES.map((t) => `<button type="button" data-type="${t.id}" aria-pressed="${t.id === startType}">${t.label}</button>`).join("")}
            </div>
          </div>

          <div class="section-label">Ingredients</div>
          <div id="ing-rows"></div>
          <button type="button" class="btn btn-soft" id="add-ing">+ Add ingredient</button>
          <p class="hint">Tap "Add-on" for extras you choose each time you plan the meal (e.g. jalapeños). Each ingredient has one unit and one shop, shared by every meal. Changing them here changes them everywhere.</p>

          <label class="field top-gap"><span>Recipe</span>
            <textarea name="recipe" rows="6" placeholder="Steps to cook it">${escapeHtml(meal ? meal.recipe : "")}</textarea>
          </label>
          <label class="field"><span>Cooking notes</span>
            <textarea name="notes" rows="3" placeholder="Tips, timings, swaps">${escapeHtml(meal ? meal.notes : "")}</textarea>
          </label>

          <p class="error" id="meal-error" role="alert"></p>
          <div class="save-bar"><button type="submit" class="btn btn-primary">Save</button></div>
          ${meal ? `<button type="button" class="btn btn-quiet top-gap" id="delete-meal">Delete meal</button>` : ""}
        </form>
        <datalist id="ingredient-names">${d.ingredients.map((i) => `<option value="${escapeHtml(i.name)}">`).join("")}</datalist>
        <datalist id="unit-list">${UNITS.map((u) => `<option value="${u}">`).join("")}</datalist>`;

      const form = document.getElementById("meal-form");
      const rowsBox = document.getElementById("ing-rows");
      let type = startType;

      form.querySelectorAll("[data-type]").forEach((btn) =>
        btn.addEventListener("click", () => {
          type = btn.dataset.type;
          form.querySelectorAll("[data-type]").forEach((b) => b.setAttribute("aria-pressed", b === btn));
        })
      );

      const shopOptions = (selected) =>
        d.shops.map((s) => `<option value="${s.id}" ${s.id === selected ? "selected" : ""}>${escapeHtml(s.name)}</option>`).join("") +
        `<option value="" ${!selected ? "selected" : ""}>No shop</option>`;

      function addRow(row = { name: "", quantity: "", unit: "", shop_id: d.shops[0] && d.shops[0].id }) {
        const el = document.createElement("div");
        el.className = "card ing-edit";
        el.innerHTML = `
          <div class="ing-top">
            <input class="ing-name" list="ingredient-names" placeholder="Ingredient" value="${escapeHtml(row.name)}" autocomplete="off" aria-label="Ingredient">
            <button type="button" class="opt-btn" aria-pressed="${!!row.optional}" aria-label="Add-on (optional)">Add-on</button>
            <button type="button" class="icon-btn remove" aria-label="Remove ingredient">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </div>
          <div class="ing-bottom">
            <input class="ing-qty" inputmode="decimal" placeholder="Qty" value="${escapeHtml(row.quantity)}" aria-label="Quantity">
            <input class="ing-unit" list="unit-list" placeholder="Unit" value="${escapeHtml(row.unit)}" autocomplete="off" autocapitalize="off" aria-label="Unit">
            <select class="ing-shop" aria-label="Shop">${shopOptions(row.shop_id)}</select>
          </div>`;
        el.querySelector(".remove").addEventListener("click", () => el.remove());
        const opt = el.querySelector(".opt-btn");
        opt.addEventListener("click", () => opt.setAttribute("aria-pressed", opt.getAttribute("aria-pressed") !== "true"));
        // Picking an existing ingredient fills in its unit and shop
        el.querySelector(".ing-name").addEventListener("change", (e) => {
          const known = d.ingredients.find((i) => i.name.toLowerCase() === e.target.value.trim().toLowerCase());
          if (known) {
            el.querySelector(".ing-unit").value = known.unit;
            el.querySelector(".ing-shop").value = known.shop_id || "";
          }
        });
        rowsBox.appendChild(el);
        return el;
      }

      startRows.forEach(addRow);
      guardLeaving(form, meal ? meal.name : "this new meal");
      document.getElementById("add-ing").addEventListener("click", () => addRow().querySelector(".ing-name").focus());

      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const errorBox = document.getElementById("meal-error");
        const name = form.name.value.trim();
        if (!name) {
          errorBox.textContent = "Give the meal a name.";
          form.name.focus();
          return;
        }
        const rows = [...rowsBox.querySelectorAll(".ing-edit")]
          .map((el) => ({
            name: el.querySelector(".ing-name").value.trim(),
            quantityText: el.querySelector(".ing-qty").value.trim().replace(",", "."),
            unit: el.querySelector(".ing-unit").value.trim(),
            shop_id: el.querySelector(".ing-shop").value || null,
            optional: el.querySelector(".opt-btn").getAttribute("aria-pressed") === "true",
          }))
          .filter((r) => r.name);
        const badQty = rows.find((r) => r.quantityText && isNaN(Number(r.quantityText)));
        if (badQty) {
          errorBox.textContent = `The amount for ${badQty.name} needs to be a number, like 500 or 1.5.`;
          return;
        }

        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        button.textContent = "Saving…";
        try {
          const savedId = await saveMeal(d, meal, {
            name,
            type,
            recipe: form.recipe.value,
            notes: form.notes.value,
            rows,
          });
          await load(true);
          savedAndGo(`meals/${savedId}`);
        } catch (error) {
          if (error.cancelled) {
            button.disabled = false;
            button.textContent = "Save";
            return;
          }
          errorBox.textContent = /fetch|network/i.test(error.message || "")
            ? "No internet connection, so it wasn't saved. Try again when you have signal."
            : error.message;
          button.disabled = false;
          button.textContent = "Save";
        }
      });

      const deleteBtn = document.getElementById("delete-meal");
      if (deleteBtn) {
        deleteBtn.addEventListener("click", async () => {
          if (!confirm(`Delete "${meal.name}"? This can't be undone.`)) return;
          const { error } = await DB.client.from("meals").delete().eq("id", meal.id);
          if (error) {
            document.getElementById("meal-error").textContent = error.message;
            return;
          }
          await load(true);
          savedAndGo("meals");
        });
      }
    });
  }

  // Saves the meal, creating any new ingredients and updating changed units/shops
  async function saveMeal(d, meal, form) {
    const db = DB.client;

    // 1. Make sure every ingredient exists, with the unit and shop shown
    const ingredientIds = [];
    for (const row of form.rows) {
      const known = d.ingredients.find((i) => i.name.toLowerCase() === row.name.toLowerCase());
      if (known) {
        if (known.unit !== row.unit || (known.shop_id || null) !== row.shop_id) {
          const { error } = await db.from("ingredients").update({ unit: row.unit, shop_id: row.shop_id }).eq("id", known.id);
          if (error) throw error;
          known.unit = row.unit;
          known.shop_id = row.shop_id;
        }
        ingredientIds.push(known.id);
      } else {
        // New name: check for anything similar already there ("Tomato" vs "Tomatoes")
        const answer = await sameOrNew(row.name, d.ingredients);
        if (answer === null) {
          const stop = new Error("cancelled");
          stop.cancelled = true;
          throw stop;
        }
        if (answer !== "new") {
          ingredientIds.push(answer.id);
          continue;
        }
        const { data: created, error } = await db
          .from("ingredients")
          .insert({ name: row.name, unit: row.unit, shop_id: row.shop_id })
          .select()
          .single();
        if (error) throw error;
        d.ingredients.push(created);
        ingredientIds.push(created.id);
      }
    }

    // 2. Save the meal itself
    const fields = { name: form.name, type: form.type, recipe: form.recipe, notes: form.notes };
    let mealId;
    if (meal) {
      const { error } = await db.from("meals").update(fields).eq("id", meal.id);
      if (error) throw error;
      mealId = meal.id;
    } else {
      const { data: created, error } = await db.from("meals").insert(fields).select().single();
      if (error) throw error;
      mealId = created.id;
    }

    // 3. Replace its ingredient list
    const { error: clearError } = await db.from("meal_ingredients").delete().eq("meal_id", mealId);
    if (clearError) throw clearError;
    if (form.rows.length) {
      const { error } = await db.from("meal_ingredients").insert(
        form.rows.map((row, position) => ({
          meal_id: mealId,
          ingredient_id: ingredientIds[position],
          quantity: row.quantityText === "" ? null : Number(row.quantityText),
          position,
          optional: !!row.optional,
        }))
      );
      if (error) throw error;
    }
    return mealId;
  }

  // ---------- Which page to show ----------
  function render(screen, params) {
    const [first, second] = params;
    if (first === "new") renderEdit(screen, null);
    else if (first && second === "edit") renderEdit(screen, first);
    else if (first) renderDetail(screen, first);
    else renderList(screen);
  }

  return { render, load };
})();

// Plug the Meals screens into the Meals tab
SECTIONS.find((s) => s.id === "meals").render = Meals.render;
