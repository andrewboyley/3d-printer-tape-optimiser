# Test audit, 24 December 2026

Question: are the tests meaningful, and do they follow the `tdd` skill? No test or source was
changed.

> **Outcome, 2026-12-25.** The findings have been worked through: gaps closed, and tests rewritten, moved or
> deleted. A few tests marked for deletion stay, because nothing else caught the fault they guard against.
> No app bugs were found.

## Which commit each part refers to

`main` moved several times during the audit.

| Part                                        | Commit    |
| ------------------------------------------- | --------- |
| Line numbers, Stryker scores, test verdicts | `da1cf37` |
| Safety, data and screw mutants (re-run)     | `2b4ecbb` |
| `plan-status` (merged last, `dc2c6a7`)      | read only |

Branch marks: **[G]** = file also changed on `grid-one-command`, **[B]** = on `bed-views`. Both were
unmerged at the end. `firmware-support` changes no code or tests.

`instant-planning`, `auto-prepare`, `auto-reference` and `ui-responsive` merged during the audit.
Findings they fixed or made obsolete are left out or say so.

## Verdict

Most tests are sound: they use literals, the original planner as an oracle, or published Klipper
shapes, and they go through public seams. The problems are concentrated in four places:

1. Both fake Moonrakers answer a subscription with everything, whatever was asked for.
2. A few tests named after a safety behaviour cannot fail for it.
3. Timeouts, print-time guards and idle guards are largely unasserted.
4. View-model tests pin pixels and sentences alongside real rules.

## Mutation scores (unit tests only, at `da1cf37`)

StrykerJS 10.2.0 with its Vitest runner works with Vitest 5.1.2. The test timeout had to be raised,
because the parity test exceeds 60 s when instrumented.

| Layer                     | Score | Killed or timed out | Survived | Not covered |
| ------------------------- | ----- | ------------------- | -------- | ----------- |
| `application`             | 80.9% | 487                 | 104      | 11          |
| `infrastructure`          | 61.6% | 172                 | 92       | 15          |
| `domain` (see exclusions) | 75.9% | 1429                | 402      | 51          |
| `ui/view-model`           | 63.1% | 985                 | 399      | 178         |

Excluded from Stryker: `planner`, `score-table`, `strip-candidates`, `layer-coverage`, `tape-model`,
`plane`, `linear-algebra`, `fit` (not attempted: the rest of `domain` alone took 45 minutes), test
helpers, fakes and ports. Fourteen hand mutations covered the planner and fit instead; 13 were
killed. The survivor is the strip limit (finding C5).

Weakest files: `summaries` 0% (no unit test), `system-clock` 0%, `tooltip` 37%, `gcode` 38%,
`connect-printer` 40%, `printer-summary` 42%, `moonraker-status` 42%, `reports` 51%.

## Missing behaviours, most harmful first

Each was confirmed by a hand mutation that both the unit tests and the app's e2e tests passed, at
`2b4ecbb` unless stated. The `hosted` and `netlify` e2e tests were not part of those runs.

### A. Printer safety

| #   | Untested behaviour (mutation that survived)                        | Seam    | Mark |
| --- | ------------------------------------------------------------------ | ------- | ---- |
| A1  | The app subscribes to `print_stats`. Without it, it never sees a   | adapter | [G]  |
|     | print and sends commands during one.                               |         |      |
| A2  | After `notify_klippy_ready` the adapter subscribes again, so print | adapter | [G]  |
|     | state and homing are fresh.                                        |         |      |
| A3  | "Keep motors on" sends nothing during a print.                     | use     |      |
| A4  | Heating, soaking, homing and levelling each get a long timeout.    | use     | [G]  |
|     | With the 2 minute default, real runs fail part way.                | case    |      |
| A5  | Park never lowers a head that is above 60 mm.                      | use     |      |
| A6  | After `disconnect` during a reconnect, nothing reconnects.         | adapter | [G]  |
| A7  | Reconnection keeps trying after a failed attempt.                  | adapter | [G]  |
| A8  | A failed bed-off is reported and does not replace the first error. | use     | [G]  |
| A9  | Park and the edge check refuse while busy or disconnected.         | use     |      |

- A1: fix the fakes first (`moonraker-printer.test.ts`, `e2e/support/moonraker.ts`): reply with only
  the objects and fields requested. The same hole hides a missing `axis_minimum`/`axis_maximum`.
- A2: `moonraker-printer.test.ts:157` is named for this and cannot fail for it. With the subscribe
  removed, the fallback branch turns the method name into `klippyState: 'ready'`, which is all the
  test checks. Assert a field only a subscription delivers, such as `homedAxes`.
- A8: `preparing.test.ts`, "does not count after a failure in %s", makes both the probe and `M140 S0`
  throw `boom`, so it cannot tell which error survived. Use two messages and assert the log.
- A9: during a print these two are still refused by a second check, so only busy and disconnected are
  open.
- Project rule "no command on connect": unit tests do not assert it; only e2e catches a `G28` on
  connect. Add `expect(printer.sentScripts).toEqual([])` to the `connectPrinter` test.

Covered well, by `preparing.test.ts`: bed off after failure or stop, emergency stop at every step,
no preparation or measurement during a print.

### B. Data loss

| #   | Untested behaviour                                                       | Seam     |
| --- | ------------------------------------------------------------------------ | -------- |
| B1  | Import and reset are refused while probing (only `startOver` is tested). | use case |
| B2  | A file whose `nextId` is missing or behind does not reuse a piece id.    | codec    |
| B3  | The edge check is refused while probing.                                 | use case |
| B4  | A file with a piece whose front is behind its back is rejected.          | codec    |

The storage key is asserted only by e2e (see the `local-storage-adapter` rewrite below).

### C. Wrong plans or screw directions

| #   | Untested behaviour                                                       | Seam       | Mark |
| --- | ------------------------------------------------------------------------ | ---------- | ---- |
| C1  | A screw tweak says "raise" for a positive rise and "lower" for negative. | view-model |      |
| C2  | A `CW-M4` thread from Klipper means clockwise raises. Read wrongly,      | use case   | [G]  |
|     | every direction is flipped.                                              |            |      |
| C3  | Bed size from axis limits with a negative minimum.                       | use case   |      |
| C4  | Probe reach respects the low travel limit, not only the bed margin.      | use case   |      |
| C5  | A plan has at most `maxStrips` strips.                                   | planner    |      |
| C6  | A plain grid reuses the last area with the right sign of the origin      | use case   |      |
|     | (measured at `bcff8c3`).                                                 |            |      |

For C2 the only Klipper fixtures are `CCW-M4`. Add a `CW-M4` case. C1 and C2 need literals from a
known tilted surface.

### D. The rest

- The hot bed warning appears above 40 °C and not below (only a hot case exists).
- A configuration that cannot be read on connect is logged and the connection stays (no coverage).
- "Probed" screws near the far, front and back edges of reach ask for a ruler check (only the left
  edge is tested).

## Tests to rewrite, move or delete

Unit and e2e tests not listed here are **keep**. Paths are under `src/lib` unless they start `e2e/`.

### Outside the seams, and faked own modules

| Test                                     | Action                                                 |
| ---------------------------------------- | ------------------------------------------------------ |
| `ui/state/app-state.test.ts:9` [B]       | Spies on `LogBook` (our module), counts calls, outside |
|                                          | every seam. Move to e2e: add `expect(dialogs).toEqual  |
|                                          | ([])`to`e2e/connection.test.ts:4` (logs without an     |
|                                          | alert); `e2e/measure.test.ts:172` covers the alert.    |
|                                          | Then delete. [B] adds a `MapState` test here: e2e too. |
| `application/printer-activity.test.ts:4` | Delete. Busy ending after a failure is covered by      |
|                                          | `measuring.test.ts:123` and `e2e/measure.test.ts:120`. |

**Decision for you.** Read strictly, the six seams also exclude the tests of `settings`, `screws`,
`geometry`, `mesh-text`, `sampling`, `example-mesh`, the `domain/session/*` transitions and
`local-storage-adapter`. They guard real rules, so deleting them would be wrong. I recommend widening
seam 2 to "the domain's public functions" and seam 4 to "adapters against their port contract", which
`ARCHITECTURE.md` already asks for.

### Cannot fail, or too loose

| Test                                      | Fault and rewrite                                    |
| ----------------------------------------- | ---------------------------------------------------- |
| `infrastructure/moonraker-printer         | A2 above.                                            |
| .test.ts:157` [G]                         |                                                      |
| `moonraker-printer.test.ts:135` [G]       | Disconnects while connected, so no retry is pending. |
|                                           | Drop the socket first, then disconnect, then wait.   |
| `moonraker-printer.test.ts:72` [G]        | Asserts RPC call order, not behaviour. Drop it;      |
|                                           | assert that the requested fields arrive.             |
| `domain/planner.test.ts:114`              | "keeps improving" passes if the second plan is       |
|                                           | empty. Require strips and a strictly lower RMS.      |
| `domain/tape-model.test.ts:33`            | `2 × one` passes when both are 0. Also require the   |
|                                           | single rise to be near 0.05 × the step response.     |
| `domain/session/session.test.ts:82`       | `not.toEqual` passes for `null`. A correction away   |
|                                           | from the true position must give a larger fit RMS.   |
| `domain/session/session.test.ts:63`       | Checks screw names only. Delete:                     |
|                                           | `original-parity.test.ts:91` compares real turns.    |
| `e2e/printer-bed.test.ts:148`             | Flips the app's own text, so swapped directions      |
|                                           | pass. Use a known surface and literal turns.         |
| `application` `preparing.test.ts`, "homes | Only asserts two scripts. Assert the park script.    |
| before parking" [G]                       |                                                      |
| `application/printer-setup.test.ts:85`    | "sends the original commands": name says how, five   |
|                                           | actions in one. Split per action; add Park from      |
|                                           | z = 100 (A5).                                        |

### Expected value taken from the code, or order that is not behaviour

| Test                                        | Action                                           |
| ------------------------------------------- | ------------------------------------------------ |
| `infrastructure/local-storage-adapter       | Compare with `SESSION_KEY` itself. Use the       |
| .test.ts:14`and`:23`                        | literals `'tapeSession'` and                     |
|                                             | `'tapeSession.unreadable'`, from the original.   |
| `ui/view-model/first-strips.test.ts:52`     | Delete: constant equals itself. Covered by `:54` |
|                                             | ("the first 4 strips").                          |
| `application/import-mesh-text.test.ts:96`   | `log[0]` pins log order. Use `log.join()`.       |
| `application/import-mesh-text.test.ts:150`  | Delete: duplicate of `measuring.test.ts:177` and |
|                                             | `domain/session/session.test.ts:47`.             |
| `application/restarting.test.ts:23`         | Drop the "saves once" count.                     |
| `application` `klipper-meshes.test.ts`, "no | `profile(undefined, {}) && {…}` is a puzzle.     |
| points" row                                 | Write `{ mesh_params: profile().mesh_params }`.  |

### End to end

| Test                             | Action                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------- |
| `e2e/help.test.ts:81`            | Delete: `responsive.test.ts`, "the help page fits every size"                |
| `e2e/help.test.ts:87`            | Delete: `touch.test.ts:125` (header height) and the every-size test (links). |
| `e2e/layout.test.ts:44` [B]      | Delete: every-size test (at 768 px, not 800) and "repainted sharp".          |
| `e2e/planning.test.ts`, "when    | Replaces `Int16Array` because one module uses it. Move the                   |
| planning fails" [B]              | failure to the use-case seam with a rejecting `PlannerPort`.                 |
| `e2e/responsive.test.ts`, "text  | Pins 28px and 30px. Assert that text grows with the root.                    |
| follows the size"                |                                                                              |
| `e2e/responsive.test.ts`, "short | Asserts `position: static`. Assert that it scrolls.                          |
| wide window"                     |                                                                              |
| `e2e/planning.test.ts`, "never   | Keep, but a 600 ms long-task limit may flake on a busy host.                 |
| blocks the page" [B]             |                                                                              |

## View-model tests (seam 6)

Line numbers are `da1cf37`. "Loosen" means keep the rule and match the fact (a number, a name), not
the whole sentence.

### `view-model.test.ts` [G] [B]

| Verdict | Tests (line)                                                                       |
| ------- | ---------------------------------------------------------------------------------- |
| Keep    | 81, 87, 105, 111, 129, 152, 159, 208, 220, 258, 273, 320, 329, 381, 388, 435       |
| Loosen  | 118 (stepper text), 171, 187 (title; keep 2 × 0.050), 302, 417, 444                |
| Rewrite | 265: `change !== ''` and `/^✓/` are loose; feed known heights, assert the figures. |
|         | 289: only `steps[0].done`; assert the state of all four.                           |
|         | 238: keep the ruler guides and the 0.5 mm snap; drop marker pixel indices.         |
|         | 368: assert no warning at 40 °C and one at 41 °C; drop the badge string.           |
| Move    | 138: the `unplacePiece`/`unplaceAll` assertions belong at the use-case seam.       |
| Delete  | 98 (paint array; `:87` covers it), 181 (`:417` covers it), 232 (scale and margin   |
|         | pixels; every map click in e2e covers it), 352 (joining format;                    |
|         | `e2e/connection.test.ts:4`), 400, 404, 411 (label pixels;                          |
|         | `e2e/strips.test.ts:31` guards the visible rule)                                   |

Added by the merges: keep the three-views map test, the screw left alone, the mesh description and
adaptive warning, the confirmation question tests, the time estimate and the blocker table. Delete
"never widens the map" (layout) and "a running move is only halted by EMERGENCY STOP"
(`e2e/preparing.test.ts`, "Stop while homing").

### `bed-3d.test.ts` [B]

| Verdict | Tests (line)                                                                    |
| ------- | ------------------------------------------------------------------------------- |
| Keep    | 51, 66, 71, 81, 113, 122, 135, 152, 171, 180, 224, and the two added by merges  |
|         | (floating over placed-only heights, next strip marked)                          |
| Loosen  | 146, 165                                                                        |
| Rewrite | 88: keep "same colour as the 2D map", drop vertex coordinates and index bounds. |
|         | 127: keep `levels [0]`, drop the −10 to −9.5 window.                            |
|         | 140: `< 1` passes for any negative; assert the levels before a measurement.     |
|         | 186: assert that numbers do not overlap, not `[110, 127]`.                      |
| Delete  | 46 (world coordinates; `:51` covers orientation), 197 and 213 (pixels;          |
|         | `e2e/bed-3d.test.ts:207` and the rewritten `:186`), the merged "bounded         |
|         | triangles" (`e2e/planning.test.ts`, "a very large bed")                         |

The faint tape-view test at line 96 was removed by the merges.

### Other files

| File and test                     | Verdict                                                      |
| --------------------------------- | ------------------------------------------------------------ |
| `first-strips.test.ts:52`         | Delete (above).                                              |
| `first-strips.test.ts` 54 to 142  | Keep, with "asks to connect first" added by the merges.      |
|                                   | Loosen the whole sentences at 54, 68, 81.                    |
| `temperature.test.ts:27`, `:37`   | Keep; loosen `:27`.                                          |
| `temperature.test.ts:43`, `:49`   | Move to `application/import-mesh-text.test.ts`: they test    |
|                                   | `previewMesh`, not a view.                                   |
| `strip-rise.test.ts:5`, `9`, `13` | Keep. Say in `:5` that 0.2763 is `1 − e^−t cos t`.           |
| `strip-rise.test.ts:20`           | Delete: sample spacing. `e2e/help.test.ts:54` covers it.     |
| `shown-strips.test.ts` [B]        | Keep three; delete "greys" (`#888` asserted equal to itself; |
|                                   | `e2e/planning.test.ts`, "an old plan is greyed").            |
| `plan-status.test.ts`             | Keep; loosen the sentences.                                  |

`summaries.ts` has no unit test. Its visible rules are reached by e2e, so no new test is asked for.

## Not checked

- Stryker on the planner and fit modules, and on anything after `da1cf37`. The newer source
  (planning, preparation, soak, Klipper meshes) has only the hand mutations above.
- `ui/state`, components, canvas painting and `routes`: no mutation testing.
- `hosted`, `netlify` and container e2e runs under mutation.
- Tests added by the late merges were read, not all line by line; view-model ones partly by excerpt.
- Test-first order in the history (red before green).
- `bed-views` and `grid-one-command` tests.
