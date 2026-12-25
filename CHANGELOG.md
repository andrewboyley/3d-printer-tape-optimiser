# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2026-12-25

### Added

- The flat map writes the selected strip's two side lengths on lines beside it.
- **Measure grid** restarts the firmware, heats and soaks, homes and levels the gantry as needed,
  after one confirmation that lists what will happen.
- **Restart firmware** on the Printer card when Klipper is shut down or in error, with its message.
- **Have Klipper probe a new mesh**, under **Use a bed mesh instead**, runs `BED_MESH_CALIBRATE` and
  records the result.
- The bed stays hot after a measurement; **Bed off** switches it off. A bed that has been at the set
  temperature, however it was heated, is soaked only for what is left of the soak.
- **Park for taping** and the edge check home first when needed, after asking.
- **Stop** also works while heating, soaking, homing and levelling.
- Klipper's loaded mesh or a saved profile, also when none is loaded, is described and then loaded
  into the paste box, to be checked and recorded with **Read mesh**. Every import is confirmed beside
  it.
- A mesh identical to the latest measurement is no longer recorded again.
- "Fewest pieces" under "Tape saving": fewer pieces to cut and stick, a bit less flat.
- "Allow cutting the roll lengthwise" in the tape settings; turn it off to plan full-width strips only.
- A 3D view of the bed beside the 2D map, with heights drawn many times taller, the strips on top
  and the lowest and highest spots marked. It is downloaded only when first opened.
- `third-party-licenses.txt` in every build, with the licences of the code it ships.
- A help page with diagrams, figures, formulas and an interactive plot of the tape model.
- A hosted copy at <https://bed-tape-planner.netlify.app> that plans from a pasted bed mesh.
- Page description, social preview, icons and web app manifest.
- Paste or open a probed bed mesh without a printer connection: Klipper (`BED_MESH_OUTPUT`,
  `printer.cfg`, Moonraker JSON), Marlin (bilinear, UBL, mesh bed leveling), Prusa `G81`,
  RepRapFirmware `heightmap.csv` or a plain grid of heights.
- An example mesh, to try the app without a printer.
- Pointing at a strip's number highlights that strip, on the map even where others lie over it, and
  in the "sticks on top of" notes.
- "Unmark all" puts every strip not yet measured back into the plan.
- "Start over" by the bed map clears measurements and strips and keeps all settings. "Reset session"
  is now "Reset everything".
- A real mesh and the example mesh replace each other instead of being compared.
- Walk through the plan from the panel by the map: start, mark placed, undo a mistake, and see what
  comes next after the last strip.
- The plan shows how much tape it uses, and a "Tape saving" setting sets how much that matters.

### Removed

- The optional line scan. The steps are now Measure, Plan, Place and Verify, and the tape model is
  fitted from re-measured whole beds only. Older sessions and files still load: rounds and fitted
  values from line scans are kept, and a scan with only its "before" half is dropped.

### Changed

- Commands are blocked, with the reason, while Klipper does not say whether it is printing. It needs a
  `[virtual_sdcard]` section for that. Before, the app took this for not printing.
- **Measure grid** is the only measuring button at the top of step 1. While tape waits to be measured
  or a comparison has to be repeated, the app says before anything is sent if a measurement would use
  other points than the earlier one. After a Klipper mesh the next step leads to Klipper's probing,
  which is then shown.
- The demo at the top of the README is a motion graphic of a warped bed being measured, taped and
  measured again, instead of a screen recording.
- Planning is several times faster, with the same plans.
- The app chooses the levelling screw to leave alone from your measurement, so that turning the others
  takes the least work, and marks it ★. The screws can be listed in any order.
- A fitted tape model stays close to your starting guesses when measurements are noisy. When the marked
  tape does not explain a change, the app says why and asks for one fresh measurement before more tape.
- Retire ambiguous historical comparisons when a strip ID is shared by planned tape or multiple
  placed strips, retaining both the comparisons and strips without fitting the wrong tape.
- Reserve historical strip IDs when reopening a session so new strips cannot be mistaken for
  missing tape in earlier comparisons.
- Keep comparisons and measurements referencing missing tape in session history and exports,
  without using incomplete comparisons for fitting or retrying.
- Keep superseded validation attempts in history without counting the same tape twice after settings
  change or a session is reopened.
- Preserve imported fit parameters separately from new fits, and start a fresh baseline without
  discarding history when an old retry is ambiguous or more tape has been added.
- Preserve rejected saved fit parameters without using them for planning; rejudge on probe-noise
  changes and keep validation retries available after incompatible measurements.
- Avoid fitting underdetermined or weak measurements, preserve previously saved fit parameters when
  reopening cannot produce a new fit, and retry rejected validations against their original baseline.
- Learn from validation measurements even when the tape differs from the starting guesses, and
  reconsider saved rejected rounds on opening. Poorly explained changes are still excluded; a fitted
  model remains an estimate and may be misled by bed movement or misplaced tape.
- "How it works and sources" moved from a card in the app to its own page, `/help`.
- New sessions leave tilt to the bed screws instead of taping it ("Let screws remove tilt"), and the
  plan says how much tilt that is. Saved sessions keep their setting.
- While the tape figures are guesses and the plan has more than four strips, the app advises
  measuring again after the first four.
- Pasted and imported meshes ask how hot the bed was when probed, instead of recording the current
  heater target or 0. A different temperature is pointed out before the mesh is recorded.
- Plans use less tape: a strip has to earn the tape it takes, not only beat probe noise.
- Strips are marked placed in one spot only, by the bed map: "Mark placed".
- The main action of each step is a filled button.
- "Remove" on a placed strip is now "Peeled off", and puts that layer back in the plan.
  Tape under another strip cannot be taken back before the one on top.
- The cards on the right and the lists of strips can be collapsed.
- The help page is linked from the header only, no longer from the footer too.
- Tape thickness and sheet bridging ℓ moved to "Advanced: starting guesses" under "Tape settings".
- Bigger controls on touch screens, and the phone step tracker names the current step.
- On phones the map's view choice is below the map.
- "Tape saving" is a choice of Flattest, Balanced, Less tape and Least tape instead of a number.
- The app plans by itself whenever the plan could differ, also with tape placed, and says when the
  strips still to place have changed. The "Re-plan" button is gone.
- Planning runs in the background, so the page stays responsive, and the app says what it is busy with.
- The bed map has two views. "Measured now" shows the heights as measured and no tape. "Tape" shows
  the strips over the prediction with all of them on; "Only placed tape" there leaves out the strips
  still to place. Selecting a strip opens "Tape".
- A new plan switches the map to the "Tape" view.
- In 3D, strips look as on the flat map: the next one is filled as strongly, the others fade as far
  while one is selected, the one pointed at stays clear and a selected placed strip keeps its dashes.
- Impossible settings are refused, with the allowed range shown under the field.

### Fixed

- The map legend no longer explains strips that **Strips** or **Only placed tape** has hidden.
- While a plan is being replaced, the next step no longer asks to mark strips placed, which is
  disabled then. After planning fails it points to "Try again" in step 2 instead of asking to wait.
  Without a connection it asks to connect before "Measure grid".
- In the 3D view the edge labels no longer cover the message on an empty map.
- The hosted copy no longer logs an error about Netlify's badge.
- Both pages fit every screen size, zoom level and text size: nothing runs off the side, explanations
  stay on screen, the map stays inside its card for any bed size and is repainted when the screen's
  density changes, and text follows the browser's text size.
- A strip keeps its number when it or another strip is placed, instead of the rest renumbering and
  placed ones showing internal ids.
- An address that does not exist is now a 404 page with a link to the planner, on the hosted copy
  and in the container, instead of the app.
- The web app manifest is served with its own content type and has 192 and 512 px icons.
- Locked step names and the numbers of an outdated plan are dark enough to read.
- On the help page the contents links are at least 24 px high.
- Formulas on the help page show while their fonts load.

## [0.1.0] - 2026-12-23

First public release.

### Added

- Probe a grid or import Klipper's bed mesh over Moonraker.
- Plan tape strips, step through them and mark them placed.
- Calibrate the tape model from line scans and re-measured grids.
- Screw turn suggestions, and session export and import compatible with the original planner.
- Run with pnpm, Docker or Docker Compose.

[Unreleased]: https://github.com/andrewboyley/3d-printer-tape-optimiser/compare/v0.2.0...main
[0.2.0]: https://github.com/andrewboyley/3d-printer-tape-optimiser/releases/tag/v0.2.0
[0.1.0]: https://github.com/andrewboyley/3d-printer-tape-optimiser/tree/18d4def
