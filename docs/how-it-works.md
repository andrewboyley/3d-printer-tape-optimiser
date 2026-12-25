# How it works

The app measures how uneven the bed is, works out which strips of tape would even it out, checks what
the tape really did, and plans again. This page follows one simulated bed through the whole loop. The
terms are those of the [glossary](../GLOSSARY.md). The app has the same explanation as a
[help page](https://bed-tape-planner.netlify.app/help); change both together.

Every figure is drawn by `pnpm figures` from the code in `src/lib/domain`, on the same warped bed as
the screenshots (a tilt, a drooping left edge, one dip and 0.003 mm of probe noise). The bed is
simulated, so the true tape behaviour is known: h = 0.070 mm and ℓ = 35 mm. The app does not know it.

```mermaid
flowchart LR
  M[Measure the grid] --> D[Remove the reference plane]
  D --> P[Plan strips]
  P --> T[Place the tape]
  T --> V[Verify: measure again]
  V -->|fit h and ℓ, plan again| D
```

## 1. Measure

The probe touches the bed on a regular grid, 12 × 12 points unless you change it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/figures/measure-dark.svg">
  <img alt="Probe reach on the bed and the raw height map" src="assets/figures/measure-light.svg" width="760">
</picture>

Three coordinate frames are involved:

- **Bed frame**: millimetres from the plate's left and front edges. Maps and strips use it.
- **Nozzle frame**: printer coordinates, which G-code moves.
- **Probe frame**: the nozzle position plus the probe offset.

To touch bed point $(x, y)$ the nozzle goes to $(x + \text{originX} - \text{offsetX},\ y + \text{originY} - \text{offsetY})$.
The **probe reach** is the travel range shifted by the offset, kept 3 mm inside the bed. Outside it
nothing is measured. Tape may run past the measured area to the plate’s edges: it is planned from the nearest points, and how flat that border ends up cannot be predicted or checked, so measure as close to the edges as the probe reaches.
You can also use Klipper's [bed mesh](https://www.klipper3d.org/Bed_Mesh.html) instead of the grid, under
**Use a bed mesh instead**. **Have Klipper probe a new mesh** prepares the printer as below, runs
`BED_MESH_CALIBRATE` with the points set in `[bed_mesh]` and records the result, without saving it. To use a
mesh probed earlier, **Load Klipper’s current mesh into the box** loads the loaded mesh or a saved profile into the paste box, where
you see what was recognised, say how hot the bed was and press **Read mesh**. Every saved profile is offered, since Klipper
loads none after a restart; saved ones are marked, because they may be old and Klipper stores no date.
A mesh covering less than 60 % of what the probe reaches is flagged as probably adaptive. An imported
or pasted mesh with the same points, heights and temperature as the latest measurement is not recorded:
after taping it would count as tape that raised nothing.

Two measurements are compared only if they sample exactly the same points. While tape waits to be
measured, or a comparison has to be repeated, the app warns before probing with other ones, under the
button and in the confirmation, and the next step names the way that matches. It does not stop you.
After a Klipper mesh, the section with Klipper's button opens by itself. The app cannot know in advance
which points `BED_MESH_CALIBRATE` will probe, so a changed `[bed_mesh]` is only noticed afterwards, when
the measurement starts a new baseline.

The app prepares the printer itself, heating to **Heat bed to** and waiting **Soak** seconds, both beside
**Measure grid**, in this order, skipping what is done: firmware restart, heating
and soaking, homing, gantry levelling followed by homing Z, probing. Heating comes first because
Klipper's [probe calibration guide](https://www.klipper3d.org/Probe_Calibrate.html#temperature-bias)
asks for probing tools to run with the printer at a steady temperature, and homing and levelling probe
too.

The app sends nothing during a print. Klipper reports its print state only with a
[`[virtual_sdcard]`](https://www.klipper3d.org/Status_Reference.html#print_stats) section; without it, or
until the state has arrived, commands are blocked and the app says why. **EMERGENCY STOP** always works,
and a Klipper that has shut down can still be restarted.

The soak counts how long the bed has been at the set temperature, whoever heated it: the same target
and a reading no more than 3 °C under it (Klipper's PID settles within 1 °C and its bang-bang control
reheats at 2 °C under). Long enough, and the soak is skipped; shorter, and only the rest is waited. For
the time before the app connected it reads Moonraker's temperature history, about 20 minutes by
default; without it, only what the app sees counts. A lower reading, another target, a Klipper restart
or a gap the history does not cover starts the count again. The bed is left hot after a successful
measurement. After a failure or Stop the heater is
switched off. Left alone, Klipper's default `[idle_timeout]` turns heaters and motors off after 10
minutes, and **Keep motors on 1 h** postpones both. A custom idle timeout `gcode` replaces that default
and may leave the heater on, so do not count on it.

A bed changes shape as it warms, so heat it to printing temperature, let it soak and probe the same way
every time. After taping, put the sheet back a few minutes before measuring: lifted off the bed it has
cooled, even though the bed stayed hot. A pasted or imported mesh does not say how hot the bed was; the app asks (0 means cold).

## 2. Remove the reference plane

A bed that is flat but tilted needs no tape: homing takes care of its height, and the screws or bed
mesh take care of the tilt. So a best-fit (least-squares) plane is subtracted first, and only what is
left, the **residual**, is taped.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/figures/plane-dark.svg">
  <img alt="The height map as probed, with the offset removed, and with offset and tilt removed" src="assets/figures/plane-light.svg" width="760">
</picture>

By default both the average height (the offset) and the tilt are removed, because levelling the bed with
its screws fixes tilt without tape. If your bed has no screws, turn off **Let screws remove tilt** in
step 2: then only the offset is removed and tape corrects the tilt too.

Flatness is given as two numbers over the $N$ residuals $r_i$:

$$\text{RMS} = \sqrt{\tfrac1N \sum r_i^2} \qquad \text{peak to peak} = \max r_i - \min r_i$$

RMS is the typical error; peak to peak is the worst gap. The app fits by least squares, not by the
minimum-zone method used in metrology ([COBEM 2007](https://abcm.org.br/anais/cobem/2007/pdf/COBEM2007-2183.pdf)), which gives the smallest possible
peak to peak.

### The 3D view

The bed map's **3D** switch shows the same heights as the map, drawn a round number of times taller
(the factor is written in the corner) over a flat plane at 0, and nothing outside the measured area.
The factor comes from the last measurement, so tape and the prediction are seen to flatten the bed.
Placed strips lie flat in the surface, and so do planned ones in the **Tape** view, whose heights
include them. Planned strips the heights do not include float just above it, one step per layer; those
gaps are not to scale.

The map shows **Measured now**, the heights as last probed, without any tape, or **Tape**, the strips
over the prediction once the whole plan is on, which a new plan switches to. **Only placed tape** there
leaves out the strips still to stick on, except a selected one, and colours the map by the last
measurement plus the modelled rise of the tape stuck on since. Selecting a strip opens the Tape view.
On the flat map, lines behind and to the right of the selected strip carry the lengths of those sides.
A length that would cover another label or a screw is left out, with its line. The strip panel always gives the size
and position in text, also beside the 3D view, which draws no dimension lines.

## 3. The tape model

The plate is stiff. It does not follow the outline of the tape: it starts lifting before the edge and
keeps spreading past it, so a narrow strip never reaches its full height.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/figures/tape-model-dark.svg">
  <img alt="Rise of the plate across one strip, for one, two and three layers" src="assets/figures/tape-model-light.svg" width="760">
</picture>

The plate is modelled as a beam on an elastic foundation (Hetényi, _Beams on Elastic Foundation_,
1946). Two numbers describe it: the **effective height** $h$ of one layer and the **bridging length**
$\ell$. Across one step edge, at signed distance $x$ past it, the share of full height reached is

$$E(x) = 1 - \tfrac12 e^{-\beta x} \cos \beta x \quad (x \ge 0), \qquad \beta = \frac{1}{\sqrt2\thinspace\ell}$$

and $E(x) = \tfrac12 e^{\beta x} \cos \beta x$ before it. A rectangle from $x_0$ to $x_1$ and $y_0$ to
$y_1$ then raises the point $(x, y)$ by

$$h\thinspace[E(x-x_0) - E(x-x_1)]\thinspace[E(y-y_0) - E(y-y_1)]$$

Treating the two directions separately is an approximation, and a real sheet can also lift off the
tape. That is why $h$ and $\ell$ are fitted from measurements rather than computed from the material.

## 4. Candidates

The planner only proposes strips you can really cut: the full roll width or half of it, running either
way, with lengths and positions in 10 mm steps (plus flush with the far edge). Half widths mean
cutting the roll lengthwise; turn off **Allow cutting the roll lengthwise** to plan with full widths
only. On simulated beds that costs up to 0.0012 mm of RMS (up to 8%).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/figures/candidates-dark.svg">
  <img alt="Four candidate strips on the bed, and the number of candidates" src="assets/figures/candidates-light.svg" width="760">
</picture>

Strips may overlap, up to 4 layers. The limit is counted per 10 mm cell of the bed.

## 5. Planning

Pick the one strip that helps most, pretend it is stuck on, and repeat. This is **greedy matching
pursuit**. "Helps most" means lowers the sum of squared residuals the most. For a candidate with unit
response $\varphi$ and residual $r$, where $P$ removes the reference plane, the change is

$$\Delta = 2h\thinspace\langle r, \varphi\rangle + h^2 \lVert P\varphi\rVert^2$$

which is cheap enough to evaluate for all candidates at every step.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/figures/plan-steps-dark.svg">
  <img alt="The residual after 0, 1, 2, 3, 5 and 13 strips" src="assets/figures/plan-steps-light.svg" width="760">
</picture>

Greedy choices can turn out badly once later strips exist, so a **swap refinement** follows: take each
strip out in turn and put back the best one, or none, while that improves the result (at most three
passes).

Tape has a **price**, so of two strips that help about equally the smaller one wins. A strip of area $A$
on a bed of area $A_\text{bed}$ is scored by

$$\Delta + c\thinspace N \sigma^2 \frac{A}{A_\text{bed}} + p\thinspace N \sigma^2$$

with $N$ probed points, probe noise $\sigma$ = 0.003 mm and $c$ set by the **Tape saving** choice: Flattest
($c$ = 0, ignores tape use), Balanced (10, the default), Less tape (30) or Least tape (100). On simulated
beds 10 saved up to 17% of the tape and cost less than 0.002 mm of RMS; from about 50 the bed ends up
clearly less flat.

$p$ is a price for every piece to cut and stick, where every layer is one piece. It is 0 except for the
**Fewest pieces** choice ($c$ = 10, $p$ = 5), which on simulated beds takes about half the pieces of
Balanced and ends up about 0.004 mm RMS less flat ([measurements](research/fewest-pieces.md)).

The app plans by itself, in a background thread, whenever the plan could come out differently: after a
measurement, when a setting the plan uses changes, when the position of a placed strip is
corrected, when a strip goes back that the plan counted as stuck on, and when a saved session has no
plan or an old one. Placing or unmarking strips as planned changes nothing. Tape already placed keeps its
numbers, and the app says when the strips still to place have changed, in case you have cut them.

It stops when no strip, after paying for its tape, would lower the sum of squares by more than probe
noise would explain, $N \sigma^2$, and at 25 strips in any case.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/figures/convergence-dark.svg">
  <img alt="RMS against the number of strips, and the gain of each strip against the noise threshold" src="assets/figures/convergence-light.svg" width="760">
</picture>

The grey points and bars show what forcing more strips would give. A grey bar can poke above the line,
because the forced plans swap strips differently, so their gains are uneven, or because the strip helps
but not enough to pay for its tape. The strips are listed largest first, which is the order to stick
them in.

Tape can only add height, so low spots are raised towards the rest ([wejn/prusa-mbl](https://github.com/wejn/prusa-mbl) shims
the same way).

## 6. Fit h and ℓ

The first plan uses guesses (h = 0.050 mm, ℓ = 30 mm). The real values are learned by comparing
measurements taken before and after sticking tape: the difference is what the tape did. Normally that
is the whole bed, measured again after the first four strips.

For every $\ell$ from 5 to 100 mm in steps of 2.5, least squares finds $h$ and, for each before/after
round, a plane $a + bx + cy$ that absorbs homing differences and bed movement. All rounds are fitted
together.

A measurement is not believed blindly:

- The fit is pulled towards your starting guesses. The noisier the measurements, the stronger the pull;
  clean ones decide on their own.
- Each round must have a measurable non-planar change and the fitted tape must explain at least 70%
  of its squared non-planar variation. The height must be between 0.005 and 1 mm. A rejected round is
  kept but excluded, and the app asks for another measurement before more tape. Stored rounds are
  judged again on opening, without changing the recorded measurements, pieces or starting guesses.
- At least six distinct sample positions are required, and the change must exceed a noise-dependent
  threshold. Small or weak measurements cannot provide reliable evidence for the fit. When retrying
  an unusable round without adding tape, the app compares the new mesh with the original baseline;
  the rejected comparison stays in the history. Changed grid points or temperature cannot be used
  for that comparison; incompatible measurements do not cancel the retry. If no new model is
  accepted when a session is opened, its saved parameters are preserved in exports but are not used
  for planning. Older versions may not recognise the marker and could use those saved parameters.
  When an older file does not identify the baseline and more than one distinct baseline matches,
  the app does not guess: export a copy and check the tape and history. The next measurement starts
  a new baseline and retires the old comparison without deleting it. If more tape is placed before
  a retry, the old comparison is also retired so the extra tape cannot be attributed to it.
  A recorded retry likewise retires the previous attempt, so changing settings cannot count both
  comparisons of the same tape addition. A comparison referencing missing tape remains in history
  and in exports, but is never fitted or retried while any of its pieces are missing. If a saved
  comparison's strip ID is ambiguous because it also names a planned strip or multiple placed
  strips, the comparison is retired permanently and retained in history.
  Original imported fit parameters are kept separately in exports even when a new fit is accepted.

A bed that changes shape between two measurements (temperature, a sheet not seated) can still pass
these checks and mislead the fit, so measure the same way every time.
This is an imperfect safeguard, not proof that a fit is correct. The 70% threshold was explored on
synthetic beds only; in 300 seeded trials per case it rejected 40% of good rounds and accepted 10% of
misplaced-tape cases. Results depend on the simulation and are not real-world error rates. The search
for spread remains limited to 5–100 mm. Earlier research: [fit limits](research/fit-limits.md).

On the simulated bed, the measurement after the first four strips gives h = 0.070 mm and ℓ = 35 mm,
close to the truth.

## 7. Verify

Until the tape figures have been fitted, don't stick a long plan in one go. Stick four strips, put the
sheet back, measure again and follow the new plan. In simulation this avoided wasted strips when the
guesses were wrong (a deeper bowl, tape 40% higher and spread 50% shorter than assumed: RMS 0.008 mm
with 22 strips against 0.022 mm with 38) and cost at most 0.002 mm when they were right. It has not been
tried on a real printer. If a result is not used, the app stops asking.

Stick the rest on and measure the same grid again. The app compares, refits and plans whatever is
still worth adding.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/figures/verify-dark.svg">
  <img alt="Predicted and measured residual maps, and measured against predicted for every point" src="assets/figures/verify-light.svg" width="760">
</picture>

Here the prediction was RMS 0.032 mm and the measurement 0.032 mm. Refitted over 288 points the model
is h = 0.069 mm, ℓ = 35 mm, close to the simulated truth, and the new plan has no more strips.

Measurements are only compared if they have the same points and exactly the same bed temperature.

## 8. Screws

Unless you turn off **Let screws remove tilt**, the plan leaves tilt to the screws. Turn them before
taping, then measure again. If at least three screws are known, the fitted plane is turned into
screw adjustments. One screw, the reference (★), is left alone and the others are brought level with
it. The app chooses the one that needs the least turning of the others in total; a tie goes to the
smallest single turn, then to the screw listed first. Any choice removes the same tilt, but changes
how high the bed ends up. Turns are the wanted rise divided by the thread pitch (M3: 0.5 mm), and
the direction is as seen from above, clockwise raising unless you set otherwise.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/figures/screws-dark.svg">
  <img alt="Tilt of the bed and how far to turn each screw" src="assets/figures/screws-light.svg" width="760">
</picture>

## Sources

- Hetényi, _Beams on Elastic Foundation_ (1946);
  [review of Winkler and Pasternak plate models](https://www.mdpi.com/2227-7390/8/4/566)
- [cebess: bed levelling with aluminium foil maps](https://cebess.wordpress.com/2025/11/11/fine-tuning-your-3d-printer-bed-using-aluminum-foil-and-fluidd/)
- [wejn/prusa-mbl](https://github.com/wejn/prusa-mbl): plane plus positive-only shims
- [COBEM 2007](https://abcm.org.br/anais/cobem/2007/pdf/COBEM2007-2183.pdf): minimum-zone flatness
- Klipper [Bed Mesh](https://www.klipper3d.org/Bed_Mesh.html) and [G-Codes](https://www.klipper3d.org/G-Codes.html)
- [Mint shimming guide](https://docs.mint.gg/guides/3d-printing-warped-heat-bed-silicone-spacers-and-aluminum-foil-shimming-guide): level first, heat soak, layer in pyramids
- [k2-improvements](https://github.com/jamincollins/k2-improvements/tree/main/bed_leveling) and the [Alex2Lab K2 tape tool](https://forum.creality.com/t/one-month-with-the-k2-pro-combo-tuning-bed-leveling-and-first-impressions/46770): tape maps from a mesh

## Beginning again

The model compares a measurement with the one before it, so it must know what is on the bed. If tape
that was measured comes off, start over and measure again. Marks that no measurement has included can
simply be taken back.
