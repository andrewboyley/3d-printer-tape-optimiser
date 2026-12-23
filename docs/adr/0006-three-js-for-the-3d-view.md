# 6. Plain three.js for the 3D view

Status: accepted (2026-12-23).

## Context

The bed map needs a 3D view: a coloured height surface, strips draped on it and a camera that can be
turned. It must stay out of the initial load, run under `script-src 'self'`, and need no font or other
asset from elsewhere. Bundled and minified, gzipped, on 2026-12-23:

| Option                                | Size   | Notes                                             |
| ------------------------------------- | ------ | ------------------------------------------------- |
| `three` 0.188 with its addons         | 149 kB | MIT, monthly releases, OrbitControls included     |
| the same with `@threlte/core` 8.7     | 206 kB | Svelte components for the scene; MIT, maintained  |
| `plotly.js-gl3d-dist-min` (a plotter) | 568 kB | Uses `Function`, which the policy forbids running |

A hand-written WebGL or SVG renderer was not considered worth its own picking and camera code.

## Decision

Use `three` alone, imported only by `ui/canvas/bed-scene.ts`, which `BedMapCard` reaches through a
dynamic import of `Bed3D.svelte`. The scene is small and rebuilt whole on each change, so declarative
scene components would save little code. Text is HTML over the canvas, in system fonts, so no font
files or text geometry are needed. The geometry is computed in `ui/view-model/bed-3d.ts` without three.

## Consequences

- The 3D chunk is downloaded on first use only.
- Painting happens on change only; there is no animation loop, damping or auto-rotation.
- WebGL 2 is required; without it the view says so and offers the 2D map.
