# Tape where the bed was never measured

**Yes, the planner puts tape there. In simulation that helps the real bed far more often than it harms
it, and every rule that cuts it back left the whole bed less flat. Recommended change to the planner:
none. The app should say that the unmeasured border is guesswork, because today it says the opposite.**

All "true bed" figures below are **simulated** or rest on an **assumed** surface. Nobody has measured
the border of the real bed.

## How much, and why

The session in question: 315 × 312 mm bed, 7 × 7 mesh over X 17..267, Y 17..287 (31% of the bed lies
outside it), 48 mm roll, 6 layers, tape price 10, tilt removed. Replanned from those heights:

- 25 pieces, 5.04 m (half widths counted by area).
- 23 pieces reach past the mesh. **1.13 m (22%) of the tape lies outside it.**
- 4 pieces are mostly outside (under half over the mesh), with 0.41 m outside. The other 19 run on
  from the mesh towards an edge.

This run did not produce the 4-layer strip at X 268..315 seen with a similar mesh; its nearest are two
layers at X 250..298.

Why:

- `buildStripCandidates` accepts any strip that comes within one bridging length (30 mm) of the mesh.
- Strips are scored only at measured points. Tape outside costs its area (the small tape price) and
  nothing else: whether it flattens or bumps the border is not counted.
- Ending at the last point is poor for that point. The plate rises only half the tape height at a strip
  end; 20 mm further on it reaches 72%, 48 mm further on 93%. So strips run on.
- A strip mostly outside still lifts the nearby points a little with its skirt. The planner uses that as
  a finer step than a whole layer.

## Simulation: plan from part of a known bed, judge all of it

235 mm bed, ten surfaces (the eight of [optimiser](optimiser/README.md)'s benchmark, the app's demo
bed among them, plus one with a trough just inside the mesh edge, made to go against running on). 7 × 7
mesh stopping 15, 30 or 50 mm short on the right, at the back or all round; 2 noise seeds; 162 cases.
Default tape settings, tilt removed. The plane subtracted is fitted inside the measured area only, as
screws and homing would be set from it. "Off" means the true tape height and ℓ are each wrong by 30%.

Today's rule against no tape, RMS in mm:

| margin | outside: no tape → today | whole bed: no tape → today | tape outside, m (of all) | mostly-outside pieces |
| ------ | ------------------------ | -------------------------- | ------------------------ | --------------------- |
| 15 mm  | 0.061 → 0.034            | 0.043 → 0.021              | 0.23 (1.39)              | 0.8                   |
| 30 mm  | 0.063 → 0.040            | 0.045 → 0.025              | 0.38 (1.32)              | 2.4                   |
| 50 mm  | 0.067 → 0.047            | 0.050 → 0.032              | 0.48 (1.17)              | 3.2                   |
| right  | 0.067 → 0.042            | 0.045 → 0.025              | 0.27 (1.33)              | 1.2                   |
| back   | 0.059 → 0.039            | 0.044 → 0.024              | 0.28 (1.41)              | 1.5                   |
| round  | 0.065 → 0.040            | 0.050 → 0.030              | 0.54 (1.14)              | 3.7                   |

Harm does happen. Against no tape, today's plan left the outside rougher by over 0.001 mm RMS in 8 of
162 cases (worst by 0.012 mm), and its peak to valley worse in 23 (worst by 0.034 mm). The whole bed
was never rougher.

### Running on against mostly outside

Today's plan altered without planning again, so that each kind can be seen alone:

| change to today's plan                      | RMS in | RMS out | RMS all | cases worse |
| ------------------------------------------- | ------ | ------- | ------- | ----------- |
| none                                        | 0.0145 | 0.0402  | 0.0259  |             |
| trim the running-on pieces at the mesh edge | 0.0163 | 0.0443  | 0.0284  | 101         |
| leave off the mostly-outside pieces         | 0.0175 | 0.0433  | 0.0286  | 66          |
| trim every piece at the mesh edge           | 0.0185 | 0.0475  | 0.0309  | 127         |

Both kinds earn their place. Both also help inside the mesh, because the planner counted on them.

## Alternatives

Simulated means over 162 cases; RMS in mm. "Better / worse" counts cases whose whole-bed RMS moves by
over 0.001 mm against today. "Harm" counts cases where the outside ends rougher than with no tape.
"Same" is how many of 78 fully measured plans (39 benchmark cases, with and without tilt) are identical
to today's. The last three columns are the real session's mesh.

| rule                        | in     | out    | all    | off: all | P-V all | better / worse | harm | pieces | m    | same | user: pieces | user: m (outside) | user: RMS at mesh |
| --------------------------- | ------ | ------ | ------ | -------- | ------- | -------------- | ---- | ------ | ---- | ---- | ------------ | ----------------- | ----------------- |
| **today**                   | 0.0145 | 0.0402 | 0.0259 | 0.0302   | 0.154   |                | 8    | 11.2   | 1.29 | 78   | 25           | 5.04 (1.13)       | 0.0308            |
| at most 0 mm past           | 0.0189 | 0.0475 | 0.0311 | 0.0346   | 0.167   | 2 / 135        | 26   | 10.6   | 0.84 | 12   | 25           | 3.48 (0)          | 0.0417            |
| at most 10 mm past          | 0.0164 | 0.0447 | 0.0288 | 0.0327   | 0.161   | 6 / 96         | 20   | 11.5   | 1.07 | 78   | 25           | 3.83 (0.19)       | 0.0380            |
| at most 20 mm past          | 0.0153 | 0.0432 | 0.0277 | 0.0318   | 0.158   | 5 / 65         | 16   | 11.6   | 1.18 | 78   | 25           | 4.42 (0.56)       | 0.0345            |
| at most 30 mm past          | 0.0148 | 0.0417 | 0.0268 | 0.0310   | 0.156   | 2 / 33         | 14   | 11.4   | 1.24 | 78   | 25           | 4.86 (0.92)       | 0.0318            |
| at least 50% measured       | 0.0152 | 0.0423 | 0.0273 | 0.0315   | 0.156   | 4 / 43         | 16   | 11.1   | 1.21 | 78   | 25           | 5.00 (1.02)       | 0.0311            |
| at least 75% measured       | 0.0162 | 0.0439 | 0.0284 | 0.0324   | 0.159   | 3 / 85         | 19   | 10.8   | 1.11 | 78   | 25           | 4.72 (0.74)       | 0.0331            |
| unmeasured area 4× price    | 0.0152 | 0.0414 | 0.0268 | 0.0310   | 0.155   | 8 / 49         | 8    | 10.7   | 1.15 | 23   | 25           | 4.86 (1.00)       | 0.0315            |
| unmeasured area 11× price   | 0.0166 | 0.0442 | 0.0287 | 0.0325   | 0.160   | 3 / 111        | 14   | 10.3   | 1.00 | 16   | 25           | 4.41 (0.60)       | 0.0333            |
| continue the slope outwards | 0.0159 | 0.0338 | 0.0233 | 0.0287   | 0.141   | 79 / 16        | 10   | 13.3   | 1.37 | 78   | 25           | 5.55 (1.70)       | 0.0341            |
| hold the edge height        | 0.0155 | 0.0371 | 0.0250 | 0.0294   | 0.146   | 60 / 28        | 4    | 11.8   | 1.23 | 78   | 25           | 5.29 (1.75)       | 0.0339            |

The last two add made-up points out to 3 mm from the edges and plan on them, only where the mesh stops
more than 10 mm short of that. Planning time was 0.04 to 0.13 s per simulated plan and 0.2 to 0.6 s on
the real mesh, on a machine busy with other work, so only rough: the price rules cost about half as much
again, the others show no clear cost. All plans on the real mesh stop at the 25-piece limit.

## The real session

### Held out: real heights only

Plan from the inner 5 × 5 points and compare with all 49. This is the only test against heights the
planner did not see on the real bed. The held-out ring is about 42 to 45 mm wide, and tape effects are
still modelled.

| rule                  | pieces | m    | RMS inner 25 | RMS held-out 24 | RMS all 49 |
| --------------------- | ------ | ---- | ------------ | --------------- | ---------- |
| no tape               | 0      | 0    | 0.061        | 0.125           | 0.098      |
| today                 | 14     | 2.54 | 0.012        | 0.073           | 0.052      |
| at most 0 mm past     | 16     | 1.58 | 0.018        | 0.082           | 0.059      |
| at least 50% measured | 14     | 2.54 | 0.012        | 0.073           | 0.052      |
| continue the slope    | 25     | 6.25 | 0.018        | 0.071           | 0.051      |
| hold the edge height  | 23     | 3.58 | 0.023        | 0.084           | 0.061      |

Today's tape took 42% off the error at points it never saw. Continuing the slope gained 0.002 mm there,
for 11 more pieces and 2.5 times the tape, and lost 0.006 mm inside. Its guess of the held-out heights
was itself wrong by 0.080 mm RMS.

### Assumed beds

The plans for the real mesh, judged on the whole 315 × 312 mm bed under two assumptions about the
border. Neither is known to be true. Whole-bed RMS, mm:

| plan                        | slope goes on | bed holds flat |
| --------------------------- | ------------- | -------------- |
| no tape                     | 0.093         | 0.081          |
| today                       | 0.036         | 0.038          |
| leave off mostly-outside    | 0.044         | 0.045          |
| trim everything to the mesh | 0.052         | 0.054          |
| at most 0 mm past           | 0.049         | 0.049          |
| at least 50% measured       | 0.037         | 0.040          |
| continue the slope          | 0.035         | 0.035          |

## Recommendation

**Keep the planner's rule.** Ending tape short leaves a step and a low border. "At most 0 mm past" was
worse in 135 of 162 simulated cases.

Continuing the slope is the one idea that did better, by 0.0026 mm RMS on the whole simulated bed. It
is not worth it yet: most simulated beds are smooth shapes whose slope really does go on, so the test
favours it; it lost on the trough bed (0.0476 against 0.0441); it is worse inside the mesh, the one
place the app can check; and on the real heights it cost far more tape for almost nothing.

If mostly-outside strips are unwanted anyway, "at least 50% measured" is the mildest way: identical on
fully measured beds, 0.0014 mm RMS worse on the whole bed in simulation, 0.0003 mm worse at the mesh
points of the real session. It removes little tape (0.11 m of 1.13 m outside).

### What the app should say

Three texts claim the border is left alone, which is false:

- `MeasureCard.svelte`: "not measured or planned" and "Areas outside the mesh are not planned."
- The help page: "Edges the probe cannot reach are not measured, so they are not planned for."

Suggested replacement:

> Tape may run past the measured area, out to the edges. The app plans it from the nearest points and
> cannot predict or check how flat that border ends up. Measure as close to the edges as your probe
> reaches.

And when the measurement stops well short of an edge (say over 20 mm), one line by the plan:

> The mesh stops 48 mm from the right edge. Flatness figures cover the measured area only.

To the user of the session above: stick the plan as it is. If the probe can reach further than
X 17..267, Y 17..287, widen `mesh_min` / `mesh_max` and start from a new mesh. A feeler or a straight
edge across the border after taping is the only real check.

## What this cannot show

- The real border is unknown. A clip, a corner lifting or a sheet edge resting on something would not
  follow any of these surfaces.
- The judge uses the planner's own tape model. It treats the plate as endless, while a real plate has a
  free edge exactly where the unmeasured tape lies. Tape near an edge may act quite differently.
- Measuring again does not help outside the mesh: the app compares the same points only.
- The simulated test is one bed size with 7 × 7 meshes and no verify and refit loop.
- Nothing was run on a printer, and the app's UI was not exercised.

## Reproducing

From the repository root. The script rewrites two lines of the planner in memory to try the filters and
prices; no source file changes. Full output: [unmeasured-area-results.txt](unmeasured-area-results.txt).

```sh
node docs/research/unmeasured-area.mjs user
node docs/research/unmeasured-area.mjs holdout
node docs/research/unmeasured-area.mjs same
node docs/research/unmeasured-area.mjs sim 0 2 /tmp/a.jsonl & node docs/research/unmeasured-area.mjs sim 1 2 /tmp/b.jsonl
node docs/research/unmeasured-area.mjs report /tmp/a.jsonl /tmp/b.jsonl
```
