# Practitioner / metrologist: how well does the tape planner flatten a real first layer?

Opening statement, 2026-12-23. Code snapshot: `b743352` (includes the tape price). Scripts: `/tmp/opencode/debate/` (temporary).

## Key findings

1. The method is sound for **broad, shallow, low spots on a removable spring-steel sheet**. In simulation a 0.2–0.4 mm bowl drops to 0.06–0.13 mm peak-to-peak (p-p). Owners report similar hand results, for example [0.9 → 0.09 mm](https://forum.creality.com/t/one-month-with-the-k2-pro-combo-tuning-bed-leveling-and-first-impressions/46770) and [0.665 → 0.164 mm](https://printer-hub.com/posts/elegoo-neptune-4-pro-known-issues).
2. It is much weaker on **domes, corner droops and saddles**: p-p improves only 24–33% when tilt is left in. Tape only raises.
3. These numbers assume the app's plate model is how real plates behave. **They are an upper bound**, not evidence of real accuracy.
4. **The unknown response of the plate (h, ℓ) matters most.** A wrong ℓ can erase most of the gain. Probe noise and ±2–6 mm placement error barely matter.
5. **The recommended one-line calibration is unreliable.** With 0.01 mm noise it gives ℓ anywhere from 5 to 100 mm, and on short-axis-limited strips rejects 36–48% of fits. The full-grid verify fit is far better.
6. **Default bed temperature 0 (off)** is the riskiest default. Beds change shape with heat.
7. **The default "Let screws remove tilt" off** makes the plan tape a tilt that screws fix for free.
8. A good outcome still needs a mesh. Target "0.1–0.2 mm p-p, then mesh the rest", not "flat".

## What owners report

| Printer / bed             | Reported shape                                                         | Source                                                                                                                                                                                                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ender 3 V3                | 0.47 mm range; paper shims helped one area and upset others            | [Creality forum](https://forum.creality.com/t/ender-3-v3-very-warped-bed/8133)                                                                                                                                                                                                                                            |
| Bambu X1/P1 (early units) | 0.3–1.1 mm sag; aluminium tape used; later units much better (0.07 mm) | [Bambu forum p.4](https://forum.bambulab.com/t/warped-bed-seems-like-a-common-qc-issue/4313?page=4), [p.77](https://forum.bambulab.com/t/warped-bed-seems-like-a-common-qc-issue/4313?page=77)                                                                                                                            |
| Creality K2 Plus          | ~0.7 mm "taco"; Kapton took one to ~0.3 mm                             | [Creality forum](https://forum.creality.com/t/whats-crealitys-tollerance-for-warped-beds/29330), [K2 thread](https://forum.creality.com/t/k2-taco-heat-bed/32055)                                                                                                                                                         |
| Sovol SV06 / SV08         | 0.55–2 mm; shims at mounts plus Kapton reached ~0.16 mm                | [SV06](https://forum.sovol3d.com/t/bed-tramming/6058), [SV08](https://forum.sovol3d.com/t/taco-bed-btt-eddy-belt-tension-and-all-the-things/7689?page=2)                                                                                                                                                                  |
| Prusa XL (segmented)      | ~1 mm or more; fixed at the tile mounts, not by surface tape           | [warp thread](https://forum.prusa3d.com/forum/original-prusa-xl-tool-changer-hardware-firmware-and-software-help/remove-the-warped-bow-in-heat-bed/), [fix thread](https://forum.prusa3d.com/forum/original-prusa-xl-tool-changer-user-mods-octoprint-enclosures-nozzles/permanent-fixed-for-bent-print-bed-on-prusa-xl/) |
| Voron                     | 0.4 mm → under 0.06 mm with Kapton on the magnet                       | [before](http://www.neufeld.newton.ks.us/electronics/?p=2182), [after](https://www.teamfdm.com/forums/topic/1171-how-flat-is-flat-bed-deviations/)                                                                                                                                                                        |
| Elegoo Neptune 4 Pro      | 0.665 → 0.164 mm, 5.8 m of tape, 1.5 h                                 | [printer-hub](https://printer-hub.com/posts/elegoo-neptune-4-pro-known-issues) (aggregator, weak)                                                                                                                                                                                                                         |

These are self-selected posts, so they show what is possible, not a success rate.

### Which beds respond

- **Thin spring steel on a magnetic sheet:** the best case, and the one the model assumes. The usual place for tape is on top of the magnet, under the removable steel sheet, which is what the app's "tape the base it sits on" means. Magnet-sheet thickness can itself be the unevenness ([Sovol](https://forum.sovol3d.com/t/taco-bed-btt-eddy-belt-tension-and-all-the-things/7689?page=2), [Mandala Rose Works](https://mandalaroseworks.com/blogs/news/shimming-removal-and-reinstallation-of-magnets-in-your-magbed)). Shims under the magnet would be smoothed more, so they have a different ℓ.
- **Too much stack weakens the magnet**; users note reduced hold ([Bambu](https://forum.bambulab.com/t/warped-bed-seems-like-a-common-qc-issue/4313?page=2)). The sheet can also lift off the tape, which the model ignores.
- **Thick rigid plate or glass with no magnet:** tape under the whole plate moves it rigidly, more like shimming mounts than local bending. The README's "otherwise tape under the plate" overpromises here; the elastic-foundation step response has no support for a 6–8 mm cast plate.
- **Inductive probes and foil:** one source warns aluminium foil [shifts inductive readings](https://printer-hub.com/posts/elegoo-neptune-4-pro-known-issues), another [says it is safe](https://docs.mint.gg/guides/3d-printing-warped-heat-bed-silicone-spacers-and-aluminum-foil-shimming-guide) under a steel sheet. Unverified either way. The verify step would show a mismatch, and Kapton avoids the question.

## Experienced-community procedure

1. Fix mechanics first: gantry, wheels, tight screws. Many "bed" problems are [gantry problems](https://ellis3dp.com/Print-Tuning-Guide/articles/troubleshooting/first_layer_squish_consistency_issues/first_layer_inconsistency.html).
2. Tram with [`SCREWS_TILT_CALCULATE`](https://www.klipper3d.org/Manual_Level.html), then calibrate the probe.
3. Heat-soak at print temperature. Figures range from [5 min](https://github.com/Klipper3d/klipper/pull/6855) and [10 min](https://github.com/jamincollins/k2-improvements/tree/main/bed_leveling) to [20+ min](https://forum.prusa3d.com/forum/original-prusa-i3-mk3s-mk3-hardware-firmware-and-software-help/a-study-of-bed-deformation-while-heating/) and [an hour](https://ellis3dp.com/Print-Tuning-Guide/articles/troubleshooting/first_layer_squish_consistency_issues/thermal_drift.html) for large enclosed machines.
4. Mesh with the plate on; add thin heat-proof tape a little at a time; re-mesh each time.
5. Keep [mesh compensation with fade](https://www.klipper3d.org/Bed_Mesh.html) for the remainder.

**Good enough:** forum rules of thumb are [0.1 mm](https://www.teamfdm.com/forums/topic/1171-how-flat-is-flat-bed-deviations/) without much mesh and [under 0.2 mm](https://forum.sovol3d.com/t/bed-tramming/6058) with it. Against a 0.2 mm first layer, an uncompensated 0.1 mm error is half a layer. These are conventions, not a standard.

## Probe repeatability

[Antclabs claims 0.005 mm SD](https://www.antclabs.com/bltouch-v3), and says 0.001–0.05 mm on poor assemblies. Bench tests show [~0.001 mm CR Touch and BLTouch](https://the3dprinterbee.com/bl-touch-vs-cr-touch/) and a range of [sensor results](https://toms3d.org/2017/03/02/autoleveling-3d-printers-9-myths-12-sensors-tested/). Ellis wants [SD ≤ 0.004](https://ellis3dp.com/Print-Tuning-Guide/articles/troubleshooting/first_layer_squish_consistency_issues/first_layer_inconsistency.html). Real users see [0.006](https://www.klipper3d.org/Probe_Calibrate.html) to [0.1+ on faulty setups](https://github.com/MarlinFirmware/Marlin/issues/4953).

So 0.003 is plausible for a good machine and optimistic for a typical one. Single-point repeatability also understates map noise, which includes thermal drift over 144 probes.

## Simulations

235 mm bed, 12×12 grid over 10–225 mm, 48 mm roll, 4 layers, plan model h 0.05 / ℓ 30. Each cell is **RMS / p-p in mm**, scored on a dense 44×44 grid with the average removed. Synthetic shapes, tape behaving exactly as modelled unless stated.

| Shape                        | Before    | After, ideal | Strips   | True h=0.07 | True ℓ=10 | True ℓ=60 |
| ---------------------------- | --------- | ------------ | -------- | ----------- | --------- | --------- |
| Bowl 0.2                     | .037/.167 | .009/.057    | 8        | –           | –         | –         |
| Bowl 0.4                     | .074/.335 | .019/.127    | 21       | .011/.076   | .035/.146 | .049/.233 |
| Dome 0.3                     | .055/.251 | .036/.191    | 25 (cap) | .030/.177   | .028/.189 | .057/.262 |
| Saddle 0.3                   | .044/.251 | .017/.170    | 15       | –           | –         | –         |
| Corner droop 0.3             | .055/.292 | .023/.223    | 12       | .022/.230   | .028/.281 | .044/.263 |
| Local dip 0.15 (25 mm sigma) | .028/.150 | .014/.092    | 4        | –           | –         | –         |
| Flat                         | 0         | 0            | 0        | –           | –         | –         |

(Shape names give the nominal size; the RMS is after removing the average over the probed area.)

| Sensitivity                                | Result                                       |
| ------------------------------------------ | -------------------------------------------- |
| Noise 0.003 / 0.01 / 0.02 mm, bowl 0.2     | .008/.054, .008/.056, .008/.056              |
| Same, corner droop 0.3                     | .023/.223, .024/.223, .024/.225              |
| Threshold set _to_ σ=0.01 / 0.02, bowl 0.2 | .020/.107, .037/.167 (plans nothing)         |
| Placement error SD 2 / 3 / 6 mm, bowl 0.4  | .019, .020, .020 RMS                         |
| Grid 3 / 5 / 7 / 12, bowl 0.4              | true .020–.021 RMS; _predicted_ .046 → .025  |
| Grid 3 / 5 / 12, local dip                 | true .022, .015, .014 RMS; 3×3 predicts .002 |
| Max layers 2 / 4 / 8, bowl 0.4             | .046/.231, .019/.127, .008/.068              |
| First 4 / 8 / 12 strips, bowl 0.4          | .048/.233, .035/.193, .023/.136              |
| Tape used (bowl 0.2 / bowl 0.4 / dome)     | 1.7 / 3.0 / 3.3 m                            |

### Calibration

"Line" is the app's step 3; "grid" is a full re-mesh after all strips. True h = 0.07, ℓ = 35, noise per probe as shown. Values are 10th / median / 90th percentile.

| Case                      | h              | ℓ            | Rejected |
| ------------------------- | -------------- | ------------ | -------- |
| Line, bowl 0.4, 0.003     | .050/.070/.133 | 27.5/35/50   | 0%       |
| Line, bowl 0.4, 0.01      | .035/.075/.94  | 17.5/35/100  | 8%       |
| Line, corner droop, 0.003 | .002/.067/.40  | 15/32.5/72.5 | 15%      |
| Line, corner droop, 0.01  | −.15/.036/1.10 | 5/25/100     | 48%      |
| Grid, bowl 0.4, 0.01      | .065/.070/.075 | 32.5/35/37.5 | 0%       |
| Grid, dome, 0.01          | .045/.068/.095 | 30/35/37.5   | 0%       |

On a compliant plate (ℓ = 10) the line scan is excellent: h .061–.081 at 0.01. The failure is that h and ℓ are hard to separate when the step is spread wider than the scan can see, alongside a free plane. The only guard is `0.005 < h < 1`, so h = 0.9 with ℓ = 100 is accepted.

If the true plate is h .07 / ℓ 12 while the app assumes .05 / 30, the first pass gives bowl .049/.192. One verify and re-plan reaches .028/.143. Knowing the model from the start would give .010/.096. Tape already stuck cannot be moved by the plan, so **a bad first guess costs you permanently** unless you peel.

## The app's defaults and UX

**Good**

- The loop measure → place → re-measure is the right design, and a verify step is what forum users do by hand.
- Only real roll widths, 10 mm steps, largest first, layer limit, tape length shown.
- 12×12 is ample. The tape price now trims strips that barely help.
- Refuses to fit across different bed temperatures.
- The help page says level first and heat-soak.

**Problems**

- **Bed temperature 0, soak 300 s.** The defaults skip heating and therefore soaking, and both fields sit in a collapsed "Grid settings". The advice lives on the help page, not at the button.
- **Temperature match is too lax when pasting.** Hosted mode stores 0 °C for every pasted mesh, so a cold mesh and a hot one compare as equal. There is no soak control or prompt.
- **Re-homing and temperature drift between meshes** are absorbed only as a plane; a heat-bow change is credited to the tape.
- **Probe samples 1.** Acceptable for CR/BLTouch in good order. The app never runs `PROBE_ACCURACY` or repeats a mesh, so it does not know its own noise. Threshold 0.003 is effectively fixed: with noisy probes this turned out harmless for flatness, but it makes calibration fragile.
- **Raising the threshold is the wrong fix.** The threshold is a per-point mean improvement, not σ. Setting it to σ makes the app plan nothing on a real 0.2 mm bowl.
- **h = 0.05 default** is the tape's thickness guess. Common aluminium foil tape ranges much wider (one K2 user's is [0.125 mm](https://github.com/jamincollins/k2-improvements/tree/main/bed_leveling)), and nothing forces the user to enter it. The [K2 forum tool](https://forum.creality.com/t/one-month-with-the-k2-pro-combo-tuning-bed-leveling-and-first-impressions/46770) used 0.06.
- **Tilt off by default.** A flat bed with 0.3 mm tilt gets 10 strips and only reaches .040/.197. With tilt allowed it gets 0 strips and screw turns. Tilt plus a 0.2 bowl: .025/.156 against .005/.044. It is right for printers with no screws, wrong for most with them.
- **Calibration "Recommended once"** before there is any evidence the line scan converged. No confidence interval is shown.
- **Up to 21–25 strips and 3 m of tape.** Practical, but tedious; a short plan is often nearly as good for local faults, not for bowls.
- **Coarse firmware meshes.** Marlin's example config defaults are [3×3 (bilinear) and 10×10 (UBL)](https://raw.githubusercontent.com/MarlinFirmware/Marlin/bugfix-2.1.x/Marlin/Configuration.h); Prusa MK3 is [3×3 or 7×7](https://help.prusa3d.com/article/prusa-specific-g-codes_112173). A 3×3 mesh misses a local dip almost entirely while predicting near-perfect results. No warning is shown.

## Ranked changes

1. **Heat by default, or ask before measuring.** Prompt for print temperature (suggest 60 °C) and ≥10 min soak; in hosted mode ask for the mesh's temperature and soak and store it. _Impact: high._ It guards against planning the wrong shape. I have no simulation for its size; the sources disagree on how much beds move (negligible on one [8 mm Voron plate](https://github.com/Deutherius/VGB), visible elsewhere).
2. **Make calibration trustworthy.** Fit with a prior on h (entered tape thickness) and ℓ, or bound them tightly; report an interval; reject weak fits; suggest a longer or second scan line, or calibrate from the first full re-mesh after a few strips. _Impact: high._ Avoids h≈1 or ℓ=100 models and 15–48% rejections.
3. **Stage placement: place about 4 strips, re-mesh, re-plan.** Caps the damage of a wrong first guess, since the grid fit is accurate. _Impact: high on stiff or unusual plates._ Costs probe time.
4. **Tram first.** Show screw turns before planning when screws are known and tilt exceeds ~0.05 mm; default tilt on in that case. _Impact: high on screw-bed printers_ (p-p .156 → .044 in the tilt case).
5. **Measure the noise.** Probe one point 10 times and the mesh twice; warn if they disagree. _Impact: medium._
6. **Warn on coarse meshes** (under 7×7) and tell Marlin/Prusa users how to raise density. _Impact: medium for local faults, low for broad ones._
7. **State what tape cannot fix:** high spots, rigid plates, more than ~4 layers of error. Predict residual p-p against a 0.1–0.2 mm target and suggest mount shimming when it is missed. _Impact: medium_, mostly saved evenings.
8. **Do not** spend effort on finer placement steps or placement precision. ±6 mm changed RMS by about 0.001 mm.

## Limits of this assessment

- No physical printer or tape was tested. Tape behaviour in every simulation is the app's own separable beam model, with Gaussian noise. Real plates lift, saddle and vary with magnet grip.
- Noise in the calibration runs is √2 × σ per difference (two probes), without spatially correlated thermal drift.
- Placement error shifted whole strips; length errors, wrinkles and overlaps were not modelled.
- Several sources are forum posts or SEO-style guides. The Mint guide's figures in particular are unverified.
