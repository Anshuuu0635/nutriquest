# 🥗 NutriQuest

A gamified food tracker for hostellers, families and friends. It tracks **calories, macros, fiber, sugar, saturated fat, cholesterol, sodium, 15 vitamins & minerals, and all 9 essential amino acids**. It also tells you which protein building block you're missing and what to eat to fix it.

- **Log food two ways:** type it (“2 roti, 1 katori dal and a glass of chai”) or snap a photo of your plate (AI).
- **Mess-menu friendly:** understands mess spellings like “Panneer”, “Idly”, “Kitchadi”, “Cr. of Brocoli soup”, “Gobi 65”.
- **Smart units:** katori, bowl, cup, glass, piece, slice, tbsp, 100g and more. Each food uses a sensible default.
- **Targets from your body:** age, sex, height, weight, gym days per week and goal (lose / maintain / lean muscle / gain).
- **Game layer:** daily “quest” completion %, XP and levels, streaks, badges.
- **Today + week views:** meal timeline, macro bars, alerts, smart suggestions, weekly charts and weak spots.
- **Avoid list:** add foods you want to cut out (cola, maggi…). You get a warning when you log one, and a clean streak when you don't.
- **Multiple profiles** on one device, **light/dark mode**, installable on your phone (PWA), works offline.
- **Private:** all data stays in your browser's localStorage. No backend, no login.

## Run locally

No build step. Any static server works:

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173.

## Deploy to GitHub Pages

1. Push this folder to a GitHub repo.
2. Repo → **Settings → Pages** → Source: *Deploy from a branch* → `main` / root.
3. Open `https://<you>.github.io/<repo>/` on your phone and use **Add to Home Screen**.

## Photo recognition (optional)

Photo logging, and estimates for foods not in the built-in list, use Claude (`claude-opus-5-5`) with structured JSON output. Each user pastes their own Anthropic API key in **Profile → AI photo recognition**. The key stays in that browser and is sent only to `api.anthropic.com`. Without a key, typed logging and search still work fully offline.

> ⚠️ Because the key lives in the browser, only use your own key on your own device. Don't hard-code a key into the repo.

## Where the numbers come from

| What | Source |
|---|---|
| Food values | ~170 common Indian + global foods (incl. ~70 South / North Indian hostel-mess dishes: pongal, vada, rasam, poriyal, kootu, BBJ, BPB…), per 100 g, approximated from USDA FoodData Central and IFCT 2017 (`js/foods.js`) |
| Calories | Mifflin–St Jeor BMR × activity (1.3 + 0.06 × gym days) ± goal adjustment |
| Protein | 0.9–1.8 g/kg depending on gym days, +0.2 g/kg when cutting or building muscle |
| Vitamins & minerals | ICMR-NIN 2020 / US DRI adult values by sex and age |
| Sugar, sat fat | ≤10% of calories (WHO) |
| Amino acids | Estimated from protein grams × the amino profile of each food family (cereal, legume, dairy, egg, meat, soy…) against WHO/FAO 2007 mg/kg requirements |

Home-cooked food varies a lot, so treat every number as a good estimate, not lab-exact.

## Project structure

```
index.html            app shell
css/styles.css        theme (light/dark), layout
js/app.js             views, add-food sheet, gamification
js/foods.js           food database, amino-acid profiles, rich-source lists
js/nutrition.js       targets, totals, completion score, insights
js/parser.js          free-text meal parser + food search
js/ai.js              Claude photo / text estimation
js/store.js           localStorage profiles & logs
sw.js, manifest       offline + installable PWA
```

To add a food, add one row to `RAW` in `js/foods.js`. The comment at the top lists the column order.
