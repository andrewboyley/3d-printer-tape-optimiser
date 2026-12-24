# Fewest pieces, and no lengthwise cuts

A piece is one layer of one strip. "Fewest pieces" charges `p × N σ²` for each, on top of Balanced's
price of tape (`c` = 10). Means over the 39 simulated beds of the [optimiser study](optimiser/README.md),
planned by the app's planner and judged on the noise-free surface.

## The price

The knee is at `p` = 5. Mean RMS rise for each further piece saved, at `c` = 10:

| `p`      | 0 to 2 | 2 to 3 | 3 to 5 | 5 to 7 | 7 to 10 |
| -------- | ------ | ------ | ------ | ------ | ------- |
| tilt on  | 0.0006 | 0.0010 | 0.0009 | 0.0016 | 0.0016  |
| tilt off | 0.0005 | 0.0007 | 0.0012 | 0.0017 | 0.0017  |

Keeping `c` = 10 saves a little tape for 0.0002 to 0.0005 mm of RMS against `c` = 0.

## Tilt removed by the screws (the default)

Cutting lengthwise allowed:

| choice        | pieces | metres | RMS mm | P-P mm | planning s, mean (worst) |
| ------------- | ------ | ------ | ------ | ------ | ------------------------ |
| Flattest      | 12.7   | 1.49   | 0.0151 | 0.100  | 0.06 (0.12)              |
| Balanced      | 11.8   | 1.32   | 0.0154 | 0.103  | 0.05 (0.08)              |
| Less tape     | 11.0   | 1.11   | 0.0166 | 0.108  | 0.06 (0.14)              |
| Least tape    | 7.2    | 0.58   | 0.0219 | 0.126  | 0.05 (0.09)              |
| Fewest pieces | 6.4    | 0.98   | 0.0193 | 0.117  | 0.05 (0.09)              |

Full width only:

| choice        | pieces | metres | RMS mm | P-P mm | planning s, mean (worst) |
| ------------- | ------ | ------ | ------ | ------ | ------------------------ |
| Flattest      | 10.2   | 1.40   | 0.0163 | 0.103  | 0.03 (0.07)              |
| Balanced      | 10.1   | 1.22   | 0.0165 | 0.104  | 0.03 (0.07)              |
| Less tape     | 9.1    | 1.02   | 0.0176 | 0.108  | 0.03 (0.06)              |
| Least tape    | 5.8    | 0.56   | 0.0227 | 0.126  | 0.02 (0.05)              |
| Fewest pieces | 6.0    | 0.90   | 0.0199 | 0.117  | 0.03 (0.05)              |

## Tilt left to the tape

Cutting lengthwise allowed:

| choice        | pieces | metres | RMS mm | P-P mm | planning s, mean (worst) |
| ------------- | ------ | ------ | ------ | ------ | ------------------------ |
| Flattest      | 12.8   | 1.43   | 0.0202 | 0.138  | 0.06 (0.10)              |
| Balanced      | 11.9   | 1.26   | 0.0206 | 0.140  | 0.06 (0.15)              |
| Less tape     | 10.7   | 1.07   | 0.0217 | 0.144  | 0.06 (0.11)              |
| Least tape    | 8.0    | 0.71   | 0.0255 | 0.155  | 0.05 (0.09)              |
| Fewest pieces | 6.2    | 0.93   | 0.0242 | 0.153  | 0.05 (0.09)              |

Full width only:

| choice        | pieces | metres | RMS mm | P-P mm | planning s, mean (worst) |
| ------------- | ------ | ------ | ------ | ------ | ------------------------ |
| Flattest      | 10.0   | 1.29   | 0.0210 | 0.141  | 0.03 (0.07)              |
| Balanced      | 9.7    | 1.21   | 0.0212 | 0.141  | 0.03 (0.06)              |
| Less tape     | 8.9    | 1.04   | 0.0222 | 0.146  | 0.03 (0.06)              |
| Least tape    | 6.7    | 0.70   | 0.0258 | 0.157  | 0.02 (0.07)              |
| Fewest pieces | 6.2    | 0.91   | 0.0243 | 0.154  | 0.02 (0.06)              |

## Moves

The swap pass can drop a piece, but cannot turn two into one where each half is worth keeping. A move
that does (two pieces out, one in), over touching pairs or all pairs, changed no mean in any price
tried and took about 30% longer, so it is not in the planner.

## Rerun

- `node docs/research/optimiser/run.ts pieces` writes the table kept in
  [fewest-pieces-results.txt](fewest-pieces-results.txt); `... pieces 10:5 10:7` tries other prices
  (`c:p`).
- `run.ts same` checks that the planner chooses the same strips as another version of it, and
  `run.ts throttle` times both in Chromium with a slowed CPU. Both say how in their first lines.
