# 4. Hosted mode that works from an uploaded mesh

Status: accepted (2026-12-23). Partially supersedes [ADR 0003](0003-run-locally-as-static-files.md).

## Context

A public copy is the easiest way to try the planner, but a page served over HTTPS may not open `ws://`
or `http://` to a printer on the LAN (mixed content), and Moonraker refuses origins that are not in
its `cors_domains`. Planning itself needs only a bed mesh, which Klipper already saves.

## Decision

The app is also hosted on Netlify, built with `VITE_HOSTED=1` (`pnpm build:hosted`, output in
`build-hosted/`). That build cannot connect to a printer: the user uploads a mesh probed with Klipper,
either the `[bed_mesh]` block of `printer.cfg` or Moonraker's `bed_mesh` JSON. The local and Docker
builds keep full printer control.

## Consequences

- There are two builds of one static app (ADR 0001); still no server code.
- The hosted build's policy allows connections to its own origin only.
- Probing, line-scan calibration and anything else that moves the printer need a local copy.
- `netlify.toml` sets the headers and the rewrite that `docker/nginx.conf` sets for the container.

Amendment (2026-12-23): the mesh is pasted or opened as text and may come from Klipper, Marlin, Prusa
firmware or RepRapFirmware.

Amendment (2026-12-24): the line-scan calibration was removed from every build.
