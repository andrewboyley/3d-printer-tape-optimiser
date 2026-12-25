# Measure grid on other firmwares

Researched 2026-12-24. Source and docs only: nothing was run against a printer or a simulator.
No shipped code changes.

> **Outcome, 2026-12-25.** Probing the grid in one command (rank 1 below) was tried and dropped: it could
> leave Klipper's active mesh changed if the page closed or the connection was lost. **Measure grid** stays
> point by point, and firmwares other than Klipper stay paste-only. The app now blocks commands while
> Klipper does not say whether it is printing.

The request: "I want measure grid to use the apps grid, not retract the probe, but not replace the
klipper mesh", then "It should work for most printer firmwares".

## Short answer

- **Klipper**: all three wishes are possible with one `BED_MESH_CALIBRATE` on a scratch profile.
  The pin staying down is a `printer.cfg` setting the app cannot change.
- **Marlin**: the common build (bilinear) fixes the number of points when the firmware is compiled.
  The app's grid is only possible point by point with `G30`.
- **RepRapFirmware**: any grid in one command, but a BLTouch pin always cycles.
- **Prusa**: no pin to hold down. MK3 is reachable through OctoPrint or USB; newer Prusas have no
  G-code over the network.
- **Bambu**: cannot be supported.
- Build the Klipper case first. Then one Marlin adapter behind OctoPrint.

## Sources

Code was read at these commits. Citations below are `repo: path:line`.

| Repo                      | Version read                      | Commit                                                                        |
| ------------------------- | --------------------------------- | ----------------------------------------------------------------------------- |
| Klipper                   | master 2026-12-22 (after v0.14.0) | [f80637c](https://github.com/Klipper3d/klipper/tree/f80637c)                  |
| Creality K1 Klipper       | main 2025-12-13 (tag V1.3.3.5)    | [e09f36e](https://github.com/CrealityOfficial/K1_Series_Klipper/tree/e09f36e) |
| Marlin                    | bugfix-2.1.x 2026-12-24           | [d26cd35](https://github.com/MarlinFirmware/Marlin/tree/d26cd35)              |
| Prusa Buddy               | 9.2.0                             | [cf37f49](https://github.com/prusa3d/Prusa-Firmware-Buddy/tree/cf37f49)       |
| Prusa MK3                 | 3.14.1                            | [f3e0dfd](https://github.com/prusa3d/Prusa-Firmware/tree/f3e0dfd)             |
| RepRapFirmware            | 3.6-dev (3.6.5-rc.1)              | [be5fefd](https://github.com/Duet3D/RepRapFirmware/tree/be5fefd)              |
| DuetSoftwareFramework     | v3.7-dev                          | [7ad51f2](https://github.com/Duet3D/DuetSoftwareFramework/tree/7ad51f2)       |
| Smoothieware              | edge 2026-10-22                   | [91fe428](https://github.com/Smoothieware/Smoothieware/tree/91fe428)          |
| Moonraker                 | master 2026-12-24                 | [37f11fc](https://github.com/Arksine/moonraker/tree/37f11fc)                  |
| OctoPrint                 | dev 2026-12-16 (after 2.0.3)      | [7ec56f4](https://github.com/OctoPrint/OctoPrint/tree/7ec56f4)                |
| Prusa-Link-Web (API spec) | master 2025-02-13                 | [a67f306](https://github.com/prusa3d/Prusa-Link-Web/tree/a67f306)             |

Development heads can differ from what a printer runs. Vendor builds differ more.

## 1. Firmwares

### 1.1 Klipper

**One command.** `BED_MESH_CALIBRATE` takes `MESH_MIN`, `MESH_MAX`, `PROBE_COUNT`, `PROFILE`,
`HORIZONTAL_MOVE_Z`, `SAMPLES` and `MESH_PPS`
(klipper: `klippy/extras/bed_mesh.py:644`,
[G-Codes](https://www.klipper3d.org/G-Codes.html#bed_mesh_calibrate),
[Bed_Mesh](https://www.klipper3d.org/Bed_Mesh.html)). Limits:

- At least 3 points per axis.
- With Lagrange interpolation at most 6 (`bed_mesh.py:435`). `MESH_PPS=0` turns interpolation off
  and avoids both rules.
- The spacing is rounded down to 0.01 mm (`bed_mesh.py:898`), so the last row or column can sit up
  to `(count - 1) × 0.01` mm short of `MESH_MAX`.
- `MESH_MIN`/`MESH_MAX` are probe positions, not nozzle positions.
- Round beds (`MESH_RADIUS`) cannot take a rectangle.
- Configured `faulty_region`s are probed elsewhere and substituted.

**Pin.** A BLTouch stays down only with `[bltouch] stow_on_each_sample: False`
(`klippy/extras/bltouch.py:173`), and only within one probing session. `ProbePointsHelper` opens one
session for the whole mesh (`klippy/extras/probe.py:433`); each `PROBE` command opens and closes its
own (`probe.py:488`). So today's point-by-point loop always retracts, whatever the config says.
[BLTouch.md](https://www.klipper3d.org/BLTouch.html) warns that sideways moves then need enough
clearance, and recommends `probe_with_touch_mode: True`. Clones and BLTouch 2.0 may lose accuracy
in touch mode. Load-cell, inductive and eddy probes have no pin.

**Heights.** `bed_mesh.probed_matrix`, front row first, with the probe's `z_offset` subtracted. A
`zero_reference_position` shifts all values by a constant. The app removes the plane and fits each
round's offset, so neither matters. Each point also prints `probe: at x,y bed will contact at z=…`
(`probe.py:327`), which gives progress.

**Active and saved mesh.** `BED_MESH_CALIBRATE` clears the active mesh, and on success activates the
new one and saves it under `PROFILE` for the session, `default` if omitted
(`bed_mesh.py:644`, `:1678`). Nothing reaches disk without `SAVE_CONFIG`. So:

1. Always pass a scratch `PROFILE`, so `default` is never touched.
2. Before probing, note the active mesh. If it matches a saved profile, `BED_MESH_PROFILE LOAD=` it
   afterwards. If it is unsaved (for example an adaptive mesh), `BED_MESH_PROFILE SAVE=` it under a
   second scratch name first, then load and remove that. If none was active, `BED_MESH_CLEAR`.
3. `BED_MESH_PROFILE REMOVE=` the scratch profiles.

What this cannot put back:

- The original name of an unsaved mesh, and any `BED_MESH_OFFSET` in force.
- The "SAVE_CONFIG pending" flag stays set after `REMOVE` (`klippy/configfile.py:325`), so Mainsail
  or Fluidd will offer to save although nothing differs.

**Fallback.** `PROBE` at each point, as now. Needed for fewer than 3 points per axis, round beds and
no `[bed_mesh]`.

**Stopping.** Nothing aborts a running mesh except `M112` or Moonraker's
`printer.emergency_stop`, which shut Klipper down (`klippy/webhooks.py:382`). "Stop after current
point" is lost.

**Reading the printer.** Already done by the Moonraker adapter: `configfile.settings` (probe offset,
`stow_on_each_sample`), `toolhead.axis_minimum/maximum`, `homed_axes`, `heater_bed`,
`print_stats.state`.

**Overrides.** Macros may replace `BED_MESH_CALIBRATE` (adaptive-mesh packs do). The app must check
the returned counts and area against what it asked for, and refuse otherwise.

### 1.2 Marlin 2

[G29 bilinear](https://marlinfw.org/docs/gcode/G029-abl-bilinear.html);
`Marlin/src/gcode/bedlevel/`. The leveling type and most features are build options.

| Type     | Area              | Point count                        | Mesh after probing                            |
| -------- | ----------------- | ---------------------------------- | --------------------------------------------- |
| Bilinear | L R F B           | Fixed (`GRID_MAX_POINTS`)          | `G29 D` probes, prints and keeps the old mesh |
| Linear   | L R F B           | `X` `Y`, up to the build's maximum | `D` keeps the old matrix                      |
| 3-point  | None              | 3                                  | `D` keeps the old matrix                      |
| UBL      | None for `G29 P1` | Fixed                              | `P1` invalidates and replaces the mesh in RAM |
| MBL      | Manual            | Fixed                              | No probe: paste only                          |

- `D` is read at `abl/G29.cpp:386`; leveling is restored at `:1033`. `X`/`Y` are read only under
  `AUTO_BED_LEVELING_LINEAR` (`:396`).
- UBL's `G29 P1` says "Mesh invalidated" (`ubl/ubl_G29.cpp:492`). `G29 L<slot>` reloads a mesh that
  was stored; an unstored one is lost. The app must never send `G29 S` or `M500`.
- **Heights.** `G29 T` (UBL), the printed grid (bilinear) or the topography map (linear). With `V3`
  or higher every point also prints `Bed X: … y: … Z: …` (`module/probe.cpp`).
- **Single point.** `G30 X Y [E0]` prints `Bed X: Y: Z:` (`gcode/probe/G30.cpp:55`). It does not
  touch mesh data but **switches leveling off**, so the app must read the state first and send
  `M420 S1` afterwards if it was on.
- **Pin.** A BLTouch is stowed after every trigger unless high-speed mode is on
  (`module/probe.cpp:671`). `M401 S1` turns it on at run time, `M401 H` reports it
  (`gcode/probe/M401_M402.cpp:44`), but only if the build defines `BLTOUCH_HS_MODE`
  (`Configuration_adv.h`, commented out by default). It lasts until reboot unless `M500`.
- With the pin kept out (`E0`), `G30` also moves the **nozzle** over the probed point before the
  next one, another sideways move with the pin down. Send `M402` after the last point.
- **Stopping.** Nothing aborts `G29`. `M112` is acted on when the line is read
  (`gcode/queue.cpp:561`); it is immediate only with `EMERGENCY_PARSER`, off by default.
- **Reading the printer.** `M115` capabilities (`Z_PROBE`, `AUTOLEVEL`, `EMERGENCY_PARSER`), `M503`
  (leveling type, `M851` probe offset), `M211` travel limits, `M420 V` mesh and state, `M105`, `M114`,
  `M27` SD print. `M115` reports the bed area only with `M115_GEOMETRY_REPORT`, off by default.
  Homing state has no plain report: `G29`/`G30` refuse when not homed.

So the app's grid on Marlin means `G30` per point. `G29 D` is a shortcut only when the user's counts
equal the compiled ones, and the app can only learn those from an existing mesh printout.

### 1.3 Prusa

**Buddy 9.2.0** (MK4 family, MINI, XL, Core One):

- UBL. `G29 P1 X Y W H` chooses the **area**, not the count: only fixed "major" points inside it are
  probed (`ubl_G29.cpp:486`). It replaces the mesh in RAM; prints probe their own anyway.
- `G30 X Y` prints `Bed X: Y: Z:` (`gcode/probe/G30.cpp:50`).
- No pin: load cell or inductive sensor.
- No network G-code: neither the
  [PrusaLink spec](https://github.com/prusa3d/Prusa-Link-Web/tree/a67f306/spec), the Buddy web
  handlers nor the Python PrusaLink has a command endpoint. USB serial is the only route.

**MK3 3.14.1**:

- `G80 N3|7 X Y W H`: 3×3 or 7×7 at fixed places (`Marlin_main.cpp:2582`). The area only limits
  which of them are probed; the rest come from stored calibration. So it is **not** the app's grid,
  and unprobed values must not be recorded as measured. It replaces the active mesh.
- `G30` probes where the nozzle is, takes no X/Y, travels at most 10 mm and prints `Bed X: Y: Z:`
  (`Marlin_main.cpp:4235`). `G1` + `G30` per point gives the app's grid and leaves the mesh.
- No pin (PINDA).

### 1.4 RepRapFirmware 3

- **One command.** `M557 X<min>:<max> Y<min>:<max> P<cols>:<rows>` then `G29 S0`
  (`GCodes/GCodes6.cpp:215`, `:377`;
  [G-code dictionary](https://docs.duet3d.com/User_manual/Reference/Gcodes)). Up to 441 or 961
  points by board, 41 per row. Unreachable points are skipped with a warning.
- **Pin.** A BLTouch is retracted after every trigger (`GCodes4.cpp:1048`); there is no build or
  config option. Do not try `M401` first: it makes RepRapFirmware skip its own deploy and retract
  macros, while the BLTouch still retracts itself on trigger.
- **Heights.** `/sys/heightmap.csv`, which the app already parses.
- **Mesh.** `G29 S0` **overwrites `heightmap.csv`** (`GCodes4.cpp:1154`) and enables it, and `M557`
  replaces the configured grid. To keep both: download the file and read `move.compensation`
  (type, file, probeGrid) first; afterwards upload the file, `G29 S1 P"…"` or `G29 S2`, and restore
  `M557`. A failure between these leaves the new map saved, so keep the old one as a second file on
  the card until restored.
- **Single point.** `G30 S-1` reports the stopped height (`GCodes6.cpp:21`).
- **Stopping.** `M112` over HTTP is handled out of band; `M999` resets.
- **Reading.** Object model (`rr_model`): `move.axes` (limits, homed), `sensors.probes` (offsets),
  `heat`, `state.status`, `move.compensation`.

### 1.5 Vendor firmwares and others

- **Creality, Marlin machines** (Ender-3 V2/S1/V3 SE and older): treat as Marlin of unknown age.
  Point counts are compiled in, and high-speed mode is probably not (unverified).
- **Creality OS** (K1 family, Ender-3 V3/KE, K2): a Klipper fork. Stock firmware does not offer
  Moonraker to the network; rooted machines do
  ([community guide](https://guilouz.github.io/Creality-Helper-Script-Wiki/),
  [third-party protocol notes](https://chestnutlabs.github.io/printer-protocol-orchard/protocols/creality/)).
  The K1 fork has `PROBE_COUNT`/`MESH_MIN` (`bed_mesh.py:637`) and `BED_MESH_SAVE`/`RESTORE`, uses a
  nozzle load cell (no pin), and can correct mesh values afterwards
  (`prtouch_v2_wrapper.py:1309`, zero by default). Its command and reply wording is older, so it
  needs its own test fixtures. K1C 2025 reportedly runs two Moonrakers on 7125 and 7126.
- **Bambu**: no source. Control is MQTT over TLS, which a browser cannot open; current firmware also
  requires LAN plus Developer Mode
  ([Bambu wiki](https://wiki.bambulab.com/en/software/third-party-integration)). No documented
  command probes a chosen grid or reports the heights.
- **Smoothieware**: `G29 I J X Y` scans a rectangle from the current position, at least 5×5
  (`CartGridStrategy.cpp:527`). Possible, but almost nobody runs it (see the ranking).
- **Other Klipper vendors** (QIDI, Sovol, Elegoo, Anycubic models): not checked. Any that exposes
  stock Moonraker should work as Klipper does.

## 2. Reaching each from a page on localhost

`http://localhost` is a secure context, and requests from a loopback page are not "local network
requests" under [Local Network Access](https://wicg.github.io/local-network-access/), so Chrome
shows no permission prompt and there is no mixed content. Chrome
[prompts](https://developer.chrome.com/blog/local-network-access) public pages (142, WebSockets
from 147), which only matters to a hosted build, and that one must never connect.

A copy served from a LAN machine over plain HTTP (the Docker image on a home server) is **not** a
secure context: HTTP and WebSocket adapters work, **Web Serial does not**.

The local build's CSP already allows any `http:`/`ws:` host; the hosted one allows `'self'` only.

| Route      | CORS                            | Login                      | Output and completion                    | Emergency stop      | Opening resets board     |
| ---------- | ------------------------------- | -------------------------- | ---------------------------------------- | ------------------- | ------------------------ |
| Moonraker  | `cors_domains`                  | Trusted client, or API key | Call returns when done; lines pushed     | Own endpoint        | No                       |
| OctoPrint  | `api.allowCrossOrigin`, restart | API key (app-key approval) | No output in REST; push socket log lines | `M112` jumps queue  | No, if already connected |
| Duet HTTP  | `M586 C"<origin>"`              | Password, session key      | `rr_gcode` queues; poll `rr_reply`       | `M112`, out of band | No                       |
| PrusaLink  | Not applicable                  | Digest                     | **No G-code at all**                     | None                | No                       |
| Web Serial | None                            | User picks the port        | We own the stream; wait for `ok`         | `M112`              | Usually yes              |

**Moonraker** (existing): `authorization.py:1060`,
[docs](https://moonraker.readthedocs.io/en/latest/configuration/#authorization). The adapter sends
no key today, so only trusted clients work.

**OctoPrint**: [CORS and keys](https://docs.octoprint.org/en/main/api/general.html),
[app keys](https://docs.octoprint.org/en/main/bundledplugins/appkeys.html),
[commands](https://docs.octoprint.org/en/main/api/printer.html),
[push](https://docs.octoprint.org/en/main/api/push.html).

- `POST /api/printer/command` answers 204 before anything runs. To know when a command finished,
  send it followed by `M400` and `M118 <unique marker>`, and read the log from the push socket
  (log in with `/api/login?passive`, then `auth`).
- `M112`, `M108` and `M410` are sent ahead of the queue by default
  (`serial_connector/config_schema.py:169`).
- Read state from `/api/printer` and `/api/connection`. Never POST a connect: it can reset the board.

**Duet**: [HTTP requests](https://github.com/Duet3D/RepRapFirmware/wiki/HTTP-requests).
[`@duet3d/connectors`](https://www.npmjs.com/package/@duet3d/connectors) 3.7.3 is maintained and
covers standalone and SBC, but is LGPL-2.1 (this app is MIT) and brings a full object model. The
app needs six endpoints, and SBC mode also serves the `rr_` ones
(`DuetWebServer/Endpoints/RepRapFirmwareEndpoints.cs`), so plain `fetch` is enough.

**Web Serial**: [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API),
[support](https://caniuse.com/web-serial): Chrome and Edge, Firefox 151+, recent Chrome for Android;
no Safari. `requestPort` needs a click; the grant persists per origin. Opening usually toggles DTR
and reboots the board
([Marlin](https://marlinfw.org/docs/features/host_interface.html)), ending any SD or screen print,
and the app cannot check first. Closing the tab mid-probe leaves the bed hot.

No maintained npm package was found that drives Marlin from a browser. The protocol needed is line
in, lines out, `ok`, `busy:`.

**Where to keep keys and passwords**: its own `localStorage` entry, never the session settings,
which are exported to files. Offer not to remember. Over plain HTTP they cross the LAN in clear.

## 3. What to add, in order

Evidence for how common each is:

- [data.octoprint.org](https://data.octoprint.org/), 30 days to 2026-12-24, 50,849 instances:
  Marlin 59%, Prusa Marlin 25%, Creality Marlin 11%, Klipper 3%, RepRapFirmware 0%. **Only
  OctoPrint users**, so Klipper and Duet (which have their own web UIs) are badly under-counted.
- [CONTEXT via Tom's Hardware](https://www.tomshardware.com/3d-printing/bambu-lab-overtakes-creality-as-the-worlds-top-selling-budget-3d-printer-brand):
  Bambu 37% of 2025 entry-level shipments; Creality, Elegoo and Anycubic next.
- No figure was found for what share of printers can actually be reached by each route. The
  ordering below after item 1 is partly a guess.

| Rank | Add                                         | Who it serves                           | Work   | Risk                                            |
| ---- | ------------------------------------------- | --------------------------------------- | ------ | ----------------------------------------------- |
| 1    | Klipper: grid in one command, mesh restored | Every current user; Moonraker machines  | Small  | Low                                             |
| 2    | Marlin and MK3 by `G30`, over OctoPrint     | Most OctoPrint users                    | Large  | Medium: build options vary; new port            |
| 3    | Web Serial under the same Marlin adapter    | USB printers with no host; Buddy Prusas | Medium | High: reset on open, tab must stay open         |
| 4    | RepRapFirmware over HTTP                    | Duet owners; few, share unknown         | Medium | Medium: overwrites the saved map if interrupted |

Not supported; pasting stays:

| What                  | Why                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| Bambu                 | No browser transport, no grid command, no heights. Stock firmware may offer nothing to paste either |
| PrusaLink             | No G-code endpoint                                                                                  |
| Creality OS, unrooted | No Moonraker on the network; its own socket is undocumented                                         |
| Smoothieware          | 0.05% of OctoPrint                                                                                  |
| Marlin without probe  | Nothing to probe with                                                                               |
| Hosted build          | Must never connect                                                                                  |

**Build first: rank 1.** It is what was asked for and needs no new firmware.

## 4. Design

### 4.1 First step: Klipper only

One port method, one adapter implementation, one branch in `measureGrid`.

```ts
/** Probes a regular grid in one pass and leaves the printer's meshes as they were. */
probeGrid?(
	grid: { min: Point; max: Point; columns: number; rows: number }, // probe positions
	options: { safeHeight: number; samples: number; onPoint: () => void }
): Promise<number[]>; // app grid order: front row first, left to right
```

The Moonraker adapter owns the whole sequence of section 1.1, including restoring after a failure.
`measureGrid` falls back to `probePoints` when the method is absent or the grid cannot be done in
one command. This fits `auto-prepare`: it is the body of the `probe` step that `measurePrepared`
already runs, so heating, homing, levelling, lift and bed-off stay as they are.

Details that need care:

- Record the app's own grid points (after checking counts and area within 1 mm). `haveSamePoints`
  compares exactly, and existing baselines must stay comparable despite Klipper's 0.01 mm rounding.
- Commands after `M112` must not be sent: the restart loses the active mesh anyway.
- A closed tab leaves the scratch mesh active. On connect only say so; send nothing.
- UI: a tooltip and one line saying whether the pin will stay down, read from
  `configfile.settings.bltouch.stow_on_each_sample`, with the line to add to `printer.cfg`. Replace
  "Stop after current point" for this path (decision 1).
- Test: `fake-printer` for the use case; in `moonraker-printer.test.ts` assert the exact command
  sequence for each starting mesh state (none, saved, unsaved) and for a failure.

`auto-prepare` also sends a bare `BED_MESH_CALIBRATE` for "probe Klipper's mesh". That replaces
`default` for the session, and a later `SAVE_CONFIG` would write it (decision 3).

A `grid-one-command` branch was mentioned but does not exist in this repository (checked at the end
of the research; `auto-prepare` was at c984990, its application and adapter code read at 812796e; `prepare.ts` changed only its messages up to 56de58d).

### 4.2 When a second firmware arrives

The port must stop taking G-code. Today `sendGcode`, `onGcodeOutput` and `queryObjects` leak
Klipper into `prepare.ts`, `probe-points.ts`, `machine-actions.ts` and `read-printer-config.ts`.
Make that a refactoring commit of its own.

| Action                                  | Replaces                             |
| --------------------------------------- | ------------------------------------ |
| `heatBed(t)`, `bedOff()`, `dwell(s)`    | `M190`, `M140 S0`, `G4`              |
| `home(axes)`, `moveTo({x, y, z})`       | `G28`, `G1` strings                  |
| `levelGantry()`                         | `QUAD_GANTRY_LEVEL`, `Z_TILT_ADJUST` |
| `keepMotorsOn(s)`                       | `SET_IDLE_TIMEOUT`                   |
| `readConfig()` → offset, limits, screws | `queryObjects(configfile)`           |
| `probeGrid?`, `probePoint(xy)`          | `BED_MESH_CALIBRATE`, `PROBE`        |
| `meshes?()`, `calibrateMesh?()`         | the Klipper mesh use cases           |
| `emergencyStop`, `restartFirmware?`     | unchanged                            |

`PrinterStatus` changes with it: `klippyState` becomes a neutral `state`, and `printState` becomes
`'idle' | 'printing' | 'unknown'`.

**One adapter per host, or per dialect?** Per dialect. OctoPrint and Web Serial both carry Marlin;
a per-host design would write the `G30`/`M420`/`M503` logic twice.

```
MoonrakerPrinter (Klipper)          implements PrinterPort
RrfPrinter       (rr_ HTTP)         implements PrinterPort
MarlinPrinter    (Marlin, MK3)      implements PrinterPort, over LineChannel
  LineChannel: send(lines) -> reply lines; urgent(line); close()
    OctoPrintChannel   later: SerialChannel
```

`LineChannel` is private to infrastructure. Add it with the first Marlin transport, so the second
costs only the channel. OctoPrint in front of Klipper is not offered: those users have Moonraker.

What the UI must ask:

- Which connection: Klipper (Moonraker), OctoPrint, Duet, USB.
- Address, except for USB, which opens the browser's port picker.
- API key or approval in OctoPrint; Duet password.
- For Marlin, whatever it cannot read: bed size and travel limits (prefilled from `M211`), probe
  offset (from `M851`), and "is a BLTouch fitted, may high-speed mode be switched on?".
- For USB: "Opening the port restarts the printer. Is nothing printing?"

### 4.3 Testing without a printer

| Adapter    | Unit tests                               | Against real software                               |
| ---------- | ---------------------------------------- | --------------------------------------------------- |
| Moonraker  | Existing fake socket                     | `e2e/support/moonraker.ts`                          |
| Marlin     | Fake `LineChannel` replaying transcripts | Marlin's `simulator_linux_debug` (`ini/native.ini`) |
| OctoPrint  | Fake HTTP and socket                     | OctoPrint in a container, bundled virtual printer   |
| Web Serial | Fake `SerialPort` streams                | None; needs a person with a printer                 |
| RRF        | Fake HTTP server                         | None found                                          |

Caveats:

- The OctoPrint [virtual printer](https://docs.octoprint.org/en/main/development/virtual_printer.html)
  has no `G29` or `G30`. It tests auth, CORS, markers and state, not probing.
- The Marlin simulator needs SDL2 and PlatformIO (a container, nothing global). Whether it simulates
  a probe well enough, and how to attach a browser adapter to its serial port, was not tried.
- No RepRapFirmware simulator was found, so record replies from a volunteer's board.
- Transcripts written from source are guesses until a real log confirms them. The app already
  parses pasted Marlin, Prusa and RRF meshes; reuse those parsers and fixtures.

## 5. Safety

Kept from today: heater off after a failure or stop, nothing sent on connect or during a print,
`measurePrepared` as the single path.

| Matter           | Klipper                       | Marlin, MK3                                | RepRapFirmware                            |
| ---------------- | ----------------------------- | ------------------------------------------ | ----------------------------------------- |
| State to restore | Active mesh                   | `M420` leveling on/off, BLTouch HS mode    | `heightmap.csv`, `M557`                   |
| Heater off       | `M140 S0`                     | `M140 S0`, after `M108` if stuck in `M190` | `M140 S-273.1` (off); `S0` only sets 0 °C |
| Stop             | Emergency stop only in a mesh | Between points with `G30`; else `M112`     | `M112`, then `M999`                       |
| Print check      | `print_stats`                 | OctoPrint flags; over USB only `M27`       | `state.status`                            |

- **Unknown state means no command.** Today `isPrinting` is false when `printState` is absent
  (`guards.ts`), so a Klipper that reports no `print_stats` is treated as idle. The new adapters
  must block on unknown, and Moonraker should too (decision 4).
- `GET` requests and object-model reads are not commands. Marlin has no such channel over USB:
  `M115` and `M503` are G-code. Send them on the first action the user takes, not on connect.
- A screen-started SD print on Marlin may not show in OctoPrint. Ask `M27` before moving, and say in
  the confirmation that nothing must be printing.
- Over USB, connect itself is the dangerous step.
- After `M112` the firmware's own shutdown is the heater safety. Send nothing else.
- Never send `SAVE_CONFIG`, `M500`, `M502`, `G29 S` or `M374`.
- Marlin high-speed mode and Klipper's `stow_on_each_sample: False` move sideways with the pin out.
  Refuse a safe height below a sensible minimum and say why in the confirmation.

## Decisions for the user

1. One-command probing cannot "stop after the current point", only emergency stop. Accept that, or
   keep point-by-point as a choice?
2. Pin down needs `stow_on_each_sample: False` in `printer.cfg`, edited by hand. Fine?
3. Should "probe Klipper's mesh" on `auto-prepare` also stop replacing `default`?
4. Block commands when the print state is unknown, also on Klipper?
5. After Klipper: is Marlin over OctoPrint wanted, given it means `G30` per point (pin cycles unless
   the build has high-speed mode) and a port refactor?
6. Is USB worth a connect that reboots the printer?
7. Does "most firmwares" accept that Bambu and unrooted Creality OS stay out?

## Unverified

- Nothing was executed. Every command sequence comes from reading code.
- Klipper: that no status or macro detail breaks the save, load, remove sequence; the per-point
  reply during a mesh; behaviour with eddy probes.
- Marlin: that `G30 E0` in high-speed mode keeps probing safely point after point; which vendor
  builds define `BLTOUCH_HS_MODE`; compiled grid sizes in shipped printers.
- MK3: that `G30` reads true heights with a mesh active.
- Buddy: that probing output reaches USB serial, and that nozzle cleaning does not interfere.
- RepRapFirmware: restoring an uploaded map; `G30 S-1` with compensation on.
- OctoPrint: that the push socket never drops log lines; the plain `/sockjs/websocket` endpoint.
- Creality: what stock firmware exposes on the network; all third-party notes.
- Browser behaviour was read, not tried.
- Market figures for reachable printers: none; see section 3.
