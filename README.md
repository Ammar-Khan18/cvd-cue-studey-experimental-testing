# CVD Cue Study — demo shop

A **standalone desktop e-commerce website** ("DemoBazaar") used to study **how much each individual non-colour cue helps** people with colour vision deficiency (CVD). The same shop can be shown in six versions, each adding exactly one accessibility cue, so each change can be compared on its own.

It is a research prototype for a university HCI study, based on Sajek, Korotenko & Kyrychok (2025, *J. Imaging*). It is **not** affiliated with any real shopping app, and nothing can be purchased in it.

**Team:** Faysal Ismail (29284), Shaheer Hussain (29002), Ammar bin Amir Khan (29296)

> **The questionnaire is no longer in the app.** All consent / screening / demographics / ratings / NASA-TLX / interview items live in **[`questionnaire.txt`](questionnaire.txt)** so you can build a separate form (e.g. Google Forms or a printed sheet). The app is just the shop the participant uses.

## What it is

A full **desktop storefront** with a sticky header (logo, search, My Orders, cart), a category bar, and these pages, wired on a hash router + in-page links:

- **Home** (`#/home`) — promo banner, category tiles, product grid.
- **Search / category** (`#/search`) — filters sidebar + results grid.
- **Product** (`#/product`) — large gallery + buy box with colour swatches, size chips, quantity, stock state, Add to Cart (this is where the picker's cues now live, inline).
- **Cart** (`#/cart`), **Checkout** (`#/checkout`, with a cue-bearing payment-method selection), **My Orders** (`#/orders`) and **Order tracking** (`#/track`).

### The six versions

A compact **"Study version" dropdown** (A / B / T / L / S / C) sits in the header, and you can also set the version with **`?v=A…C`** in the URL. One switch flips the cues across **every** page. It's a facilitator control — collapsed and greyscale so it doesn't distract the participant.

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

## Quick start

```bash
npm install
npm run build          # writes dist/index.html (single self-contained file)
npm test               # Playwright end-to-end tests (needs: npx playwright install chromium)
```

Then open `dist/index.html` in any browser (it runs fully offline), or serve `dist/` and share the URL. Switch versions with the header dropdown or `?v=C`; deep-link a page with e.g. `?v=C#/product`.

## Deploy to Vercel

The app is a **single self-contained static page** — no server, no database, no env vars. Vercel just runs the build and serves `dist/`.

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

No environment variables are required. Share the production URL (optionally with a version, e.g. `https://your-app.vercel.app/?v=C`).

## Run a study session

1. Open the shop on one device, fixed lighting, brightness fixed.
2. Set the version for the round with the header dropdown (use a counterbalanced order across participants — see `questionnaire.txt`).
3. The participant does the shopping tasks on the site.
4. Record answers and ratings on the **separate questionnaire** (`questionnaire.txt`). If you digitise results into a CSV with the columns listed there, `analysis/cue_effects.py` still produces the per-cue effects.

## Analyse results

```bash
pip install -r analysis/requirements.txt
python analysis/cue_effects.py your-results.csv
```

## Data & ethics

CVD type and severity are health information. Use participant codes (P01, P02…), never names, and make sure your consent form covers storing and sharing this data.

> **Note:** the `api/`, `db/` and in-app central-sync code are now **unused** (the app collects no data). They remain in the repo for reference; delete them if you don't plan to collect data digitally.
