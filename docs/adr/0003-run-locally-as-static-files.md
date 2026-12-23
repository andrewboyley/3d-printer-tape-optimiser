# 3. Run locally, served as static files

Status: accepted (2026-12-23). Supersedes the hosted deployment that ADR 0001 had in mind. Partially superseded by
[ADR 0004](0004-hosted-mesh-upload-mode.md): a hosted copy without a printer connection exists.

## Context

The printer is on the user's LAN. A copy hosted on the public internet over HTTPS may not open `ws://`
to it, so it cannot work without extra setup in the browser or on the printer.

## Decision

The app is run by its user: on their computer, on the printer's host or on a home server. It stays a
static single-page app (ADR 0001). The repository ships `pnpm preview` and a container image in which
nginx serves the build; no hosted deployment is maintained.

## Consequences

- Every path falls back to `index.html`, and `src/hooks.ts` shows the one page for it.
- The Content-Security-Policy is built into the page; only the headers that cannot be a `<meta>` tag
  are set by the server (`docker/nginx.conf`).
- The browser still enforces Moonraker's `cors_domains` for the origin the app is served from.
