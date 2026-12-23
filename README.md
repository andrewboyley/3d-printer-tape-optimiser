# Bed tape planner

Plans where to stick tape under the build plate to flatten a 3D printer bed. It works with any Klipper
printer that has a Z probe and Moonraker: it probes (or imports) a height map, proposes strips,
calibrates how tape really behaves from before/after measurements, and suggests screw turns.

It is a port of a single-file web app, kept in `test-fixtures/` as the reference.

## Development

Needs Node 24 and pnpm. End-to-end tests use the system Chromium at `/usr/bin/chromium`; no browser
download is needed.

| Command         | What it does                                  |
| --------------- | --------------------------------------------- |
| `pnpm dev`      | Development server                            |
| `pnpm check`    | Type check (`svelte-check`)                   |
| `pnpm lint`     | Prettier and ESLint, including the layer rule |
| `pnpm format`   | Rewrite files with Prettier                   |
| `pnpm test`     | Vitest unit and use-case tests                |
| `pnpm test:e2e` | Build, preview and run Playwright             |
| `pnpm verify`   | Check, lint, test, then e2e (which builds)    |
| `pnpm build`    | Static single-page app in `build/`            |
| `pnpm preview`  | Serve the build locally                       |

Commits follow [Conventional Commits](https://www.conventionalcommits.org/); a husky hook runs
commitlint.

See [ARCHITECTURE.md](ARCHITECTURE.md), [GLOSSARY.md](GLOSSARY.md) and [docs/adr](docs/adr).

## Connecting to the printer

Moonraker only accepts origins it trusts. Add the app's origin to `moonraker.conf` and restart
Moonraker:

```ini
[authorization]
cors_domains:
  http://localhost:4173
```
