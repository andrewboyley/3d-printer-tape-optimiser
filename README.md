# Bed tape planner

Plans where to stick tape under the build plate to flatten a 3D printer bed. It works with any Klipper
printer that has a Z probe and Moonraker: it probes (or imports) a height map, proposes strips,
calibrates how tape really behaves from before/after measurements, and suggests screw turns.

It is a port of a single-file web app. **The user interface is not ported yet**: this repository
currently holds the domain, the use cases and in-memory adapters.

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
| `pnpm build`    | Static single-page app in `build/`            |
| `pnpm preview`  | Serve the build locally                       |

Commits follow [Conventional Commits](https://www.conventionalcommits.org/); a husky hook runs
commitlint.

See [ARCHITECTURE.md](ARCHITECTURE.md), [GLOSSARY.md](GLOSSARY.md) and [docs/adr](docs/adr).

## Deploying to Netlify

`netlify.toml` is complete: build `pnpm build`, publish `build`, all paths fall back to `index.html`.
Connect the repository in Netlify; there are no environment variables or functions. The
Content-Security-Policy is generated into the page (see `vite.config.ts`) and leaves `connect-src`
open to `ws:`, `wss:` and `http:` because the printer address is whatever the user types.

## IMPORTANT: browsers and a printer on your LAN

A deployed (HTTPS) copy of this app **cannot connect to a normal printer out of the box**:

1. **Mixed content.** A page served over HTTPS may not open `ws://` to the printer.
2. **CORS.** Moonraker only accepts origins it trusts. Add the page's origin to `moonraker.conf`:

   ```ini
   [authorization]
   cors_domains:
     https://your-site.netlify.app
     http://localhost:4173
   ```

   Restart Moonraker afterwards.

To deal with mixed content, pick one:

- **Run it locally** (simplest): `pnpm build && pnpm preview`, then open `http://localhost:4173`.
- **Allow insecure content** for the site in the browser (Chromium: site settings → Insecure content →
  Allow). Per browser and per device; not every browser offers it.
- **Put TLS on Moonraker** (reverse proxy with a certificate the browser trusts) so the app can use
  `wss://`. The Moonraker adapter must then be given that scheme.
