# CLAUDE.md – Meals & Shopping (was Meal Planner)

## About this project

A personal meal planning and shopping app for Richard only, covering food and household supplies (toilet paper, soap, cleaning products). It runs on iPhone (added to the home screen, opening full screen) and on Mac in the browser, with data synced between the two. There are no other users and no sharing.

Richard does not write code. You build the app and explain decisions in plain English.

## How to work

- Build in the stages below, one at a time. Each stage must be usable.
- At the end of each stage, stop and check in with Richard before starting the next one.
- Don't jump ahead or add features that aren't in version 1.
- Ask before adding any new service, library or paid product.
- When Richard needs to run something, say exactly where to run it (for example, "Run this in Terminal:").
- Explain any step Richard has to do himself (accounts, settings, keys) one step at a time.
- Commit to Git at sensible points and push to GitHub (username richiethekyd-arch).

## Agreed technical choices

- Type of app: an installable web app (PWA), so it runs on both iPhone and Mac
- Database, sign-in and scheduled jobs: Supabase (Free plan)
- Hosting: GitHub Pages
- Project folder: ~/Rich_Personal/meal-planner. Git is already set up there.
- The existing test files (index.html, style.css, meals.js, app.js) can be replaced.
- Keep the setup simple. Richard has to be able to maintain it with your help.

## Version 1 features

### Meals

- A library of breakfasts, lunches, dinners and snacks
- Each meal has a name, ingredients (quantity, unit, shop), a recipe and cooking notes
- Meals can be added, edited and removed in the app

### Weekly plan

- Dinners are picked day by day, Monday to Sunday
- Breakfasts, lunches and snacks are weekly staples that carry over until changed

### Shopping list

- Built automatically from the week's plan
- Quantities added up across meals
- Anything already in stock is taken off
- Grouped by shop: Countdown, Veggie shop (Massey), Meat shop
- Items can be ticked off while shopping

### Pantry and stock

- Tracks pantry and fridge stock over time, including basics like salt, pepper, oil and sauces
- Updated by hand at the Sunday stock take. Between stock takes it's almost live: ticking a shopping item adds it, ticking a dinner as had takes its ingredients off (changed 27 Dec from "nothing is deducted automatically").
- Household supplies are tracked too (a "Household supplies" place; food basics like salt and pepper stay in Pantry), and any item can have a "keep at least" level that puts it on the shopping list when stock drops below it (added 27 Dec)
- Each ingredient uses the same unit everywhere (in recipes and in the pantry) so that stock can be taken off the shopping list

### Reminders

- Sunday 7:30pm: pick meals and do the stock take
- Monday 4pm: go shopping
- Sent as web push notifications from a Supabase scheduled job (iPhone web apps can't schedule their own notifications). Richard turns notifications on with a button inside the installed app.
- If push turns out to be unreliable, tell Richard and suggest repeating iPhone reminders instead

### Settings

- Add, rename or remove shops
- Change reminder days and times
- Theme: follow the phone, light, or dark

### Look and feel

- Clean and minimal, with some colour
- Bottom tabs: Week, Pantry, Shopping, Meals (the order of the weekly routine; Meals is the library, so it's last). Settings is reached from a gear icon.
- Easy to use one-handed in a shop: large tap targets, important actions within thumb reach

## Build stages

1. App shell: the four tabs and the theme setting, deployed to GitHub Pages and installable on iPhone. No data saved yet.
2. Database and sign-in: Supabase set up, Richard signs in once on each device, data syncs between them, and only Richard can read or write it.
3. Meals: the meal library, with the starting data below loaded
4. Week: dinners by day, weekly staples
5. Pantry: stock list and a quick Sunday stock-take screen
6. Shopping list: built from the plan, quantities added up, stock taken off, grouped by shop, tick-off, and shops editable in Settings
7. Reminders: push notifications on the Supabase schedule, with times editable in Settings

All 7 stages done 27 Dec. Reminder setup lives in supabase/functions/send-reminders (deployed by pasting into the Supabase dashboard editor, "Verify JWT" off) and supabase/11_reminders.sql. Its secrets (VAPID keys, CRON_SECRET) are in ~/.meal-planner-secrets.json on Richard's Mac and in Supabase → Edge Functions → Secrets, never in Git. This Supabase project grants no table access automatically, including to service_role, so new tables need explicit grants.

## Starting data

Dinners (ingredients by shop). Richard will fill in quantities in the app.

- **Chicken burger**: Countdown: burger buns, cheese slices, Greek yoghurt, mustard, pickles, coleslaw mix. Veggie shop: tomato, lettuce. Meat shop: skinless chicken thighs.
- **Beef burger**: Countdown: burger buns, cheese slices, Greek yoghurt, mustard, pickles, coleslaw mix. Veggie shop: tomato, lettuce. Meat shop: lean beef mince (5%).
- **Butter chicken**: Countdown: butter chicken packet, Indian-flavoured canned tomatoes, Greek yoghurt, rice. Veggie shop: onion, spinach. Meat shop: skinless chicken thighs.
- **Fried rice**: Countdown: rice, frozen veg. Meat shop: chicken breast.
- **Chicken pasta**: Countdown: fresh pasta, tomato pasta sauce. Veggie shop: spinach. Meat shop: chicken breast.
- **Bolognese**: Countdown: pasta, canned tomatoes. Veggie shop: onion, grated carrot, spinach. Meat shop: lean beef mince (5%).
- **Chicken stir-fry**: Countdown: rice, frozen veg, stir-fry sauce. Meat shop: chicken breast.
- **Steak and salad**: Countdown: salad bag, coleslaw mix, Greek yoghurt. Veggie shop: kumara, tomato, lettuce. Meat shop: lean steak.

Staples:

- Weekday breakfast: oats with apple
- Weekday lunch: home-cooked rice, tuna and crackers
- Weekend breakfast: eggs on a muffin, or an omelette
- Weekend lunch: leftovers
- After-dinner snack: Greek yoghurt and berries

## Later, not version 1

Set the app up so these can be added later without a rebuild: training plan, weight tracking, and saving recipes from websites.
