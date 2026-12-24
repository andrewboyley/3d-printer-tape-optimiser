# The demo video

`docs/assets/demo.gif`, which the README shows, and `demo.mp4`, which it links to, are a silent motion
graphic. Both are generated:

```sh
pnpm demo:video
```

Needs Node 24, FFmpeg, Chromium (see the README) and, the first time, the npm registry to fetch
HyperFrames. It takes a few minutes. No account, cloud render or printer is involved.

1. `scripts/demo/data.ts` works out everything about the bed with the app's own code: the mesh of
   **try an example**, the plan, the numbers and colours of the strips, four strips and a new
   measurement, then the rest. What the tape "really" does is the simulation the tests use
   (h = 0.070 mm, ℓ = 35 mm); the app starts from its default guesses. It fails if a round does not
   flatten the bed or the app still has strips to add at the end.
   `scripts/demo/search.ts` runs the planner once more on the first measurement and notes what its
   search does: how many candidates there are, some of those it scored, and each strip it added or
   swapped with the flatness it then predicted. It does so by wrapping the search class at load time,
   so the shipped planner has no tracing in it; renaming its `best`, `apply` or `swap` breaks this
   script. The video shows every addition and every fourth swap.
2. `scripts/demo/render.ts` bundles `demo/scene.js` (three.js) with that data, lints the composition
   and renders it with [HyperFrames](https://hyperframes.heygen.com/) (Apache-2.0), at the version
   pinned in that script, with telemetry, update checks and agent skills switched off. It draws with
   software WebGL, so a render gives the same frames every time. FFmpeg encodes the MP4 from frames at
   30 a second and the GIF from frames at 20 a second (a GIF can only time whole hundredths of a
   second).

To change the words and when they appear, edit `demo/index.html` (the scene takes its beats from the
titles' `data-start`); to change the picture, edit `demo/scene.js`. Heights are drawn 250 times too
tall and tape and sheet thicker than they are.

The design is for the GIF: a still camera, flat bands of colour and no dithering. Keep it under 5 MB
and the MP4 under 8 MB. The type is [Inter](https://rsms.me/inter/) (OFL-1.1), as bundled with
HyperFrames. Each new version stays in git history, so regenerate only when there is a reason.

To try the app with a simulated printer, run `pnpm demo` and type the printer address it prints.
