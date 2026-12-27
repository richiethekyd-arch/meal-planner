# Meals & Shopping – wish list

Improvements and ideas. Version 1 (all 7 stages) is finished.
Add things as you use the app: just tell Claude and it will add them here.

## From using the app

- ~~Tab order should follow the routine: Week, Pantry, Shopping, then Meals last (Meals is more like setup).~~ Done 27 Dec.
- ~~Order online.~~ Done as "Share or copy the list" (whole list or one shop), to paste into the shop's site. Original: Order online: send the shopping list to Woolworths or Pak'nSave to order, instead of shopping by hand.
  - Note: neither site lets other apps add things to your online trolley, so a one-tap "order" isn't possible.
  - What is possible: a "Copy list" or "Share" button that gives you the list as plain text (just that shop's items) to paste into the store's search or shopping list, or to send to yourself.
  - Worth checking what Woolworths' own "lists" feature can take before choosing.
- ~~Pantry: show when items were last changed by hand, not just the last stock take.~~ Done: the card shows "Updated by hand …". Original note: the stock take card says when the last full stock take was, but not when items were last changed by hand in between. Maybe show "last updated" too. _Review after a week or two: only worth it if you top up the pantry between stock takes._

- ~~Stock take: quick taps on − or + make the iPhone zoom in.~~ Done (whole app).

- ~~"I've had that meal" check.~~ Done: tick a dinner on the Week tab once the day comes. Pantry shows live stock (last count + bought − eaten). Original: "I've had that meal" check: on the Week tab, tick a day's dinner once it's eaten, and its ingredients come off the current stock. Goal: an almost-live stock level all week, not just right after Sunday.
  - This changes a version 1 rule ("nothing is deducted automatically"), but only when you tick it, so the stock stays roughly right between Sunday stock takes.
- ~~Pack sizes.~~ Done: set "Usually bought as" on a Pantry item; the list shows "need 800 g" plus the pack hint; ticking adds whole packs to stock. Original: Pack sizes: say how each ingredient is bought, so the shopping list asks for whole packs.
  - Example: cheese slices. Count and use them as slices (2 per burger, "5 left" at the stock take), but they're bought in a packet of 10. If you need 4 more slices, the list says "1 packet (10 slices)", not "4 slices".
  - Same idea covers rice: use 300 g in a recipe, buy a 1 kg bag, list says "1 bag".
  - Builds on the existing "one unit everywhere" rule: slices or grams stay the unit for recipes and stock take; the pack size is just extra info for shopping, rounded up.
  - But pack sizes vary, and often you only decide at the shop (rice in 500 g or 1 kg; milk in 250 ml, 500 ml, 1 L or 2 L; slices in packs of 5, 10 or 20).
  - So the list should always show how much you actually need (e.g. "need 800 g"), with a usual pack size as a hint, not fixed.
  - ~~Open question: say what you actually bought.~~ Done: ticked items show "bought 10 slices"; tap it to change the amount. Original question: when ticking an item off, should you be able to say what you actually bought (e.g. "2 L milk"), so the stock goes up by the right amount? Ties in with the "almost live stock" idea above.

- ~~Check for similar items when adding.~~ Done: adding a pantry item (Pantry tab or stock take) or a new ingredient in a meal asks "Is X the same as…?" with the close matches. Original: when adding a new item, check for anything similar already there (e.g. "Tomatoes" vs "Tomato", "Olive oil" vs "Oil") and ask "Is this the same as X, or a new item?"
  - Today it only catches an exact name match. Worth doing the same check when adding ingredients to a meal.

- ~~Stock take: edit an item from the stock take list.~~ Done: tap a name to rename / change unit or place; "+ Add an item" adds new ones. Splitting an item (e.g. Onion into Brown and Red onion, choosing which meals use which) done too: Pantry item page → "Split into two items". Original: (e.g. rename "Onion" to "Brown onion", or add "Red onion" as a separate item), without leaving and losing the counts entered so far.
  - Today you can rename from the Pantry tab item page, but not mid stock take.
  - Renaming changes it in every meal too. Splitting one item into two (brown and red onion) would also need a way to choose which meals use which.

- ~~Stock take status and Continue.~~ Done, counts save as you go. Original: the card shows "In progress" or "Done this week" (not just "Last done …"), and the button says "Continue" when one is under way.
  - Needs counts to be kept as you go, so you can leave part-way (or switch from Mac to iPhone) and pick up where you left off. Today, leaving the stock take screen before saving loses what you've entered.

- ~~Stock take starts blank.~~ Done, with ? markers, "x left to count", last count as a hint, and a warning before saving. Original: starts blank instead of pre-filled with last week's counts, so every item gets a fresh count.
  - Show items not yet counted clearly (e.g. a marker, or "3 left to count"), and before saving, say which ones are still uncounted.
  - Today a blank box is saved as "none", so blank would need to mean "not counted yet" instead.
  - Maybe show last week's count faintly as a hint ("last time: 2") without filling it in.

- ~~Keep the phone awake on the Shopping tab, with a setting for how long.~~ Done: Settings → "Keep screen on while shopping" (Off, 10 min, 30 min, 1 hour; set per device).

- ~~Household supplies too.~~ Done 27 Dec: "Household supplies" place in the Pantry (salt, pepper and other food stay in Pantry), "Keep at least" level on any item, app renamed Meals & Shopping. Original: Household supplies too, not just food: toilet paper, soap, cleaning products and so on, so it's a "meals and shopping" planner.
  - Idea: a "Household" place in the Pantry (next to Pantry, Fridge, Freezer), counted at the stock take like everything else.
  - Each item gets a "keep at least" level (e.g. 4 rolls of toilet paper); when stock drops below it, it goes on the shopping list automatically. (Food comes from the meal plan; household items come from these levels.)
  - Could also suit basics like salt, oil and sauces that aren't tied to one meal.
  - Maybe rename the app (e.g. "Meals & Shopping"). Changes the version 1 scope in CLAUDE.md.
  - One-off items already cover things bought now and then.

- ~~Leaving a meal or pantry item edit without saving loses changes.~~ Done: asks "Save your changes?" (Save / Don't save / Keep editing), and the Save button stays pinned at the bottom.

- ~~Scan the pantry for duplicates and things to fix.~~ Done: Pantry → Tidy up lists likely duplicates (merge or mark as different), items with no shop, and leftovers not used anywhere.

- ~~Optional add-ons for meals.~~ Done: "Add-on" button on an ingredient in the meal editor; tap a planned dinner on the Week tab to choose add-ons or leave things off for that day. Original: mark some ingredients as optional (e.g. pickles, jalapeños on a beef burger) and choose them each time the meal is planned, like ordering at McDonald's. Regular ingredients could be left off too. The base meal stays the same.
  - Idea: in the meal editor, tick "optional" on an ingredient. On the Week tab, tapping a planned dinner shows its add-ons to switch on or off for that day.
  - The shopping list and "had it" stock only count the add-ons chosen.

## Small things Claude noticed while building

- ~~The shop box on a meal's ingredient row has no little arrow.~~ Done.
- ~~Long staple names wrap onto two lines on the Week tab.~~ Done: the meal name now shows first, with the slot underneath.
- ~~One-off shopping items.~~ Done: "+ Add a one-off item" on the Shopping tab. Original: The shopping list only has what comes from meals. There's no way to add a one-off item (e.g. dishwashing liquid).

## Still to build

- ~~Stage 7: reminders.~~ Done 27 Dec: web push from a Supabase function on a 15-minute schedule; times in Settings; tested on iPhone.

## Later, not version 1

- Training plan
- Weight tracking
- Saving recipes from websites
