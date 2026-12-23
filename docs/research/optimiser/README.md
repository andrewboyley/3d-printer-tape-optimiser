# Are we using the best optimisation techniques for the planner?

**Partly. A better search finds slightly better plans on paper, but the difference is too small to be
worth changing the planner.** On 39 simulated cases the planner's score is 3.8% above a proven lower
bound on average (median 3.1%, worst 14.6%). The best plans any method found are 0.5% above it, so
they are close to the best possible. In millimetres the planner averages 0.0271 RMS and 0.141
peak-to-peak, against 0.0263 and 0.138 for those best plans: 0.0008 mm and 0.003 mm.

**Recommended change to the optimiser: none.** Gain: 0 mm. Cost: no code, no run time. Measuring again
and re-planning, which the app already lets you do, gains 0.0023 mm RMS in simulation, about three
times what a much harder search gains in the same test.

Planning for a range of tape behaviour, rather than one guess, is a real gain if all tape goes on at
once, but none once the bed is measured again after four strips, which the app now advises
([robust planning](#robust-planning-only-without-measuring-again)).

## What "score" means

The planner minimises, over which strips to use,

$$J = \lVert P(z + hAx)\rVert^2 + \text{price} \cdot \text{area} + N\sigma^2 \cdot \text{strips}$$

where $z$ is the measured surface, $h$ the tape height, $Ax$ the modelled rise of the chosen strips and
$P$ removes the average height. The last term stands for the planner's rule that a strip must beat probe
noise. Strips are integers (how many of each), with at most 4 layers per 10 mm cell and 25 strips. All
percentages below are changes in $J$; lower is better. $J$ is my formalisation of what the planner does:
the app's swap step does not apply the per-strip term exactly.

**How far from the best possible.** The lower bound lets strips be fractions (0.3 of a strip), keeps the
layer and count limits, and takes the value of the dual problem, which is a valid bound even if the
solver stopped early. It was solved on the full dictionary of about 20,000 strips by column generation
(Clarabel), for all 39 cases, within 0.36% of convergence.

The same method gives floors that no plan can beat, ignoring the price of tape and strips: **0.0241 mm
RMS and 0.120 mm peak-to-peak** on average. Much of what is left on a bed (the corner, dip and demo beds)
cannot be removed by this tape at all.

## Results

39 cases: bowl, dome, saddle, corner droop, taco, local dip, demo bed and small warp on a 12 × 12 grid,
plus 7 × 7 (bowl, corner, demo) and 5 × 5 (dip, saddle), each with 3 probe noise seeds (σ = 0.003 mm).
Default settings on a 235 mm bed, average height removed, no tilt.

| method (CPU-time budget)          | $J$ vs planner, mean (best, worst) | RMS mm | P-P mm | strips | tape m |
| --------------------------------- | ---------------------------------- | ------ | ------ | ------ | ------ |
| no tape                           | +252%                              | 0.0532 | 0.214  | 0      | 0      |
| **planner (the app)**             | 0                                  | 0.0271 | 0.141  | 11.9   | 1.47   |
| better local search, 1 s          | −1.2% (−3.0, 0)                    | 0.0266 | 0.139  | 13.1   | 1.60   |
| better local search, 30 s         | −2.4% (−7.8, 0)                    | 0.0263 | 0.138  | 13.2   | 1.69   |
| beam search, 30 s                 | −0.5% (−2.6, +0.8)                 | 0.0270 | 0.140  | 11.7   | 1.44   |
| randomised multi-start, 30 s      | −1.2% (−4.5, 0)                    | 0.0269 | 0.140  | 11.6   | 1.44   |
| large neighbourhood search, 1 s   | −1.3% (−5.1, 0)                    | 0.0269 | 0.140  | 11.6   | 1.45   |
| large neighbourhood search, 30 s  | −2.6% (−10.3, 0)                   | 0.0266 | 0.139  | 12.0   | 1.53   |
| simulated annealing, 30 s         | −1.8% (−11.0, 0)                   | 0.0269 | 0.141  | 11.1   | 1.42   |
| relaxation + rounding, 30 s       | −2.2% (−10.5, 0)                   | 0.0266 | 0.139  | 11.5   | 1.44   |
| peak-to-peak mixed in (mild), 30s | +5.0% (−7.1, +23)                  | 0.0264 | 0.131  | 14.7   | 1.75   |
| peak-to-peak mixed in (strong)    | +29% (+1.4, +101)                  | 0.0285 | 0.127  | 20.3   | 2.11   |
| best found by anything            | −3.0% (−11.3, 0)                   | 0.0263 | 0.138  | 12.6   | 1.61   |

A search that had not beaten its starting plan within the budget is counted as the planner's plan. "Best
found" includes two 180 CPU-second runs each of large neighbourhood search and annealing on noise seed 1;
those two seeds differed by 0.04% (median) and 1.1% (worst). Full tables, including 5 s budgets and each
bed, are in [results/tables.md](results/tables.md).

The largest headroom is on the taco bed: the planner is 12.6% above the bound there and uses 22 strips,
where the best plan uses 16.

### Exact answers on smaller problems

SCIP solved the true integer problem on reduced dictionaries (full roll width only, coarser steps, one
noise seed per bed), 200 s each.

| step, strips available | proven optimal | planner above optimum, mean (worst) | local search | large neighbourhood |
| ---------------------- | -------------- | ----------------------------------- | ------------ | ------------------- |
| 60 mm, 90              | 12 of 13       | 0.7% (2%)                           | 0.5% (2%)    | 0.04% (0.3%)        |
| 40 mm, 168             | 13 of 13       | 6.0% (55%)                          | 0.9% (4%)    | 0.2% (1.2%)         |
| 20 mm, 1188            | 11 of 13       | 4.1% (36%)                          | 0.5% (3%)    | 0.5% (3%)           |

This shows that greedy-plus-swap can be badly wrong when there are few strips to choose from, and that
the better searches get close to the true optimum. It does not show the gap on the real dictionary; the
lower bound above does that.

## Existing packages

Tried first, on noise seed 1 (13 cases). Continuous answers were turned into strips by one shared rule:
take strips by falling weight while they help, then greedy. Times are CPU seconds with 6 processes
running, in Python, so they say little about a phone.

| package and method                         | $J$ vs planner, mean (worst) | CPU s, median | note                                  |
| ------------------------------------------ | ---------------------------- | ------------- | ------------------------------------- |
| SCIP, exact MIQP on a 300-strip short list | −3.2% (0)                    | 17            | short list from the relaxation        |
| `alns` (large neighbourhood search)        | −2.0% (+0.7)                 | 211           | 3,000 iterations                      |
| SCIP, exact MIQP on all strips             | −0.6% (+9.6)                 | 71            | hit the 60 s limit in 9 of 13         |
| `simanneal`                                | −0.4% (+5.7)                 | 3.3           |                                       |
| OR-Tools CP-SAT, short list                | +0.3% (+20)                  | 64            | never proved optimality               |
| Clarabel relaxation + rounding             | +0.8% (+16)                  | 2.8           |                                       |
| HiGHS, absolute-error MILP, short list     | +1.1% (+24)                  | 11            | HiGHS has no mixed-integer quadratics |
| HiGHS, peak-to-peak MILP, short list       | +10% (+31)                   | 9.7           | P-P 0.131 against 0.140               |
| scikit-learn non-negative Lasso path       | +11% (+57)                   | 65            |                                       |
| L0Learn                                    | +18% (+60)                   | 4.7           | crashes with swaps and bounds on      |
| scikit-learn orthogonal matching pursuit   | +91% (+219)                  | 1.4           | allows negative tape, no layer limit  |
| (my greedy alone, for scale)               | +6.3% (+22)                  | 0.1           |                                       |

The exact solver on a short list is the strongest package result and is about as good as the best
hand-written search. The sparse-regression libraries do badly because they assume any amount of each
column, and tape comes only in whole layers of one height.

Hand-written code was needed for the swap, shift and ruin moves under a layer limit, and for anything
that must run in the browser.

Versions: highspy 1.16.1, PySCIPOpt 6.3.0, OR-Tools 9.15, Clarabel 0.11.1, scikit-learn 1.10.0, `alns`
7.0.0, `simanneal` 0.5.0, L0Learn 0.4.3 (last release January 2024, no wheels for Python 3.12). Not run:
L0BnB (last release 2021), CVXPY, OSQP.

### In the browser

| npm package                  | licence    | last release | download                               | needs                        |
| ---------------------------- | ---------- | ------------ | -------------------------------------- | ---------------------------- |
| `highs` 1.16.1 (WebAssembly) | MIT        | 2026-12-17   | 1.46 MB gzip, about 1.0 MB brotli      | `'wasm-unsafe-eval'`, Worker |
| `yalps` 0.6.4 (JavaScript)   | MIT        | 2025-12-24   | under 10 KB gzip                       | Worker                       |
| `or-tools-wasm` 2.2.1        | Apache-2.0 | 2026-12-04   | 180 MB unpacked, download not measured | WebAssembly                  |
| `glpk.js` 5.0.0              | GPL-3.0    | 2025-12-23   | not measured                           | GPL licence                  |

The site's policy is `script-src 'self'`, so any WebAssembly solver needs `'wasm-unsafe-eval'` added. The
`highs` and `yalps` repositories are active and not archived (last pushes December and March 2026).

Both were tried in Node (not a browser) on two peak-to-peak problems with a 60 s limit:

| solver | bowl                             | demo          | peak memory |
| ------ | -------------------------------- | ------------- | ----------- |
| HiGHS  | hit 60 s, returned a plan        | 0.7 s optimal | 414 MB      |
| YALPS  | hit 60 s, returned **no strips** | 0.1 s optimal | 120 MB      |

Neither can solve the planner's actual objective, which is quadratic with integers. I found no SCIP
package on npm under the names I tried. Nothing here justifies a dependency.

## What the methods are, and which fit

- **What we do now.** Greedy choice of the strip that lowers the error most, then swaps. It is close to
  matching pursuit with a fixed amplitude, plus the single-swap local search that L0Learn calls
  "PSI(1)". The textbook guarantees for matching pursuit need columns that are nearly unrelated
  ([Tropp](https://doi.org/10.1109/tit.2004.834793)); neighbouring strips are almost identical, so they
  do not apply. [Das and Kempe](http://www.icml-2011.org/papers/542_icmlpaper.pdf) explain why greedy
  often does well anyway on correlated columns.
- **Orthogonal matching pursuit** refits all amplitudes after each pick. Ours are fixed by the tape, so
  there is nothing to refit.
- **Forward-backward greedy** ([FoBa](https://www.tongzhang-ml.org/papers/it11-foba.pdf)) removes early
  mistakes. Our swap pass already does this.
- **Mixed-integer quadratic programming** ([Bertsimas, King and Mazumder](https://arxiv.org/abs/1507.03133);
  [L0BnB](https://arxiv.org/abs/2004.06152)) is the right formulation and gives proofs, at hundreds to
  thousands of columns. We have 20,000, hence the short list and the bound.
- **Convex relaxation** gives the bound. Rounding it is an average heuristic here.
- **Large neighbourhood search, annealing, beam search** all fit and are compared above.
- **CMA-ES** suits continuous or few integer variables
  ([with margin](https://arxiv.org/abs/2205.13482)); it was not tried on 20,000 counts.
- **Magnet shimming** is the closest cousin: place pieces of iron to flatten a measured field. It is
  commonly solved by linear or mixed-integer linear programming on peak-to-peak
  ([a 2025 paper reviewing this](https://www.nature.com/articles/s41598-025-13751-4)). There, amounts can
  be nearly continuous; our HiGHS test shows the linear route is weaker for whole layers of tape.

## What it would cost

| change                                   | $J$ gain | RMS gain  | CPU time, median (worst) | code                        |
| ---------------------------------------- | -------- | --------- | ------------------------ | --------------------------- |
| run the current passes to convergence    | 0.1%     | 0.00004   | 0.03 s (0.06)            | trivial                     |
| also remove 2 touching strips and refill | 1.0%     | 0.0003 mm | 2.0 s (9)                | small                       |
| also try shifted and resized strips      | 1.3%     | 0.0003 mm | 4.1 s (15)               | small                       |
| all compound moves                       | 2.5%     | 0.0007 mm | 7.5 s (33)               | about 100 lines, Web Worker |
| annealing, 1.6 million steps             | 1.7%     | 0.0002 mm | 8.4 s (15)               | about 80 lines, Web Worker  |

These run to completion without a clock, so the same input gives the same plan (the random ones are
seeded and counted in steps). Times are from one process at a time on a Ryzen 5 5600X, in Node, on **13
of the 39 cases** (timing was cut short). The `J` and RMS gains are from all 39. A phone would be slower;
I did not measure one. All of these use a faster scoring routine than the app's.

**A side finding, if speed ever matters.** That routine uses the fact that strips are separable on a
regular grid. It chose exactly the app's strips on all 39 cases, in 0.04 s against 0.43 s median (both
under load). The prototype handles average-height removal only, not tilt.

## Does a better plan stay better on a real bed?

Each plan was scored on the noise-free surface on a 5 mm grid, with every strip placed 2.5 mm off
(standard deviation) and the true $h$ and ℓ both wrong by 30% or 50%. 29 cases, of 8 bed shapes.
Differences are paired, in mm RMS; negative is better than the planner.

| plan                      | tape as modelled | off by 30% | off by 50% |
| ------------------------- | ---------------- | ---------- | ---------- |
| planner RMS               | 0.0203           | 0.0259     | 0.0335     |
| local search, 30 s        | −0.0007          | −0.0005    | −0.0001    |
| large neighbourhood, 30 s | −0.0005          | −0.0005    | −0.0004    |
| mild peak-to-peak mix     | −0.0002          | +0.0009    | +0.0015    |
| robust plan               | +0.0005          | −0.0012    | −0.0021    |

So the gain from searching harder mostly goes once the tape is far from the model. The peak-to-peak mix
lowers peak-to-peak only when the tape is as modelled (0.129 against 0.137 mm, better in 26 of 29). At
30% off it is no better (+0.001 mm, mixed), and at 50% off it is worse (+0.005 mm).

### Robust planning: only without measuring again

The robust plan minimises the average error over nine tape models ($h$ and ℓ each at 70, 100 and 130%).

| tape        | mean change | 10th to 90th percentile | cases better / worse by over 0.0005 mm |
| ----------- | ----------- | ----------------------- | -------------------------------------- |
| as modelled | +0.0005 mm  | −0.0010 to +0.0020      | 6 / 17                                 |
| off by 30%  | −0.0012 mm  | −0.0025 to −0.0003      | 24 / 0                                 |
| off by 50%  | −0.0021 mm  | −0.0038 to −0.0005      | 26 / 0                                 |

The 50% row is the fair one, since the 30% test matches the scenarios it was built from. It also used
fewer strips (10.2 against 12.4) and improved all 8 bed shapes at both error levels.

Two questions were left, answered by a later run (`price.ts`, results in
[results/price.out](results/price.out)) in which every variant uses the planner's own greedy-and-swap
search. Paired change in mm RMS against the planner; "better / worse" counts cases by over 0.0005 mm.

| first plan              | as modelled | off by 30%      | off by 50%      | four strips, measure, re-plan (64 runs) |
| ----------------------- | ----------- | --------------- | --------------- | --------------------------------------- |
| tape price 20 (now 10)  | +0.0007     | +0.0002, 1 / 4  | −0.0001, 6 / 5  | +0.0001, 4 / 8                          |
| tape price 40           | +0.0022     | +0.0011, 1 / 17 | +0.0004, 8 / 10 | +0.0001, 6 / 9                          |
| robust over nine models | +0.0008     | −0.0008, 22 / 1 | −0.0017, 29 / 0 | +0.0002, 3 / 15                         |

- **It is not just using less tape.** A higher tape price does not match it.
- **It costs about nine times the time:** 1.0 s against 0.11 s median with the fast scoring routine.
- **It does not help when the bed is measured after four strips.** The refit corrects the guess, and what
  is left is the robust plan's loss when the model is right. In that test $h$ and ℓ were off by up to
  40% and the refit was the plain one, not the pulled fit from `fit-limits`.

So it is not worth adding while the app advises measuring after four strips.

## Optimise harder, or measure again?

32 simulated worlds, tape off by up to 40%, placement errors, probe noise. "Verify" places the plan,
measures, refits and adds strips. "Staged" places 2, then 4, then the rest, measuring between.

| planner             | once   | verify | staged |
| ------------------- | ------ | ------ | ------ |
| current             | 0.0237 | 0.0214 | 0.0206 |
| large neighbourhood | 0.0230 | 0.0208 | 0.0202 |

Paired against planning once with the current planner:

| change        | mean       | median     | better / worse by over 0.0005 mm |
| ------------- | ---------- | ---------- | -------------------------------- |
| search harder | −0.0007 mm | −0.0004 mm | 12 / 2                           |
| verify        | −0.0023 mm | −0.0008 mm | 20 / 0                           |
| staged        | −0.0031 mm | −0.0011 mm | 21 / 0                           |

Measuring again wins by about three to five times on the mean and two to three times on the median; a few
badly wrong tape models pull the mean. Staged is not clearly better than verify (mean −0.0008 mm, better
in 9 runs, worse in 5) and costs four grid probes instead of about three. These refits used whole grids,
not the app's line scan.

### Why four strips?

Four began as a rule of thumb. `batch.ts` ([results/batch.out](results/batch.out)) compares other numbers:
8 beds with 24 worlds each, tape off by up to 40%, the pulled fit with limits, then the rest of the plan
and one more round. A strip is one numbered place, with all its layers. Shown are the 154 runs whose
plan had more than four strips.

| strips before measuring | RMS mm | error in $h$, median / 90th | layers used |
| ----------------------- | ------ | --------------------------- | ----------- |
| 1                       | 0.0172 | 7% / 21%                    | 13.6        |
| 2                       | 0.0173 | 5% / 14%                    | 13.6        |
| 3                       | 0.0174 | 4% / 13%                    | 13.6        |
| 4                       | 0.0175 | 3% / 11%                    | 13.7        |
| 5                       | 0.0174 | 3% / 9%                     | 14.0        |
| 8                       | 0.0178 | 3% / 7%                     | 14.8        |
| all                     | 0.0180 | 3% / 8%                     | 16.4        |

Two to five are about equally flat. Fewer teach the fit less, more use more tape before a wrong guess is
corrected. Four is a fair middle, not an optimum.

## Fitting h and ℓ from one line

400 trials per row, one line across the largest strip, strip placed 2.5 mm off. "Prior" is the same grid
search with a penalty for straying from h = 0.05 ± 0.015 mm and ℓ = 30 mm (±30%). Median relative error:

| noise, truth within | keep the guess: h, ℓ | app's fit: h, ℓ | with prior: h, ℓ | app fits rejected |
| ------------------- | -------------------- | --------------- | ---------------- | ----------------- |
| 0.003 mm, ±20%      | 10%, 11%             | 32%, 18%        | 10%, 8%          | 31                |
| 0.003 mm, ±50%      | 25%, 25%             | 32%, 20%        | 18%, 11%         | 29                |
| 0.01 mm, ±20%       | 9%, 10%              | 37%, 21%        | 9%, 10%          | 116               |
| 0.01 mm, ±50%       | 24%, 25%             | 50%, 32%        | 20%, 17%         | 98                |

The grid search itself is fine; the data from one line cannot separate height from the plane it removes
once there is noise. A prior helps a lot. The test centres the prior on the middle of the simulated
truth, which flatters it. A change is being built separately (branch `fit-limits`); nothing was changed
here.

## Ranked list

1. **Keep the optimiser as it is.**
2. Encourage the second measurement (verify). Largest measured gain, and already in the app.
3. Robust planning only for someone who will not measure again: a real gain there, none otherwise.
4. Improve the calibration fit (being done on `fit-limits`).
5. Only if the last percent on paper matters: the compound moves, in a Web Worker.
6. Not worth it: a solver package in the browser, a peak-to-peak objective, beam search.

## Limits of this study

- Everything is simulated, with the same beam model the planner uses. A real sheet that lifts off the
  tape, or is not separable, was not tested.
- One bed size, default settings, no tilt removal. No imported meshes.
- The bound is on $J$. The RMS and peak-to-peak floors ignore tape price and need not be reachable.
- Timing covers 13 of 39 cases. The browser solvers were tried on two problems each, in Node. No phone or
  browser was measured. Both stages were cut short.
- The benchmark budgets are CPU time (`process.cpuUsage`), so other load disturbs them less. The package
  time limits are wall-clock with 6 processes running, so those solvers might do somewhat better alone.
- An early run made under heavy load was stopped and its rows removed. The robustness test had already
  read the result files, and used 7 of its plans (3 large neighbourhood, 2 multi-start, 2 strong
  peak-to-peak); they are valid plans for the same cases. The planner and robust rows are unaffected.
- Every benchmark and ablation plan was checked for the layer and count limits, and its score recomputed
  with the app's own model code. Package plans were checked for the limits. The robustness and
  re-planning runs were not re-checked.
- Determinism follows from fixed seeds and step counts; I did not test it by running twice.

## Reproducing

`sh docs/research/optimiser/all.sh [outDir]` from the repository root runs everything (hours). Python
tools come through `uv`; the app gains no dependency. `NPM_DIR` points at a folder with `highs` and
`yalps` for the browser-solver test. `python3 docs/research/optimiser/analyze.py
docs/research/optimiser/results` rebuilds the tables from the committed results (strip lists are left
out to keep them small).

## Sources

Opened:

- [Bertsimas, King, Mazumder: best subset selection](https://arxiv.org/abs/1507.03133)
- [Hazimeh, Mazumder: coordinate descent and local combinatorial search](https://arxiv.org/abs/1803.01454)
  and [L0BnB](https://arxiv.org/abs/2004.06152), [its repository](https://github.com/mazumder-lab/l0bnb)
- [Zhang: forward-backward greedy](https://www.tongzhang-ml.org/papers/it11-foba.pdf)
- [Das, Kempe: greedy subset selection](http://www.icml-2011.org/papers/542_icmlpaper.pdf)
- [Orthogonal matching pursuit and orthogonal least squares](https://arxiv.org/abs/1111.0522)
- [CMA-ES with margin](https://arxiv.org/abs/2205.13482)
- [Passive shimming of an MRI magnet](https://www.nature.com/articles/s41598-025-13751-4)
- [highs-js](https://github.com/ERGO-Code/highs-js), [HiGHS](https://github.com/ERGO-Code/HiGHS),
  [YALPS](https://github.com/IanManske/YALPS), [PySCIPOpt](https://pyscipopt.readthedocs.io/en/latest/),
  [ALNS](https://alns.readthedocs.io/en/latest/)
- [MDN: `script-src` and `'wasm-unsafe-eval'`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src)
- Package versions, licences and dates: the npm and PyPI registries

Seen only as a search excerpt:

- [Tropp: Greed is good](https://doi.org/10.1109/tit.2004.834793)
- [GE passive shimming by linear programming, 1993](https://doi.org/10.1109/77.233719)
