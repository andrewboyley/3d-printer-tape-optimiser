# 5. A prerendered help page beside the client-only app

Status: accepted (2026-12-23). Amends [ADR 0001](0001-client-only-modular-architecture.md).

## Context

The explanation of the method was a collapsed card at the bottom of the app. It deserves a page with
figures and maths, which search engines and readers without JavaScript should be able to read. The app
itself cannot be rendered ahead of time: it reads local storage and talks to a printer.

## Decision

`/help` is the one route with `prerender` and `ssr` on. `src/hooks.ts` routes `/help` to it and every
other path to the app. Maths is typeset with KaTeX in the page's server `load`, so only its CSS and
fonts reach the browser. `src/hooks.server.ts` removes the app's page tags, marked in `app.html`, from
the help page.

## Consequences

- The build has a second HTML file, `help.html`; each way of serving it must prefer that file for
  `/help` over the app fallback (`netlify.toml`, `docker/nginx.conf`, the test servers).
- It is still static hosting: nothing renders on a server at run time.
- Links between the app and the help page load a whole document.
- The Docker build needs `docs/assets/figures`.
