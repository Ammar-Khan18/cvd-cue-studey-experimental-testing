# Experimental plan

Colour-vision accessibility of a mobile e-commerce interface: isolating which non-colour cues reduce errors and cognitive load for users with CVD.

**Team:** Faysal Ismail (29284), Shaheer Hussain (29002), Ammar bin Amir Khan (29296)
**Base paper:** Sajek, Korotenko & Kyrychok (2025), *Journal of Imaging* 11(8):268.

## Research questions

- **RQ1 — Effectiveness:** Do colour/contrast fixes (B) and each added cue (T, L, S) reduce task errors versus baseline (A) and versus colour-only (B)?
- **RQ2 — Cognitive load:** Does each cue, and all cues together (C), lower NASA-TLX and mental effort relative to A and B?
- **RQ3 — Trade-off:** Do added cues increase perceived clutter or effort on any task?
- **RQ4 — Attribution:** Which cue (ticks / labels / shapes) drives most of the benefit, and are any redundant?

## Design

Within-subjects, one factor (interface version) with six levels, each adding one thing to the one before so effects can be attributed:

| Version | Treatment |
|---|---|
| A | Original colours (baseline) |
| B | WCAG-adjusted colours (SC 1.4.1, 1.4.3, 1.4.11) |
| T | B + tick marks on selected / completed states |
| L | B + text labels (colour names, "Sold out", stage labels) |
| S | B + shape markers (cross line on sold-out, dashed unavailable) |
| C | B + all cues together |

**Counterbalancing:** version order follows a 6-sequence Williams square (each version follows every other exactly once). Assign participants in multiples of 6. **Equivalent task content per round** (different target, sold-out colour, prices, stage) limits learning effects; content is tied to round number, not version.

## Participants

6–12 adults with red–green CVD (protan or deutan), confirmed by the **Ishihara test**. Exploratory sample; no population-level claims. Screen with Ishihara before any task; record type and severity. Include women as well as men (the base paper's sample was all male).

## Tasks (each colour-dependent)

- **T1 — Colour & size selection:** choose a specified colour variant and size, add to cart.
- **T2 — Stock & sale status:** identify the sold-out colour and the price paid today. *(Add low-stock if implemented — see HANDOFF §10.)*
- **T3 — Order-tracking stage:** identify the current stage in the delivery timeline.

## Measures

- **Effectiveness:** success rate, error count.
- **Efficiency:** time on successful tasks.
- **Cognitive load:** NASA-TLX (Raw TLX) per round, plus a single-item mental-effort rating (1–9) per task.
- **Perceived usability:** task-ease rating (1–5) per task.
- **Trade-off:** clutter (1–5) and clarity (1–5) per round.
- **Behavioural (exploratory):** time to first tap, taps, dead taps, picker opens/time, longest pause, answer changes, wrong-colour / wrong-size / sold-out taps.

## Procedure (run in order; the app guides all of it)

1. **Screen audit & prototypes** — done: real screens reconstructed; palette B WCAG-checked; cue versions T/L/S/C built.
2. **Facilitator checklist** — one device, fixed lighting, fixed brightness, phone frame, participant seated.
3. **Informed consent** — purpose, what is recorded (incl. CVD type/severity), voluntariness, withdrawal, data handling; recorded with timestamp and form version.
4. **Ishihara screening** — plates shown on paper/standard source (not on screen); eligibility, type and severity recorded.
5. **Demographics** — age, gender, online-shopping frequency.
6. **Practice** — one untimed warm-up task so controls are learned before measurement.
7. **6 rounds × 3 tasks** — timed; the screen is hidden until "Start task".
8. **Per task:** ease (1–5) + mental effort (1–9).
9. **Per round:** NASA-TLX (6 items) + clutter + clarity.
10. **Short interview** — free-text facilitator notes on clarity vs clutter and spoken comments.
11. **Export** — download the CSV after every participant.

## Analysis

- Within-person differences between versions, per metric, overall and per task, with bootstrap 95% ranges (built-in report and `analysis/cue_effects.py`).
- Person-fixed-effects model estimating each cue's effect, validated leave-one-participant-out against a no-change baseline.
- Report descriptively given the small sample; mark weak effects "Unclear". Lead with time, effort and TLX (which move first); treat correctness cautiously.

## Ethics & data

Participant codes only (P01…), never names. CVD type/severity is health data — consent must cover storing and sharing it. Data stays in the test browser until exported; download promptly. A pilot flag marks dry-run sessions for exclusion.
