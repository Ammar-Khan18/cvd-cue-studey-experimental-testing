#!/usr/bin/env python3
"""Turn the Google-Sheet exports into the flat per-task CSV that cue_effects.py reads.

The study logs to five Sheet tabs (sessions, trials, ratings, final, events). The
per-task behaviour lives in `trials` and the per-version self-report lives in
`ratings`. cue_effects.py wants ONE wide row per task, so this joins the two on
(session_id, version) and renames/derives the columns it expects.

Usage
-----
    # export each tab as CSV from Google Sheets (File > Download > CSV), then:
    pip install pandas
    python sheets_to_flat.py trials.csv ratings.csv --out study_flat.csv
    python cue_effects.py study_flat.csv

Optionally pass --sessions sessions.csv to drop sessions that did not finish all
six versions. The output keeps the raw metric columns too (mental_demand,
first_tap_ms, gap_before_ms, ...) so you can do your own analysis in pandas/Excel.

Version cue flags (match the app's CONF):
    A = original (no flags)      B = colours fixed
    T = B + ticks                L = B + labels
    S = B + shapes               C = B + all cues
"""
import argparse
import sys
import pandas as pd

TASK_MAP = {"t1": "T1", "t2": "T2", "t3": "T3"}

# version -> (has_colour_fix, has_ticks, has_labels, has_shapes)
VERSION_FLAGS = {
    "A": (0, 0, 0, 0), "B": (1, 0, 0, 0), "T": (1, 1, 0, 0),
    "L": (1, 0, 1, 0), "S": (1, 0, 0, 1), "C": (1, 1, 1, 1),
}


def need(df, cols, name):
    missing = [c for c in cols if c not in df.columns]
    if missing:
        sys.exit(f"ERROR: {name} is missing column(s): {', '.join(missing)}\n"
                 f"       Found: {', '.join(df.columns)}")


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("trials", help="trials.csv exported from the 'trials' tab")
    ap.add_argument("ratings", help="ratings.csv exported from the 'ratings' tab")
    ap.add_argument("--sessions", help="optional sessions.csv (to drop unfinished sessions)")
    ap.add_argument("--out", default="study_flat.csv")
    a = ap.parse_args()

    trials = pd.read_csv(a.trials, dtype=str)
    ratings = pd.read_csv(a.ratings, dtype=str)
    need(trials, ["session_id", "participant_code", "version", "version_position",
                  "task", "correct", "wrong_taps", "duration_ms", "ease_rating"], "trials.csv")
    need(ratings, ["session_id", "version"], "ratings.csv")

    # keep only real task rows (t1/t2/t3)
    trials = trials[trials["task"].isin(TASK_MAP)].copy()

    # ---- per-version self-report columns to pull across onto each task row ----
    rating_cols = [c for c in ["effort", "raw_tlx_3", "cluttered", "mental_demand",
                               "frustration", "clear", "ease_mean", "tasks_ms",
                               "part_ms", "tlx_response_ms"] if c in ratings.columns]
    r = ratings[["session_id", "version"] + rating_cols].drop_duplicates(["session_id", "version"])
    df = trials.merge(r, on=["session_id", "version"], how="left")

    # ---- derive the exact columns cue_effects.py expects ----
    out = pd.DataFrame()
    out["participant"] = df["participant_code"]
    out["session_id"] = df["session_id"]
    out["version"] = df["version"]
    out["round"] = pd.to_numeric(df["version_position"], errors="coerce")
    out["task"] = df["task"].map(TASK_MAP)

    num = lambda s: pd.to_numeric(df[s], errors="coerce")
    out["correct"] = num("correct")
    out["errors"] = num("wrong_taps")                       # errors per task
    out["seconds"] = num("duration_ms") / 1000.0            # task time
    out["ease"] = num("ease_rating")                        # 1..5

    # per-version self-report (same value repeated across the version's 3 tasks)
    rnum = lambda s: pd.to_numeric(df[s], errors="coerce") if s in df.columns else pd.NA
    out["effort"] = rnum("effort")                          # NASA-TLX effort (0..100)
    out["tlx_raw"] = rnum("raw_tlx_3")                      # mean of the three TLX (0..100)
    out["clutter"] = rnum("cluttered")                      # "screens felt cluttered" 1..5

    # cue flags from the version letter
    flags = df["version"].map(VERSION_FLAGS)
    for i, name in enumerate(["has_colour_fix", "has_ticks", "has_labels", "has_shapes"]):
        out[name] = flags.map(lambda t, i=i: t[i] if isinstance(t, tuple) else pd.NA)

    # extra raw columns for your own analysis (cue_effects.py ignores unknown cols)
    for c in ["cant_tell", "first_tap_ms", "gap_before_ms", "taps_total",
              "selection_changes", "soldout_or_unavailable_taps", "left_tab",
              "mental_demand", "frustration", "clear"]:
        if c in df.columns:
            out[c] = pd.to_numeric(df[c], errors="coerce")

    # optionally drop sessions that didn't finish all six versions
    if a.sessions:
        done = out.groupby("session_id")["version"].nunique()
        keep = set(done[done >= 6].index)
        dropped = out["session_id"].nunique() - len(keep)
        out = out[out["session_id"].isin(keep)]
        if dropped:
            print(f"Dropped {dropped} session(s) that did not complete all six versions.")

    if out.empty:
        sys.exit("ERROR: no task rows after processing — check the exported CSVs.")

    out.to_csv(a.out, index=False)
    n_part = out["participant"].nunique()
    n_ver = out.groupby("participant")["version"].nunique()
    print(f"Wrote {a.out}: {len(out)} task rows, {n_part} participant(s).")
    if (n_ver < 6).any():
        unfinished = ", ".join(map(str, n_ver[n_ver < 6].index))
        print(f"Note: these participants have < 6 versions: {unfinished}")
    print(f"\nNext:  python cue_effects.py {a.out}")


if __name__ == "__main__":
    main()
