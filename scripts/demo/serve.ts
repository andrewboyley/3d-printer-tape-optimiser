/** @module `pnpm demo`: the app and a pretend printer to try it with, see docs/demo-video.md. */
import { startDemo } from './app.ts';

// Its own port, so that the demo never shares a saved session with `pnpm preview`.
const demo = await startDemo({ appPort: 4174, printerPort: 7125, probeDelayMs: 60 });
console.log(`
Demo running on this computer only. No real printer is involved.

  Open:             ${demo.url}
  Printer address:  ${demo.host}

The bed is "taped" as planned from the second scan on. Restart for a new take. Ctrl+C stops.
`);
