<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
    <img alt="Bed tape planner: measure your 3D printer bed with its own probe, then get a step-by-step plan of tape strips that flattens it" src="docs/assets/banner-light.svg" width="100%">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/andrewboyley/3d-printer-tape-optimiser/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/andrewboyley/3d-printer-tape-optimiser/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-blue"></a>
  <img alt="Svelte 5" src="https://img.shields.io/badge/Svelte-5-ff3e00?logo=svelte&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white">
  <img alt="Docker" src="https://img.shields.io/badge/Docker-ready-2496ed?logo=docker&logoColor=white">
  <img alt="Klipper and Moonraker" src="https://img.shields.io/badge/Klipper-Moonraker-b12f36">
</p>

<p align="center">
  <a href="https://bed-tape-planner.netlify.app"><strong>Try it online</strong></a>
</p>

<p align="center">
  <a href="docs/assets/demo.mp4"><img alt="A warped printer bed is measured, the app searches thousands of possible tape strips for the best, its numbered strips go under the sheet and the bed is measured again: on this simulated bed it goes from 0.19 mm high to low to 0.07 mm, flatter but not perfect" src="docs/assets/demo.gif" width="900"></a>
  <br>
  <sub><a href="docs/assets/demo.mp4">Watch the full-quality video</a> · a simulated bed, heights exaggerated</sub>
</p>

## Why

A warped build plate ruins first layers, and bed mesh compensation only bends the print to match it.
Tape under the plate fixes the shape itself, but finding where to put it by trial and error takes
evenings. This app probes the bed, tells you which strips to stick where, and checks the result.

Run next to a Klipper printer with a Z probe and Moonraker, it does the probing too. With Marlin,
Prusa or RepRapFirmware printers, paste the mesh they probed.

## Two ways to use it

|             | [Online](https://bed-tape-planner.netlify.app) | On your own computer         |
| ----------- | ---------------------------------------------- | ---------------------------- |
| Bed data    | You paste your printer's mesh                  | Probed, imported or pasted   |
| Planning    | Yes                                            | Yes                          |
| Screw turns | Screws entered by hand                         | Read from Klipper or by hand |
| Probing     | No                                             | Yes                          |
| Install     | None                                           | pnpm or Docker               |

The online copy cannot reach your printer: browsers block an HTTPS page from talking to it over plain
HTTP, and Moonraker only accepts origins it trusts.

### Getting the mesh

Heat the bed to printing temperature and let it soak, the same way every time. Probe with the plate on
and nothing on the bed, then paste the printer's answer into step 1, or open
it as a file. No mesh at hand? Press **try an example** for a made-up one.

| Firmware       | Probe                | Then copy                                                                                                                                 |
| -------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Klipper        | `BED_MESH_CALIBRATE` | The output of `BED_MESH_OUTPUT`, or `printer.cfg` after `SAVE_CONFIG`, or the JSON from `http://<printer>/printer/objects/query?bed_mesh` |
| Marlin         | `G29`                | The output of `G29 T` or `M420 V` in a terminal (OctoPrint, Pronterface)                                                                  |
| Prusa firmware | `G28`, `G80`         | The output of `G81`                                                                                                                       |
| RepRapFirmware | `G29`                | `heightmap.csv`, from Duet Web Control under System files                                                                                 |
| Anything else  |                      | A grid of heights in mm, one row per line, positive where the bed is higher                                                               |

Marlin bilinear, Marlin mesh bed leveling and Prusa output do not say where the points are, so the
app asks for the probed area in printer coordinates. Check what it prefills. Use the same area and
mesh size before and after taping.

A mesh does not say how hot the bed was, so the app asks (0 means cold, heater off). Meshes taken at
different temperatures are not compared.

### Stick four strips first

The first plan rests on guessed tape figures. Stick four strips, put the sheet back, measure again,
then follow the new plan. In simulation this avoided wasted strips when the guesses were wrong; it has
not been tried on a real printer. Plans of four strips or fewer can be stuck in one go.

## Features

|                    |                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------- |
| **Measure**        | Restarts, heats, homes, levels and probes in one press, or takes your bed mesh        |
| **Plan**           | Strips of your roll, full or half width; flattest, least tape or fewest pieces        |
| **Place**          | Step through strips one at a time, with ruler distances from the left and front edges |
| **Fit**            | Fits how much your tape and plate really rise from before/after measurements          |
| **See in 3D**      | Turn the bed around, heights exaggerated, to see which corner is low                  |
| **Screws**         | Turns in degrees for each levelling screw                                             |
| **Keep**           | Saved in the browser; export and import as a file                                     |
| **Phone friendly** | Follow the steps next to the printer                                                  |
| **Private**        | No account, no server, no telemetry                                                   |

## Quick start

To run it yourself, pick one.

**pnpm** (Node 24):

```sh
pnpm install
pnpm build
pnpm preview   # http://localhost:4173
```

**Docker Compose** (for the printer host or a home server):

```sh
docker compose up -d   # http://localhost:8080, or set TAPE_PORT
```

**Docker**:

```sh
docker build -t tape-planner .
docker run -d --restart unless-stopped -p 8080:8080 tape-planner
```

No printer at hand? `pnpm demo` starts the app with a simulated one, on your computer only.

## Connecting to your printer

For a copy you run yourself.

> [!CAUTION]
> The app moves, heats and restarts your printer. Keep the bed clear while measuring and stay nearby.
> **EMERGENCY STOP** is always visible at the top of the page.

Enter the address you use for Mainsail or Fluidd. Moonraker only accepts origins it trusts, so add the
address you open the app at to `moonraker.conf`, then restart Moonraker:

```ini
[authorization]
cors_domains:
  http://localhost:4173
  http://localhost:8080
```

Klipper only reports whether it is printing if `printer.cfg` has a `[virtual_sdcard]` section, which
Mainsail's and Fluidd's own configs include. Without it the app sends no commands except **EMERGENCY
STOP** and restarting a stopped Klipper, because it cannot rule out a print.

If you serve the app from another machine, use that address instead. Serve it over plain HTTP on your
own network: a page opened over HTTPS may not connect to `ws://`.

## Screenshots

| Height map and strips                                       | Plan                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------ |
| ![Selected strip with its distances](docs/assets/strip.png) | ![Predicted height map with all the tape on](docs/assets/plan.png) |

| Before and after                                                     | Phone                                                                   |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Height maps before and after taping](docs/assets/before-after.png) | <img alt="The app on a phone" src="docs/assets/mobile.png" width="260"> |

| 3D view                                                                           | Measured bed                                                   |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| ![The bed in 3D with the planned strips, heights exaggerated](docs/assets/3d.png) | ![Height map of the bed as measured](docs/assets/measured.png) |

## How it works: the logic

```mermaid
flowchart LR
  M[Measure the grid] --> D[Remove the reference plane]
  D --> P[Plan strips]
  P --> T[Place the tape]
  T --> V[Verify: measure again]
  V -->|fit h and ℓ, plan again| D
```

The figures use a simulated bed. The formulas and the fine print are in
**[docs/how-it-works.md](docs/how-it-works.md)**, and with an interactive plot on the
[help page](https://bed-tape-planner.netlify.app/help).

### Measure

One press of **Measure grid** does whatever is still needed, after one confirmation that lists it:
restart the firmware if Klipper has shut down, heat and soak, home, level the gantry
(`QUAD_GANTRY_LEVEL` or `Z_TILT_ADJUST`, if configured and not yet applied), then probe. **Heat bed
to** and **Soak**, beside the button, set the heating.

Under **Use a bed mesh instead**, **Have Klipper probe a new mesh** prepares the printer the same way,
runs `BED_MESH_CALIBRATE` with the points in `[bed_mesh]` and records that. A mesh you probed yourself
goes in there too: pasted text, a file, or Klipper's loaded mesh or a saved profile, which a button
loads into the same box without sending any command; **Read mesh** then records it. A mesh identical
to the latest measurement is not recorded again.

Before and after taping must use the same points. If a measurement would use other ones, the app says
so first and names the way that matches; you can still go on. It never sends `SAVE_CONFIG`, and never
moves or restarts anything on its own.

> [!WARNING]
> After a successful measurement **the bed stays hot**. A bed that has already been at temperature
> (also heated from elsewhere) is soaked only for what is left of the soak. **Bed
> off** switches it off. Klipper's default idle timeout does too (after 10 minutes), but a custom
> `[idle_timeout]` gcode in your config replaces that and may leave the heater on.

The probe samples a grid. It cannot reach everywhere, because it sits beside the nozzle.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/figures/measure-dark.svg">
  <img alt="Probe reach and the raw height map" src="docs/assets/figures/measure-light.svg" width="760">
</picture>

### Remove the plane

Tilt and overall height are for homing and the screws. Tape only has to fix what is left.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/figures/plane-dark.svg">
  <img alt="Height maps before and after removing the reference plane" src="docs/assets/figures/plane-light.svg" width="760">
</picture>

### Model the tape

The plate bridges over tape, so a strip rises less than its thickness and spreads past its edges.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/figures/tape-model-dark.svg">
  <img alt="Rise of the plate across a strip for one to three layers" src="docs/assets/figures/tape-model-light.svg" width="760">
</picture>

### List what can be cut

Every strip your roll allows, in 10 mm steps.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/figures/candidates-dark.svg">
  <img alt="Some of the candidate strips" src="docs/assets/figures/candidates-light.svg" width="760">
</picture>

### Plan

Add the strip that helps most, repeat, then try swapping each one for something better.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/figures/plan-steps-dark.svg">
  <img alt="What is left to flatten as strips are added" src="docs/assets/figures/plan-steps-light.svg" width="760">
</picture>

It stops when another strip would only be chasing probe noise.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/figures/convergence-dark.svg">
  <img alt="Flatness against the number of strips" src="docs/assets/figures/convergence-light.svg" width="760">
</picture>

### Fit h and ℓ

Measuring again after sticking tape shows what it really did, and the app fits the model to that by
itself, even when it differs from your starting guesses. A change the marked tape does not explain is
not used.

### Verify

Measure again and compare with the prediction. The app plans by itself from the new measurement.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/figures/verify-dark.svg">
  <img alt="Predicted against measured" src="docs/assets/figures/verify-light.svg" width="760">
</picture>

### Screws

The plan leaves tilt to the bed screws and says how far to turn them. No screws? Turn that off in the
tape settings.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/figures/screws-dark.svg">
  <img alt="Screw turns" src="docs/assets/figures/screws-light.svg" width="760">
</picture>

## Architecture

Dependencies point inward. The domain is pure maths, and ESLint enforces the arrows.

```mermaid
flowchart LR
  UI[UI: Svelte components and view models] --> APP[Application: use cases and ports]
  APP --> DOMAIN[Domain: planner, tape model, session]
  INFRA[Infrastructure: Moonraker, localStorage, clock] -.implements ports.-> APP
```

See [ARCHITECTURE.md](ARCHITECTURE.md), the [glossary](GLOSSARY.md) and the
[decision records](docs/adr).

## Development

| Command                       | What it does                                    |
| ----------------------------- | ----------------------------------------------- |
| `pnpm dev`                    | Development server                              |
| `pnpm check`                  | Type check                                      |
| `pnpm lint` / `pnpm format`   | Prettier and ESLint, including the layer rule   |
| `pnpm test`                   | Vitest tests                                    |
| `pnpm test:e2e`               | Build, preview and run Playwright               |
| `pnpm test:e2e:docker`        | The same browser tests against the container    |
| `pnpm verify`                 | All of the checks above; needs Docker           |
| `pnpm demo`                   | The app with a simulated printer                |
| `pnpm media` / `pnpm figures` | Regenerate the screenshots / the figures        |
| `pnpm demo:video`             | Regenerate the [demo video](docs/demo-video.md) |

Browser tests use `/usr/bin/chromium` if present; otherwise run
`pnpm exec playwright install chromium` once.

### Testing policy

[CONTRIBUTING.md](CONTRIBUTING.md#tests) lists where tests belong. They include parity with the
original planner and the built app in a browser with a fake Moonraker. No test talks to a real printer.

## Deploying to Netlify

Connect the repository to a Netlify site; [`netlify.toml`](netlify.toml) sets the build command
(`pnpm build:hosted`), the published directory and the headers. The public copy is at
<https://bed-tape-planner.netlify.app>.

## FAQ

**Which printers work?** Any that can print its bed mesh: Klipper, Marlin, Prusa or RepRapFirmware.
Probing from the app needs Klipper with a Z probe and Moonraker.

**What tape?** Any thin, even, heat-resistant tape; aluminium or Kapton are common. Enter its width and
thickness under _Tape settings_ (the thickness is in _Advanced: starting guesses_). The thickness is
only the first guess.

**How do I begin again?** _Start over_ by the bed map, after peeling the tape off: it keeps your
settings. _Unmark all_ only takes back marks that no measurement has seen. _Reset everything_ in
the Session card deletes the settings too.

**Where does the tape go?** Under the printing surface, never on it. With a removable sheet, tape the
base the sheet sits on; otherwise tape under the plate.

**It says it cannot connect.** Check `cors_domains` above, and that you opened the app over `http://`.

**Is my data sent anywhere?** No. A copy you run talks only to the printer address you type. The online copy reads your mesh in
the browser and does not upload it anywhere.

## Contributing

Bug reports and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md), the
[code of conduct](CODE_OF_CONDUCT.md) and the [security policy](SECURITY.md).

## Licence

[MIT](LICENSE)

## Acknowledgements

This is a port of a single-file planner, kept in [`test-fixtures/`](test-fixtures) as the reference.
The method draws on Hetényi's _Beams on Elastic Foundation_,
[Winkler and Pasternak plate models](https://www.mdpi.com/2227-7390/8/4/566), [cebess's foil maps](https://cebess.wordpress.com/2025/11/11/fine-tuning-your-3d-printer-bed-using-aluminum-foil-and-fluidd/),
[k2-improvements](https://github.com/jamincollins/k2-improvements/tree/main/bed_leveling), the [Alex2Lab K2 tape tool](https://forum.creality.com/t/one-month-with-the-k2-pro-combo-tuning-bed-leveling-and-first-impressions/46770), [wejn/prusa-mbl](https://github.com/wejn/prusa-mbl),
[COBEM 2007](https://abcm.org.br/anais/cobem/2007/pdf/COBEM2007-2183.pdf), the Klipper [Bed Mesh](https://www.klipper3d.org/Bed_Mesh.html) and [G-Codes](https://www.klipper3d.org/G-Codes.html) documentation and
the [Mint shimming guide](https://docs.mint.gg/guides/3d-printing-warped-heat-bed-silicone-spacers-and-aluminum-foil-shimming-guide).

The 3D view is drawn with [three.js](https://threejs.org/) (MIT). Every build lists the licences of
the code it ships in [`third-party-licenses.txt`](https://bed-tape-planner.netlify.app/third-party-licenses.txt).
The demo video is made with [HyperFrames](https://hyperframes.heygen.com/) (Apache-2.0) and set in
[Inter](https://rsms.me/inter/) (OFL-1.1).
