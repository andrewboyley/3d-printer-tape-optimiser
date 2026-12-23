# 1. Client-only app made of independent modules

Status: accepted (2026-12-23); hosting superseded by [ADR 0003](0003-run-locally-as-static-files.md)

## Context

The printer is on the user's LAN. Server functions (for example on Netlify) cannot reach it. A light
modular, service-like structure was wanted rather than a monolith.

## Decision

Ship a static single-page app. Get the modularity inside the code: small modules that can be tested on
their own, behind narrow ports, without reaching into each other. No server functions and no
microservices.

## Consequences

- Hosting is static files; there is no server state, account or secret.
- The browser's mixed-content and CORS rules apply to every printer connection (see README).
- Planning runs in the browser; if it blocks the page too long, it can move to a web worker because
  the domain has no DOM dependency.
