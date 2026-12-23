# The demo video

`docs/assets/demo.mp4` and `demo.gif` are generated; nobody records a screen by hand.

```sh
pnpm demo:video
```

Needs Node 24, FFmpeg, Chromium (see the README) and, the first time, the npm registry to fetch
HyperFrames. It takes a couple of minutes. No account, cloud render or printer is involved.

1. `scripts/demo/record.ts` drives the built app in Chromium against a simulated printer on
   `127.0.0.1`, and writes the footage and `events.json` (times, click positions, camera targets,
   captions) to `demo/build/`.
2. `scripts/demo/render.ts` fills `demo/template.html` with those events, lints the composition and
   renders it with [HyperFrames](https://hyperframes.heygen.com/) (Apache-2.0), at the version pinned in
   that script, with telemetry, update checks and agent skills switched off. FFmpeg then makes the GIF.

To change the story, edit `record.ts`; to change the look, edit `demo/template.html` and
`demo/composition.js`. The composition draws each frame from the time alone.

Keep the MP4 under 10 MB and the GIF under 5 MB. Each new version stays in git history, so regenerate
only when the app has visibly changed.

To try the same simulated printer by hand, run `pnpm demo` and type the printer address it prints.
