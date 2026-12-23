# Practitioner rebuttal

Code is the `b743352` snapshot. All new numbers are **simulations**, given as RMS / peak-to-peak (p-p) in mm.

## A plate that does not behave like the model

The loop uses the app's own session code: mesh, place every planned strip, re-mesh, refit, re-plan. It starts from h 0.05 and ℓ 30. Figures are 5-seed means with 0.003 mm probe noise (12×12 grid, 4 layers).

| True plate, bowl 0.4 (bare .074/.335) | 1 round   | 2 rounds              | 3 rounds | 4 strips first, then round 2 | Bare sheet, learned model |
| ------------------------------------- | --------- | --------------------- | -------- | ---------------------------- | ------------------------- |
| As modelled                           | .019/.127 | same                  | same     | .019/.128                    | .019/.128                 |
| h −40%                                | .041/.210 | same                  | same     | .040/.210                    | .040/.210                 |
| h +40%                                | .011/.075 | same                  | same     | .008/.070                    | .007/.067                 |
| ℓ −50%                                | .025/.141 | .024/.143             | same     | .016/.135                    | .016/.135                 |
| ℓ +50%                                | .035/.179 | same                  | same     | .035/.177                    | .035/.176                 |
| h +40%, ℓ −50%                        | .039/.146 | .022/.111 (38 strips) | same     | **.008/.080** (22)           | .009/.086                 |
| h −40%, ℓ +50%                        | .051/.241 | same                  | same     | .050/.240                    | .050/.240                 |
| ℓ 20 across, 45 deep                  | .026/.147 | .026/.149             | same     | .027/.154                    | .026/.147                 |
| Each extra layer adds 30% less        | .034/.177 | .036/.187             | same     | .034/.179                    | .033/.177                 |

What an owner ends up with:

- **One re-plan is all that helps.** A third round changed almost nothing.
- **The full-mesh fit learns well**: ℓ came out at 15 and 43–44 for true 15 and 45. At 0.01 mm noise the bowl 0.4 results barely move.
- **Some misses are physical.** A stiff plate or thin effective layer ends about the same even on a bare sheet with the learned model. At h = 0.03, four layers is only 0.12 mm.
- **Shallow warps recover.** Bowl 0.2 ends between .007/.049 and .016/.081 in every case (bare .037/.167).
- **Shape still limits.** Corner droop p-p stays high, up to .323 after placing everything with h +40%, ℓ −50% (bare .292). Staged placement gives .170.

## The other openings, from the bench

**Skeptic, "mesh already handles the thickness": mostly right, and I missed it.** In simulated bilinear interpolation of bowl 0.4, taping takes 3×3 error from .058 to .030 RMS, but at 7×7 it is only .006 to .004. With a dense, fresh mesh, expect flatter part bottoms more than a visibly better first layer. A coarse mesh can gain, but not always: corner droop at 3×3 got worse (.007 to .023), because the strips added shape the mesh cannot see.

**Skeptic, probe bias verifies perfectly: right, and it matters.** [measurements.ts:40-41](../../../src/lib/domain/session/measurements.ts) compares probe with probe. [Axis twist](https://www.klipper3d.org/Axis_Twist_Compensation.html) would be taped into the plate. A printed test layer or straightedge is the only outside check.

**Skeptic, pasted meshes record 0 °C: right** ([import-mesh-text.ts:126](../../../src/lib/application/import-mesh-text.ts), when no printer is connected). The thermal reports justify asking for temperature, not a general error size.

**Skeptic, line scan is fragile: right.** Their independent test agrees with mine. It matters less if the owner skips it and relies on the full re-mesh.

**Advocate, hand-taping reports: fair for the method, not for this app.** None used this planner.

**Advocate, "a wrong first guess costs one iteration": only sometimes.** It holds for shallow bowls. It fails when strips already stuck are in the wrong place (38 strips instead of 22 above).

**Advocate, "your probe is good enough": true for flatness, false for the line scan.** Greedy overfitting and ruler error matter little.

## Where my opening was wrong or too strong

- "A wrong ℓ can erase most of the gain" mixed two things. In my ℓ = 60 case even a correct model gives only .047. Much of the loss is stiffness, not ignorance.
- "A bad first guess costs you permanently" is too broad; one re-plan recovers shallow warps.
- "Impact: high" for heating by default was not quantified.
- The 36–48% rejection figure was for 22-point scans only; 38-point scans rejected 0–19%.

## Conceded

- With a dense mesh the first-layer benefit is modest; the clearer gain is flat part bottoms.
- The pipeline cannot separate bed shape from probe or gantry error.
- The temperature guard is ineffective for hosted pasted meshes.
- To the advocate: the full re-mesh loop is more robust to model error than my opening implied.

## Still disputed, and the test that settles it

| Question                                                  | Test                                                                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Does taping visibly improve the first layer with mesh on? | Same printer, same 7×7+ mesh settings; print a full-bed single layer before and after and measure thickness at 25 points |
| Do real plates follow h, ℓ?                               | Stick one strip, mesh before and after, three repeats; inspect the residual after fitting. Repeat with 1–4 layers        |
| Does a thermal and sheet-removal cycle swamp a layer?     | Five heat, mesh, cool, lift, refit cycles with **no** tape; compare the spread with 0.05 mm                              |
| Is the probe map the bed?                                 | Compare the mesh with a dial indicator or straightedge after twist compensation                                          |

## Revised ranked changes

1. **Tell the owner to place about 4 strips, re-mesh, then continue.** Simulated best case: .022/.111 becomes .008/.080 with 16 fewer strips; where the model was right, loss was 0.002 mm RMS or less.
2. **Require and compare temperature and soak**, including for pasted meshes, and default to heating.
3. **Mesh twice before planning** to set expectations on noise and repeatability, and warn on coarse meshes (under 7×7).
4. **Drop the line scan as the recommended route**, or bound its fit and show the uncertainty.
5. **State the limit and check it outside the probe:** level screws first, report when layers are capped, and finish with a printed first-layer test.

_Simulation limits: the mismatched plates are still separable beam shapes (the layer saturation is a crude stand-in). Real lift-off, twist and thermal drift were not modelled._
