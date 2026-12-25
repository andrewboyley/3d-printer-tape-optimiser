# Architecture

A client-only hexagonal (ports and adapters) app. Source dependencies point inward only.

```
routes, ui ──► application ──► domain
                   ▲
infrastructure ────┘  (implements application/ports)
```

| Layer                    | May import          | Contains                           |
| ------------------------ | ------------------- | ---------------------------------- |
| `src/lib/domain`         | only itself         | Pure maths and session transitions |
| `src/lib/application`    | domain              | Use cases and the ports they need  |
| `src/lib/infrastructure` | application, domain | Adapters                           |
| `src/lib/ui`, `routes`   | application, domain | Views and the composition root     |

ESLint (`no-restricted-imports` in `eslint.config.js`) enforces these rows; `ui/composition.ts` is
the one view module that may import infrastructure. Tests and
`testing/` folders are exempt so that they can wire in fakes.

## Routes

| Path    | Rendering                  | Content                                          |
| ------- | -------------------------- | ------------------------------------------------ |
| `/help` | Prerendered, then hydrated | How it works; figures from `docs/assets/figures` |
| `/`     | Client only                | The planner                                      |

Any other path is a 404 on Netlify and in the container. `src/hooks.ts` does the routing, `src/hooks.server.ts` runs only at build time, and
[ADR 0005](docs/adr/0005-prerendered-help-page.md) says why.

## Module map

### domain

| Module                 | Responsibility                                            |
| ---------------------- | --------------------------------------------------------- |
| `types`                | Point, Rect, Strip, Piece, TapeModel                      |
| `errors`               | Typed errors with user-readable messages                  |
| `format`               | Rounding and number formatting                            |
| `linear-algebra`       | Dot product, linear solver                                |
| `tape-model`           | Response of the plate to tape                             |
| `plane`                | Plane basis, residual, flatness, least-squares plane      |
| `strip-candidates`     | Every strip that can be cut and placed                    |
| `score-table`          | Quick scores of all candidates on a grid of points        |
| `layer-coverage`       | Layer limit per 10 mm cell                                |
| `planner`              | Greedy matching pursuit with swap refinement              |
| `fit`                  | Closed-loop fit of h and ℓ                                |
| `geometry`             | Bed, probe and nozzle frames; screw and limit conversions |
| `sampling`             | Grid points                                               |
| `mesh-text`            | Read a mesh of any supported firmware from text           |
| `example-mesh`         | A made-up mesh for trying the app                         |
| `screws`               | Thread pitches, turns, entry validation                   |
| `settings`             | Settings, defaults, rules for changing them               |
| `session/state`        | Session state and derived values                          |
| `session/fitting`      | Refit, when and what to plan, preserving stale rounds     |
| `session/measurements` | Recording grids and meshes                                |
| `session/pieces`       | Place, remove, correct                                    |
| `session/numbering`    | The strip numbers the user sees                           |
| `session-codec`        | Session file, compatible with the original planner        |
| `session-schema`       | Validation of that file                                   |
| `session-migration`    | Upgrades of older data                                    |

### application

| Module                | Responsibility                                                            |
| --------------------- | ------------------------------------------------------------------------- |
| `ports/*`             | `PrinterPort`, `StoragePort`, `ClockPort`, `NoticePort`, `PlannerPort`    |
| `context`             | `createAppContext`: builds what every use case receives                   |
| `capabilities`        | What this build can do: whether a printer can be reached                  |
| `session-store`       | The live session; saves and notifies on every change                      |
| `printer-activity`    | Busy flag                                                                 |
| `auto-plan`           | Plans whenever due, off the page’s thread; drops outdated results         |
| `guards`              | Ready, homed, busy, measured                                              |
| `errors`              | `NotReadyError`, `MeasurementError`                                       |
| `gcode`               | Send G-code and capture its output                                        |
| `bed-reach`           | Travel limits and probe reach                                             |
| `prepare`             | Restart, heat and soak, home, level: what is needed, confirmed, stoppable |
| `soak`                | How long the bed has been at its set temperature                          |
| `probe-points`        | Probing with progress and abort                                           |
| `record-whole-bed`    | The single path for grid and mesh results                                 |
| `measure-grid`        | Use case `measureGrid`                                                    |
| `record-mesh`         | Validation and recording shared by both mesh imports                      |
| `import-klipper-mesh` | Use cases `importKlipperMesh`, `probeKlipperMesh`                         |
| `import-mesh-text`    | Use cases `previewMesh`, `importMesh`, no printer needed                  |
| `pieces`              | `placeStrip`, `unplaceStrip`, `unplaceAllStrips`, `correctStripPosition`  |
| `connect-printer`     | Use case `connectPrinter`                                                 |
| `read-printer-config` | Probe offset, limits, screws, thread                                      |
| `machine-actions`     | Restart, home, park, idle timer, bed off, edge check, emergency stop      |
| `session-files`       | Settings changes, export, import, start over, reset                       |

### infrastructure

| Module                  | Responsibility                                             |
| ----------------------- | ---------------------------------------------------------- |
| `moonraker-printer`     | `PrinterPort` over Moonraker: status, G-code, reconnection |
| `json-rpc-socket`       | One websocket: request matching, timeouts, notifications   |
| `moonraker-status`      | Klipper status objects to `PrinterStatus`                  |
| `local-storage-adapter` | `StoragePort`, under the original planner's key            |
| `system-clock`          | `ClockPort`                                                |
| `worker-planner`        | `PlannerPort` in a web worker (`plan-worker`)              |
| `inline-planner`        | `PlannerPort` on the calling thread, for tests             |

`fake-printer`, `memory-storage`, `fixed-clock`: in-memory adapters for tests.

### ui

| Module         | Responsibility                                                        |
| -------------- | --------------------------------------------------------------------- |
| `composition`  | Composition root: the only importer of adapters                       |
| `hints`        | Explanations of terms that several components show                    |
| `view-model/*` | Pure functions from session and printer status to what is shown       |
| `state/*`      | Reactive mirror of the application and of what the user is looking at |
| `canvas/*`     | Painting the bed map; `bed-scene` draws 3D with three                 |
| `components/*` | Svelte components                                                     |

View logic lives in `ui/view-model`, not in `domain` or `application`: it decides labels, colours,
pixel positions and wording, which only this view needs. It may import `domain` and `application`,
never Svelte state, so it is tested without a browser.

Both bed painters only draw what the view-model decided: `strips.stripLook` gives each strip's fill,
edge and label, and `bed-3d.bedLabels` gives the 3D view's labels and places, taking the camera's
projection as a function so that it is tested without three.js.

`view-model/plan-status` alone decides which state the plan is in (being made, failed, outdated,
strips changed, current) from the session and what the planner knows. The step tracker and the views
read it from there.

The hosted build (ADR 0004) is one capability: `composition` turns the build flag into
`Capabilities`, `guards` gives printer commands a reason when there can be no printer, and components
read `app.capabilities`. Buttons explain themselves through the surrounding `CommandGroup`.

Components get the view state from Svelte context (`state/ui`), call use cases for every change and
never see an adapter; ESLint enforces that. They reach use cases only through `AppState`: `run`
reports a failure, `call` hands the result or error to the caller. They read its mirrored fields and
never hold the application context.

Planning takes long enough to freeze a page, so `auto-plan` sends a cloneable `PlanRequest` to the
planner port and applies the result only if the session still asks for the same one. The domain stays
pure: recording a measurement leaves the session without a plan, `planRequest` and `applyPlan` are the
two halves of planning, and `replan` joins them for tests and scripts. If the worker fails, the app
says so and plans on the page.

The 3D view (`Bed3D.svelte`, `canvas/bed-scene`) is its own chunk, loaded when first opened
([ADR 0006](docs/adr/0006-three-js-for-the-3d-view.md)).

## Adding an adapter

1. Implement the port from `application/ports` in `infrastructure/`. Translate protocol details there;
   no Moonraker or browser type may appear in a port.
2. Test it against the port's documented contract.
3. Construct it in `ui/composition.ts` and pass it to `createAppContext`.

Contract points that are easy to miss:

- `connect` resolves only after the status subscription has answered. While Klipper itself is down
  there is nothing to subscribe to; the adapter connects anyway and subscribes on `notify_klippy_ready`.
- G-code output lines are delivered before `sendGcode` resolves.
- A dropped connection rejects every pending request, then reconnects until `disconnect`.
- `restartFirmware` resolves only once a new Klipper is ready; one that comes back in error is not
  announced by Moonraker, so the adapter asks.
- `sendGcode` honours `timeoutMs`; heating and soaking take many minutes.
- Every G-code response except temperature reports is logged, as are `notify_klippy*` events.
