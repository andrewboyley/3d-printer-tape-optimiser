# Advocate's opening: the pipeline works, and it is worth it for a real owner

## Key claims

1. Bed mesh does not make a warped bed flat. Removing the warp mechanically still pays off.
2. Shimming under the sheet with thin tape or foil works on real printers: reports go from 0.7–0.9 mm down to roughly 0.06–0.3 mm.
3. The hard part is deciding where the tape goes, how many layers, and how long. The app automates that part, with strips you can cut.
4. The bridging model is the right kind of correction to "depth ÷ tape thickness", and its two unknowns are fitted on your own printer.
5. Common probes are precise enough to drive the loop, since their repeatability is a fraction of one tape layer.
6. Measure, plan, tape, re-measure, refit is self-correcting. A wrong first guess costs one iteration.
7. It is cheap and reversible, and it leaves screws and mesh compensation doing the jobs they are good at.
8. The fair target is a bed around 0.1 mm peak to peak or better, not a perfect one.

## Why a mesh is not enough

Klipper's own [Bed Mesh documentation](https://www.klipper3d.org/Bed_Mesh.html) says software correction "will not achieve perfect results, it can only approximate the shape of the bed". The same page says fade is off by default because it can cause artifacts, and can shrink or stretch Z on a significantly warped bed. It also warns about adaptive meshing once the full mesh varies by more than one layer height. [Marlin](https://marlinfw.org/docs/features/mesh_bed_leveling.html) says leveling compensates for a warped bed, but the mesh should only have to correct small differences.

With mesh on and fade off, the part copies the bed's shape all the way up. With fade on, the shape is squeezed into the first few millimetres. A Bambu owner put it bluntly: with a 0.5 mm deviation, [bottom surfaces stay bent](https://forum.bambulab.com/t/issue-with-tramming-procedure/145019). Another reported that compensation "works really well" but [the bottoms of parts came out warped like the bed](https://forum.bambulab.com/t/warped-bed-seems-like-a-common-qc-issue/4313?page=4).

A flatter bed also gives the interpolation less to guess. One owner who shimmed with Kapton to under 0.06 mm reported [a significant difference in first-layer adhesion with mesh leveling on both before and after](https://www.teamfdm.com/forums/topic/1171-how-flat-is-flat-bed-deviations/). That is the most useful comparison here, because the mesh was held constant and only the bed changed.

Vendors point the same way at the low end. Prusa's [first-layer article](https://help.prusa3d.com/article/first-layer-issues_1804) suggests paper under the steel sheet when the mesh does not help.

## The warp is real, and tape fixes it

These are owner reports, not controlled trials. They are consistent across machines and authors.

| Report                                                                                                                             | Before                          | After          | Method                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | -------------- | ------------------------------------------------------- |
| [Alex2Lab, K2 Pro](https://forum.creality.com/t/one-month-with-the-k2-pro-combo-tuning-bed-leveling-and-first-impressions/46770)   | 0.9 mm, then 0.3 mm with screws | **0.09 mm**    | Aluminium strips placed from a mesh with a small script |
| [Iron3Dad, K2 Plus](https://forum.creality.com/t/dialing-in-the-k2-plus-to-a-56-micron-bed-deviation-the-madness-the-method/33290) | 0.89 mm                         | **0.056 mm**   | Aluminium and Kapton tape, many hours                   |
| [neufeld, spring steel on magnet](https://www.teamfdm.com/forums/topic/1171-how-flat-is-flat-bed-deviations/)                      | not stated                      | **< 0.06 mm**  | Kapton, about 0.06 mm per layer                         |
| [grizmin, Bambu X1](https://forum.bambulab.com/t/warped-bed-seems-like-a-common-qc-issue/4313?page=35)                             | 0.7 mm dip                      | **~0.15 mm**   | Aluminium tape                                          |
| [shigurezuki, K2](https://shigurezuki.jp/articles/3d-printer-bed-mesh-adjustment/)                                                 | 0.75 mm                         | **~0.3 mm**    | ~0.1 mm aluminium tape, 5–6 rounds                      |
| [K2 Plus owner](https://forum.creality.com/t/any-way-to-reduce-the-height-of-the-bed-sides-k2plus/35640)                           | 1.5 mm                          | **~0.3 mm**    | Screws plus Kapton                                      |
| [Sparkx i7 owner](https://forum.creality.com/t/mesh-bed-and-abl/53650)                                                             | 0.4 mm after screws             | **0.2–0.3 mm** | Household foil                                          |

The practice is widespread enough to have its own tools and guides: the [k2-improvements script](https://github.com/jamincollins/k2-improvements/blob/main/bed_leveling/README.md) that draws tape maps from a mesh, [cebess's foil-map program](https://cebess.wordpress.com/2025/11/11/fine-tuning-your-3d-printer-bed-using-aluminum-foil-and-fluidd/), and [Mint's shimming guide](https://docs.mint.gg/guides/3d-printing-warped-heat-bed-silicone-spacers-and-aluminum-foil-shimming-guide). Mint rates 0.25–0.45 mm as noticeable warp and suggests shimming for it. Prusa owners do the same class of fix with [shims under the Core One bed](https://github.com/wejn/prusa-mbl), with a result the author calls "night and day", and with [washers on the XL](https://forum.prusa3d.com/forum/original-prusa-xl-tool-changer-user-mods-octoprint-enclosures-nozzles/permanent-fixed-for-bent-print-bed-on-prusa-xl/). Those two are hard shims, not tape, but they confirm that positive-only shimming from measurements works.

## What the app adds over doing it by hand

The existing scripts mostly divide the depth of each low spot by the tape thickness and draw contour layers. That takes many rounds by hand. One owner needed [5–6 attempts](https://shigurezuki.jp/articles/3d-printer-bed-mesh-adjustment/), and another was only partway there, at [0.48 mm, three days ago](https://forum.creality.com/t/dialing-in-the-k2-plus-to-a-56-micron-bed-deviation-the-madness-the-method/33290).

This app (see [how it works](../../how-it-works.md)):

- removes the offset, or the whole tilt if you will turn the screws, so tape is not wasted on what [screw tramming](https://www.klipper3d.org/Manual_Level.html) solves;
- only proposes strips you can cut (full or half roll width, 10 mm steps, at most 4 layers per cell);
- picks strips by how much each lowers the squared residual, then swaps strips to undo poor greedy choices;
- stops when the next strip would only chase probe noise, so you are not sent to stick on patches that do nothing;
- lists strips with ruler distances, and accepts meshes pasted from Klipper, Marlin, Prusa or RepRapFirmware.

## The model and the closed loop

A steel sheet does not follow the outline of a tape patch. It bridges, so a narrow strip lifts less than its thickness and spreads beyond its edges. A plate or beam resting on a bed of springs is the classic [Winkler foundation problem](https://www.mdpi.com/2227-7390/8/4/566), and the app uses that form with two numbers: effective height `h` and bridging length `ℓ`.

Neither number is looked up. A line scan across strip 1 gives a first estimate, and the full re-measure refits both, with a separate plane per round to absorb homing shifts. This matters because real tape varies a lot: household foil is about [0.016 mm](https://docs.mint.gg/guides/3d-printing-warped-heat-bed-silicone-spacers-and-aluminum-foil-shimming-guide), [3M 5413 Kapton tape is 0.069 mm](https://www.engineeredmaterialsinc.com/3m-polyimide-film-tape-5413), and [3M 425 aluminium foil tape is 0.12 mm](https://multimedia.3m.com/mws/media/2366321O/3m-aluminum-foil-tape-425.pdf). Adhesive, wrinkles and magnet compression all change what the sheet actually does.

The project's demo predicts an RMS of 0.057 mm and measures 0.058 mm. **That is a simulation**, so it shows the fitting code recovers a known truth, not that real plates behave this way. The real-world safeguard is the loop itself: whatever the model gets wrong shows up in the next measurement and is planned again.

## Your probe is good enough

| Probe                                                                                    | Repeatability                                |
| ---------------------------------------------------------------------------------------- | -------------------------------------------- |
| [Beacon RevH](https://3dprinterhardware.com/probes/beacon3d/beacon-revh/)                | < 0.35 µm typical standard deviation (rated) |
| [Cartographer touch](https://docs.cartographer3d.com/cartographer-probe/features/touch/) | 0.0008 mm standard deviation (example)       |
| [BLTouch](https://3dprintbeast.com/bltouch-accuracy/)                                    | 0.005 mm (manufacturer figure, as cited)     |
| [Klipper's documented example](https://www.klipper3d.org/Probe_Calibrate.html)           | 0.006 mm standard deviation, 0.0125 mm range |

[Ellis' guide](https://ellis3dp.com/Print-Tuning-Guide/articles/troubleshooting/first_layer_squish_consistency_issues/first_layer_inconsistency.html) treats ≤ 0.004 mm as comfortable. A 0.05 mm tape layer is about 8–10 times the noise of even the weaker figures. The probe can see each strip.

Repeatability is not accuracy. Inductive probes can be [off by up to 80 µm near magnets](https://help.prusa3d.com/article/mesh-bed-leveling_112163), and a [twisted axis produces false tilt](https://klipper.discourse.group/t/bed-mesh-generated-but-not-enough-compensation-for-existing-topography/13694). Errors that stay the same between runs cancel in the calibration difference, but not in the flatness target.

## Cost and risk

The cost is one roll of tape and some probing runs. The tape goes under the printing surface, and you can peel it off. Aluminium tape conducts heat, and one Bambu owner [could not measure a temperature difference](https://forum.bambulab.com/t/warped-bed-seems-like-a-common-qc-issue/4313?page=17) with it, unlike with silicone tape underneath. The alternatives are a new bed, which [may still arrive with a 0.35 mm dip](https://forum.bambulab.com/t/warped-bed-seems-like-a-common-qc-issue/4313?page=35), or glass or cast resin.

## Where it falls short (briefly)

- It can only raise, and it cannot fix gantry, twist or probe errors. [Ellis says most mesh problems come from the gantry](https://ellis3dp.com/Print-Tuning-Guide/articles/troubleshooting/first_layer_squish_consistency_issues/first_layer_inconsistency.html), so check mechanics first.
- Bed shape [changes with temperature](https://forum.creality.com/t/bed-mesh-changes-with-temperature-some-data-points/33863). Tape flattens the temperature you tuned at, and mesh still handles the rest, including [day-to-day drift of 0.05–0.1 mm](https://shigurezuki.jp/articles/3d-printer-bed-mesh-adjustment/).
- I found no published real-printer validation of this app's predictions. The case rests on the method's track record by hand, plus simulation.
- Beds already at about 0.1 mm have [little to gain](https://docs.mint.gg/guides/3d-printing-warped-heat-bed-silicone-spacers-and-aluminum-foil-shimming-guide).

## Verdict

For an owner with a removable sheet, a working probe and 0.25 mm or more of warp left after screws, this is a sound, low-risk way to get a much flatter first layer. Hand taping already achieves that. The app's contribution is to make it planned, measured and repeatable.
