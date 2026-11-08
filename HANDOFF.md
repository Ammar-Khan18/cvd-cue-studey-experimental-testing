# Handoff for Claude Code

> **⚠️ Update — the app is now a standalone desktop shop, not the in-app study tool.**
> On request, the in-app study flow (facilitator panel, consent/Ishihara/demographics pages, timed tasks, per-task and per-round questions, CSV/sync/report) was **removed**. `src/index.html` is now just a **desktop e-commerce website** ("DemoBazaar") with the **A/B/T/L/S/C** version switcher (and `?v=` param) — see **README.md**. All measurement questions were moved to **`questionnaire.txt`** to be run as a separate form. The six-version cue system, the `has_*` flags, the low-stock state and `analysis/cue_effects.py` are unchanged and still valid. The sections below describe the *earlier* in-app study design and are kept for background and in case the team wants to revive it.

This document is the implementation brief. Read it fully before changing anything. It explains what the project is, what already works, what still needs building to match the experimental plan, and how to deploy it. When in doubt, preserve the study's measurement integrity (described below) over convenience.

---

## 1. What this project is

A within-subjects HCI study tool. It reconstructs a mobile e-commerce shopping flow and asks colour-blind participants to do colour-dependent tasks under different visual treatments, so the team can measure which accessibility changes actually reduce **errors** and **cognitive load** — and by how much.

- Based on **Sajek, Korotenko & Kyrychok (2025, _Journal of Imaging_ 11:268)**, which tested colour schemes on one static web page using subjective ratings only. This study moves the problem to connected **mobile** screens and adds **task performance** and **cognitive load (NASA-TLX)** as measured outcomes.
- Case study domain: a reconstructed mobile e-commerce product flow (not affiliated with any real brand; nothing is purchasable).
- Team (put on all submissions, names + IDs under the title): **Faysal Ismail (29284), Shaheer Hussain (29002), Ammar bin Amir Khan (29296)**.

### Research questions (updated for the 6-version design)

The original plan compared 3 versions (A baseline / B colour-fixed / C colour+all cues). **That has been superseded**: version C bundled ticks, labels and shapes together, so it could not show which cue did the work. The app now runs **6 versions** so each cue is isolated. Update the paper and plan to match.

- **RQ1 — Effectiveness:** Do colour/contrast fixes (B) and each added cue (T, L, S) reduce task errors versus the baseline (A) / versus colour-only (B)?
- **RQ2 — Cognitive load:** Does each cue, and all cues together (C), lower perceived cognitive load (NASA-TLX, mental effort) relative to A and B?
- **RQ3 — Trade-off:** Do added cues increase perceived clutter or effort on any task?
- **RQ4 — Attribution (new):** Of the cues (ticks / labels / shapes), which contributes most of the benefit, and are any redundant?

---

## 2. The 6 versions — do not break this

Every version is the **same screens** with one controlled difference. The whole study depends on this being clean. A single factor leaking across versions invalidates the comparison.

| Version | `has_colour_fix` | `has_ticks` | `has_labels` | `has_shapes` | Isolates (comparison) |
|---|:--:|:--:|:--:|:--:|---|
| **A** Original | 0 | 0 | 0 | 0 | baseline |
| **B** Colours fixed | 1 | 0 | 0 | 0 | colour/contrast (B − A) |
| **T** B + ticks | 1 | 1 | 0 | 0 | ticks (T − B) |
| **L** B + labels | 1 | 0 | 1 | 0 | labels (L − B) |
| **S** B + shapes | 1 | 0 | 0 | 1 | shapes (S − B) |
| **C** B + all cues | 1 | 1 | 1 | 1 | all cues (C − B); everything (C − A) |

What each flag turns on, across every screen (the three task screens **and** the fuller shop pages — one switch flips the whole site):
- **colour_fix:** swaps the original palette for the WCAG-adjusted palette (accent, strike-through, promo, voucher, tracking, low-stock amber, in-stock green). Driven by `data-v="A"` vs `data-v="B"` on `#app`.
- **ticks:** a tick badge on the selected colour swatch, size chip and selected payment method; a tick icon on completed tracking steps instead of a grey dot; an alert badge on low-stock, a check/alert/truck badge on stock + order-status indicators.
- **labels:** colour names under the product thumbnails; a "Selected: …" summary line; "Sold out" / "Only N left" / "In Stock" text chips (cards, product, picker, cart, orders); a "Selected" tag on the chosen payment method; a "CURRENT STEP" / "Completed" text label on tracking steps.
- **shapes:** a diagonal cross line over a sold-out swatch; a dashed border on unavailable size chips; an outline shape (circle/triangle/square) on stock, order-status and payment indicators.

The stock and status indicators are produced by a single `stockMark(v, state, n)` / `orderStat(v, o)` helper, so the baseline (A/B) conveys state by **colour only**, and each cue adds exactly one non-colour channel — preserving cue-isolation on the new pages.

These are controlled in `src/index.html` by the `CONF` map and the `cf(v)` helper, and reflected on `#app` via `data-v` / `data-label` / `data-shape` attributes that the CSS keys off. **When you refactor, keep one source of truth for which cue each version shows, and keep the four boolean flags in every exported data row.**

### Counterbalancing

Version order is a **Williams square** (`SEQS` in the source): 6 orders where each version immediately follows every other version exactly once, balancing first-order carryover. The app auto-selects the next order by how many participants are already stored, rotating A→B→… across participants. **Use a multiple of 6 participants (6 or 12).** Keep this; do not switch to random orders.

### Per-round content

Each of the 6 rounds uses different but equivalent task content (`ROUNDS` in the source): different target colour/size, different sold-out colour, different prices, different current tracking stage. This limits learning effects (a participant can't reuse a memorised answer). Content follows the **round number**, not the version, so it stays orthogonal to the A–C comparison. Keep that property.

---

## 3. Current state — what already works

The single-file app (`src/index.html`, built to `dist/index.html`) already implements:

- **Single full-screen flow (no sidebar).** One phone-width screen at a time, centered on desktop (`#frame`), full-bleed below 460px. The facilitator/question pages are greyscale and high-contrast (Atkinson Hyperlegible) so they never compete with the colours under test. **The questionnaire is never shown beside a task** — during a timed task only the shopping UI is visible (no progress bar, no version label, no study chrome). This replaced an earlier two-pane sidebar layout (handoff 1) because showing the form during the task added cognitive load — the exact thing being measured.
- **Session setup:** participant ID + version order + demographics (CVD type, severity, age, gender, online-shopping frequency). ID and CVD type are required.
- **Guided flow (full-screen pages):** facilitator checklist → informed consent → Ishihara screening → demographics, then for each of 6 rounds → for each of 3 tasks: a **brief** page, then a **timed run** showing only the shop. **T1** ends when the participant taps **Add to Cart**; **T2/T3** show the shop full-screen with a **Done** button that stops the clock, after which the answer question(s) appear on their own page (shop hidden). Then an **ease (1–5) + mental-effort (1–9)** page. After each round: **NASA-TLX (6 items) + clutter + clarity**. After the final round: a short interview page. **`seconds` = Start → task completion** (Add to Cart / Done); answering is off the clock.
- **The three task screens** (product page, colour/size picker, order tracking), faithfully rebuilt from the Figma prototype, with all six versions' cue variations.
- **A fuller fake storefront + in-app version toggle (handoff 2, preview/QA only).** Home, Search/category results, Cart, Checkout and an Orders list wrap the three task screens, sharing a hash router (`#/home`, `#/search`, `#/product`, `#/picker`, `#/cart`, `#/checkout`, `#/orders`, `#/track`) and a bottom nav (Home / Categories / Cart / Account). A labelled switcher on the setup page — and the URL param **`?v=A…C`** — previews any one version across the whole shop. **This surface logs nothing, is hidden/unreachable during a timed task, and never drives a real session** (real sessions use the counterbalanced order; the manual toggle would bypass counterbalancing). A colour-coded **low-stock** state ("Only N left", amber, reinforced by the active version's cues) now sits alongside in-stock and sold-out on product cards, the product page and the picker — so "in stock / low stock / out of stock" is real. Each version still differs from the next by exactly ONE factor on every page.
- **Measured automatically:** correctness, error counts, time (overall + to first tap), taps, dead taps, picker opens, time in picker, longest pause, answer changes, wrong-colour / wrong-size / sold-out taps.
- **Storage (local):** every finished task is written to `localStorage` immediately (survives refresh). All participants accumulate in one list.
- **Central database sync (built):** when served over http(s), each saved row is also POSTed to `/api/submit` and upserted into Postgres by `row_id`, so results from every device land in one place. A per-device outbox in `localStorage` retries on failure and on reconnect, so nothing is lost offline. Sync is disabled automatically on `file://` (there is no server). The facilitator panel shows a one-line sync status. `GET /api/results?token=ADMIN_TOKEN` downloads the merged dataset. See §8.
- **CSV export:** a floating download button (top-right of the frame) with a live row count, shown on the setup and results pages (hidden during tasks), exporting this device's local copy as a fallback. "Delete saved results" (two-press confirm) on setup clears the local copy and outbox (not the server).
- **Built-in "What each change did" report:** per-cue, per-metric effect table with bootstrap 95% ranges and Helped / Hurt / Unclear verdicts; filterable by task. Its numbers match `analysis/cue_effects.py`.
- **Tests:** `tests/e2e.spec.js` drives a full 6-round session and checks cue presence per version, data integrity, and the report. Keep this green.

---

## 4. Study steps still to build (the experimental plan)

The research plan's procedure is: **screen audit → build & WCAG-check prototypes → pilot → informed consent → timed tasks on one device under fixed lighting → NASA-TLX → short interview.** The app currently starts at demographics and ends at the CSV. Add the missing steps so a facilitator can run the **entire** protocol from the app. Build these as new phases in the existing `W.phase` state machine. Order:

1. **Facilitator pre-session checklist (new).** A short screen the facilitator confirms before starting: one device, fixed lighting, screen brightness fixed, phone frame used, participant seated. Record nothing except a `checklist_ok` flag + timestamp. This operationalises the plan's "one device under fixed lighting".

2. **Informed consent (new).** Show the study purpose, what is recorded (including that CVD type/severity is stored **in a central database on a server the team controls, not just on the device**), voluntariness and withdrawal, and data handling. Capture: `consent_given` (must be true to proceed), `consent_at` timestamp, and the consent-form version string. Link to the full consent document (add it under `docs/`). Do not collect a signature in the app — record that written/verbal consent was obtained on paper.

3. **Ishihara screening (new).** The plan requires CVD confirmed by the Ishihara test. Plates are shown on paper or a separate standard source (the app must not render diagnostic plates itself — screen colour reproduction is not valid for diagnosis). The app records the **result**: `ishihara_passed` (eligible = red-green CVD confirmed), `ishihara_plates_shown`, `ishihara_plates_correct`, and moves CVD type/severity capture here. If not eligible, stop the session cleanly and don't write task rows.

4. **Demographics (exists).** Keep, but move it to run after screening.

5. **Practice / warm-up round (new).** One short, untimed practice task on a neutral version (suggest B) so the participant learns the controls before measurement. Mark every practice row `is_practice=1`, or better, don't write practice rows at all — but DO let them see one tick/label/shape example so first-contact novelty doesn't land on round 1. Decide with the team; default to: one untimed practice task, not saved.

6. **6 rounds × 3 tasks (exists).** No change.

7. **Per-task ease + mental effort (exists).** No change.

8. **Per-round NASA-TLX + clutter + clarity (exists).** Keep. Optional improvement: add the NASA-TLX pairwise-weighting step if the team wants weighted TLX rather than Raw TLX — confirm first; Raw TLX is acceptable and simpler.

9. **Short interview (new).** After the final round, a free-text notes field (facilitator-filled) capturing clarity-vs-clutter feedback and any spoken comments. Save as `interview_notes` (session-level; attach to the session, e.g. on a dedicated `kind=interview` row or as a column on every row of that session).

10. **Results + report + CSV (exists).** Keep.

Add a **pilot flag**: a toggle on setup that marks a whole session `pilot=1` so pilot runs can be excluded from analysis without deleting them.

### New data columns to add

Add these to the exported CSV (and to `cue_effects.py`'s known-but-optional set so older files still load):
`checklist_ok, consent_given, consent_at, consent_version, ishihara_passed, ishihara_plates_shown, ishihara_plates_correct, is_practice, pilot, interview_notes`.

---

## 5. Data model (current CSV columns)

One row per completed task, identified by a stable `row_id` (`<session>-r<round>-T<task>`) used as the database primary key so re-sends (when ease/effort/TLX are added to a row later) upsert instead of duplicating. Current columns, in order:

```
row_id, session_id, participant, cvd_type, severity, age, gender, shops_online,
sequence, round, version, condition, has_colour_fix, has_ticks, has_labels, has_shapes,
task, target, answer, correct, errors, seconds,
first_tap_seconds, taps, dead_taps, picker_opens, picker_seconds, longest_pause_seconds,
answer_changes, wrong_colour_taps, wrong_size_taps, sold_out_taps,
ease, effort, tlx_mental, tlx_physical, tlx_temporal, tlx_performance, tlx_effort, tlx_frustration,
tlx_raw, clutter, clarity, device_width, saved_at
```

Rules to preserve:
- `correct` is 1/0; `errors` counts wrong/ sold-out taps (T1) or a wrong answer (T2/T3).
- `seconds` is the whole task; speed analysis uses correct tasks only.
- The four `has_*` flags must always match the version per the table in §2.
- Never store participant names. `participant` is a code (P01…).

---

## 6. Analysis (`analysis/cue_effects.py`)

Already written. It:
- Computes, for each change (colours, ticks, labels, shapes, all-cues, everything), the **within-person difference** between the two relevant versions, averaged across people, with a bootstrap 95% range, per metric (correct, errors, time-when-correct, effort, ease, TLX, clutter), overall and per task.
- Fits a small **person-fixed-effects model** (effect of each cue adjusting for person, round, task) and tests it **leave-one-participant-out** against a no-change baseline, so it never reports a model that doesn't beat "assume nothing changed".
- Only reports the versions actually run; it does not extrapolate to untested designs.
- Writes `cue_effects.csv` with every number.

Keep this honest. With 6–12 participants, results are **exploratory** — the script already prints that warning and marks weak results "Unclear". Do not add complex models (neural nets, big ensembles); they will memorise this few people.

---

## 7. Tech stack & build

- **No framework.** One self-contained HTML file with inline CSS + vanilla JS. Keep it that way unless the team asks otherwise — it must run offline from a single file and be trivial to host and archive with the paper.
- `src/index.html` is the source; `scripts/build.js` inlines the two web fonts (Roboto for the shop UI, Atkinson Hyperlegible for the facilitator panel) into `dist/index.html`.
- `npm run build` → `dist/index.html`. `npm test` builds then runs `tests/e2e.spec.js`.
- Node 20+. Tests use Playwright/Chromium (`npx playwright install chromium` once).

If you refactor the source for maintainability (it is one large file), you may split JS/CSS into `src/` modules **as long as the build still emits one self-contained `dist/index.html`** and the tests stay green.

---

## 8. Deployment (Vercel + central database)

The app deploys on **Vercel**, which serves the built static page **and** runs the two Node functions in `api/`. Results sync to a central Postgres database so every participant's data lands in one place, on any device.

Pieces already in the repo:
- `api/submit.js` — `POST /api/submit`, upserts rows into Postgres by `row_id` (idempotent; optional `INGEST_TOKEN` header check).
- `api/results.js` — `GET /api/results?token=ADMIN_TOKEN[&format=csv|json]`, downloads the full merged dataset. `ADMIN_TOKEN` is a **server-side secret**.
- `api/_db.js` — a `pg` pool reading `DATABASE_URL`.
- `db/schema.sql` — the `responses` table (whole row stored as JSONB keyed by `row_id`, so new columns need no migration).
- `vercel.json` — `buildCommand: npm run build`, `outputDirectory: dist`, functions in `api/`.

One-time setup:
1. **Create a Postgres database.** Easiest: Vercel dashboard → Storage → create Postgres (it sets `DATABASE_URL` for you). Or use Neon / Supabase and copy their connection string.
2. **Create the table:** run `db/schema.sql` once against that database (Vercel/Neon/Supabase all have a SQL console).
3. **Set environment variables** in Vercel → Project → Settings → Environment Variables: `DATABASE_URL` (if not auto-set), `ADMIN_TOKEN` (a long random string), and optionally `INGEST_TOKEN`. `.env.example` lists them. If you set `INGEST_TOKEN`, it is baked into the client at build time (so it only deters casual abuse — it is visible in the page source).
4. **Import the repo into Vercel** (New Project → import from GitHub). Vercel runs the build and deploys on every push; no deploy workflow is needed. `.github/workflows/ci.yml` still runs the Playwright tests on pushes/PRs.
5. **Download data anytime:** `https://<your-app>.vercel.app/api/results?token=<ADMIN_TOKEN>` → CSV of all participants, from any device.

Local dev with the API: `vercel dev` (reads `.env.local`). Plain `npm run build` + opening `dist/index.html` works too, but sync is disabled on `file://` — serve over http to exercise the API.

### What this changes about data

- **Central, not per-device.** Rows are written to Postgres as they are saved, so you no longer have to collect a CSV from each device. The local copy + CSV remain as an offline fallback; a device that was offline drains its outbox to the server on reconnect.
- **Keep one production URL.** `localStorage` (the offline buffer) is per-origin, so run sessions from the stable production URL, not from per-deploy preview URLs.
- **Consent must cover off-device storage** (see §4 and §10): data now leaves the device and lives on a server the team controls. Still participant codes only — never names.
- **Do not commit secrets.** `.env*` is git-ignored. `ADMIN_TOKEN` lives only in Vercel's env vars.

GitHub Pages is **not** suitable here — it cannot run the `api/` functions, so central sync would not work. Netlify works if you port `api/` to Netlify Functions.

---

## 9. Create the repo & first deploy

```bash
# from the project root
git init -b main
git add .
git commit -m "Initial import: CVD cue study tool, central DB sync, analysis"

# create on GitHub (private recommended — study materials, though no secrets are committed)
gh repo create cvd-cue-study --private --source=. --remote=origin --push
```

Then import the repo into Vercel and set the env vars (see §8). Vercel builds and deploys on every push.

---

## 10. Known issues & decisions to confirm with the team

1. **Low stock — DONE (handoff 2).** A cue-bearing low-stock state now exists everywhere stock appears (product cards, product page, picker, cart): amber colour (contrast-fixed under `colour_fix`), reinforced by the active version's cues — an "Only N left" text (labels), an alert badge (ticks) and an outline shape (shapes). It is driven by one `stockMark(v, state, n)` helper so every page stays cue-isolated. Each round has a `low` colour distinct from its target and sold-out colours. **Note on measurement:** the three measured tasks are deliberately unchanged — **T2 still asks the sold-out colour + sale price** (not low-stock), and during a task the participant's selected colour is always in-stock, so the low-stock state enriches the shop without altering what T1/T2/T3 score. If the team wants T2 to also probe the low-stock reading, that is a measurement change to **propose and confirm first** (it would change the T2 answer set and the paper).
2. **T, L, S are not in the Figma file.** They were derived in code from version C's parts. If the team wants the Figma to match the study, add T/L/S frames there too.
3. **Shapes don't appear in T3; ticks barely appear in T2.** Expected — not every cue applies to every task. The report's per-task tabs handle this; just don't over-read a cue as useless from the "all tasks" view.
4. **Sample size.** 6–12 participants → 54–108 task rows from very few people. Keep all claims exploratory; lead with time/effort/TLX (which move first), not correctness.
5. **Health data, now stored centrally.** CVD type/severity is sensitive and is written to the central database. Participant codes only (never names); the consent form and your course's ethics expectations must cover storing this data off-device on a server the team controls, and who can access it via `ADMIN_TOKEN`.
6. **Accessibility of the tool itself.** The participant is colour-blind; keep every control legible without colour, keep focus states visible, respect reduced motion (there is a `prefers-reduced-motion` block), and keep tap targets ≥ 44px. The facilitator/question pages are already greyscale — keep them that way.

---

## 11. Definition of done

- [ ] All §4 study steps implemented as phases, in order, with the new data columns populated.
- [ ] Low-stock decision made and implemented or documented.
- [ ] `npm run build` emits a single self-contained `dist/index.html`; `npm test` passes, including new tests for the consent / screening / practice / interview steps.
- [ ] A full 6-round session produces a CSV whose `has_*` flags match §2 for every row, and `cue_effects.py` runs on it without error.
- [ ] Deployed on Vercel with `DATABASE_URL` + `ADMIN_TOKEN` set; a full session's rows appear in the database, `GET /api/results?token=…` returns the merged CSV, and the facilitator panel shows rows syncing.
- [ ] Offline resilience verified: with the network off, a session still completes and its rows drain to the server on reconnect (local CSV remains a fallback).
- [ ] README updated if the flow or columns change; this handoff updated if the design changes.
- [ ] The paper/experimental plan updated from 3 to 6 versions, with RQ4 added.
- [x] **Full-screen flow (handoff 1):** no sidebar; questions only on their own pages after tasks; task screens show only the shop (+ a Done button for T2/T3); data model, columns and `has_*` flags unchanged; tests green.
- [x] **Fuller shop + version toggle (handoff 2):** Home → Search → Product → Picker → Cart → Checkout → Orders → Tracking all reflect the active version's cues; a colour-coded, cue-bearing low-stock state exists; a facilitator can switch versions from the setup page and via `?v=`, never during a timed task; non-task pages log nothing; cue-isolation holds on every page; `npm run build` emits one `dist/index.html`; `npm test` passes.
