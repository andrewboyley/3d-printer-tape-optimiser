# Skeptic's opening: the planner flattens a probe map, which is not the same as fixing a first layer

## Key claims

1. With bed mesh on, taping does little for first-layer thickness. It mainly changes how flat the bottom of the part is.
2. The pipeline cannot tell a warped plate from probe or gantry error, and its verify step uses the same probe, so it cannot catch the mistake.
3. Bed and frame shape move with temperature and time by amounts comparable to one tape layer. The default is to measure with the bed off.
4. For pasted meshes, which is the whole hosted app, the temperature guard does nothing.
5. A line-scan calibration is fragile at realistic probe noise.
6. The magnetic-sheet, adhesive and lift-off physics is outside the model.
7. For large or unstable warps, mechanical fixes are better. For small, stable ones, mesh is usually enough. Tape has a niche between the two.

## 1. Mesh already handles the thickness

[README.md:29-31](../../../README.md) says mesh "only bends the print to match" the bed. That is true, and bending to match is what keeps first-layer thickness even. The Jubilee project puts it directly: mesh keeps nozzle-to-bed distance constant, so the part's bottom is [as flat as the plate and no flatter](https://jubilee3d.com/index.php?title=Mesh_Bed_Leveling).

So, with a mesh on, first-layer error is roughly probe bias, plus interpolation error, plus whatever drifted since probing. Tape can reduce the second, by leaving a smoother surface to interpolate. It does nothing to the first or third.

The benefit that remains is real: flatter part bottoms, less reliance on fade, and help for printers whose mesh is coarse or missing. Klipper notes that fade on a significantly warped bed can [stretch or shrink Z](https://www.klipper3d.org/Bed_Mesh.html), and leaves fade off by default. But that is a narrower promise than a better first layer.

## 2. The probe map is not the bed

Klipper says mesh [cannot compensate for mechanical and electrical issues](https://www.klipper3d.org/Bed_Mesh.html), and an inaccurate probe gives an inaccurate mesh. Known sources of false shape:

- **X-rail twist** on common bed-slingers skews probe results by position. Klipper has a [dedicated module](https://www.klipper3d.org/Axis_Twist_Compensation.html) for it and advises a mechanical fix first. One user measured [non-linear offsets from +0.065 to −0.050 mm](https://github.com/Klipper3d/klipper/pull/6149), more than two tape layers.
- **Magnets** near three of Prusa's 49 MK3-family probe points [skew readings by up to 80 µm](https://help.prusa3d.com/article/mesh-bed-leveling_112163).
- **Eddy probes** see coating and stack variation and toolhead twist. RatOS reports that [most tested printers showed more than 0.070 mm](https://os.ratrig.com/docs/configuration/beacon/) of such error. Users also report [edge effects that look like a low bed edge](https://forum.sovol3d.com/t/taco-bed-btt-eddy-belt-tension-and-all-the-things/7689?page=2).

The planner treats every non-planar millimetre as plate shape ([planner.ts:111-112](../../../src/lib/domain/planner.ts)). If the map contains a bias, the planner bends the plate by the opposite amount. The next mesh looks flat, the nozzle still carries the same bias, and the plate is now physically wrong. The first layer is no better and the part bottom is worse.

"Verify" compares the new probe map with the prediction ([measurements.ts:33-36](../../../src/lib/domain/session/measurements.ts)). A biased probe verifies perfectly. Nothing in the pipeline asks for a printed first-layer test or a straightedge.

## 3. Temperature and time

- Default `measureTemperature` is 0, meaning off, with a 300 s soak when on ([settings.ts:63-64](../../../src/lib/domain/settings.ts)).
- A Snapmaker owner's dial-indicator test found [local rises up to 0.145 mm on heating](https://forum.snapmaker.com/t/bed-leveling-revisited-detailed/30508), and that removing and refitting the bed swamped the gains from careful levelling.
- An SV08 owner meshing every 10 minutes found the shape [still moving after 30 minutes](https://forum.sovol3d.com/t/sv08-bed-not-flat-level/5790), with rear corners drifting 0.005 mm/min. That is one 0.05 mm layer in ten minutes, on one printer.
- On enclosed CoreXY machines the gantry, not the bed, can dominate. See the [Voron thermal data](https://github.com/Deutherius/VGB) and an [80 µm offset shift](https://github.com/Deutherius/Gantry-bowing-induced-Z-offset-correction-through-relative-reference-index).

The app switches the bed off after each probing run ([probe-points.ts:67-71](../../../src/lib/application/probe-points.ts)), and the user must cool it to lift the sheet ([printer-summary.ts:5](../../../src/lib/ui/view-model/printer-summary.ts)). Every before/after pair therefore spans a full thermal cycle. The fit absorbs only an offset and tilt per round ([fit.ts:75-91](../../../src/lib/domain/fit.ts)), so any change in bowl or twist is attributed to the tape.

**The temperature guard fails for pasted meshes.** Fitting requires equal `bedTemperature` ([measurements.ts:34](../../../src/lib/domain/session/measurements.ts)). A pasted mesh records the bed _target at paste time_, or 0 with no printer connected ([import-mesh-text.ts:53](../../../src/lib/application/import-mesh-text.ts)). In the hosted app, a cold mesh and a 100 °C mesh both say 0 and get fitted together.

## 4. Signal against noise

The signal is about 0.05 mm per layer. The stop rule assumes 0.003 mm noise and one sample per point ([settings.ts:61-65](../../../src/lib/domain/settings.ts)). The BLTouch maker quotes [about 0.005 mm standard deviation](https://www.antclabs.com/bltouch-v3). A Marlin user measured [0.002 mm cold and 0.018 mm with a warm bed](https://github.com/MarlinFirmware/Marlin/issues/6569) on an older setup, partly fixed by steadier bed control.

I ran the repo's own `fitTapeModel` on synthetic line scans (38 points, full-length 48 mm strip, true h = 0.05 mm, ℓ = 30 mm, independent Gaussian noise on each probe):

| Probe noise (SD) | Accepted fits with h more than 30% wrong |
| ---------------- | ---------------------------------------- |
| 0.002 mm         | 14% (138/1000)                           |
| 0.005 mm         | 47% (471/1000)                           |
| 0.010 mm         | 69% (653/946)                            |

The acceptance window is 0.005 to 1 mm ([fitting.ts:14-33](../../../src/lib/domain/session/fitting.ts)), so these pass silently. The cause is structural: h, ℓ and a free plane trade off along a single short line. The project's own worked example shows it, fitting [h = 0.087 against a true 0.070](../../how-it-works.md) from the line scan (how-it-works.md:9, 147-148). Later whole-grid rounds improve this, but only after the tape is already on.

Model error matters too. On a synthetic 0.15 mm bowl the planner predicted 0.037 mm peak-to-valley from 12 strips. Applying those strips with a true ℓ of 80 mm instead of 30 gave 0.115 mm.

**Where my tests favour the app:** on a flat bed with pure noise up to 0.02 mm it planned no strips, and 5 mm placement error barely changed the result (RMS 0.0062 to 0.0070 mm). Greedy overfitting and ruler accuracy are not the problem.

A 12×12 grid ([settings.ts:59-60](../../../src/lib/domain/settings.ts)) over about 215 mm samples every 20 mm, and nothing is measured [outside probe reach](../../how-it-works.md), while strips may extend there.

## 5. What happens under a magnetic sheet

- The model is linear, separable superposition ([tape-model.ts:35-53](../../../src/lib/domain/tape-model.ts)). The docs admit [a real sheet can lift off](../../how-it-works.md) (line 83-84). Magnet pull, sheet thickness and the direction of rolling are not variables.
- One model (h, ℓ) covers the whole bed, although magnet strength can [vary across one plate](https://forum.bambulab.com/t/build-plate-edge-lift-check-mag-sheet-field-strength/89650).
- A Bambu owner shimming with aluminium tape expected [weaker magnetic hold](https://forum.bambulab.com/t/warped-bed-seems-like-a-common-qc-issue/4313?page=4). That is a concern, not a measurement.
- Much of a Kapton tape's thickness is silicone adhesive, which [displaces under pressure](https://blog.krayden.com/how-thick-is-polyimide-tape_32/). Layers need not add linearly up to four.
- The README recommends ["aluminium or Kapton"](../../../README.md) with one thickness setting. I found no long-term data on creep or slip of shims through many heat and peel cycles, for or against.

## 6. When an owner should use something else

| Situation                          | Better first move                                                                                                                                                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gantry, twist or wheel problem     | Fix mechanically, then [twist compensation](https://www.klipper3d.org/Axis_Twist_Compensation.html)                                                                                                                        |
| Screws or mounts bending the plate | Loosen, use [compliant or kinematic mounts](https://github.com/tanaes/whopping_Voron_mods/blob/main/kinematic_bed/README.md) ([mixed results](https://www.printables.com/model/1332137-k2-plus-kinematic-style-bed-mount)) |
| Large or thermal warp              | Cast tooling plate, which [holds shape better](https://drmrehorst.blogspot.com/2017/07/3-point-print-bed-leveling-vs-4-point.html), or warranty replacement                                                                |
| One stable low spot                | A [piece of paper or tape by hand](https://help.prusa3d.com/article/first-layer-issues_1804), which Prusa itself calls a temporary fix                                                                                     |
| Small warp, mesh working           | Do nothing                                                                                                                                                                                                                 |

Cast plate is not perfect either: one owner saw [0.05 mm doming after two years](https://forum.makerforums.info/t/originally-shared-by-brandon-satterfield-i-have-been-playing-with-many-different-materials-with/48957/11).

The cost of the closed loop is a baseline probe of 144 points, two line scans, a full re-probe, a cool-down each time the sheet comes off, and up to 25 cut strips ([fitting.ts:16](../../../src/lib/domain/session/fitting.ts)). Marlin, Prusa and RepRapFirmware users [do the probing and pasting themselves](../../../README.md), and cannot use the line scan at all.

## What I concede

Shimming under a plate works, and owners report large gains by hand ([Team FDM](https://www.teamfdm.com/forums/topic/1171-how-flat-is-flat-bed-deviations/), [Mint](https://docs.mint.gg/guides/3d-printing-warped-heat-bed-silicone-spacers-and-aluminum-foil-shimming-guide), [prusa-mbl](https://github.com/wejn/prusa-mbl)). This app plans it more carefully than by eye. My claim is about scope: it is reliable only for a mechanically sound printer, with a trustworthy probe, a shape that holds still, and an owner who cares about part flatness. The app checks none of the first three.

## What would change my mind

1. Before/after **printed** first-layer thickness measurements on real hardware, not only probe maps. The repo says [no test talks to a real printer](../../../README.md) (README.md:263-268).
2. Require two repeat meshes before planning, and use their difference as the noise figure.
3. Ask for the bed temperature when a mesh is pasted.
4. Show uncertainty on h and ℓ, and refuse weak line-scan fits.

_Simulation note: the figures in section 4 come from a throwaway copy of `src/lib/domain` (constructor syntax changed so Node could run it, logic unchanged), with seeded synthetic data. They show sensitivity, not behaviour on real hardware._
