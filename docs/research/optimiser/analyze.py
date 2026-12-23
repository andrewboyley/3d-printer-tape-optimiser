"""Turns the raw results into the report's tables: python3 analyze.py <outDir>."""

import collections
import glob
import json
import statistics as st
import sys

OUT = sys.argv[1]


def rows(pattern):
    found = []
    for name in sorted(glob.glob(f"{OUT}/{pattern}")):
        with open(name) as f:
            found += [json.loads(line) for line in f if line.startswith("{")]
    return found


def table(title, head, body):
    print(f"\n## {title}\n")
    print("| " + " | ".join(head) + " |")
    print("|" + "---|" * len(head))
    for line in body:
        print("| " + " | ".join(str(v) for v in line) + " |")


def quantile(values, q):
    values = sorted(values)
    return values[round(q * (len(values) - 1))]


mean = st.mean

main = rows("main/*.jsonl")
planner = {r["case"]: r for r in main if r["method"] == "planner"}
fast = {r["case"]: r for r in main if r["method"] == "fastPlanner"}
bare = {r["case"]: r for r in main if r["method"] == "none"}
found = {(r["case"], r["method"], r["budget"]): r for r in main if "budget" in r}
assert all(r["feasible"] for r in main), "infeasible plan"
assert all(abs(r["J"] - r["tracked"]) < 1e-8 for r in main if "tracked" in r)
bounds = {r["file"][5:-5]: r for r in rows("bounds/*.jsonl")}
long_runs = rows("long/*.jsonl")

best = {}
for r in main + long_runs:
    if r["method"] in ("none",) or r["method"].startswith("peak"):
        continue
    if r["case"] not in best or r["J"] < best[r["case"]]["J"]:
        best[r["case"]] = r


def summary(label, plans, extra=()):
    """One table line for {case: plan} against the planner."""
    names = sorted(plans)
    change = [100 * (plans[c]["J"] / planner[c]["J"] - 1) for c in names]
    line = [label, len(names)]
    line += [f"{mean(change):+.1f}", f"{quantile(change, 0.5):+.1f}", f"{min(change):+.1f}", f"{max(change):+.1f}"]
    for key, digits in (("rms", 4), ("pv", 4), ("n", 1), ("metres", 2)):
        line.append(f"{mean(plans[c][key] for c in names):.{digits}f}")
    if bounds:
        line.append(f"{mean(100 * (plans[c]['J'] / bounds[c]['bound'] - 1) for c in names if c in bounds):.1f}")
    return line + list(extra)


HEAD = ["method", "cases", "J vs planner %: mean", "median", "best", "worst", "RMS mm", "P-P mm", "strips", "tape m"]
if bounds:
    HEAD.append("mean gap to bound %")

body = [summary("no tape", bare), summary("planner (app)", planner)]
for method in ["local", "beam", "multistart", "lns", "anneal", "relax", "peak1", "peak8"]:
    for budget in (1, 5, 30):
        # A search that has not beaten its start within the budget leaves the planner's plan.
        plans = {c: found.get((c, method, budget), fast[c]) for c in planner}
        missing = sum((c, method, budget) not in found for c in planner)
        body.append(summary(f"{method} {budget} s", plans) + [missing])
if long_runs:
    body.append(summary("best found anywhere", best))
table("Benchmark (CPU-time budgets)", HEAD + ["no own result"], body)

table(
    "Run time of the app's planner and of the same algorithm on the fast evaluator (s, under load)",
    ["code", "median", "max"],
    [
        [n, f"{quantile([r['t'] for r in d.values()], 0.5):.2f}", f"{max(r['t'] for r in d.values()):.2f}"]
        for n, d in (("app planStrips", planner), ("fast evaluator", fast))
    ],
)

beds = sorted({c.rsplit("-", 1)[0] for c in planner})
per_bed = []
for bed in beds:
    cases = [c for c in planner if c.rsplit("-", 1)[0] == bed]
    line = [bed, f"{mean(bare[c]['rms'] for c in cases):.4f} / {mean(bare[c]['pv'] for c in cases):.3f}"]
    for source in (planner, best):
        line += [
            f"{mean(source[c]['rms'] for c in cases):.4f} / {mean(source[c]['pv'] for c in cases):.3f}",
            f"{mean(source[c]['n'] for c in cases):.1f} / {mean(source[c]['metres'] for c in cases):.2f}",
        ]
    gap = [100 * (1 - bounds[c]["bound"] / planner[c]["J"]) for c in cases if c in bounds]
    left = [100 * (best[c]["J"] / bounds[c]["bound"] - 1) for c in cases if c in bounds]
    jgain = [100 * (1 - best[c]["J"] / planner[c]["J"]) for c in cases]
    line += [f"{mean(jgain):.1f}", f"{mean(gap):.1f}" if gap else "", f"{mean(left):.1f}" if left else ""]
    if bounds:
        line.append(f"{mean(bounds[c]['free_rms_bound'] for c in cases if c in bounds):.4f} / {mean(bounds[c]['pv_bound'] for c in cases if c in bounds):.3f}")
    per_bed.append(line)
table(
    "Per bed (mean of 3 noise seeds)",
    ["bed-grid", "bare RMS/P-P", "planner RMS/P-P", "strips/m", "best RMS/P-P", "strips/m", "J saved by best %", "planner J above bound %", "best J above bound %"]
    + (["floor RMS / floor P-P"] if bounds else []),
    per_bed,
)

if bounds:
    gaps = [100 * (planner[c]["J"] / bounds[c]["bound"] - 1) for c in planner]
    left = [100 * (best[c]["J"] / bounds[c]["bound"] - 1) for c in planner]
    print(f"\nplanner above bound %: mean {mean(gaps):.1f} median {quantile(gaps, 0.5):.1f} min {min(gaps):.1f} max {max(gaps):.1f}")
    print(f"best above bound %: mean {mean(left):.1f} median {quantile(left, 0.5):.1f} min {min(left):.1f} max {max(left):.1f}")
    for key, floor in (("rms", "free_rms_bound"), ("pv", "pv_bound")):
        print(f"planner {key} {mean(planner[c][key] for c in planner):.4f} best {mean(best[c][key] for c in planner):.4f} floor {mean(bounds[c][floor] for c in planner):.4f}")
    print(f"bound solve seconds: median {quantile([b['seconds'] for b in bounds.values()], 0.5):.1f}, duality slack max %: {max(100 * (b['primal'] / b['bound'] - 1) for b in bounds.values()):.3f}")

exact = rows("exact/*.jsonl")
gap = rows("gap.out")
if gap:
    body = []
    for step in (60, 40, 20):
        part = [g for g in gap if g["step"] == step]
        done = [g for g in part if g["status"] == "optimal"]
        info = [e for e in exact if e["file"].startswith(f"coarse{step}-")]
        line = [step, f"{min(e['candidates'] for e in info)}-{max(e['candidates'] for e in info)}", len(part), len(done)]
        for key in ("planner", "local", "lns"):
            if done:
                values = [100 * (g[key] / g["bound"] - 1) for g in done]
                line.append(f"{mean(values):.2f} (max {max(values):.2f}; optimal in {sum(v < 0.01 for v in values)})")
            else:
                line.append("-")
        open_ones = [g for g in part if g["status"] != "optimal"]
        line.append(f"{mean(100 * (g['planner'] / g['bound'] - 1) for g in open_ones):.0f}" if open_ones else "-")
        body.append(line)
    table(
        "Exact answers on coarse dictionaries (SCIP, 200 s)",
        ["step mm", "candidates", "instances", "proven optimal", "planner above optimum %", "local search", "LNS", "unproven: planner above SCIP bound %"],
        body,
    )

ablate = rows("ablate/*.out")
if ablate:
    timing = rows("timing/*.out")
    by = collections.defaultdict(dict)
    for r in ablate:
        by[r["variant"]][r["case"]] = r
    body = []
    for variant, plans in by.items():
        times = [r["t"] for r in timing if r["variant"] == variant]
        body.append(
            summary(variant, plans, [f"{quantile(times, 0.5):.2f}", f"{max(times):.2f}"] if times else ["", ""])
        )
    table("Smallest change, run to completion (CPU s, one process at a time)", HEAD + ["median s", "max s"], body)

pkg = rows("pkg/*.jsonl")
if pkg:
    by = collections.defaultdict(list)
    for r in pkg:
        by[r["method"]].append(r)
    body = []
    for method, found_rows in by.items():
        seeds1 = [r for r in found_rows if r["case"].endswith("-1") and r["case"] in planner]
        change = [100 * (r["J"] / planner[r["case"]]["J"] - 1) for r in seeds1]
        body.append(
            [
                method,
                len(seeds1),
                f"{mean(change):+.1f}",
                f"{quantile(change, 0.5):+.1f}",
                f"{min(change):+.1f}",
                f"{max(change):+.1f}",
                f"{mean(r['rms'] for r in seeds1):.4f}",
                f"{mean(r['pv'] for r in seeds1):.4f}",
                f"{mean(r['n'] for r in seeds1):.1f}",
                f"{mean(r['metres'] for r in seeds1):.2f}",
                f"{quantile([r['cpu'] for r in seeds1], 0.5):.1f}",
                f"{max(r['cpu'] for r in seeds1):.1f}",
            ]
        )
    first = [planner[c] for c in planner if c.endswith("-1")]
    body.append(["(planner on the same cases)", len(first), "0", "0", "0", "0"] + [f"{mean(r['rms'] for r in first):.4f}", f"{mean(r['pv'] for r in first):.4f}", f"{mean(r['n'] for r in first):.1f}", f"{mean(r['metres'] for r in first):.2f}", "", ""])
    table(
        "Off-the-shelf packages (noise seed 1 of every case)",
        ["method", "cases", "J vs planner %: mean", "median", "best", "worst", "RMS", "P-P", "strips", "tape m", "CPU s median", "max"],
        body,
    )

robust = rows("main/robust*.out")
if robust:
    by = collections.defaultdict(dict)
    for r in robust:
        by[r["world"], r["method"]][r["case"]] = r
    body = []
    for world in ("exact", "placement", "off30", "off50"):
        base = by[world, "planner"]
        for method in ["none", "planner", "local", "beam", "multistart", "lns", "anneal", "relax", "peak1", "peak8", "best", "robust"]:
            d = by[world, method]
            change = [100 * (d[c]["rms"] / base[c]["rms"] - 1) for c in d]
            pv = [100 * (d[c]["pv"] / base[c]["pv"] - 1) for c in d]
            body.append(
                [
                    world,
                    method,
                    len(d),
                    f"{mean(d[c]['rms'] for c in d):.4f}",
                    f"{mean(d[c]['pv'] for c in d):.4f}",
                    f"{mean(change):+.1f}",
                    f"{quantile(change, 0.1):+.0f} to {quantile(change, 0.9):+.0f}",
                    f"{sum(v < -1 for v in change)} / {sum(v > 1 for v in change)}",
                    f"{mean(pv):+.1f}",
                    f"{mean(d[c]['strips'] for c in d):.1f}",
                ]
            )
    table(
        "Robustness: noise-free surface, 5 mm grid",
        ["tape truth", "plan", "cases", "RMS mm", "P-P mm", "RMS vs planner %", "10th to 90th pct", "cases better / worse by >1%", "P-P vs planner %", "strips"],
        body,
    )

loop = rows("loop/*.out")
if loop:
    by = collections.defaultdict(list)
    for r in loop:
        by[r["planner"], r["schedule"]].append(r)
    table(
        "Optimise harder or measure again",
        ["planner", "schedule", "runs", "RMS mean", "median", "90th pct", "P-P mean", "strips", "grid probes"],
        [
            [
                p,
                s,
                len(v),
                f"{mean(r['rms'] for r in v):.4f}",
                f"{quantile([r['rms'] for r in v], 0.5):.4f}",
                f"{quantile([r['rms'] for r in v], 0.9):.4f}",
                f"{mean(r['pv'] for r in v):.4f}",
                f"{mean(r['strips'] for r in v):.1f}",
                f"{mean(r['measurements'] for r in v):.1f}",
            ]
            for (p, s), v in by.items()
        ],
    )

calibration = rows("calibrate.out")
if calibration:
    table(
        "One-line calibration: relative error in h and ℓ",
        ["probe noise mm", "truth within ±", "method", "h median", "h 90th", "ℓ median", "ℓ 90th", "fits rejected"],
        [
            [r["noise"], f"{int(100 * r['spread'])}%", r["method"], f"{100 * r['hMedian']:.0f}%", f"{100 * r['h90']:.0f}%", f"{100 * r['lMedian']:.0f}%", f"{100 * r['l90']:.0f}%", f"{r['rejected']}/{r['trials']}"]
            for r in calibration
        ],
    )

browser = rows("browser.out")
if browser:
    table(
        "Peak-to-peak MILP in Node (short list, 60 s limit)",
        ["solver", "cases", "proved optimal", "timed out / other", "median s", "max s", "mean P-P", "max RSS MB"],
        [
            [
                s,
                len(v),
                sum(r["status"].lower() == "optimal" for r in v),
                sum(r["status"].lower() != "optimal" for r in v),
                f"{quantile([r['seconds'] for r in v], 0.5):.1f}",
                f"{max(r['seconds'] for r in v):.1f}",
                f"{mean(r['pv'] for r in v):.4f}",
                f"{max(r['heapMB'] for r in v):.0f}",
            ]
            for s in ("highs", "yalps")
            if (v := [r for r in browser if r["solver"] == s])
        ],
    )
