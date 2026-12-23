# Reference original

`original-index.html` is the single-file tape planner this app was ported from, frozen at its last version. It is the behavioural spec and the reference oracle for `src/lib/domain/original-parity.test.ts`. Do not change it.

- `original-selftest.mjs`: its maths and session self-check. Run `node test-fixtures/original-selftest.mjs`.
- `original-e2e.mjs`: its offline UI test (the repo's Playwright; screenshots go to a new temporary folder). Run `python3 -m http.server 8768 --bind 127.0.0.1 -d test-fixtures`, then `node test-fixtures/original-e2e.mjs`.
