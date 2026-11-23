#!/usr/bin/env python3
"""How much did each design change help? Measured only from participant sessions.

    pip install pandas numpy
    python cue_effects.py cvd-study-results-2026-11-10.csv

Versions:  A original | B colours fixed | T B+ticks | L B+labels | S B+shapes | C B+all cues

Part 1  Direct comparison: for each person, the change between two versions they
        both used, averaged across people, with a 95% range from resampling people.
Part 2  Prediction: a model with one number per change, adjusted for person, round
        and task, tested on people it has not seen. It only reports the versions
        actually run; it does not estimate untested designs.
Writes  cue_effects.csv with every number from both parts.
"""
import argparse
import numpy as np
import pandas as pd

COMPARE = [("Colour and contrast changes", "B", "A"), ("Tick marks", "T", "B"), ("Text labels", "L", "B"),
           ("Shape markers", "S", "B"), ("All cues together", "C", "B"), ("Everything", "C", "A")]
# column, label, multiplier, unit, +1 if higher is better else -1
METRICS = [("correct", "Tasks correct", 100, " pts", 1), ("errors", "Errors per task", 1, "", -1),
           ("seconds", "Time when correct", 1, " s", -1),
           ("mental_demand", "Mental demand 0-100", 1, "", -1), ("effort", "Mental effort 0-100", 1, "", -1),
           ("ease", "Ease 1-5", 1, "", 1), ("tlx_raw", "NASA-TLX 0-100", 1, "", -1), ("clutter", "Clutter 1-5", 1, "", -1)]
# Per-version self-reports (one value per version, not per task): shown only in the
# "All tasks" scope so the same value isn't re-counted across a version's three tasks.
PER_VERSION = ("mental_demand", "effort", "tlx_raw", "clutter")
FLAGS = ["has_colour_fix", "has_ticks", "has_labels", "has_shapes"]
NAMES = dict(zip(FLAGS, ["Colour and contrast changes", "Tick marks", "Text labels", "Shape markers"]))
RNG = np.random.default_rng(12345)


def frame_for(df, m):
    d = df.dropna(subset=[m])
    return d[d["correct"] == 1] if m == "seconds" else d


def diffs(df, m, to, base):
    t = frame_for(df, m).pivot_table(index="participant", columns="version", values=m, aggfunc="mean")
    return (t[to] - t[base]).dropna().to_numpy() if to in t and base in t else np.array([])


def ci(values):
    picks = RNG.integers(0, len(values), (5000, len(values)))
    return np.percentile(values[picks].mean(axis=1), [2.5, 97.5])


def verdict(mean, lo, hi, n, good):
    if n < 3 or lo <= 0 <= hi:
        return "Unclear"
    return "Helped" if mean * good > 0 else "Hurt"


def design(d):
    x = d[FLAGS].astype(float).copy()
    x["round"] = d["round"].astype(float) - d["round"].astype(float).mean()
    for t in ("T2", "T3"):
        x[t] = (d["task"] == t).astype(float)
    return x


def fit(d, y):
    """Coefficients with each person's own average removed (person fixed effect)."""
    x = design(d)
    xc = x - x.groupby(d["participant"]).transform("mean")
    yc = y - y.groupby(d["participant"]).transform("mean")
    return np.linalg.lstsq(xc.to_numpy(), yc.to_numpy(), rcond=None)[0]


def person_gaps(d, m, coefs=None):
    """For one person: actual, and optionally predicted, gaps between their versions and their own average."""
    g = d.groupby("version")[m].mean()
    gap = g - g.mean()
    if coefs is None:
        return gap
    x = design(d)
    p = pd.Series(x.to_numpy() @ coefs, index=d.index).groupby(d["version"]).mean()
    return gap, p - p.mean()


def predictive(df, m, mult):
    d = frame_for(df, m).copy()
    people = d["participant"].unique()
    if len(people) < 3:
        return None
    y = d[m].astype(float)
    if np.allclose(y.std(), 0):
        return None
    model_err, zero_err = [], []
    for p in people:
        tr, te = d[d["participant"] != p], d[d["participant"] == p]
        if te["version"].nunique() < 2:
            continue
        gap, pred = person_gaps(te, m, fit(tr, tr[m].astype(float)))
        model_err.extend((gap - pred).abs() * mult)
        zero_err.extend(gap.abs() * mult)
    coefs = fit(d, y)
    boots = []
    groups = {p: d[d["participant"] == p] for p in people}
    for _ in range(400):
        pick = RNG.choice(people, len(people))
        parts = [groups[p].assign(participant=i) for i, p in enumerate(pick)]
        b = pd.concat(parts, ignore_index=True)
        boots.append(fit(b, b[m].astype(float)))
    lo, hi = np.percentile(np.array(boots), [2.5, 97.5], axis=0)
    return dict(coefs=coefs[:4] * mult, lo=lo[:4] * mult, hi=hi[:4] * mult, model=np.mean(model_err), zero=np.mean(zero_err))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv")
    ap.add_argument("--out", default="cue_effects.csv")
    a = ap.parse_args()
    df = pd.read_csv(a.csv)
    missing = [c for c in FLAGS + ["version", "participant", "task", "round", "correct"] if c not in df]
    if missing:
        raise SystemExit("This CSV is from an older version of the app (missing: " + ", ".join(missing) + "). Collect data with the six-version app.")
    OPTIONAL = ["checklist_ok", "consent_given", "consent_at", "consent_version",
                "ishihara_passed", "ishihara_plates_shown", "ishihara_plates_correct",
                "is_practice", "pilot", "interview_notes"]
    if "pilot" in df:
        df = df[df["pilot"].astype(str).isin(["0", "", "nan", "False"])]
    if "is_practice" in df:
        df = df[df["is_practice"].astype(str).isin(["0", "", "nan", "False"])]
    # Score only the metric columns actually present (older exports may lack some).
    metrics = [m for m in METRICS if m[0] in df.columns]
    for c in [m[0] for m in metrics]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    n = df["participant"].nunique()
    print(f"{len(df)} task rows from {n} participants")
    if n < 6:
        print(f"WARNING: only {n} participants. Treat this as a dry run.")
    full = df.groupby("participant")["version"].nunique()
    if (full < 6).any():
        print("Did not finish all six versions: " + ", ".join(map(str, full[full < 6].index)))
    records = []
    for scope, data in [("All tasks", df)] + [(f"Task {t[1]}", df[df["task"] == t]) for t in ("T1", "T2", "T3")]:
        print(f"\n{scope}: same-person change")
        for name, to, base in COMPARE:
            print(f"  {name} ({base} to {to})")
            for m, label, mult, unit, good in metrics:
                if scope != "All tasks" and m in PER_VERSION:
                    continue
                d = diffs(data, m, to, base)
                if not len(d):
                    continue
                mean = d.mean()
                lo, hi = ci(d)
                v = verdict(mean, lo, hi, len(d), good)
                improved = int((d * good > 0).sum())
                print(f"    {label:<19} {mean*mult:+7.2f}{unit:<4} range {lo*mult:+.2f} to {hi*mult:+.2f}  {v:<8} better for {improved}/{len(d)} people")
                records.append(dict(part="comparison", scope=scope, change=name, versions=f"{base} to {to}", metric=label, effect=round(mean*mult, 3), low=round(lo*mult, 3), high=round(hi*mult, 3), verdict=v, people=len(d), better_for=improved))
    print("\nPrediction: effect of each change, adjusted for person, round and task")
    for m, label, mult, unit, good in metrics:
        r = predictive(df, m, mult)
        if r is None:
            print(f"  {label}: not enough data or no variation")
            continue
        better = r["model"] < r["zero"]
        print(f"  {label}: on unseen people, typical miss {r['model']:.2f}{unit} vs {r['zero']:.2f}{unit} if assuming no change [{'model is better' if better else 'model is NOT better'}]")
        for i, f in enumerate(FLAGS):
            print(f"    {NAMES[f]:<28} {r['coefs'][i]:+7.2f}{unit:<4} range {r['lo'][i]:+.2f} to {r['hi'][i]:+.2f}")
            records.append(dict(part="prediction", scope="All tasks", change=NAMES[f], versions="adjusted", metric=label, effect=round(r["coefs"][i], 3), low=round(r["lo"][i], 3), high=round(r["hi"][i], 3), verdict=verdict(r["coefs"][i], r["lo"][i], r["hi"][i], n, good), people=n, miss_model=round(r["model"], 3), miss_no_change=round(r["zero"], 3)))
    pd.DataFrame(records).to_csv(a.out, index=False)
    print(f"\nSaved {a.out}")


if __name__ == "__main__":
    main()
