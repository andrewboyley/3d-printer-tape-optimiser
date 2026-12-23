# 2. Ports and adapters for the printer and storage

Status: accepted (2026-12-23)

## Context

The original mixes websocket calls, `localStorage` and page updates with its rules, so guards and
measurement flows could only be tested by faking globals in a browser.

## Decision

Use cases talk to `PrinterPort`, `StoragePort`, `ClockPort` and `NoticePort`, defined by the
application. Adapters live in `infrastructure` and are chosen at the composition root. ESLint enforces
that dependencies point inward.

The session file and saved-session format stay those of the original (short key names), translated by
`session-codec`, so users keep their data.

## Consequences

- Guards, abort, temperature rejection and config import are tested with in-memory fakes.
- A different transport or storage needs one new adapter.
- The codec is an extra mapping to keep in step with the session types.
