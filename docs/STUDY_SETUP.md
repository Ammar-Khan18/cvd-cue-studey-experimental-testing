# Study mode — setup & data collection

Study mode runs the whole session **inside the website** (replacing the old
Google Form) and streams the data to a **Google Sheet** via a tiny Apps Script
web app. This guide sets up that pipeline end to end.

> You can skip all of this and still run sessions: with **no endpoint
> configured**, study mode works fully **offline** and the facilitator can
> **Download CSV** from the thank-you screen. The steps below are only needed if
> you want data to flow automatically into a shared Sheet.

---

## 1. Create the Google Sheet

1. Go to <https://sheets.google.com> and create a **new blank spreadsheet**,
   e.g. *"CVD Cue Study — responses"*.
2. You don't need to add any tabs — the script creates
   `sessions`, `trials`, `ratings`, `final`, and `events` automatically, with a
   header row, the first time each receives data.

## 2. Add the Apps Script collector

1. In the Sheet, open **Extensions ▸ Apps Script**.
2. Delete the placeholder `Code.gs` and paste the contents of
   [`apps-script/Code.gs`](../apps-script/Code.gs) from this repo.
3. **Save** (💾).

## 3. Set the shared secret

1. In the Apps Script editor, open **Project Settings** (⚙️, left sidebar).
2. Under **Script properties**, click **Add script property**:
   - **Property:** `STUDY_TOKEN`
   - **Value:** any hard-to-guess string, e.g. `cvd-7f3a9c2e-k9`
3. **Save script properties.** Keep this value — you'll reuse it on Vercel.

> If you leave `STUDY_TOKEN` unset, the endpoint accepts anything (fine for a
> quick private test, not recommended for a live study).

## 4. Deploy as a web app

1. In the Apps Script editor: **Deploy ▸ New deployment**.
2. **Select type** → gear icon → **Web app**.
3. Configure:
   - **Description:** `cvd-cue-study collector`
   - **Execute as:** **Me** (your Google account)
   - **Who has access:** **Anyone**
4. **Deploy**, then **Authorize access** and approve the permissions prompt
   (it needs to edit the bound spreadsheet).
5. Copy the **Web app URL** — it ends in **`/exec`**. This is your
   `STUDY_ENDPOINT`.

> Quick check: open the `/exec` URL in a browser. You should see
> `{"ok":true,"service":"cvd-cue-study collector"}`.
>
> **Whenever you change `Code.gs`, create a *new deployment* (or *Manage
> deployments ▸ Edit ▸ New version*)** — the `/exec` URL keeps serving the old
> code until you do.

## 5. Point the website at the endpoint

These are read at **build time** and inlined into `dist/index.html` (see
[`scripts/build.js`](../scripts/build.js)). Names mirror the existing build
conventions; copy [`.env.example`](../.env.example) to `.env` for local use.

| Variable | Value |
|---|---|
| `STUDY_ENDPOINT` | the `/exec` web-app URL from step 4 |
| `STUDY_TOKEN` | the exact secret from step 3 |
| `STUDY_BUILD` | *(optional)* a build label; defaults to the Vercel commit SHA or today's date |

**On Vercel:** Project ▸ **Settings ▸ Environment Variables** → add
`STUDY_ENDPOINT` and `STUDY_TOKEN` (Production + Preview) → **redeploy** so the
build inlines them.

**Locally:**

```bash
# bash / git-bash
STUDY_ENDPOINT="https://script.google.com/macros/s/AKfy..../exec" \
STUDY_TOKEN="cvd-7f3a9c2e-k9" \
npm run build
```

```powershell
# PowerShell
$env:STUDY_ENDPOINT="https://script.google.com/macros/s/AKfy..../exec"
$env:STUDY_TOKEN="cvd-7f3a9c2e-k9"
npm run build
```

## 6. Run a session

Open the production site (e.g. `https://your-app.vercel.app/`) — study mode is
the **default**. The facilitator enters the participant number; the app runs
consent → practice → six counterbalanced parts → final → thank-you, and syncs as
it goes. (The plain shop, if you need it, is at `?shop=1`.)

- Add **`?debug=1`** to show a live event-log panel and a **Download CSV**
  button for the facilitator.
- The thank-you screen shows **"All data saved"** once the send queue is empty.
  If it still says *"Saving…"*, keep the page open until it clears (data is
  queued in `localStorage` and retried, so a brief drop-out is safe).

---

## What lands in each tab

| Tab | One row per | Key columns |
|---|---|---|
| `sessions` | session | `participant_code`, `order_row`, `version_order`, `cvd_answer`, consent flags, device/media-query info, `total_ms`, `app_build` |
| `trials` | task (18 per full session) | `version`, `version_position`, `task`, `target_answer`, `given_answer`, `correct`, `cant_tell`, `duration_ms`, `first_tap_ms`, `taps_total`, `wrong_taps`, `selection_changes`, `soldout_or_unavailable_taps`, `left_tab`, **`gap_before_ms`** (time since the previous task ended), `ease_rating`, **`ease_ms`** (dwell on the ease screen) |
| `ratings` | version (6 per session) | **Subjective:** NASA-TLX `mental_demand` / `effort` / `frustration`, `raw_tlx_3`, `cluttered`, `clear`, `ease_mean`. **Objective timing:** `t1_ms`/`t2_ms`/`t3_ms`, `tasks_ms` (sum), `t1_first_tap_ms`…`t3_first_tap_ms` (reaction times), `t2_gap_ms`/`t3_gap_ms` (between-task gaps), `part_taps`, `part_wrong_taps`, `tlx_response_ms`, `part_ms`. **Slider dynamics** (per slider `mental`/`effort`/`frust`): `*_touch_ms` (latency to first move), `*_adjust` (repositions), `*_travel` (total thumb movement), `*_reversals` (direction changes), `*_settle_ms`; plus `tlx_answer_order` |
| `final` | session | `noticed`, `helped_most`, `easiest_version`, `too_busy_versions`, `noticed_count`. **Passive dynamics:** `*_changes` (taps before finalising, per question), `*_first_ms` (time to first touch, per question), `final_answer_order`, `final_response_ms` |
| `events` | interaction | `event_type`, `target`, `target_state`, `t_ms`, `timestamp` |

`version_position` is the 1–6 slot in the counterbalanced order; join `trials`
and `ratings` to `sessions` on `session_id`. The `easiest_version` /
`too_busy_versions` fields in `final` are already mapped from the participant's
"Part N" answers back to the version **letters**.

**Objective load proxies.** Self-reported mental load (the 0–100 NASA-TLX
sliders) is hard for participants to quantify, so every `ratings` row also
carries **passively measured timing** for the same part — task durations
(`t1_ms`…`t3_ms`, `tasks_ms`), **reaction times** (`t*_first_tap_ms`), and the
**gaps between tasks** (`t2_gap_ms`, `t3_gap_ms`). Longer durations / reaction
times / gaps tend to track higher cognitive load, so you can correlate them with
`mental_demand` (and use them when a participant's slider is noisy). Per-task
timing also lives in `trials` (`duration_ms`, `first_tap_ms`, `gap_before_ms`).

**Answer-process dynamics.** The question screens also record *how* each answer
was given, not just the value. On the TLX sliders, `*_adjust` / `*_travel` /
`*_reversals` capture indecision (a confident rater sets the thumb once; an
unsure one wiggles it), and `*_touch_ms` / `*_settle_ms` capture deliberation.
On the final questionnaire, `*_changes` counts taps before finalising
(confidence), and `*_first_ms` plus `final_answer_order` show attention order.
These are secondary signals — treat them as exploratory, not primary outcomes.

## Privacy

No names, ages, or free text are ever collected. CVD status is health
information — the Sheet should live in a restricted Drive folder, and consent
must cover storing and sharing it. See [`../docs/consent.md`](consent.md).
