# Glossary

All lengths are millimetres.

| Term                 | Meaning                                                                           |
| -------------------- | --------------------------------------------------------------------------------- |
| Strip                | A rectangle of tape, one layer, cut from the roll (full or half width)            |
| Piece                | One layer of a strip. **Planned** until stuck on, then **placed**                 |
| Strip number         | What the UI calls a strip; given when planned and never changed                   |
| Pending              | A placed piece that no measurement has included yet; only these can be removed    |
| Layer                | Identical or overlapping strips stack; `maxLayers` limits each 10 mm cell         |
| Grid                 | Regular set of probe points over the bed, in bed coordinates                      |
| Mesh                 | Heights the printer probed itself, read from it or pasted, instead of a grid      |
| Measurement          | Heights on a grid at a bed temperature                                            |
| Bed temperature      | How hot the bed was while probing, 0 for cold; asked for meshes, which do not say |
| Baseline             | First measurement of a set of points; later ones are compared with it             |
| Start over           | Delete measurements, strips and fit, keep settings: a new or cleared bed          |
| Round                | One before/after comparison and its added pieces; input to the fit if believed    |
| Reach                | The box the probe can touch: travel limits shifted by the probe offset            |
| Bed frame            | Origin at the plate's left front corner (`[x, y]`)                                |
| Nozzle frame         | Printer coordinates, what G-code moves                                            |
| Probe frame          | Nozzle position plus the probe offset                                             |
| Origin (`originX/Y`) | Printer coordinates of the plate's left and front edges                           |
| Effective height h   | How much one layer really raises the surface under a wide strip                   |
| Bridging length ℓ    | How far the plate spreads a step; larger means narrow strips do less              |
| Tape model           | h and ℓ: guesses, then fits kept close to them                                    |
| Residual             | Heights with the best plane removed                                               |
| Plane freedom        | Offset only, or offset and tilt when the screws may be turned                     |
| RMS, peak to valley  | Flatness figures of a residual                                                    |
| Probe noise          | Improvement per point below which a strip is not worth placing                    |
| Tape cost            | Extra improvement a strip must bring for its tape; "Tape saving" in the UI        |
| Piece cost           | Extra improvement every piece must bring; set by "Fewest pieces"                  |
| Half-width strip     | Cut by halving the roll lengthwise; "Allow cutting the roll lengthwise" in the UI |
| Stale plan           | A plan made before a setting it uses changed                                      |
| Outdated plan        | Planned strips still shown while a new plan is due; they cannot be marked placed  |
| Plan status          | None, being made, failed, outdated, strips changed or current                     |
| Plan basis           | The tape model and strips a plan assumed; a change of either makes planning due   |
| Reference screw      | Screw left alone, chosen from the measurement so the others turn least; ★         |
| Effective heights    | Latest measurement plus the predicted rise of pending pieces                      |
| Capability           | What a build of the app can do; only the hosted one cannot reach a printer        |
| Height exaggeration  | How many times taller than real the 3D view draws heights                         |
| Tape view            | The bed map with the strips on it; the other view, "Measured now", shows no tape  |
| Preparation          | What has to happen before measuring: restart, heat and soak, home, level          |
| Soaked               | The bed has been at its set temperature for the soak time, whoever heated it      |
