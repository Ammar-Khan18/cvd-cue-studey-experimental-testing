# CVD Cue Study — demo shop

A **standalone desktop e-commerce website** ("DemoBazaar") used to study **how much each individual non-colour cue helps** people with colour vision deficiency (CVD). The same shop can be shown in six versions, each adding exactly one accessibility cue, so each change can be compared on its own.

It is a research prototype for a university HCI study, based on Sajek, Korotenko & Kyrychok (2025, *J. Imaging*). It is **not** affiliated with any real shopping app, and nothing can be purchased in it.

**Team:** Faysal Ismail (29284), Shaheer Hussain (29002), Ammar bin Amir Khan (29296)

> **Opening the site runs the guided study by default.** It replaces the external form entirely — asking the tap-only questions, passively logging behaviour, and syncing to a Google Sheet. See **[Study mode](#study-mode)** below. Append **`?shop=1`** (or `?study=0`) to get the plain facilitator shop instead (pick the version manually, record answers elsewhere). The legacy paper/Forms items still live in [`questionnaire.txt`](questionnaire.txt) for reference.

## What it is

A full **desktop storefront** with a sticky header (logo, search, My Orders, cart), a category bar, and these pages, wired on a hash router + in-page links:

- **Home** (`#/home`) — promo banner, category tiles, product grid.
- **Search / category** (`#/search`) — filters sidebar + results grid.
- **Product** (`#/product`) — large gallery + buy box with colour swatches, size chips, quantity, stock state, Add to Cart (this is where the picker's cues now live, inline).
- **Cart** (`#/cart`), **Checkout** (`#/checkout`, with a cue-bearing payment-method selection), **My Orders** (`#/orders`) and **Order tracking** (`#/track`).

### The six versions

In the **plain shop** (`?shop=1`) a compact **"Study version" dropdown** (A / B / T / L / S / C) sits in the header, and you can also set the version with **`&v=A…C`** in the URL. One switch flips the cues across **every** page. It's a facilitator control — collapsed and greyscale so it doesn't distract the participant. (In the default study mode the controller sets the version automatically and this dropdown is hidden.)

| Version | Shop shows | Isolates |
|---|---|---|
| A | Original colours | baseline |
| B | WCAG-adjusted colours | **colour/contrast** (B vs A) |
| T | B + tick marks / badges | **ticks** (T vs B) |
| L | B + text labels | **labels** (L vs B) |
| S | B + shape markers (cross, dashed border, outline shapes) | **shapes** (S vs B) |
| C | B + all cues | **all cues** (C vs B) |

Each version differs from the next by exactly **one** factor, on every page. Stock state (**In Stock / Only N left / Sold Out**) and order status are each drawn by one shared helper, so the baseline (A/B) conveys state by **colour only** and each cue adds exactly one non-colour channel.

The shop **records nothing** — measure task performance and ratings on the separate questionnaire.

## Answer key (per-version study data)

Participants run **all six versions in a row**, so the *answers* to the stock and tracking tasks must differ per version (otherwise they memorise them after version A). Only the **data** below changes per version — every version's visual cue treatment stays exactly as described in the table above. All of this lives in one place: the **`STUDY`** config object in [`src/index.html`](src/index.html) (keyed by version), consumed by the product page and the tracking page. The e2e suite and a dev-time startup assertion both verify these values and the Task 1 targets.

On the **Cotton Round Neck T-Shirt** product page, one colour is **Sold Out** (disabled, not addable) and one is **low stock** ("Only 2 left"). On the **order-tracking** page one step is the **current** stage.

| Version | Sold-out colour | Low-stock colour ("Only 2 left") | Current tracking step | Task 1 target (colour + size) |
|---|---|---|---|---|
| A — Original | Olive Green | Brown | Out for Delivery | **Maroon**, size **L** |
| B — Colours fixed | Maroon | Olive Green | Shipped | **Navy Blue**, size **S** |
| T — Colours + ticks | Brown | Navy Blue | Departed from Our Warehouse | **Charcoal Grey**, size **M** |
| L — Colours + labels | Black | Maroon | Reached Delivery Facility | **Brown**, size **L** |
| S — Colours + shapes | Charcoal Grey | Olive Green | Packed by Seller | **Navy Blue**, size **L** |
| C — Colours + all cues | Navy Blue | Brown | Delivered | **Black**, size **S** |

- **Product colours** (fixed set): Black, Charcoal Grey, Maroon, Brown, Navy Blue, Olive Green.
- **Sizes**: S, M, L available; XL, XXL unavailable — for every colour that isn't sold out.
- **Tracking steps**, in order: Packed by Seller → Departed from Our Warehouse → Shipped → Reached Delivery Facility → Out for Delivery → **Delivered**. Steps before the current one show as completed, the current one is highlighted, and later steps show as upcoming (greyed, not yet reached). When the current step is *Delivered*, the banner reads "Delivered!" instead of "On The Way!".
- **Task 1 targets** are guaranteed addable (colour not sold out, size available), and the **default selected colour** on the product page is never the version's Task 1 target or its sold-out colour, so participants must actively choose.

## Study mode

Open the site (e.g. `https://your-app.vercel.app/`) and it is a **self-contained, facilitator-run study session** by default — no separate Google Form needed. Everything lives in [`src/study/`](src/study/) (the controller `study.js` + `study.css`), inlined into the single-file app at build time. The plain shop is still one click away at **`?shop=1`** and behaves **exactly as before**.

**What a session runs, in order:**

1. **Setup** — none. A unique code (e.g. `P-3F9A2C`) and a random `session_id` are assigned automatically, so participants never type anything to identify themselves.
2. **Consent** — two required checkboxes (18+, agree). No colour-blindness question, age, gender, habits, or free text — ever.
3. **Practice** — one unscored warm-up task (choose a specific colour **and** size, neither pre-selected) to teach the grey instruction bar.
4. **Six parts**, one per version in a **counterbalanced order** (one of the six balanced Latin-square rows, assigned at random per session). The participant never sees the version letter — just *"Part X of 6"*. Each part is three tasks:
   - **Task 1** — find the Cotton Round Neck T-Shirt and add the target colour+size to the cart.
   - **Task 2** — tap the **sold-out** colour and Confirm (the disabled swatch becomes tappable *only here*, with a neutral selection outline that is identical for every swatch — no hint of correctness).
   - **Task 3** — open My Orders → the order → tap its **current** delivery step and Confirm.
   - After each task: a one-tap **"How easy was this task?"** (1–5). After the three tasks: **NASA-TLX** (mental demand / effort / frustration sliders, 0–100, thumb hidden until touched) plus *"cluttered"* and *"clear to read"* (1–5).
5. **Final questions** — which cues you noticed / which helped most / easiest part / parts that felt too busy (all tap-only; part numbers map back to version letters).
6. **Thank-you** — shows the auto-assigned participant code, a sync status that waits until all data is saved, and a **"Start new participant"** button that clears the session and begins a fresh one (for running several participants on the same device).

In study mode the **My Orders** screen shows a **single ongoing order** (so Task 3's *"open the order"* is unambiguous); the plain shop keeps the full three-order list.

**Symbol key.** Versions that use non-colour **symbols** (T ticks, S shapes, C both) show an always-visible **"Key"** on the product and tracking pages mapping each symbol to its meaning (e.g. `○ In stock · △ Low stock · □ Sold out`; `🚚 Current step · ✓ Completed step`). A/B (colour only) and L (text labels) show no key. *Design note:* an on-page key adds a small amount of text to the shapes version (S), so S is no longer purely non-textual — keep that in mind when comparing S against B/L.

**What it records (passively, no extra effort from the participant):** every tap (including on disabled swatches), timings relative to each task start, route changes, tab-switches, and selections — plus **one summary row per task** (correct/`cant_tell`, duration, first-tap time, tap counts, wrong taps, selection changes, ease). Rows are written to five Google-Sheet tabs: `sessions`, `trials`, `ratings`, `final`, `events`.

**Objective cognitive-load proxies.** Because a 0–100 "mental demand" slider is hard to self-quantify, every `ratings` row pairs the subjective NASA-TLX numbers with **passively measured timing for the same part** — per-task durations, **reaction times** (time to first tap), and the **gaps between tasks** — so task time can corroborate (or stand in for) the self-report. Per-task timing (`duration_ms`, `first_tap_ms`, `gap_before_ms`, `ease_ms`) is also in `trials`. Longer times generally track higher load.

**Robustness:** session state is persisted to `localStorage`, so a refresh resumes at the **same version and task**. Outgoing rows are queued in `localStorage`, retried with backoff, and flushed on page-hide via `sendBeacon`, so nothing is lost on a refresh or a brief drop-out.

**No endpoint? Still works.** With no `STUDY_ENDPOINT` configured, study mode runs fully **offline** — rows stay queued in `localStorage`. (There is no longer an on-screen CSV button; if you ever run offline, recover the queued rows from the browser console via `window.CVDStudy._downloadCSV()`.) Add **`?debug=1`** to see a live event-log panel at any time.

→ **Setup the Google Sheet + Apps Script + env vars: [`docs/STUDY_SETUP.md`](docs/STUDY_SETUP.md).**

### Version order (per-session shuffle)

Each session gets a **full random shuffle** of the six versions (a Fisher–Yates
shuffle → one of **720** possible orders), stored as `version_order` on the
session row — no one enters a number. This replaces the earlier scheme of
randomly picking one of six fixed Latin-square rows: with only six orders, two
participants run back-to-back **on the same device** collided ~1 in 6; a full
shuffle makes that ~1 in 720, so repeat sessions on a shared device almost never
share an order. (`order_row` is left blank now — kept only as a legacy column.)

Pair this with `device_id` + `device_session_seq` on the session row to tell
which sessions came from the same device, in which sequence.

## Quick start

```bash
npm install
npm run build          # writes dist/index.html (single self-contained file)
npm test               # Playwright end-to-end tests (needs: npx playwright install chromium)
```

Then open `dist/index.html` in any browser (it runs fully offline), or serve `dist/` and share the URL. **By default it opens [study mode](#study-mode).** For the plain shop add `?shop=1`; then switch versions with the header dropdown or `&v=C`, and deep-link a page with e.g. `?shop=1&v=C#/product`.

## Deploy to Vercel

The app is a **single self-contained static page** — no server, no database. Vercel just runs the build and serves `dist/`. Env vars are **optional**: set `STUDY_ENDPOINT` / `STUDY_TOKEN` only if you want [study mode](#study-mode) to sync to a Google Sheet (see [`docs/STUDY_SETUP.md`](docs/STUDY_SETUP.md)); without them the shop and offline study mode work unchanged.

**Config already in the repo:**
- `vercel.json` — `buildCommand: npm run build`, `outputDirectory: dist`, installs production deps only, and rewrites every path to `index.html`.
- `.vercelignore` — keeps `api/`, `db/`, `tests/`, etc. out of the deploy so **no serverless functions** are created.

**Option A — Vercel CLI (no GitHub needed):**
```bash
npm i -g vercel
vercel            # first run: log in + link the project (preview deploy)
vercel --prod     # promote to your production URL
```

**Option B — GitHub import (auto-deploys on push):**
```bash
git init -b main
git add .
git commit -m "CVD cue study: static desktop shop"
gh repo create cvd-cue-study --private --source=. --remote=origin --push
```
Then in the Vercel dashboard: **New Project → import the repo**. Framework preset “Other”; build settings come from `vercel.json`. It builds and deploys on every push.

No environment variables are required to deploy. Share the production URL `https://your-app.vercel.app/` — it opens the study by default. For the plain shop use `…/?shop=1` (optionally with a version, e.g. `…/?shop=1&v=C`).

## Run a study session

**Guided (recommended) — study mode:**

1. Configure the Sheet + endpoint once ([`docs/STUDY_SETUP.md`](docs/STUDY_SETUP.md)), or skip it to run offline.
2. On one device (fixed lighting/brightness), open the site (study mode is the default; no URL params needed).
3. A code and counterbalanced order are assigned automatically. The app runs consent → practice → six parts (three tasks each) → final questions → thank-you, logging everything and syncing to the Sheet. Nothing to enter or record by hand.
4. Wait for **"All data saved"** on the thank-you screen before closing.
5. **Next participant:** if each person uses their own device, just share the URL (each browser gets a fresh session automatically). If you reuse one device, tap **"Start new participant"** on the thank-you screen — the session is saved per browser, so without that a reload resumes the finished screen.

**Manual (legacy) — plain shop:** open the shop, set the version with the header dropdown per the counterbalanced order, and record answers/ratings on the separate `questionnaire.txt`. If you digitise results into a CSV with the columns listed there, `analysis/cue_effects.py` still produces the per-cue effects.

## Analyse results

The study writes five tabs to your Google Sheet (`sessions`, `trials`, `ratings`, `final`, `events`). To get the per-cue effects, export the `trials` and `ratings` tabs as CSV (**File → Download → Comma-separated values**), then:

```bash
pip install -r analysis/requirements.txt
# 1) join the per-task (trials) and per-version (ratings) tabs into one flat table
python analysis/sheets_to_flat.py trials.csv ratings.csv --out study_flat.csv
# 2) estimate how much each cue helped (B−A, T−B, L−B, S−B, C−B, C−A)
python analysis/cue_effects.py study_flat.csv
```

[`sheets_to_flat.py`](analysis/sheets_to_flat.py) maps the Sheet columns to the one-row-per-task format `cue_effects.py` expects (adding the `has_colour_fix/ticks/labels/shapes` cue flags from each version), and keeps the extra metrics (`mental_demand`, `first_tap_ms`, `gap_before_ms`, …) in the flat CSV for your own analysis. Pass `--sessions sessions.csv` to drop participants who didn't finish all six versions. `cue_effects.py` then reports each cue's effect on accuracy, errors, time, **mental demand**, effort, ease, NASA-TLX and clutter, with 95% ranges. For a quick look without Python, a pivot table in the Sheet (rows = `version`, values = mean `correct` / `duration_ms` / `raw_tlx_3`) also works.

## Data & ethics

CVD type and severity are health information. The study uses anonymous auto-generated participant codes (e.g. `P-3F9A2C`), never names, and the consent screen covers storing and using the data for research.

> **Note:** [study mode](#study-mode) collects data via a Google Apps Script web app ([`apps-script/Code.gs`](apps-script/Code.gs)) — **not** the old `api/` + `db/` Postgres path, which stays in the repo only for reference and is excluded from the Vercel deploy. The plain shop still collects nothing.
