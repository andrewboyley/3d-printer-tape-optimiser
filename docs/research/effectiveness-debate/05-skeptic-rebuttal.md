# Skeptic's rebuttal

## Mesh is not enough

**Their point:** with mesh on, part bottoms still copy the bed, and one owner saw much better adhesion after shimming with mesh on both times.

**Answer:** conceded. I undersold tape when I framed it as mainly cosmetic. [neufeld's report](https://www.teamfdm.com/forums/topic/1171-how-flat-is-flat-bed-deviations/) says what the advocate says it says. It is still one impression, with no starting figure or printed thickness measurement. A newcomer in [another cited thread](https://forum.creality.com/t/mesh-bed-and-abl/53650) found the first layer "pretty alright" with a 0.83 mm mesh range and postponed fixing it. Benefit varies, and nobody can yet say by how much.

## The before and after table

I opened the threads. Tape or foil clearly helps some owners, but the figures do not isolate the app's method or show a success rate.

| Source                                                                                                                    | Supports it?                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Alex2Lab](https://forum.creality.com/t/one-month-with-the-k2-pro-combo-tuning-bed-leveling-and-first-impressions/46770)  | Yes. Screws did 0.9 → 0.3; tape gets credit for 0.3 → 0.09. No temperatures in that post.                                                        |
| [Iron3Dad](https://forum.creality.com/t/dialing-in-the-k2-plus-to-a-56-micron-bed-deviation-the-madness-the-method/33290) | Yes, 0.89 → 0.056 at 60 °C, after hours, with aluminium tape and Kapton. No repeat measurement.                                                  |
| [neufeld](https://www.teamfdm.com/forums/topic/1171-how-flat-is-flat-bed-deviations/)                                     | Yes for "< 0.06". No "before".                                                                                                                   |
| [grizmin](https://forum.bambulab.com/t/warped-bed-seems-like-a-common-qc-issue/4313?page=35)                              | Yes, 0.7 → about 0.15. The same post shows a new bed reading 0.35 at 25 °C and 0.15 at 60 °C, so temperature alone can more than halve a figure. |
| [shigurezuki](https://shigurezuki.jp/articles/3d-printer-bed-mesh-adjustment/)                                            | Yes, 0.75 → about 0.3 in 5–6 rounds. Later meshes read about 0.23 to 0.38 with no change.                                                        |
| [K2 Plus sides](https://forum.creality.com/t/any-way-to-reduce-the-height-of-the-bed-sides-k2plus/35640)                  | Partly. 1.5 → 0.3 combines 0.2 mm Kapton with screw and under-bed shim work.                                                                     |
| [Sparkx i7](https://forum.creality.com/t/mesh-bed-and-abl/53650)                                                          | Partly. One user reports 0.4 → 0.2–0.3 with foil, and says this bed drifts hour by hour. Another tried foil there and it "did not go well".      |

The [K2 thread](https://forum.creality.com/t/dialing-in-the-k2-plus-to-a-56-micron-bed-deviation-the-madness-the-method/33290) also has a December 2026 case: a dome of 0.48 mm cold and 0.70 mm hot, before taping.

## Calibration: the two sets of numbers agree

I re-ran the repo's fit with the practitioner's generator (mulberry32), true h 0.05, ℓ 30, difference of two probes, 2000 trials. "Rejected" means h outside 0.005–1. "Wrong" means accepted but more than 30% off.

| Probe SD (mm) | 38-point line: rejected / wrong | 22-point edge line: rejected / wrong |
| ------------- | ------------------------------- | ------------------------------------ |
| 0.002         | 0% / 14%                        | 4% / 61%                             |
| 0.003         | 0% / 28%                        | 15% / 62%                            |
| 0.005         | 0% / 47%                        | 29% / 57%                            |
| 0.010         | 5% / 64%                        | 44% / 47%                            |

Percentages are of all trials. My opening quoted "wrong" as a share of accepted fits on the 38-point line. The practitioner counted rejections, and his worst cases used 22-point lines. Line length and definition explain the gap. His final table already uses mulberry32. (His earlier scripts seeded the other generator in a way that inflates the first noise draw: mean size 1.66 against 0.89.)

So "15–48% rejected" understates the trouble on short lines: most of the rest are wrong too. His plan scores also temper my claim: the median plan from a line fit is still far better than no tape, but often no better than the untouched defaults.

## "The loop is self-correcting"

**Their point:** the full re-mesh catches what the model gets wrong, and the practitioner shows that the grid fit is accurate.

**Rebuttal:** accurate when the only error is independent noise. I added a bowl-shaped change between the before and after meshes, standing for temperature or refitting (imposed, not measured), with true h still 0.05:

| Planned bed | Extra change | Fitted h / ℓ | Unexplained RMS |
| ----------- | ------------ | ------------ | --------------- |
| 0.2 bowl    | −0.05 mm     | 0.095 / 45   | 0.002           |
| 0.2 bowl    | −0.10 mm     | 0.187 / 60   | 0.002           |
| 0.3 dome    | −0.05 mm     | 0.144 / 45   | 0.002           |

The fit looks excellent and is badly wrong, because a bowl resembles broad tape and the only nuisance term is a plane ([fit.ts:75-91](../../../src/lib/domain/fit.ts)). Placed tape also stays: only pieces not yet measured can be removed ([GLOSSARY.md:9](../../../GLOSSARY.md)). Pasted hot and cold meshes can still enter one fit ([import-mesh-text.ts:53](../../../src/lib/application/import-mesh-text.ts)).

## Probe precision

**Their point:** a 0.05 mm layer is 8–10 times probe noise. **Answer:** enough to _detect_ a strip, not to separate h from ℓ (table above), and repeatability says nothing about twist or magnet bias. The advocate concedes the second.

## The tape price

With `b743352`, flat synthetic beds still get almost no strips (mean 0.0 at 0.01 mm noise, 0.3 at 0.02). The price limits tape use; it does not address bias, temperature or calibration.

## Conceded

- Mesh alone leaves real problems that shimming can help.
- Hand shimming with tape or foil works on some real printers.
- Greedy planning, grid density of 12×12 and placement error of a few mm are not major weaknesses.
- On pure noise the planner behaves well.
- A bad line fit does not usually make the plan worse than no tape.

## Still disputed

| Question                                                       | Test that would settle it                                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Does the app's plan improve printed first layers with mesh on? | Same printer, before and after: single-layer squares across the bed, measured with a micrometer. |
| Do real plates follow h and ℓ?                                 | Predict several strips, then compare with a measured re-mesh on three plate types.               |
| Is shape stable enough to fit?                                 | Five untaped heat, cool, remove and refit cycles; compare the meshes with 0.05 mm.               |
| Is the line scan usable?                                       | Repeat one strip's before and after scan ten times; report the spread of h and ℓ.                |
| Is the map the bed?                                            | Compare it with a straightedge or dial indicator.                                                |
| Do shims last?                                                 | Re-mesh after 50 thermal and peel cycles.                                                        |

## Top 3 improvements

1. **Measure repeatability and temperature before planning:** two heated meshes, a required temperature for pasted ones, and a warning when the meshes differ.
2. **Calibrate from a first batch of about four strips and a full re-mesh,** with h bounded around the tape thickness and uncertainty shown. Drop "Recommended once" from the line scan until it earns it.
3. **Require an outside check:** mechanics first (screws, twist), then a printed first-layer test to confirm the result, since the same probe cannot validate itself.

_All simulations are synthetic, use a temporary copy of the current `main` domain code (constructor syntax changed only), and live in `/tmp/opencode/debate-skeptic/`. No real hardware was measured._
