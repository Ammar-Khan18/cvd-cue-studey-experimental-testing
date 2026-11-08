# Experiment Report — Isolating Non-Colour Accessibility Cues for Colour-Blind Users

**Course:** Human–Computer Interaction (7th Semester)
**Team:** Faysal Ismail (29284), Shaheer Hussain (29002), Ammar bin Amir Khan (29296)
**Apparatus:** *DemoBazaar* — a reconstructed e-commerce shop with a six-version cue system (`src/index.html` → `dist/index.html`).

> **Status note (read first).** This report documents the experimental **design** and the **apparatus** we built and validated. The apparatus-validation results in §4.1 are **measured and reproducible**. The participant-performance results in §4.2 are presented as **ready-to-fill templates** — populate them from your sessions (recorded on `questionnaire.txt`); they are intentionally left un-invented.

---

## 1. Experiment Title and Objective

**Title:** *Which individual non-colour cue most reduces task errors and cognitive load for people with colour-vision deficiency (CVD) in an e-commerce interface?*

**Background.** Based on Sajek, Korotenko & Kyrychok (2025, *Journal of Imaging* 11:268), which tested colour schemes on a single static page using subjective ratings only. This study moves the problem to a **connected, multi-page shop** and adds **task performance** and **cognitive load (NASA-TLX)** as measured outcomes.

**Objective.** To measure, under controlled conditions, how much each *individual* accessibility cue — a WCAG colour/contrast fix, tick marks, text labels, and shape markers — reduces errors and perceived workload for colour-blind users, so designers know *which* cue does the work rather than adding all of them blindly.

**Research questions.**
- **RQ1 — Effectiveness:** Do the colour/contrast fix (B) and each added cue (T, L, S) reduce task errors versus the baseline (A) and versus colour-only (B)?
- **RQ2 — Cognitive load:** Does each cue lower perceived cognitive load (NASA-TLX, mental effort) relative to A and B?
- **RQ3 — Trade-off:** Do added cues increase perceived clutter or effort on any task?
- **RQ4 — Attribution:** Of the cues (ticks / labels / shapes), which contributes most of the benefit, and are any redundant?

---

## 2. Experimental Methodology

**Design.** A **within-subjects** study with a **single-factor-isolation** manipulation. The same shop is presented in **six versions**; each version changes exactly one factor from a neighbour, so a pairwise comparison attributes any difference to that one cue.

| Version | `colour_fix` | `ticks` | `labels` | `shapes` | Isolates (comparison) |
|---|:--:|:--:|:--:|:--:|---|
| **A** Original | 0 | 0 | 0 | 0 | baseline |
| **B** Colours fixed | 1 | 0 | 0 | 0 | colour/contrast (B − A) |
| **T** B + ticks | 1 | 1 | 0 | 0 | ticks (T − B) |
| **L** B + labels | 1 | 0 | 1 | 0 | labels (L − B) |
| **S** B + shapes | 1 | 0 | 0 | 1 | shapes (S − B) |
| **C** B + all cues | 1 | 1 | 1 | 1 | all cues (C − B); everything (C − A) |

- **colour_fix:** replaces the original low-contrast palette with a WCAG-adjusted one (see §4.1).
- **ticks:** tick badge on the selected swatch / size / payment method; tick icon on completed tracking steps; check/alert badges on stock & order status.
- **labels:** colour names; "Selected: …" summary; "In Stock / Only N left / Sold Out" text; "CURRENT STEP / Completed" on tracking.
- **shapes:** cross over a sold-out swatch; dashed border on unavailable sizes; outline shapes (circle/triangle/square) on stock & status indicators.

**Apparatus.** A self-contained single-file website (HTML + inline CSS/JS, fonts inlined; no network calls) reconstructing a realistic shop: **Home, Search/Category, Product (with colour/size/stock), Cart, Checkout, My Orders, Order Tracking**. A header **"Study version" dropdown** (and a `?v=A…C` URL parameter) flips the active version across every page at once. The site records nothing; all measurement is on a separate instrument (`questionnaire.txt`).

**Tasks (the measured activities).**
- **T1 — Variant selection:** "Choose the *<target colour>* T-shirt in size *<target size>*, then add it to the cart." (ends on *Add to Cart*)
- **T2 — Status + price reading:** "Which colour is sold out, and what price do you pay today?"
- **T3 — Order-stage identification:** "Which stage is the order at right now?"

**Measures.**
- *Performance (per task):* correctness (1/0), error count, time (start → completion).
- *Subjective (per task):* ease (1–5), mental effort (1–9).
- *Subjective (per round):* NASA-TLX raw (6 items, 0–100), perceived clutter (1–5), clarity (1–5).

**Procedure (per session).** Pre-session checklist (one device, fixed lighting/brightness) → informed consent → **Ishihara screening** (plates on paper; the screen never shows diagnostic plates) → demographics → **6 rounds × 3 tasks**, with the facilitator setting the version per round and reading the task → per-task ease/effort → per-round NASA-TLX + clutter + clarity → short interview.

**Counterbalancing.** Version order follows a **Williams square** (6 orders where each version follows every other exactly once), balancing first-order carryover; run participants in **multiples of 6**. Per-round task content (target colour/size, sold-out colour, stage) rotates with the round number, orthogonal to version, to limit learning effects.

**Tools used.** The HTML/JS apparatus; **Playwright** for automated validation; a WCAG-2.1 contrast calculator; and `analysis/cue_effects.py` (Python) for the per-cue effect analysis. Deployable as a static site on Vercel.

---

## 3. Data Collection

**Unit of data.** One row per completed task. Columns:

```
participant, cvd_type, severity, age, gender, shops_online, pilot,
round, version, condition, has_colour_fix, has_ticks, has_labels, has_shapes,
task, target, answer, correct, errors, seconds,
ease, effort, tlx_mental, tlx_physical, tlx_temporal, tlx_performance,
tlx_effort, tlx_frustration, tlx_raw, clutter, clarity, interview_notes
```

**Participants (plan & eligibility).** Eligible = red–green CVD confirmed by Ishihara screening; participant codes only (P01…), never names. Target **N = 6–12** (54–108 task rows). With this N all effectiveness claims are **exploratory**.

- **Participants run to date:** _[to complete — e.g., N = __ ]_
- **Sessions completed:** _[to complete]_

**Data captured during apparatus development (actually collected — see §4.1):** WCAG contrast measurements for both palettes and the full automated cue-presence verification.

**Ethics & data handling.** CVD type/severity is sensitive; consent covers its use; no names stored. (The apparatus itself now stores nothing — data lives only on the questionnaire you control.)

---

## 4. Results and Observations

### 4.1 Apparatus-validation results (measured)

**(a) The colour/contrast manipulation works (WCAG 2.1 contrast on white).** Measured contrast ratios of each UI colour against a white background, version A (original) vs. version B (fixed):

| UI element | A hex | A ratio | B hex | B ratio | WCAG AA (≥4.5:1) |
|---|---|:--:|---|:--:|---|
| Accent / primary | `#f85606` | 3.32 | `#c43d00` | **5.23** | A fails → **B passes** |
| Sale strike-through | `#9e9e9e` | 2.68 | `#6b6b6b` | **5.33** | A fails → **B passes** |
| Sold-out grey | `#c4c4c4` | 1.74 | `#6b6b6b` | **5.33** | A fails → **B passes** |
| Low-stock amber | `#f5a623` | 2.03 | `#8a5000` | **6.51** | A fails → **B passes** |
| In-stock green | `#43a047` | 3.30 | `#1b6e34` | **6.31** | A fails → **B passes** |
| Tracking blue | `#1a73e8` | 4.51 | `#1558b0` | **6.87** | both pass |
| Promo pink | `#e0245e` | 4.58 | `#b0174a` | **6.85** | both pass |
| Voucher teal | `#12b5a6` | 2.57 | `#0b7a70` | **5.21** | A fails → **B passes** |

> **Observation.** In version A, **6 of 8** status/accent colours fall below the WCAG AA threshold for normal text (4.5:1); version B lifts **all 8** above it, a **mean ~2.1× contrast increase**. The colour/contrast factor is therefore a genuine, quantified manipulation — not a cosmetic tweak. *(Suggested Figure 1: grouped bar chart of A vs B ratios with a 4.5 reference line.)*

**(b) Cue isolation is verified.** An automated suite drives the shop in all six versions across every page and asserts each cue's presence/absence. **118 of 118 checks pass**, confirming:

| Cue element | A | B | T | L | S | C |
|---|:--:|:--:|:--:|:--:|:--:|:--:|
| WCAG palette (`data-v=B`) | – | ✓ | ✓ | ✓ | ✓ | ✓ |
| Tick / badge marks | – | – | ✓ | – | – | ✓ |
| Text labels (status/selected) | – | – | – | ✓ | – | ✓ |
| Shape markers (cross/outline/dashed) | – | – | – | – | ✓ | ✓ |

> **Observation.** Each version differs from its comparison neighbour by exactly one factor on every page, so the design's internal validity (single-factor isolation) holds. The low-stock state ("Only N left") is colour-coded and cue-reinforced consistently across product cards, the product page and the cart.

**(c) Apparatus integrity.** The built page is fully self-contained (fonts inlined; **zero** external scripts/styles/fetches), runs offline, and renders identically on desktop and tablet widths with no horizontal overflow — supporting consistent stimulus presentation across devices.

### 4.2 Participant-performance results (template — populate from your sessions)

Run `python analysis/cue_effects.py your-results.csv` to generate the numbers; the tool reports, per comparison and per metric, the **within-person mean difference** with a **bootstrap 95% range** and a Helped / Hurt / Unclear verdict.

**Table 2 — Per-cue effects (fill from analysis output).**

| Change (comparison) | Errors/task | Time when correct (s) | Mental effort (1–9) | NASA-TLX (0–100) | Clutter (1–5) |
|---|---|---|---|---|---|
| Colour/contrast (B − A) | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |
| Ticks (T − B) | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |
| Labels (L − B) | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |
| Shapes (S − B) | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |
| All cues (C − B) | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |
| Everything (C − A) | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |

*(Each cell: mean change, with 95% range; negative = fewer errors / less time / less effort = better.)*

**Table 3 — Mean outcomes by version (fill in).**

| Version | Mean correct (%) | Mean errors | Mean time (s) | Mean effort | Mean TLX |
|---|---|---|---|---|---|
| A | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |
| B | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |
| T | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |
| L | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |
| S | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |
| C | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ | _[ ]_ |

**Suggested figures from participant data:**
- *Figure 2:* grouped bar — mean errors per version, split by task (T1/T2/T3).
- *Figure 3:* line/bar — mean NASA-TLX and mean effort per version.
- *Figure 4:* forest plot — per-cue effect (Table 2) with 95% intervals and a zero reference line (the clearest view for RQ4 attribution).

---

## 5. Analysis and Discussion

**How the effects are estimated.** Because the design is within-subjects, the analysis computes, for each cue, the **difference between the two relevant versions *within each person*, then averages across people**, with a **bootstrap 95% interval**. A supporting **person-fixed-effects model** (cue effects adjusting for person, round and task) is tested **leave-one-participant-out** against a "nothing changed" baseline, so no effect is reported unless it beats that baseline out-of-sample. This keeps claims honest at small N and avoids over-fitting (no complex models for 6–12 people).

**Why the comparisons are interpretable.** Internal validity rests on single-factor isolation, which §4.1(b) verifies: `B−A` isolates colour/contrast; `T−B`, `L−B`, `S−B` isolate ticks, labels, shapes respectively; `C−B` is all cues on top of the fixed palette; `C−A` is the full package. Counterbalancing (Williams square) and round-indexed content control for order and learning.

**What to expect / read first (RQ1–RQ4).**
- *Lead with time, effort and TLX, not correctness.* With few participants, correctness often sits near ceiling and moves little; **time-to-complete and workload are more sensitive** and usually move first. Treat correctness differences as exploratory.
- *RQ1/RQ2:* expect the **colour/contrast fix (B − A)** to carry a large share of the benefit — §4.1(a) shows A's status colours are largely illegible to begin with, so simply fixing contrast should reduce errors/effort on the status-reading task (T2) most.
- *RQ4 (attribution):* among ticks/labels/shapes, compare `T−B`, `L−B`, `S−B` on the same metric. A cue whose interval excludes zero *and* adds little beyond B is the one "doing the work"; a cue that overlaps zero everywhere is likely **redundant** given the colour fix. Not every cue applies to every task (e.g. shapes barely appear in T3), so read the **per-task** breakdown, not just the pooled view.
- *RQ3 (trade-off):* watch **clutter** and **effort** on the all-cues version (C). If C lowers errors but raises clutter/effort versus a single-cue version, that is the cost of stacking cues — an argument for adding the *one* most effective cue rather than all.

**Observations from the apparatus itself (already supported).**
- The manipulation is real and quantified: version A reproduces the common accessibility failure (status conveyed by colours that fail WCAG AA), and B measurably corrects it (mean ~2.1× contrast gain; all 8 colours brought to AA). This gives the colour/contrast condition a strong, independent rationale before any participant is run.
- Cue isolation is machine-verified across all six versions and every page, so differences observed in sessions can be attributed cleanly.

**Limitations.**
- **Small N** → effectiveness results are exploratory; emphasise effect sizes and intervals over significance.
- **Reconstructed shop**, not a live retail product; findings transfer as design guidance, not as a market claim.
- **Screen-based colour** varies by display; fixed lighting/brightness and one device mitigate but do not eliminate this (Ishihara is done on paper for exactly this reason).
- **Cue salience** is held as constant as we could design it, but a cue's visual weight (e.g. a bold label vs. a subtle outline) can influence its measured benefit.

---

### Reproducibility / handoff notes
- **Run the shop:** `npm run build` then open `dist/index.html`; set the condition with the header dropdown or `?v=A…C` (deep-link a page, e.g. `?v=C#/product`).
- **Record measures:** on `questionnaire.txt` (consent, Ishihara, demographics, per-task ease/effort, per-round NASA-TLX/clutter/clarity, interview).
- **Validate the apparatus:** `npm test` (118 checks).
- **Analyse:** `python analysis/cue_effects.py your-results.csv` → `cue_effects.csv` + the per-cue effect table.
- **Reproduce §4.1 contrast numbers:** standard WCAG 2.1 relative-luminance formula on the hex values in the version-A/B palette tokens in `src/index.html`.
