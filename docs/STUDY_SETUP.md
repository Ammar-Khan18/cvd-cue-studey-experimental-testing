# Study mode — setup & data collection

Study mode runs the whole session **inside the website** (replacing the old
Google Form) and streams the data to a **Google Sheet** via a tiny Apps Script
web app. This guide sets up that pipeline end to end.

> You can skip all of this and still run sessions: with **no endpoint
> configured**, study mode works fully **offline** — rows stay queued in the
> browser's `localStorage` (recoverable from the console via
> `window.CVDStudy._downloadCSV()` if ever needed). The steps below are needed
> for data to flow automatically into a shared Sheet, which is the normal setup.

---

## 1. Create the Google Sheet

1. Go to <https://sheets.google.com> and create a **new blank spreadsheet**,
   e.g. _"CVD Cue Study — responses"_.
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

### (Optional) choose where EnChroma screenshots are saved

At consent, each participant attaches a screenshot of their EnChroma
colour-vision result. The script saves it to **your Google Drive**, named with
the participant code (e.g. `P-3F9A2C_enchroma.png`), and records the file link
on the `sessions` and `enchroma` tabs.

**Only real images are ever written.** The collector decides the file type by
inspecting the actual bytes (PNG/JPG/GIF/WebP signatures) — not by trusting what
the browser claims — and rejects anything else, anything over **8&nbsp;MB**, and
sanitises the filename. This matters because the endpoint + token are visible in
the page source, so without these checks a stranger could dump arbitrary files
into your Drive. Appends to the Sheet are likewise capped (rows per request,
total columns, and cell length) so a crafted request can't blow up your tabs.

- By default the script finds or creates a Drive folder named
  **`CVD Enchroma Screenshots`** in the account that owns the script.
- To use a specific folder instead, add a script property
  **`DRIVE_FOLDER_ID`** whose value is the folder's id (the long string in the
  folder's URL after `/folders/`).

## 4. Deploy as a web app

1. In the Apps Script editor: **Deploy ▸ New deployment**.
2. **Select type** → gear icon → **Web app**.
3. Configure:
   - **Description:** `cvd-cue-study collector`
   - **Execute as:** **Me** (your Google account)
   - **Who has access:** **Anyone**
4. **Deploy**, then **Authorize access** and approve the permissions prompt.
   The script now needs **two** permissions: editing the bound spreadsheet **and
   saving files to your Google Drive** (for the EnChroma screenshots). If you set
   this up before, you must **re-authorize** — create a new deployment/version
   and approve the new Drive permission, or uploads will fail.
5. Copy the **Web app URL** — it ends in **`/exec`**. This is your
   `STUDY_ENDPOINT`.

> Quick check: open the `/exec` URL in a browser. You should see
> `{"ok":true,"service":"cvd-cue-study collector"}`.
>
> **Whenever you change `Code.gs`, create a _new deployment_ (or _Manage
> deployments ▸ Edit ▸ New version_)** — the `/exec` URL keeps serving the old
> code until you do.

## 5. Point the website at the endpoint

These are read at **build time** and inlined into `dist/index.html` (see
[`scripts/build.js`](../scripts/build.js)). Names mirror the existing build
conventions; copy [`.env.example`](../.env.example) to `.env` for local use.

| Variable         | Value                                                                         |
| ---------------- | ----------------------------------------------------------------------------- |
| `STUDY_ENDPOINT` | the `/exec` web-app URL from step 4                                           |
| `STUDY_TOKEN`    | the exact secret from step 3                                                  |
| `STUDY_BUILD`    | _(optional)_ a build label; defaults to the Vercel commit SHA or today's date |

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
the **default**. A unique participant code (e.g. `P-3F9A2C`) and a randomly
**shuffled** version order are assigned automatically — nothing to type. The app
runs consent → practice → six parts → final → thank-you, and syncs as it goes.
(The plain shop, if you need it, is at `?shop=1`.) The code shows on the
thank-you screen if you want to note it against a participant.

- **First screen (consent):** the participant takes the free EnChroma
  colour-vision test (linked on the screen → <https://enchroma.com/pages/test>),
  picks their result, and attaches a **screenshot** of it. Result + screenshot
  are **required**; a free-text notes box is optional. The screenshot is saved to
  your Drive as `<participant_code>_enchroma.png`.

- Add **`?debug=1`** to show a live event-log panel for the facilitator. (The
  on-screen "Download CSV" button has been removed; data syncs to the Sheet.)
- **Preview a single screen without running the whole study:** add
  **`?preview=<screen>`**, e.g. `…/?study=1&preview=final` to jump straight to
  the final questionnaire. Valid screens: `consent`, `practice`, `interstitial`,
  `rating`, `tlx`, `final`, `thankyou`. Preview uses a **throwaway session** — it
  logs nothing and never touches a real participant's saved session, so it's safe
  to open any time.
- The thank-you screen shows **"All data saved"** once the send queue is empty.
  If it still says _"Saving…"_, keep the page open until it clears (data is
  queued in `localStorage` and retried, so a brief drop-out is safe).
- **Running several participants on one device:** the session is saved per
  browser, so a reload resumes the finished screen. Tap **"Start new
  participant"** on the thank-you screen to clear it and begin a fresh session.
  (If each participant uses their own device, every browser starts fresh on its
  own — nothing to do.)

---

## What lands in each tab

| Tab        | One row per                | Key columns                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessions` | session                    | `participant_code` (auto, e.g. `P-3F9A2C`), **`device_id`** + **`device_session_seq`** (spot repeat sessions on one device), `version_order` (a full per-session shuffle; `order_row` is now blank/legacy), consent flags, **`enchroma_result`** / **`enchroma_notes`** / **`enchroma_screenshot_url`**, device/media-query info, `total_ms`, `app_build`                                                                 |
| `trials`   | task (18 per full session) | `version`, `version_position`, `task`, `target_answer`, `given_answer`, `correct`, `cant_tell`, `duration_ms`, `first_tap_ms`, `taps_total`, `wrong_taps`, `selection_changes`, `soldout_or_unavailable_taps`, `left_tab`, **`gap_before_ms`** (time since the previous task ended), `ease_rating`, **`ease_ms`** (dwell on the ease screen)                                                                            |
| `ratings`  | version (6 per session)    | **Subjective:** NASA-TLX `mental_demand` / `effort` / `frustration`, `raw_tlx_3`, `cluttered`, `clear`, `ease_mean`. **Objective timing (same row):** `t1_ms`/`t2_ms`/`t3_ms`, `tasks_ms` (sum), `t1_first_tap_ms`…`t3_first_tap_ms` (reaction times), `t2_gap_ms`/`t3_gap_ms` (between-task gaps), `part_taps`, `part_wrong_taps`, `tlx_response_ms` (time spent on the TLX screen), `part_ms` (whole-part wall-clock) |
| `final`    | session                    | `noticed`, `helped_most`, `easiest_version`, `too_busy_versions` — the last two are now chosen **by screen style** (each option is described with an example) and stored directly as version letters, so they no longer depend on part position/memory                                                                                                                                                                      |
| `events`   | interaction                | `event_type`, `target`, `target_state`, `t_ms`, `timestamp`                                                                                                                                                                                                                                                                                                                                                             |
| `enchroma` | session                    | `enchroma_result` (normal / protan / deutan / tritan / unsure), `enchroma_notes` (optional free text), `screenshot_url` (Drive link), `screenshot_status` (`uploaded` / `upload_failed` / `offline_no_endpoint`), `device_id`, `timestamp`                                                                                                                                                                              |

`version_position` is the 1–6 slot in the shuffled order; join `trials`
and `ratings` to `sessions` on `session_id`. The `easiest_version` /
`too_busy_versions` fields in `final` are version **letters** (A/B/T/L/S/C) that
the participant picked directly from described, example-carrying style options —
not derived from a "Part N" answer.

**Objective load proxies.** Self-reported mental load (the 0–100 NASA-TLX
sliders) is hard for participants to quantify, so every `ratings` row also
carries **passively measured timing** for the same part — task durations
(`t1_ms`…`t3_ms`, `tasks_ms`), **reaction times** (`t*_first_tap_ms`), and the
**gaps between tasks** (`t2_gap_ms`, `t3_gap_ms`). Longer durations / reaction
times / gaps tend to track higher cognitive load, so you can correlate them with
`mental_demand` (and use them when a participant's slider is noisy). Per-task
timing also lives in `trials` (`duration_ms`, `first_tap_ms`, `gap_before_ms`).

## Analysing

Export the `trials` and `ratings` tabs as CSV and run the two-step pipeline —
`analysis/sheets_to_flat.py` joins them into one flat table, then
`analysis/cue_effects.py` reports each cue's effect. See the **Analyse results**
section of the [README](../README.md#analyse-results).

## Privacy

No names or ages are collected. Participant codes are anonymous and
auto-generated (e.g. `P-3F9A2C`). The only free text is the **optional** EnChroma
notes box. The EnChroma **screenshot** a participant attaches may show whatever
is on their result page, so treat it as potentially identifying: keep both the
Sheet and the `CVD Enchroma Screenshots` Drive folder in a **restricted** Drive
location. `device_id` is a random per-browser id (not a hardware identifier)
used only to link repeat sessions on the same device. Consent is captured on the
first screen (which also tells participants plainly what is stored). See
[`consent.md`](consent.md).

### Posting the study link publicly (e.g. a subreddit)

- The site itself contains **no researcher identity** (no name, email, or
  institution). Before sharing, check two things that live outside the page:
  **(1)** your **Vercel project URL** doesn't contain your name — rename it to
  something neutral if it does; **(2)** don't share the **GitHub repo** link —
  commits carry your GitHub handle and commit email. Share only the app URL.
- The `STUDY_ENDPOINT` + `STUDY_TOKEN` are visible in the page source (needed so
  the browser can send data). The token is a light guard, not a secret. The
  upload and Sheet-append caps above keep abuse to junk rows / rejected uploads
  rather than anything worse. If you ever see junk, **rotate `STUDY_TOKEN`**
  (change the Script Property + the Vercel var, then redeploy).
- Screenshots and basic device info (user-agent, screen size) are collected from
  participants; the consent screen states this. Keep the Drive folder and Sheet
  restricted.
