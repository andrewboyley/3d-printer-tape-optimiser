# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- A hosted copy at <https://bed-tape-planner.netlify.app> that plans from an uploaded Klipper bed mesh.
- Page description, social preview, icons and web app manifest.
- Upload a probed Klipper mesh (`printer.cfg` or Moonraker JSON) without a printer connection.

## [0.1.0] - 2026-12-23

First public release.

### Added

- Probe a grid or import Klipper's bed mesh over Moonraker.
- Plan tape strips, step through them and mark them placed.
- Calibrate the tape model from line scans and re-measured grids.
- Screw turn suggestions, and session export and import compatible with the original planner.
- Run with pnpm, Docker or Docker Compose.

[0.1.0]: https://github.com/andrewboyley/3d-printer-tape-optimiser/releases/tag/v0.1.0
