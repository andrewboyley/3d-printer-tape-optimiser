# How far a fit may be believed

The app learns the effective height h and the bridging length ℓ from before/after measurements. It
used to accept any h from 0.005 to 1 mm. This note records how the replacement was chosen. All of it is
simulation on a plate that behaves as the app's model says; none of it is a real printer.

## Rerun

```sh
node docs/research/fit-limits.mjs 0.003          # errors in h and ℓ, about 10 min per noise level
node docs/research/fit-limits.mjs flatness 0.003 # how flat the finished bed is
node docs/research/fit-limits.mjs sequence       # a bad round followed by good ones
```

Without a noise level both 0.003 and 0.01 mm run. The full output is in
[fit-limits-results.txt](fit-limits-results.txt). Eight beds, 48 trials each for the errors, strips placed 2.5 mm
(sd) wrong, entered figures 0.05 mm and 30 mm. The flatness run uses one trial per bed and corner,
the sequence run 24.

## What the app does now

1. **Pull.** For each ℓ on the old grid, least squares gets one more equation saying h is the entered
   figure give or take 25%, and ln ℓ is penalised for leaving the entered ℓ (give or take 0.3). Both
   are weighted by the noise the unrestricted fit leaves over, so exact data decide alone and noisy
   data lean on the entered figures.
2. **Limits, per round.** A round whose own fit puts h outside 0.5 to 1.6 times the entered thickness,
   or ℓ outside 0.5 to 2 times, is left out. The others are pooled as before.
3. Changing the entered figures judges and fits every round again. Nothing is stored about a rejection,
   so a round is used as soon as the figures allow it, and old session files need no change.

The entered "tape thickness" is really a guess at h, the rise under a wide strip, which is why the
limits are wide and not symmetrical: h can be well below the thickness, and a wrong roll or a typo
should still not let h run away.

## Error in h, median / 90th percentile, %

"Old" is the previous rule. "Limits" is the plain fit with limits 0.5 to 1.6 only. The true h and ℓ are
off by the stated share in either direction. "Bed ±0.05" means the bed bowed by 0.05 mm between the two
measurements, with h and ℓ off by 20%.

### Line scan

| Case, noise 0.003 / 0.01 mm | Not fitting | Old                 | Limits            | Pull and limits   |
| --------------------------- | ----------- | ------------------- | ----------------- | ----------------- |
| guess right                 | 0 / 0       | 32/198 · 43/660     | 8/40 · 0/31       | 7/19 · 3/10       |
| off 20%                     | 25 / 25     | 33/254 · 48/624     | 20/35 · 22/25     | 16/32 · 19/29     |
| off 50%                     | 100 / 100   | 36/585 · 65/595     | 33/100 · 33/100   | 37/95 · 44/104    |
| tape 2 × entered            | 50 / 50     | 22/79 · 50/234      | 50/50 · 50/50     | 41/50 · 46/51     |
| tape 0.4 × entered          | 150 / 150   | 135/1615 · 150/1936 | 150/150 · 150/150 | 123/152 · 140/158 |
| bed +0.05                   | 25 / 25     | 51/85 · 44/167      | 25/45 · 25/27     | 25/42 · 19/28     |
| bed −0.05                   | 25 / 25     | 112/696 · 45/645    | 25/25 · 25/25     | 26/67 · 20/39     |

### Whole mesh after four strips

| Case, noise 0.003 / 0.01 mm | Not fitting | Old                 | Limits            | Pull and limits   |
| --------------------------- | ----------- | ------------------- | ----------------- | ----------------- |
| guess right                 | 0 / 0       | 2/13 · 9/35         | 2/13 · 7/24       | 2/11 · 6/16       |
| off 20%                     | 25 / 25     | 5/13 · 9/44         | 5/13 · 9/25       | 5/12 · 8/23       |
| off 50%                     | 100 / 100   | 2/24 · 10/77        | 7/100 · 33/100    | 7/100 · 19/92     |
| tape 2 × entered            | 50 / 50     | 1/10 · 4/19         | 50/50 · 50/50     | 50/50 · 50/50     |
| tape 0.4 × entered          | 150 / 150   | 7/26 · 22/123       | 150/150 · 150/150 | 150/150 · 116/150 |
| bed +0.05                   | 25 / 25     | 29/64 · 30/65       | 25/38 · 25/38     | 25/47 · 25/50     |
| bed −0.05                   | 25 / 25     | 251/1182 · 259/1227 | 25/25 · 25/25     | 25/38 · 25/82     |

## Flatness of the finished bed, mean RMS in mm, noise 0.003

Four strips go on, then the rest of the plan made with the model each method ends up with.

| Case               | Not fitting | Old    | Limits | Pull and limits |
| ------------------ | ----------- | ------ | ------ | --------------- |
| guess right        | 0.0214      | 0.0213 | 0.0213 | 0.0213          |
| off 20%            | 0.0225      | 0.0218 | 0.0218 | 0.0218          |
| off 50%            | 0.0305      | 0.0254 | 0.0258 | 0.0257          |
| tape 2 × entered   | 0.0214      | 0.0167 | 0.0214 | 0.0213          |
| tape 0.4 × entered | 0.0333      | 0.0327 | 0.0333 | 0.0336          |
| bed +0.05          | 0.0211      | 0.0210 | 0.0209 | 0.0211          |
| bed −0.05          | 0.0250      | 0.0273 | 0.0250 | 0.0250          |

## Reading

- Limits alone are not enough for a line scan: they reject 40 to 90% of scans, and with what passes
  the 90th percentile is often still worse than not fitting. With the pull it is far better than
  before, but not free: when the guess is exactly right a scan still moves h by up to 19% (90th
  percentile), and when it is 20% off the 90th percentile is 29 to 32% against 25%. The median is
  better from 20% off upwards. Flatness was not simulated for line scans. Hence optional.
- Good data still move the model: from 25% or 100% wrong to a median of 5 to 19% after four strips.
- A tape far from the entered thickness is rejected on purpose, at a real cost in the 2 × case
  (0.0213 against 0.0167 mm). The app says what it measured; entering the figure fixes it.
- **A bed that changed between meshes is not solved.** The limits stop the wild fits, and the finished
  bed is no worse than without fitting, but accepted rounds can still have h further off than the guess
  (90th percentile up to 82% against 25%).
- One rejected round must be left out of the pool. A bowed first round followed by two good ones
  (`sequence`) gives h error 90th of 26, 14, 26 and 30% when it is left out, against 32, 61, 31 and 52%
  when kept.

## Considered and not used

- **`ml-levenberg-marquardt`** with bounds, as the effectiveness verdict suggested. h and the planes
  are linear and ℓ is already searched on a grid, so the pull is one extra row in the existing least
  squares and the limits are a comparison. Bounds would also hand back a value stuck at a limit instead
  of saying that the measurement is unbelievable.
- **A tighter lower or upper limit** (0.67 to 1.5): rejects most true errors of 50%.
- **Other spreads** (h 20% or 30%, ℓ 0.5): no better overall. 20% moves less when the guess is wrong,
  30% scatters more when it is right.
- **A second fit that may bend the plane into a bowl**, rejecting the round if h then differs
  (`chosen + bowl` in the results). It catches part of the bowed-bed cases, but throws away up to 22%
  of good four-strip rounds and most line scans, and it was tested against the very shape it assumes.
