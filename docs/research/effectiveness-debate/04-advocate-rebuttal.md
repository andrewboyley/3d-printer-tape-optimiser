# Advocate's rebuttal

My case is now narrower. The pipeline is a good planner for flattening a stable, broad low spot under a removable sheet on a mechanically sound printer. It has not been shown to improve a printed first layer.

## The strongest objections

**1. With mesh on, tape barely changes first-layer thickness** ([Skeptic §1](02-skeptic.md)). Mostly conceded. Mesh already follows the plate, and tape cannot touch probe bias or later drift. What remains is flatter part bottoms, less reliance on [fade](https://www.klipper3d.org/Bed_Mesh.html) and less for interpolation to guess. One owner reports a [significant adhesion difference with mesh on both before and after](https://www.teamfdm.com/forums/topic/1171-how-flat-is-flat-bed-deviations/). That is one impression, not a thickness measurement.

**2. A biased probe verifies perfectly** (§2). Conceded. The planner treats all non-planar height as plate shape (`src/lib/domain/planner.ts`), and verify uses the same probe. With a twisted axis it can bend a good plate the wrong way. A printed patch test or straightedge check is needed before trusting the map.

**3. Temperature** (§3, Practitioner finding 6). Conceded, and it is a code fault for pasted meshes: `bedTemperature` is 0 without a connected printer (`src/lib/application/import-mesh-text.ts:126`), so hot and cold meshes can be fitted together. Heating defaults to off (`src/lib/domain/settings.ts:63`). Every before/after pair also spans a cool-down. Hand shimmers face the same cycle and still report [0.056 mm](https://forum.creality.com/t/dialing-in-the-k2-plus-to-a-56-micron-bed-deviation-the-madness-the-method/33290), so it does not defeat the method, but it limits it.

**4. The line-scan calibration is fragile** (Skeptic §4, Practitioner finding 5). Conceded. Two simulations agree, and the only guard is a wide height range (`src/lib/domain/session/fitting.ts`). The defence is limited to the full-grid fit: at 0.01 mm noise the Practitioner got h 0.065–0.075 on the bowl and 0.045–0.095 on the dome, against a true 0.07 (10th–90th percentile). So place a few strips, re-mesh the grid, then trust the model. Tape is peelable, although the planner will not suggest peeling.

**5. Domes, corner droops and saddles gain little** (Practitioner finding 2). Conceded for the shapes tested with tilt left in: 24–33% peak-to-peak, against 62–66% for bowls. These are still upper bounds because the simulated tape obeys the planner's own model. My opening should not have implied that any warp over 0.25 mm is a good candidate.

**6. Unmodelled physics and rigid plates** (Skeptic §5, Practitioner "Which beds respond"). Lift-off, magnet variation and adhesive squeeze are not modelled. Fitting h absorbs only their average. The README's "otherwise tape under the plate" (`README.md:286`) goes further than the evidence for thick plates or glass.

**The tape price** ([planner.ts:20-23](../../../src/lib/domain/planner.ts), on main) helps with tedium and stacking. Its own comment puts the cost at about 0.002 mm RMS at most on simulated beds. It does not address any objection above.

## What survives

For broad bowls the simulated gain holds up under probe noise and placement error, and owners get large gains by hand. Both opponents accept that. The open question is how much of the simulated gain a real plate delivers.

## Corrections to my opening

I fetched the cited pages. The main before/after figures are on them. These need correcting:

- **Summary range.** "From 0.7–0.9 mm down to 0.06–0.3 mm" does not describe every row. Starts ran from 0.4 to 1.5 mm, and one row had none.
- **Sparkx foil.** 0.4 to 0.2–0.3 mm is [as posted](https://forum.creality.com/t/mesh-bed-and-abl/53650), but I omitted that another user in the thread tried foil and it went badly. The poster's stated foil thickness, 0.002 mm, is implausible.
- **Prusa paper shim.** Prusa calls it a [_temporary_ solution](https://help.prusa3d.com/article/first-layer-issues_1804). I dropped that word.
- **80 µm magnet error.** [The source](https://help.prusa3d.com/article/mesh-bed-leveling_112163) is about three of 49 points on Prusa's MK3 family, not inductive probes in general.
- **3M 425 tape, 0.12 mm.** My 3M link now returns 403. The figure is confirmed in [this 3M tape guide](https://assets.testequity.com/te1/Documents/pdf/3m_products/3M_E4E-Engineered-Tapes-Reference-Guide_Brochure_0226.pdf).
- **Household foil, 0.016 mm.** It is on the Mint page, but that guide is weak evidence and I found no primary source.
- **"Stops at probe noise."** A strip must now also pay for its tape.

## Conceded

- No real-printer or printed-part validation.
- Little expected first-layer thickness gain where mesh already works.
- Probe and gantry bias pass verification.
- Pasted-mesh temperature guard and heating default.
- Line-scan calibration.
- Weak results on domes, droops and saddles.
- Rigid-plate wording.

## Still disputed

| Question                                          | Test that would settle it                                                                                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does taping improve the first layer with mesh on? | Print the same nine patches before and after, same mesh density and Z offset; measure thickness with a micrometer. Compare spread across patches. |
| Do real plates behave like the model?             | Apply a plan to several beds; compare predicted and measured residuals on a denser grid than was used to plan.                                    |
| Does the gain survive heat and peel cycles?       | Re-mesh at print temperature after 1, 10 and 30 days, with sheet removals; compare with the between-run spread before taping.                     |
| Is the flatter map real?                          | Check before and after with a dial indicator or straightedge, independent of the probe.                                                           |

## Top 3 improvements

1. **Record conditions and repeatability.** Ask for bed temperature and soak on pasted meshes, prompt for heat before probing, and require two baseline meshes. Use their difference to warn or refuse.
2. **Calibrate from the grid.** Place about four strips, re-mesh and re-plan. Drop or demote the single line scan, and show uncertainty on h and ℓ.
3. **Say when not to tape.** Offer screw turns first, warn on coarse meshes and poor predicted gains, and ask for a printed patch test before and after.
