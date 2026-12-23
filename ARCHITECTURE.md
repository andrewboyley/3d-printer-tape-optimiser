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
| `src/lib/ui`, `routes`   | everything          | Views and the composition root     |

ESLint (`no-restricted-imports` in `eslint.config.js`) enforces the two inner rows. Tests and
`testing/` folders are exempt so that they can wire in fakes.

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
| `layer-coverage`       | Layer limit per 10 mm cell                                |
| `planner`              | Greedy matching pursuit with swap refinement              |
| `fit`                  | Closed-loop fit of h and ℓ                                |
| `geometry`             | Bed, probe and nozzle frames; screw and limit conversions |
| `sampling`             | Grid and line-scan points                                 |
| `screws`               | Thread pitches, turns, entry validation                   |
| `settings`             | Settings, defaults, rules for changing them               |
| `session/state`        | Session state and derived values                          |
| `session/fitting`      | Refit, replan, dropping stale rounds                      |
| `session/measurements` | Recording grids, meshes and line scans                    |
| `session/pieces`       | Place, remove, correct                                    |
| `session-codec`        | Session file, compatible with the original planner        |
| `session-schema`       | Validation of that file                                   |
| `session-migration`    | Upgrades of older data                                    |

### application

| Module                | Responsibility                                                  |
| --------------------- | --------------------------------------------------------------- |
| `ports/*`             | `PrinterPort`, `StoragePort`, `ClockPort`, `NoticePort`         |
| `context`             | `createAppContext`: builds what every use case receives         |
| `session-store`       | The live session; saves and notifies on every change            |
| `printer-activity`    | Busy flag                                                       |
| `guards`              | Ready, homed, busy                                              |
| `errors`              | `NotReadyError`, `MeasurementError`                             |
| `gcode`               | Send G-code and capture its output                              |
| `bed-reach`           | Travel limits and probe reach                                   |
| `probe-points`        | Probing with heat, soak, progress, abort                        |
| `record-whole-bed`    | The single path for grid and mesh results                       |
| `measure-grid`        | Use case `measureGrid`                                          |
| `import-klipper-mesh` | Use case `importKlipperMesh`                                    |
| `calibrate-line`      | Use cases `measureLineBefore`, `measureLineAfter`               |
| `pieces`              | `placeStrip`, `removeStrip`, `correctStripPosition`, `planTape` |
| `connect-printer`     | Use case `connectPrinter`                                       |
| `read-printer-config` | Probe offset, limits, screws, thread                            |
| `machine-actions`     | Home, park, idle timer, edge check, emergency stop              |
| `session-files`       | Settings changes, export, import, reset                         |

### infrastructure (so far)

`fake-printer`, `memory-storage`, `fixed-clock`: in-memory adapters for tests.

## Adding an adapter

1. Implement the port from `application/ports` in `infrastructure/`. Translate protocol details there;
   no Moonraker or browser type may appear in a port.
2. Test it against the port's documented contract.
3. Construct it in the composition root (the route) and pass it to `createAppContext`.

Contract points that are easy to miss for `MoonrakerPrinter`:

- `connect` resolves only after the status subscription has answered.
- G-code output lines are delivered before `sendGcode` resolves.
- A dropped connection rejects every pending request.
- `sendGcode` honours `timeoutMs`; heating and soaking take many minutes.
- The original logs every G-code response except temperature reports
  (`/^\s*(ok\s*)?[BT]\d*:/`), and logs `notify_klippy*` events.

`LocalStorageAdapter` should keep the key `tapeSession`, the one the original planner uses.

## What the UI still has to provide

Confirmation dialogs (home, reset), the bed map and line plot, strip grouping, stepping and tooltips,
the step tracker, per-button reasons (use `printerBlocker`), and the screw editor's half-typed rows
(use `screwEntryErrors`, save only when every row is usable).
