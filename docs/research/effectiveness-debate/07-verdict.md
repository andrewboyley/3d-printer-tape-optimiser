# Verdict: how well does the tape planner give a flat first layer?

It is a sensible planner for one job: a broad, shallow **low spot** under a removable spring-steel sheet, on a printer that is mechanically sound and whose measurements repeat. There it should make the bed much flatter, which shows mostly as flatter part bottoms. If you already use a dense bed mesh, expect only a small change in the first layer itself. It cannot lower high spots, it cannot tell a bent plate from a lying probe, and its predictions are untested on real printers.

Terms: a **mesh** is the grid of heights your printer probes, and follows with the nozzle while printing. **p-p** (peak to peak) is highest point minus lowest.

## What to expect

These are **simulations**, not real results. The pretend plate behaves exactly as the app assumes, with no probe noise, so treat them as the best case. Bed 235 mm, tape 0.05 mm, up to 4 layers, current code.

| Your bed shape        | p-p before | p-p after all strips | With screws also removing tilt |
| --------------------- | ---------- | -------------------- | ------------------------------ |
| Shallow bowl          | 0.17 mm    | 0.06 mm              | 0.04 mm                        |
| Deeper bowl           | 0.34 mm    | 0.13 mm              | 0.13 mm                        |
| Saddle                | 0.25 mm    | 0.17 mm              | 0.17 mm                        |
| One drooping corner   | 0.29 mm    | 0.22 mm              | 0.13 mm                        |
| Dome (middle is high) | 0.25 mm    | 0.19 mm (25 strips)  | 0.20 mm                        |

A bed that is only tilted needs screws, not tape. With the default setting the app plans 10 strips for a 0.3 mm tilt and still leaves 0.20 mm. With "Let screws remove tilt" on, it plans none.

By bed type:

- **Spring-steel sheet on a magnet:** what the app is built for. Tape the base.
- **Thick rigid plate or glass:** do not expect it to work. Tape under it shifts the whole plate. Shim the mounts instead.
- **Stiffer plate or thinner tape than assumed:** you will get less than the table. In one test, the deeper bowl ended at 0.21 mm p-p instead of 0.13.

With mesh on, the printer already follows the shape. On the simulated deeper bowl, tape cut the typical error left after meshing from 0.058 to 0.030 mm with a 3×3 mesh, but only from 0.006 to 0.004 mm with a 7×7 mesh. On a drooping corner with a 3×3 mesh, tape made it worse (0.007 to 0.023).

## When to use it, and when not to

**Use it** if you have a removable sheet, your mesh still spreads more than about 0.2 mm after screw levelling, the low area is broad, and two meshes of the untouched bed agree.

**Do not use it** if the spread is already about 0.1 mm, your gantry or X rail is loose or twisted, the bed mostly domes, or meshes change by tens of microns (thousandths of a millimetre) on their own. These limits are [forum](https://www.teamfdm.com/forums/topic/1171-how-flat-is-flat-bed-deviations/) [habits](https://forum.sovol3d.com/t/bed-tramming/6058) (supported), not a standard.

**If you do use it:** fix the mechanics and screws first. Heat the bed to printing temperature and let it soak, the same way every time. Stick about **four strips, mesh again, then follow the new plan**. Finish with a printed one-layer test.

## Disputed points

| Point                                  | Who was right                                             | Why                                                                                                                                                                                                                                      |
| -------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Mesh already handles the first layer" | Mostly Skeptic                                            | True for dense, fresh meshes. Tape still helps part bottoms and coarse meshes, though not always.                                                                                                                                        |
| "A wrong first guess costs one round"  | Practitioner, against Advocate                            | Depends on the error. On the deeper bowl, if the plate was stiffer or the tape thinner than assumed, another round changed little.                                                                                                       |
| Staged placing (four strips first)     | Practitioner                                              | Confirmed at 0.003 and 0.01 mm noise. Where the guess was right it lost at most 0.002 mm typical error. When the tape lifted more and spread less than assumed, the deeper bowl ended at 0.008 mm with 22 strips, against 0.022 with 38. |
| "The loop corrects itself"             | Skeptic                                                   | A 0.05 mm bowl-shaped change between meshes (heat or refit) makes the fit read the tape as 0.095 mm instead of 0.05, while looking excellent. Four strips do not protect against this.                                                   |
| One-line calibration                   | Skeptic and Practitioner                                  | With 0.005 mm probe noise, about half of 38-point scans pass the check but get tape height over 30% wrong.                                                                                                                               |
| Probe is good enough                   | Advocate for flatness; others for calibration and bias    | Noise barely changes the plan. A twisted or biased probe still "verifies".                                                                                                                                                               |
| Temperature guard on pasted meshes     | Skeptic                                                   | It records 0 with no printer connected, so hot and cold meshes mix.                                                                                                                                                                      |
| Owner reports prove it works           | Advocate for hand taping; Skeptic and Practitioner on app | No report used this app.                                                                                                                                                                                                                 |

## Code checks

All confirmed in the current code:

- Pasted meshes record the current bed target, or 0 with no printer connected (`src/lib/application/import-mesh-text.ts:126`). A Klipper mesh import also records the current target, not the probing temperature (`import-klipper-mesh.ts:35`).
- Heating is off by default (`src/lib/domain/settings.ts:67`), and so is screw tilt (`:57`).
- Any fit with tape height between 0.005 and 1 mm is accepted (`session/fitting.ts:14-15,33`).
- Fitting needs equal recorded temperatures (`session/measurements.ts:40`).
- Measured strips cannot be removed (`session/pieces.ts`).

## Evidence check

| Source and claim                                                                                                                                                                                         | Result                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [Klipper mesh docs](https://www.klipper3d.org/Bed_Mesh.html): approximation only; cannot fix probe or mechanical faults                                                                                  | Supported                                                                   |
| [Marlin](https://marlinfw.org/docs/features/mesh_bed_leveling.html): mesh should only correct small differences                                                                                          | Partly: said about levelling screws first                                   |
| [neufeld](https://www.teamfdm.com/forums/topic/1171-how-flat-is-flat-bed-deviations/): under 0.06 mm, better adhesion, mesh on both times                                                                | Supported; one owner's impression                                           |
| [Alex2Lab](https://forum.creality.com/t/one-month-with-the-k2-pro-combo-tuning-bed-leveling-and-first-impressions/46770): 0.9 to 0.3 (screws) to 0.09 mm (tape)                                          | Supported                                                                   |
| [Iron3Dad](https://forum.creality.com/t/dialing-in-the-k2-plus-to-a-56-micron-bed-deviation-the-madness-the-method/33290): 0.89 to 0.056 mm; a later poster's bed reads 0.48 cold, 0.70 hot              | Supported                                                                   |
| [grizmin](https://forum.bambulab.com/t/warped-bed-seems-like-a-common-qc-issue/4313?page=35): 0.7 to 0.15 mm; a new bed read 0.35 cold, 0.15 hot                                                         | Supported                                                                   |
| [shigurezuki](https://shigurezuki.jp/articles/3d-printer-bed-mesh-adjustment/): 0.75 to 0.3 mm; untouched, later 0.23–0.38                                                                               | Supported                                                                   |
| [Sparkx thread](https://forum.creality.com/t/mesh-bed-and-abl/53650): foil 0.4 to 0.2–0.3 mm                                                                                                             | Partly: another user's try went badly; stated foil thickness is implausible |
| [K2 Plus sides](https://forum.creality.com/t/any-way-to-reduce-the-height-of-the-bed-sides-k2plus/35640): 1.5 to 0.3 mm                                                                                  | Partly: screws and shims as well as tape                                    |
| [Snapmaker](https://forum.snapmaker.com/t/bed-leveling-revisited-detailed/30508): point rises 0.145 mm on heating; refitting undoes work                                                                 | Partly: the refit was of the heated bed, not the sheet                      |
| [SV08](https://forum.sovol3d.com/t/sv08-bed-not-flat-level/5790): still moving 0.005 mm/min after 30 minutes                                                                                             | Supported                                                                   |
| [Ellis](https://ellis3dp.com/Print-Tuning-Guide/articles/troubleshooting/first_layer_squish_consistency_issues/first_layer_inconsistency.html): most mesh problems are the gantry                        | Supported                                                                   |
| [Prusa magnets](https://help.prusa3d.com/article/mesh-bed-leveling_112163): up to 0.08 mm error at 3 of 49 points; [paper shim](https://help.prusa3d.com/article/first-layer-issues_1804) is "temporary" | Supported                                                                   |
| [Klipper twist docs](https://www.klipper3d.org/Axis_Twist_Compensation.html): a twisted rail skews probe results; fix it mechanically first                                                              | Supported                                                                   |
| [Jubilee](https://jubilee3d.com/index.php?title=Mesh_Bed_Leveling): part bottom is as flat as the plate                                                                                                  | Supported                                                                   |
| [BLTouch maker](https://www.antclabs.com/bltouch-v3): about 0.005 mm noise                                                                                                                               | Supported                                                                   |

## Still unknown, and the cheapest test

Do real plates bend as modelled, does the shape survive heat and sheet removal, and do prints improve?

1. **No tape.** Heat, soak and mesh twice. Then cool, refit the sheet, heat and mesh again. If these differ by about 0.025 mm (half a tape layer, my rule of thumb), do not trust a fit.
2. Print nine one-layer squares and measure their thickness with a micrometer.
3. Stick four strips, mesh, and compare with the app's prediction.
4. Finish the plan and print the squares again.

A straightedge helps catch a lying probe.

## Improvements, ranked

| #   | Change and expected benefit                                                                                            | Size         | Files                                                                       | Package                                                                                                                | How sure                                  |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| 1   | Say "stick four strips, re-measure, continue". Avoids wasted strips when the guess is wrong.                           | Small        | `PlaceCard`, `VerifyCard`, help page, README                                | None: wording only                                                                                                     | High in simulation, medium on real plates |
| 2   | Ask for bed temperature on pasted and imported meshes; prompt for heat before probing. Stops hot and cold being mixed. | Medium       | `MeshInput`, `MeasureCard`, `import-mesh-text.ts`, `import-klipper-mesh.ts` | None: a form field                                                                                                     | High it is a fault; benefit size unknown  |
| 3   | Stop recommending the line scan; keep fits close to the entered tape thickness and reject the rest.                    | Small–medium | `CalibrateCard`, `fit.ts`, `session/fitting.ts`                             | [`ml-levenberg-marquardt`](https://www.npmjs.com/package/ml-levenberg-marquardt): fits with minimum and maximum limits | High on the problem, medium on the limits |
| 4   | Ask for a repeat mesh before taping and warn if the two differ. Shows whether the bed holds still.                     | Medium       | `session/measurements.ts`, `reports.ts`, `PlanCard`                         | None: reuse `flatness()` in `plane.ts`                                                                                 | Medium-high                               |
| 5   | When screws are known and the bed is tilted, suggest screws first.                                                     | Small        | `reports.ts`, `PlanCard`                                                    | None: reuse `screws.ts`                                                                                                | High                                      |
| 6   | Say what tape cannot fix (domes, rigid plates) and warn on meshes under 7×7. Fix "otherwise tape under the plate".     | Small        | `PlanCard`, `MeshInput`, README                                             | None: wording only                                                                                                     | Medium                                    |
| 7   | Ask for a printed first-layer test, the one check the probe cannot fool.                                               | Small        | `VerifyCard`, help page                                                     | None: wording only                                                                                                     | High that it is needed                    |

Components (`.svelte`) are in `src/lib/ui/components/`; `reports.ts` is in `src/lib/ui/view-model/`. The package is maintained (MIT) but new to the app.
